// BGM と効果音の差し替え（管理者が管理画面から音のファイルを入れ替える）と、効果音の再生
// - 差し替えた音は Firestore の sounds/{枠}（情報）と sounds/{枠}/chunks/{版}_{番号}（中身を小分けにした文字列）に置く
// - 参加者の端末は起動時に情報を読み、新しい版だけ中身を取りに行って、端末（IndexedDB）にしまっておく
// - オフライン版では中身は端末にしまうだけ（情報は端末内の Firestore の代用品に書く）
import { useSyncExternalStore } from 'react';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';

const OFFLINE = import.meta.env.MODE === 'offline';

// ===== 差し替えられる音の一覧 =====
export type SoundMode = 'simple' | 'gamified' | 'both';
export interface SoundSlotInfo {
  id: string;
  kind: 'bgm' | 'se';
  name: string; // 初期の名前
  mode: SoundMode;
  when?: string; // 効果音が鳴る場面
}

export const BGM_SLOTS: SoundSlotInfo[] = [
  { id: 'bgm_rain', kind: 'bgm', name: '雨の音', mode: 'simple' },
  { id: 'bgm_waves', kind: 'bgm', name: '波の音', mode: 'simple' },
  { id: 'bgm_cafe', kind: 'bgm', name: 'カフェ', mode: 'simple' },
  { id: 'bgm_cyber', kind: 'bgm', name: 'サイバー', mode: 'gamified' },
  { id: 'bgm_lofi', kind: 'bgm', name: 'Lo-Fi', mode: 'gamified' },
  { id: 'bgm_deep_rain', kind: 'bgm', name: 'ディープ雨', mode: 'gamified' }
];

export type SeId =
  | 'se_start'
  | 'se_pause'
  | 'se_record'
  | 'se_timer_finish'
  | 'se_level_up'
  | 'se_quest'
  | 'se_reward'
  | 'se_chest'
  | 'se_crystal'
  | 'se_login'
  | 'se_attack'
  | 'se_boss_down'
  | 'se_boss_beam';

export const SE_SLOTS: (SoundSlotInfo & { id: SeId })[] = [
  { id: 'se_start', kind: 'se', name: '学習開始', mode: 'both', when: '「学習開始」「再開」を押したとき' },
  { id: 'se_pause', kind: 'se', name: '一時停止', mode: 'both', when: '「一時停止」を押したとき' },
  { id: 'se_record', kind: 'se', name: '学習の記録', mode: 'both', when: '学習を記録したとき' },
  { id: 'se_timer_finish', kind: 'se', name: 'タイマー終了', mode: 'both', when: '減算タイマーが0になったとき（最大30秒くり返す）' },
  { id: 'se_level_up', kind: 'se', name: 'レベルアップ', mode: 'gamified', when: 'レベルが上がったとき' },
  { id: 'se_quest', kind: 'se', name: 'クエスト達成', mode: 'gamified', when: '記録してデイリークエストを達成したとき' },
  { id: 'se_reward', kind: 'se', name: '報酬の受け取り', mode: 'gamified', when: 'クエストの報酬を受け取ったとき' },
  { id: 'se_chest', kind: 'se', name: '宝箱', mode: 'gamified', when: '集中ボーナス（25分）の宝箱が開いたとき' },
  { id: 'se_crystal', kind: 'se', name: 'ライフクリスタル', mode: 'gamified', when: 'ライフクリスタルをもらった・使ったとき' },
  { id: 'se_login', kind: 'se', name: 'ログインボーナス', mode: 'gamified', when: 'その日最初に開いたとき' },
  { id: 'se_attack', kind: 'se', name: 'ボスへの攻撃', mode: 'gamified', when: '記録して週のボスに攻撃したとき' },
  { id: 'se_boss_down', kind: 'se', name: 'ボス撃破', mode: 'gamified', when: '週のボスを倒したとき（戦闘の演出）' },
  { id: 'se_boss_beam', kind: 'se', name: 'ボスの反撃', mode: 'gamified', when: '倒しきれなかったボスがビームで反撃するとき' }
];

export const ALL_SLOTS: SoundSlotInfo[] = [...BGM_SLOTS, ...SE_SLOTS];
export const slotInfo = (id: string) => ALL_SLOTS.find((s) => s.id === id);

export const MAX_SOUND_BYTES = 5 * 1024 * 1024;
const CHUNK_BYTES = 700_000; // 文字列にすると約93万字（1件の上限 1MiB に収まる）

// ===== 差し替えの状態 =====
export interface SoundOverride {
  name: string; // 画面に出す名前
  fileName: string;
  mime: string;
  size: number;
  chunks: number;
  version: number; // 差し替えた時刻（ミリ秒）。版の区別に使う
  off?: boolean; // 効果音を鳴らさない
  url?: string; // 端末で使える URL（読み込みが終わると入る）
}

let overrides: Record<string, SoundOverride> = {};
const waiting = new Map<string, ((url: string | null) => void)[]>();
const listeners = new Set<() => void>();
const emit = () => {
  overrides = { ...overrides };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useSoundOverrides = () => useSyncExternalStore(subscribe, () => overrides);
export const getOverride = (slot: string): SoundOverride | undefined => overrides[slot];

// 画面に出す名前（差し替えて名前を付けていればその名前）
export const soundName = (slot: string) => {
  const o = overrides[slot];
  if (o?.name) return o.name;
  if (o && o.chunks > 0 && o.fileName) return o.fileName.replace(/\.[^.]+$/, '');
  return slotInfo(slot)?.name || slot;
};

// 研究データに残す「どの版か」。初期の音なら undefined
export const soundVariant = (slot: string) => {
  const o = overrides[slot];
  if (!o || (!o.off && o.chunks === 0)) return undefined;
  if (o.off) return '音なし';
  const d = new Date(o.version);
  return `${o.fileName}（${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} 差し替え）`.slice(0, 100);
};

// 差し替えた音の URL。まだ読み込み中なら終わるまで待つ。差し替えていなければ null
export const waitForSoundUrl = (slot: string): Promise<string | null> => {
  const o = overrides[slot];
  if (!o || o.off || o.chunks === 0) return Promise.resolve(null);
  if (o.url) return Promise.resolve(o.url);
  return new Promise((resolve) => {
    waiting.set(slot, [...(waiting.get(slot) ?? []), resolve]);
  });
};
const settle = (slot: string, url: string | null) => {
  waiting.get(slot)?.forEach((r) => r(url));
  waiting.delete(slot);
};

// ===== 端末にしまう（IndexedDB） =====
const IDB_NAME = 'sound_cache';
const STORE = 'files';
const openIdb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
const idb = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
  const database = await openIdb();
  return new Promise<T>((resolve, reject) => {
    const tx = database.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
};
const cacheKey = (slot: string, version: number) => `${slot}:${version}`;
const readCache = (slot: string, version: number) =>
  idb<Blob | undefined>('readonly', (s) => s.get(cacheKey(slot, version)) as IDBRequest<Blob | undefined>).catch(() => undefined);
const writeCache = (slot: string, version: number, blob: Blob) =>
  idb('readwrite', (s) => s.put(blob, cacheKey(slot, version))).catch((e) => console.warn('音を端末にしまえませんでした:', e));
// 使わなくなった版を消す
const pruneCache = async (keep: Set<string>) => {
  try {
    const keys = await idb<IDBValidKey[]>('readonly', (s) => s.getAllKeys());
    for (const k of keys) if (!keep.has(String(k))) await idb('readwrite', (s) => s.delete(k));
  } catch {
    // 無視
  }
};

// ===== 文字列との変換 =====
const toBase64 = (bytes: Uint8Array) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromBase64 = (s: string) => {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

// ===== 読み込み（起動時） =====
const isMeta = (v: Record<string, unknown>) =>
  typeof v.version === 'number' && typeof v.chunks === 'number' && typeof v.fileName === 'string';

// 読み込みは1つずつ順に（差し替えた直後に読み直すときも、前の読み込みのあとに最新を読む）
let loading: Promise<void> = Promise.resolve();
export const loadSounds = () => {
  loading = loading.then(async () => {
    try {
      const snap = await getDocs(collection(db, 'sounds'));
      const next: Record<string, SoundOverride> = {};
      snap.forEach((d) => {
        const v = d.data() as Record<string, unknown>;
        if (!slotInfo(d.id) || !isMeta(v)) return;
        const prev = overrides[d.id];
        next[d.id] = {
          name: typeof v.name === 'string' ? v.name : '',
          fileName: v.fileName as string,
          mime: typeof v.mime === 'string' ? v.mime : 'audio/mpeg',
          size: typeof v.size === 'number' ? v.size : 0,
          chunks: v.chunks as number,
          version: v.version as number,
          off: v.off === true,
          url: prev && prev.version === v.version ? prev.url : undefined
        };
      });
      // 前の版の URL は使わなくなったら手放す
      Object.entries(overrides).forEach(([slot, o]) => {
        if (o.url && next[slot]?.url !== o.url) URL.revokeObjectURL(o.url);
      });
      overrides = next;
      decoded.clear();
      emit();
      await pruneCache(new Set(Object.entries(next).filter(([, o]) => !o.off && o.chunks > 0).map(([s, o]) => cacheKey(s, o.version))));
      // 中身を用意する（BGM は押したときに待つので、先に効果音から）
      const order = Object.keys(next).sort((a, b) => (a.startsWith('se_') ? 0 : 1) - (b.startsWith('se_') ? 0 : 1));
      for (const slot of order) {
        const o = next[slot];
        if (o.off || o.chunks === 0 || o.url) {
          settle(slot, o.url ?? null);
          continue;
        }
        try {
          let blob = await readCache(slot, o.version);
          if (!blob && !OFFLINE) {
            const parts: BlobPart[] = [];
            for (let i = 0; i < o.chunks; i++) {
              const c = await getDoc(doc(db, 'sounds', slot, 'chunks', `${o.version}_${i}`));
              const data = c.data()?.data;
              if (typeof data !== 'string') throw new Error('音のデータが足りません');
              parts.push(fromBase64(data) as BlobPart);
            }
            blob = new Blob(parts, { type: o.mime });
            await writeCache(slot, o.version, blob);
          }
          if (!blob) throw new Error('この端末に音のデータがありません');
          if (overrides[slot]?.version !== o.version) continue;
          overrides[slot] = { ...overrides[slot], url: URL.createObjectURL(blob) };
          emit();
          settle(slot, overrides[slot].url ?? null);
        } catch (e) {
          // 読めなければ初期の音を使う
          console.warn(`差し替えた音（${slot}）を読み込めませんでした。初期の音を使います:`, e);
          delete overrides[slot];
          emit();
          settle(slot, null);
        }
      }
    } catch (e) {
      console.warn('差し替えた音の情報を読めませんでした（初期の音を使います）:', e);
    }
  });
  return loading;
};

// ===== 管理画面から差し替える =====
const history = (slot: string, action: 'replace' | 'reset' | 'off' | 'on' | 'rename' | 'delete', fileName = '', name = '') =>
  addDoc(collection(db, 'soundHistory'), { slot, action, fileName, name, at: serverTimestamp() }).catch((e) =>
    console.warn('音の変更履歴を残せませんでした:', e)
  );

export const uploadSound = async (slot: string, file: File, name: string) => {
  if (!slotInfo(slot)) throw new Error('差し替えられない音です');
  if (file.size > MAX_SOUND_BYTES) throw new Error(`ファイルが大きすぎます（${Math.round(MAX_SOUND_BYTES / 1024 / 1024)}MB まで）`);
  if (!file.type.startsWith('audio/')) throw new Error('音声ファイル（MP3・WAV・M4A など）を選んでください');
  const bytes = new Uint8Array(await file.arrayBuffer());
  // 再生できるか先に確かめる
  await new Promise<void>((resolve, reject) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    a.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    a.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('このファイルはブラウザで再生できません。MP3 などに変えてからお試しください'));
    };
    a.src = url;
  });
  const version = Date.now();
  const chunks = Math.ceil(bytes.length / CHUNK_BYTES);
  const old = await getDoc(doc(db, 'sounds', slot));
  if (!OFFLINE) {
    for (let i = 0; i < chunks; i++) {
      await setDoc(doc(db, 'sounds', slot, 'chunks', `${version}_${i}`), {
        data: toBase64(bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES))
      });
    }
  }
  await writeCache(slot, version, new Blob([bytes as BlobPart], { type: file.type }));
  const meta = {
    name: name.trim().slice(0, 40),
    fileName: file.name.slice(0, 80),
    mime: file.type.slice(0, 40),
    size: file.size,
    chunks,
    version,
    off: false,
    updatedAt: serverTimestamp()
  };
  await setDoc(doc(db, 'sounds', slot), meta);
  await removeChunks(slot, old.data());
  await history(slot, 'replace', meta.fileName, meta.name);
  await loadSounds();
};

const removeChunks = async (slot: string, old: Record<string, unknown> | undefined) => {
  if (OFFLINE || !old || typeof old.version !== 'number' || typeof old.chunks !== 'number') return;
  for (let i = 0; i < old.chunks; i++) {
    await deleteDoc(doc(db, 'sounds', slot, 'chunks', `${old.version}_${i}`)).catch(() => {});
  }
};

// 初期の音に戻す
export const resetSound = async (slot: string) => {
  const old = await getDoc(doc(db, 'sounds', slot));
  await deleteDoc(doc(db, 'sounds', slot));
  await removeChunks(slot, old.data());
  await history(slot, 'reset');
  await loadSounds();
};

// 効果音を鳴らさない／鳴らす
export const setSoundOff = async (slot: string, off: boolean) => {
  const old = (await getDoc(doc(db, 'sounds', slot))).data();
  if (!off && old && old.chunks === 0) {
    // 初期の音のまま止めていただけなら、情報ごと消して初期の音に戻す
    await deleteDoc(doc(db, 'sounds', slot));
  } else if (old && isMeta(old)) {
    await setDoc(doc(db, 'sounds', slot), { ...old, off, updatedAt: serverTimestamp() });
  } else if (off) {
    await setDoc(doc(db, 'sounds', slot), {
      name: '',
      fileName: '（初期の音）',
      mime: '',
      size: 0,
      chunks: 0,
      version: Date.now(),
      off: true,
      updatedAt: serverTimestamp()
    });
  }
  await history(slot, off ? 'off' : 'on');
  await loadSounds();
};

// 名前だけ変える（BGM の画面に出る名前）。初期の曲にも付けられる。空にすると初期の名前（差し替えた曲はファイル名）
export const renameSound = async (slot: string, name: string) => {
  const clean = name.trim().slice(0, 40);
  const old = (await getDoc(doc(db, 'sounds', slot))).data();
  if (old && isMeta(old)) {
    if (!clean && old.chunks === 0 && !old.off) await deleteDoc(doc(db, 'sounds', slot));
    else await setDoc(doc(db, 'sounds', slot), { ...old, name: clean, updatedAt: serverTimestamp() });
  } else if (clean) {
    await setDoc(doc(db, 'sounds', slot), {
      name: clean,
      fileName: '',
      mime: '',
      size: 0,
      chunks: 0,
      version: Date.now(),
      off: false,
      updatedAt: serverTimestamp()
    });
  }
  await history(slot, 'rename', old && typeof old.fileName === 'string' ? old.fileName : '', clean);
  await loadSounds();
};

// 完全に削除する（入れたファイルも消して、アプリの一覧から外す）。「差し替える」で曲を入れ直すか、「初期の曲に戻す」で戻せる
export const deleteSound = async (slot: string) => {
  const old = await getDoc(doc(db, 'sounds', slot));
  await setDoc(doc(db, 'sounds', slot), {
    name: '',
    fileName: '',
    mime: '',
    size: 0,
    chunks: 0,
    version: Date.now(),
    off: true,
    updatedAt: serverTimestamp()
  });
  await removeChunks(slot, old.data());
  const o = old.data();
  await history(slot, 'delete', o && typeof o.fileName === 'string' ? o.fileName : '', o && typeof o.name === 'string' ? o.name : '');
  await loadSounds();
};

export interface SoundHistoryRow {
  id: string;
  slot: string;
  action: string;
  fileName: string;
  name: string;
  at: Date | null;
}
export const loadSoundHistory = async (): Promise<SoundHistoryRow[]> => {
  const snap = await getDocs(query(collection(db, 'soundHistory'), orderBy('at', 'desc'), limit(50)));
  const rows: SoundHistoryRow[] = [];
  snap.forEach((d) => {
    const v = d.data() as Record<string, unknown>;
    const at = v.at as { toDate?: () => Date } | null;
    rows.push({
      id: d.id,
      slot: String(v.slot ?? ''),
      action: String(v.action ?? ''),
      fileName: String(v.fileName ?? ''),
      name: String(v.name ?? ''),
      at: at?.toDate ? at.toDate() : null
    });
  });
  return rows;
};

// ===== 効果音の設定（端末ごと） =====
export interface SeSettings {
  on: boolean;
  volume: number; // 0〜1
}
const SE_KEY = 'se_settings';
const loadSe = (): SeSettings => {
  try {
    const v = JSON.parse(localStorage.getItem(SE_KEY) || '{}');
    return {
      on: typeof v.on === 'boolean' ? v.on : true,
      volume: typeof v.volume === 'number' ? Math.min(1, Math.max(0, v.volume)) : 0.6
    };
  } catch {
    return { on: true, volume: 0.6 };
  }
};
let se = loadSe();
const seListeners = new Set<() => void>();
export const setSeSettings = (next: Partial<SeSettings>) => {
  se = { ...se, ...next };
  try {
    localStorage.setItem(SE_KEY, JSON.stringify(se));
  } catch {
    // 無視
  }
  seListeners.forEach((l) => l());
};
export const useSeSettings = () =>
  useSyncExternalStore(
    (l) => {
      seListeners.add(l);
      return () => {
        seListeners.delete(l);
      };
    },
    () => se
  );

// ===== 効果音の再生 =====
let ctx: AudioContext | null = null;
const getCtx = () => {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch {
    return null;
  }
  return ctx;
};
// 画面に最初に触れたときに音を出せるようにしておく（スマホは操作の直後でないと音を出せない）
if (typeof document !== 'undefined') {
  const unlock = () => {
    getCtx();
    document.removeEventListener('pointerdown', unlock);
    document.removeEventListener('keydown', unlock);
  };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
}

// 差し替えた効果音を音の波形にしたもの
const decoded = new Map<string, Promise<AudioBuffer | null>>();
export const soundBuffer = (slot: string, c: BaseAudioContext): Promise<AudioBuffer | null> => {
  const o = overrides[slot];
  if (!o || o.off || !o.url) return Promise.resolve(null);
  const key = `${slot}:${o.version}`;
  if (!decoded.has(key)) {
    decoded.set(
      key,
      fetch(o.url)
        .then((r) => r.arrayBuffer())
        .then((b) => c.decodeAudioData(b))
        .catch((e) => {
          console.warn('効果音を読み込めませんでした:', e);
          return null;
        })
    );
  }
  return decoded.get(key)!;
};

// 初期の効果音（その場で合成する短いメロディ）。[音の高さ(Hz), 始まり(秒), 長さ(秒), 波の形]
type Note = [number, number, number, OscillatorType?];
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, B5 = 987.77, C6 = 1046.5, E6 = 1318.5, G6 = 1568, B6 = 1975.5;
const DEFAULT_SE: Record<Exclude<SeId, 'se_timer_finish'>, Note[]> = {
  se_start: [[C5, 0, 0.09], [G5, 0.09, 0.14]],
  se_pause: [[G5, 0, 0.09], [C5, 0.09, 0.14]],
  se_record: [[C5, 0, 0.08], [E5, 0.08, 0.08], [G5, 0.16, 0.08], [C6, 0.24, 0.22]],
  se_level_up: [[C5, 0, 0.1], [E5, 0.1, 0.1], [G5, 0.2, 0.1], [C6, 0.3, 0.14], [G5, 0.46, 0.08], [C6, 0.54, 0.34]],
  se_quest: [[E5, 0, 0.08], [G5, 0.08, 0.08], [E6, 0.16, 0.24, 'triangle']],
  se_reward: [[B5, 0, 0.07], [E6, 0.07, 0.26]],
  se_chest: [[C5, 0, 0.07], [D5, 0.06, 0.07], [E5, 0.12, 0.07], [G5, 0.18, 0.07], [A5, 0.24, 0.07], [C6, 0.3, 0.1], [G6, 0.42, 0.3, 'triangle']],
  se_crystal: [[E6, 0, 0.12, 'triangle'], [B6, 0.1, 0.35, 'triangle']],
  se_login: [[G5, 0, 0.1], [C6, 0.1, 0.1], [E6, 0.2, 0.28, 'triangle']],
  // 斬る音（高い音から一気に下がる）
  se_attack: [[G6, 0, 0.03, 'sawtooth'], [E6, 0.03, 0.03, 'sawtooth'], [B5, 0.06, 0.04, 'sawtooth'], [E5, 0.1, 0.05, 'square'], [C5, 0.15, 0.09, 'square']],
  // 倒れる音 → ファンファーレ
  se_boss_down: [[E5, 0, 0.07], [C5, 0.07, 0.07], [G5 / 2, 0.14, 0.16], [C6, 0.42, 0.09], [E6, 0.51, 0.09], [G6, 0.6, 0.4, 'triangle']],
  // ビーム（低い音がうなって伸びる）
  se_boss_beam: [[C5 / 2, 0, 0.08, 'sawtooth'], [E5 / 2, 0.06, 0.08, 'sawtooth'], [G5 / 2, 0.12, 0.08, 'sawtooth'], [C5, 0.18, 0.5, 'sawtooth'], [G5 / 2, 0.66, 0.3, 'square']]
};

const playNotes = (c: AudioContext, notes: Note[], volume: number) => {
  const out = c.createGain();
  out.gain.value = volume * 0.25;
  out.connect(c.destination);
  const t0 = c.currentTime + 0.02;
  let end = 0;
  for (const [freq, at, len, type = 'square'] of notes) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(1, t0 + at + 0.01);
    g.gain.setValueAtTime(1, t0 + at + len * 0.6);
    g.gain.linearRampToValueAtTime(0, t0 + at + len);
    osc.connect(g).connect(out);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.02);
    end = Math.max(end, at + len);
  }
  setTimeout(() => out.disconnect(), (end + 0.3) * 1000);
};

// 効果音を鳴らす。force は管理画面の試聴用（端末の設定に関係なく鳴らす）
export const playSe = async (id: SeId, opts: { force?: boolean; delayMs?: number } = {}) => {
  if (!opts.force && !se.on) return;
  const o = overrides[id];
  if (o?.off && !opts.force) return;
  if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
  const c = getCtx();
  // まだ音を出せる状態でなければ鳴らさない（あとでまとめて鳴るのを防ぐ）
  if (!c || c.state !== 'running') return;
  const volume = opts.force ? 0.8 : se.volume;
  const buffer = await soundBuffer(id, c);
  if (buffer) {
    const src = c.createBufferSource();
    const g = c.createGain();
    g.gain.value = volume;
    src.buffer = buffer;
    src.connect(g).connect(c.destination);
    // 長いファイルでも効果音は最初の 5 秒まで
    src.start(0, 0, Math.min(buffer.duration, 5));
    return;
  }
  if (id === 'se_timer_finish') return; // タイマー終了の初期の音は timerAlarm.ts が鳴らす
  playNotes(c, DEFAULT_SE[id], volume);
};
