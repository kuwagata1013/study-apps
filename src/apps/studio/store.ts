// ゲーム工房の作りかけを端末（IndexedDB）にしまう・書き出す・読み込む
import { DEFAULT_CHARACTERS } from '../gamified/cards/characters';
import { cleanGame, GAME, type GameData } from '../gamified/cards/gameData';

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const q = indexedDB.open('game_studio', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('project');
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  });
const run = async <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('project', mode);
      const q = fn(tx.objectStore('project'));
      tx.oncomplete = () => resolve(q.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? q.error);
    });
  } finally {
    db.close();
  }
};

// 初期のキャラの絵は中身を入れない（場所だけなので、別のビルドでは使えないため）
export const pack = (g: GameData): GameData => ({
  ...g,
  characters: g.characters.map((c) => (DEFAULT_CHARACTERS.some((d) => d.id === c.id && d.src === c.src) ? { ...c, src: '' } : c))
});
export const loadProject = async (): Promise<GameData> => {
  const raw = await run<unknown>('readonly', (s) => s.get('main'));
  return raw ? cleanGame(raw) : GAME;
};
export const saveProject = (g: GameData) => run('readwrite', (s) => s.put(pack(g), 'main'));

export const download = (name: string, blob: Blob) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
export const exportProject = (g: GameData) => download('customGame.json', new Blob([JSON.stringify(pack(g), null, 1)], { type: 'application/json' }));
export const readProject = async (file: File): Promise<GameData> => {
  const raw = JSON.parse(await file.text()) as { v?: unknown; cards?: unknown; characters?: unknown } | null;
  if (!raw || raw.v !== 1 || (!Array.isArray(raw.cards) && !Array.isArray(raw.characters))) throw new Error('ゲーム工房のファイルではありません');
  return cleanGame(raw);
};
let n = 0;
export const newId = (p: string) => `${p}_${Date.now().toString(36)}${(n++).toString(36)}`;
