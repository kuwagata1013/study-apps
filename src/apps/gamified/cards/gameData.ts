// カードバトルのデータ一式（カード・敵・キャラ・動き）
// 工房の「書き出し」で作ったファイルを customGame.json に置きかえてビルドすると、全員のゲームに反映される（空の {} なら初期のもの）
import { DEFAULT_RULES } from './content';
import type { Act, CardDef, Effect, EnemyDef, Move, Rules } from './engine';
import { DEFAULT_CHARACTERS, FX, MOTIONS, POSES, step, type Character, type MotionName, type PoseName, type Step } from './characters';
import custom from './customGame.json';

export interface GameData extends Rules {
  v: 1;
  hero: string; // 主人公のキャラ
  characters: Character[];
}

export const BUILTIN: GameData = { v: 1, hero: 'hero', characters: DEFAULT_CHARACTERS, ...DEFAULT_RULES };

// ===== 読み込んだファイルの点検（こわれた値・知らない値を直す。直せないものは捨てる） =====
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
const int = (v: unknown, min: number, max: number, d: number) => Math.round(num(v, min, max, d));
const str = (v: unknown, max: number, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
const oneOf = <T extends string>(v: unknown, xs: readonly T[], d: T): T => (xs.includes(v as T) ? (v as T) : d);
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
const uniq = <T extends { id: string }>(xs: T[]) => xs.filter((x, i) => x.id && xs.findIndex((y) => y.id === x.id) === i);
const KINDS = ['block', 'draw', 'energy', 'focus', 'next', 'heal', 'hurt', 'weak', 'stagger', 'sleepy', 'grow', 'habitBlock', 'habitDraw'] as const;

const effect = (e: Record<string, unknown>): Effect | null =>
  KINDS.includes(e.kind as Effect['kind']) ? { on: oneOf(e.on, ['use', 'hit', 'win', 'lose'] as const, 'use'), kind: e.kind as Effect['kind'], n: int(e.n, 1, 99, 1) } : null;
export const cleanCard = (c: Record<string, unknown>): CardDef => {
  const type = oneOf(c.type, ['attack', 'skill', 'power'] as const, 'skill');
  const min = int(c.min, 0, 99, 0);
  return {
    id: str(c.id, 40), name: str(c.name, 12, '名なし'), type, cost: int(c.cost, 0, 9, 1), min, max: Math.max(min, int(c.max, 0, 99, min)), hits: type === 'attack' ? int(c.hits, 1, 9, 1) : 0,
    ...(c.fromBlock === true ? { fromBlock: true } : {}), ...(c.exhaust === true ? { exhaust: true } : {}),
    effects: list(c.effects).map(effect).filter((e): e is Effect => !!e).slice(0, 5), starter: int(c.starter, 0, 10, 0), rarity: oneOf(c.rarity, ['common', 'rare', 'none'] as const, 'common'), icon: str(c.icon, 40, 'Sword')
  };
};
const act = (a: Record<string, unknown>): Act | null => {
  if (a.kind === 'attack') {
    const min = int(a.min, 0, 99, 1);
    return { kind: 'attack', min, max: Math.max(min, int(a.max, 0, 99, min)), style: oneOf(a.style, ['ram', 'beam'] as const, 'ram') };
  }
  if (a.kind === 'charge') return { kind: 'charge' };
  if (a.kind === 'block' || a.kind === 'power' || a.kind === 'sleepy') return { kind: a.kind, n: int(a.n, 1, 99, 1) };
  return null;
};
const move = (m: Record<string, unknown>): Move => ({ name: str(m.name, 16, 'こうげき'), acts: list(m.acts).map(act).filter((a): a is Act => !!a).slice(0, 3) });
export const cleanEnemy = (e: Record<string, unknown>): EnemyDef => ({
  id: str(e.id, 40), name: str(e.name, 16, '名なし'), note: str(e.note, 60), tier: int(e.tier, 1, 3, 1) as 1 | 2 | 3, hp: int(e.hp, 1, 999, 40), stagger: int(e.stagger, 1, 999, 20),
  character: str(e.character, 40, 'snail'), hue: int(e.hue, 0, 360, 0), scale: num(e.scale, 0.3, 2, 1), moves: list(e.moves).map(move).slice(0, 8), rage: list(e.rage).map(move).slice(0, 8)
});
const cleanStep = (s: Record<string, unknown>): Step =>
  step({
    pose: oneOf(s.pose, POSES.map((p) => p.id), 'ready'), ms: int(s.ms, 20, 3000, 200), x: num(s.x, -60, 80, 0), y: num(s.y, -60, 120, 0), rot: num(s.rot, -360, 360, 0), sx: num(s.sx, 0.05, 3, 1), sy: num(s.sy, 0.05, 3, 1), o: num(s.o, 0, 1, 1),
    fx: oneOf(s.fx, FX.map((f) => f.id), 'none'), hit: s.hit === true, ghost: s.ghost === true, flash: s.flash === true, shake: s.shake === true
  });
export const cleanCharacter = (c: Record<string, unknown>): Character | null => {
  const base = DEFAULT_CHARACTERS.find((d) => d.id === c.id);
  // 初期のキャラの絵は中身を持ち歩かない（ビルドごとに場所が変わるため）。作った絵は中身（data:）だけを受けつける
  const own = typeof c.src === 'string' && /^data:image\/(png|webp|gif|jpeg);base64,/.test(c.src);
  if (!own && !base) return null;
  const frames = own ? int(c.frames, 1, 40, 1) : base!.frames;
  const poses: Partial<Record<PoseName, number>> = {};
  const motions: Partial<Record<MotionName, Step[]>> = {};
  const cp = (c.poses ?? {}) as Record<string, unknown>;
  const cm = (c.motions ?? {}) as Record<string, unknown>;
  for (const p of POSES) if (typeof cp[p.id] === 'number') poses[p.id] = int(cp[p.id], 0, frames - 1, 0);
  for (const m of MOTIONS) {
    const steps = list(cm[m.id]).map(cleanStep).slice(0, 20);
    if (steps.length) motions[m.id] = steps;
  }
  const fw = own ? int(c.fw, 1, 1000, 1) : base!.fw;
  return {
    id: str(c.id, 40), name: str(c.name, 20, '名なし'), src: own ? (c.src as string) : base!.src, fw, fh: own ? int(c.fh, 1, 1000, 1) : base!.fh, frames, bodyX: num(c.bodyX, 0, fw, fw / 2),
    facing: oneOf(c.facing, ['right', 'left'] as const, 'right'), dot: num(c.dot, 0.2, 8, 1.6), mouthX: num(c.mouthX, 0, 1, 0.5), mouthY: num(c.mouthY, 0, 1, 0.5), poses, motions
  };
};

export const cleanGame = (raw: unknown): GameData => {
  const g = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cards = uniq(list(g.cards).map(cleanCard)).filter((c) => c.id !== 'sleepy');
  const enemies = uniq(list(g.enemies).map(cleanEnemy)).filter((e) => e.moves.some((m) => m.acts.length));
  const mine = uniq(list(g.characters).map(cleanCharacter).filter((c): c is Character => !!c));
  const characters = [...mine, ...DEFAULT_CHARACTERS.filter((d) => !mine.some((c) => c.id === d.id))];
  return {
    v: 1,
    cards: cards.some((c) => c.starter > 0) ? cards : BUILTIN.cards,
    enemies: enemies.length ? enemies : BUILTIN.enemies,
    characters,
    hero: characters.some((c) => c.id === g.hero) ? (g.hero as string) : 'hero'
  };
};
export const characterOf = (g: GameData, id: string): Character => g.characters.find((c) => c.id === id) ?? g.characters.find((c) => c.id === 'snail') ?? DEFAULT_CHARACTERS[1];

// ゲーム本編で使うデータ
export const GAME: GameData = cleanGame(custom);
