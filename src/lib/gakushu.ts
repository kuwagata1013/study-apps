// 学校の学習記録アプリへ、その日の記録を送る（ワンボタン自動記入）
// - 学習記録アプリを新しいタブで開き、そこで動く Tampermonkey スクリプトと postMessage でやり取りする
// - 学習記録アプリの Firebase には一切さわらない（記入と保存は、向こうのアプリ本来の画面と処理で行われる）
// - メッセージの形（gakushu-ready / gakushu-import / gakushu-result）は受信スクリプトとの約束なので変えないこと
import { studyDayKey } from './studyDay';

export const GAKUSHU_URL = 'https://gakushu-kiroku-52f15.web.app/student.html';
export const GAKUSHU_ORIGIN = new URL(GAKUSHU_URL).origin;

// 動作確認用：模擬の受信ページ（この端末の localhost だけ）に送り先を差し替えられる
const TEST_URL_KEY = 'gakushu_test_url';
export const gakushuUrl = () => {
  try {
    const t = localStorage.getItem(TEST_URL_KEY);
    if (t) {
      const u = new URL(t);
      if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') return u.href;
    }
  } catch {
    // 無視
  }
  return GAKUSHU_URL;
};

// 待つ時間（本番は5分。模擬ページで試すときだけ、localStorage の gakushu_test_timeout（ミリ秒）で短くできる）
export const gakushuTimeout = () => {
  const def = 5 * 60 * 1000;
  if (gakushuUrl() === GAKUSHU_URL) return def;
  const v = Number(localStorage.getItem('gakushu_test_timeout'));
  return Number.isFinite(v) && v >= 1000 ? v : def;
};

// ===== 送るデータ =====
export const GAKUSHU_KEYS = ['japanese', 'math', 'english', 'social', 'science', 'other'] as const;
export type GakushuKey = (typeof GAKUSHU_KEYS)[number];
export const GAKUSHU_KEY_LABEL: Record<GakushuKey, string> = {
  japanese: '国語',
  math: '数学',
  english: '英語',
  social: '社会',
  science: '理科',
  other: 'その他'
};

export interface GakushuEntry {
  date: string; // YYYY-MM-DD（端末のローカル日付）
  wake?: string;
  studyStart?: string;
  sleep?: string;
  subjects?: Partial<Record<GakushuKey, number>>;
  reflection?: string;
}

export interface GakushuResult {
  date: string;
  ok: boolean;
  message: string;
}

// ===== 送信（指定どおりのコード。origin と source の確認は削らないこと） =====
// ボタンのクリック処理の中で、await より前に呼ぶこと（そうしないとポップアップがブロックされる）
export function sendToGakushu(
  entries: GakushuEntry[],
  { url = GAKUSHU_URL, timeoutMs = 5 * 60 * 1000 }: { url?: string; timeoutMs?: number } = {}
): Promise<GakushuResult[]> {
  const targetOrigin = new URL(url).origin;
  const requestId = Math.random().toString(36).slice(2);

  return new Promise((resolve, reject) => {
    let win: Window | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = false;

    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== targetOrigin || event.source !== win) return;
      const data = event.data || {};
      if (data.type === 'gakushu-ready' && !sent) {
        sent = true;
        win!.postMessage({ type: 'gakushu-import', requestId, entries }, targetOrigin);
      } else if (data.type === 'gakushu-result' && data.requestId === requestId) {
        cleanup();
        if (data.error) reject(new GakushuError('remote', String(data.error)));
        else resolve(Array.isArray(data.results) ? data.results : []);
      }
    }

    window.addEventListener('message', onMessage);
    win = window.open(url, 'gakushu-kiroku');
    if (!win) {
      cleanup();
      reject(new GakushuError('popup', 'ポップアップがブロックされました。ブラウザでこのサイトのポップアップを許可してください'));
      return;
    }
    timer = setTimeout(() => {
      cleanup();
      reject(
        sent
          ? new GakushuError('noResult', '学習記録アプリから結果が返ってきませんでした')
          : new GakushuError('notReady', '学習記録アプリの準備ができませんでした（ログイン、または Tampermonkey のスクリプトが有効か確認してください）')
      );
    }, timeoutMs);
  });
}

// どんな失敗か（画面で対処方法を出し分ける）
export type GakushuErrorKind = 'popup' | 'notReady' | 'noResult' | 'remote';
export class GakushuError extends Error {
  kind: GakushuErrorKind;
  constructor(kind: GakushuErrorKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

// ===== 教科の対応表（設定で変えられる。端末に覚えておく） =====
const MAP_KEY = 'gakushu_subject_map';
export const DEFAULT_SUBJECT_MAP: Record<string, GakushuKey> = {
  国語: 'japanese',
  数学: 'math',
  英語: 'english',
  社会: 'social',
  理科: 'science',
  その他: 'other'
};
export const loadSubjectMap = (): Record<string, GakushuKey> => {
  try {
    const v = JSON.parse(localStorage.getItem(MAP_KEY) ?? '{}') as Record<string, string>;
    const out: Record<string, GakushuKey> = { ...DEFAULT_SUBJECT_MAP };
    for (const [k, key] of Object.entries(v)) if ((GAKUSHU_KEYS as readonly string[]).includes(key)) out[k] = key as GakushuKey;
    return out;
  } catch {
    return { ...DEFAULT_SUBJECT_MAP };
  }
};
export const saveSubjectMap = (m: Record<string, GakushuKey>) => {
  try {
    localStorage.setItem(MAP_KEY, JSON.stringify(m));
  } catch {
    // 無視
  }
};
// 対応表にない教科は「その他」に合算する
export const mapSubject = (map: Record<string, GakushuKey>, subject: string): GakushuKey => map[subject] ?? 'other';

// ===== 記録から1日分を作る =====
export interface LogLike {
  id: string;
  subject: string;
  durationSeconds?: number;
  durationMinutes?: number;
  createdAt: string;
  dateKey?: string;
}

// 記録の日付。このアプリの「学習日」に合わせる：午前4時で日付が変わる扱いなので、
// 日付をまたぐ学習（例：23:30〜0:30）も、0時〜4時に記録したものも、前の日（学習を始めた夜の日）にまとめる。
// 記録の ID は保存した時刻（ミリ秒）。古い記録で時刻がわからないときは作成日時、それもだめなら dateKey を使う
export const logDate = (l: LogLike) => {
  const t = Number(l.id);
  if (Number.isFinite(t) && t > 1e12) return studyDayKey(t);
  const parsed = new Date(String(l.createdAt).replace(/\//g, '-'));
  return Number.isNaN(parsed.getTime()) ? (l.dateKey ?? '') : studyDayKey(parsed);
};

const logSeconds = (l: LogLike) =>
  typeof l.durationSeconds === 'number' && Number.isFinite(l.durationSeconds)
    ? l.durationSeconds
    : typeof l.durationMinutes === 'number' && Number.isFinite(l.durationMinutes)
      ? l.durationMinutes * 60
      : 0;

// その日の教科別の分数（同じ教科はまとめてから分に直して四捨五入）。0分の教科は入れない（向こうでは空欄になる）
export const buildSubjects = (logs: LogLike[], date: string, map: Record<string, GakushuKey>) => {
  const sec: Partial<Record<GakushuKey, number>> = {};
  for (const l of logs) {
    if (logDate(l) !== date) continue;
    const k = mapSubject(map, l.subject);
    sec[k] = (sec[k] ?? 0) + logSeconds(l);
  }
  const out: Partial<Record<GakushuKey, number>> = {};
  for (const k of GAKUSHU_KEYS) {
    const m = Math.round((sec[k] ?? 0) / 60);
    if (m > 0) out[k] = m;
  }
  return out;
};

export const totalMinutes = (s: Partial<Record<GakushuKey, number>>) => Object.values(s).reduce((a, b) => a + (b ?? 0), 0);

// ===== 日付 =====
const pad = (n: number) => String(n).padStart(2, '0');
// 端末のローカル日付（toISOString は世界標準時になって日付がずれるので使わない）
export const localDateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (key: string, n: number) => {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + n));
};
export const todayKey = () => localDateKey(new Date());
export const TODAY_OPEN_HOUR = 17; // 当日分は17時から入力できる（学校のルール）
export const todayOpen = (now = new Date()) => now.getHours() >= TODAY_OPEN_HOUR;

// 送れない理由（送れるなら null）。受信側でも同じ確認があるが、先にはじいて理由を見せる
export const entryProblem = (e: GakushuEntry, now = new Date()): string | null => {
  const today = localDateKey(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) return '日付の形がおかしい';
  if (e.date > today) return '未来の日付は送れません';
  if (e.date === today && now.getHours() < TODAY_OPEN_HOUR) return `今日の分は${TODAY_OPEN_HOUR}時から送れます`;
  for (const t of [e.wake, e.studyStart, e.sleep]) if (t !== undefined && t !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) return '時刻の形がおかしい';
  const s = e.subjects ?? {};
  for (const [k, v] of Object.entries(s)) {
    if (!(GAKUSHU_KEYS as readonly string[]).includes(k)) return `使えない教科（${k}）があります`;
    if (!Number.isInteger(v) || (v as number) < 0) return '分数が正しくありません';
    if ((v as number) > 999) return `${GAKUSHU_KEY_LABEL[k as GakushuKey]}が999分を超えています`;
  }
  if (totalMinutes(s) > 1440) return '1日の合計が1440分（24時間）を超えています';
  if (e.subjects && totalMinutes(s) === 0) return 'この日の学習記録がありません';
  return null;
};

// ===== 送信履歴（日付ごとに、最後に送った日時と内容）。記録はモードごとに別なので、履歴もモードごとに分ける =====
export type GakushuScope = 'simple' | 'gamified';
const historyKey = (scope: GakushuScope) => `gakushu_history_${scope}`;
export interface SentRecord {
  sentAt: number;
  entry: GakushuEntry;
}
export const loadHistory = (scope: GakushuScope): Record<string, SentRecord> => {
  try {
    const v = JSON.parse(localStorage.getItem(historyKey(scope)) ?? '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
};
export const recordSent = (scope: GakushuScope, entries: GakushuEntry[], results: GakushuResult[]) => {
  const h = loadHistory(scope);
  const now = Date.now();
  for (const r of results) {
    if (!r.ok) continue;
    const e = entries.find((x) => x.date === r.date);
    if (e) h[r.date] = { sentAt: now, entry: e };
  }
  try {
    localStorage.setItem(historyKey(scope), JSON.stringify(h));
  } catch {
    // 無視
  }
  return h;
};

const sameSubjects = (a: Partial<Record<GakushuKey, number>> = {}, b: Partial<Record<GakushuKey, number>> = {}) =>
  GAKUSHU_KEYS.every((k) => (a[k] ?? 0) === (b[k] ?? 0));

// 未送信 / 送信済み / 送信後に記録を変更した
export type SentStatus = 'none' | 'sent' | 'changed';
export const sentStatus = (h: Record<string, SentRecord>, date: string, subjects: Partial<Record<GakushuKey, number>>): SentStatus => {
  const r = h[date];
  if (!r) return 'none';
  return sameSubjects(r.entry.subjects, subjects) ? 'sent' : 'changed';
};
