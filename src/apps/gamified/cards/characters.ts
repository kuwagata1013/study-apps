// キャラの絵（ポーズを横に並べた1枚の絵）と、動き（ポーズ・位置・傾きを順に並べたもの）のデータ
// ゲームもゲーム工房も同じデータ・同じ ActorView で動かすので、工房で見たとおりにゲームで動く
import { BOSS_STILL, HERO_BODY_X, HERO_POSES, POSE } from '../battleSprites';

export const POSES = [
  { id: 'ready', name: '構え（ふだん）' },
  { id: 'windup', name: 'ため' },
  { id: 'lunge', name: '踏みこみ' },
  { id: 'slash', name: '攻撃が当たる' },
  { id: 'guard', name: '守り' },
  { id: 'hurt', name: 'やられ' }
] as const;
export type PoseName = (typeof POSES)[number]['id'];

export const MOTIONS = [
  { id: 'attack', name: '攻撃' },
  { id: 'heavy', name: '強い攻撃' },
  { id: 'beam', name: 'ビーム' },
  { id: 'charge', name: '力をためる' },
  { id: 'guard', name: '守る' },
  { id: 'hurt', name: '攻撃を受ける' },
  { id: 'down', name: '倒れる' },
  { id: 'cheer', name: '勝って喜ぶ' }
] as const;
export type MotionName = (typeof MOTIONS)[number]['id'];

export const FX = [
  { id: 'none', name: 'なし' },
  { id: 'slash', name: '斬撃' },
  { id: 'burst', name: 'はじける光' },
  { id: 'charge', name: '光を集める' },
  { id: 'beam', name: 'ビーム' }
] as const;
export type FxName = (typeof FX)[number]['id'];

export interface Step {
  pose: PoseName;
  ms: number;
  x: number; // 相手のほうへ何%進むか（場面の幅に対して。マイナスは後ろ）
  y: number; // 上に何ドットぶん上がるか
  rot: number; // 傾き（度。プラスで前のめり）
  sx: number;
  sy: number;
  o: number; // 濃さ 0〜1
  fx: FxName;
  hit: boolean; // この瞬間に当たる（ダメージ・相手ののけぞり）
  ghost: boolean; // 残像
  flash: boolean; // 白く光る
  shake: boolean; // ぶるぶる震える
}
export const step = (p: Partial<Step>): Step => ({ pose: 'ready', ms: 200, x: 0, y: 0, rot: 0, sx: 1, sy: 1, o: 1, fx: 'none', hit: false, ghost: false, flash: false, shake: false, ...p });

export interface Character {
  id: string;
  name: string;
  src: string;
  fw: number; // 1コマの大きさ（ドット）
  fh: number;
  frames: number;
  bodyX: number; // コマの左端から体のまん中まで（ドット）
  facing: 'right' | 'left'; // 絵の向き
  dot: number; // 1ドットを何 px で映すか
  mouthX: number; // ビームや光の出るところ（コマに対する割合）
  mouthY: number;
  poses: Partial<Record<PoseName, number>>; // 決めていないポーズは「構え」を使う
  motions: Partial<Record<MotionName, Step[]>>; // 決めていない動きは下の型を使う
}

// 動きの型（工房で選んで使い回せる）
export const MOTION_PRESETS: { id: string; name: string; for: MotionName; steps: Step[] }[] = [
  {
    id: 'dashSlash', name: '踏みこみ斬り', for: 'attack',
    steps: [step({ pose: 'windup', ms: 130, x: -3, rot: -5, sy: 0.95 }), step({ pose: 'lunge', ms: 130, x: 26, rot: 3, ghost: true }), step({ pose: 'slash', ms: 240, x: 28, fx: 'slash', hit: true }), step({ ms: 220 })]
  },
  {
    id: 'jumpSlash', name: 'ジャンプ斬り', for: 'heavy',
    steps: [
      step({ pose: 'windup', ms: 240, x: -5, rot: -8, sx: 1.05, sy: 0.88 }), step({ pose: 'lunge', ms: 200, x: 16, y: 34, rot: -10, ghost: true }), step({ pose: 'slash', ms: 90, x: 30, rot: 8, ghost: true, fx: 'slash', hit: true }),
      step({ pose: 'slash', ms: 260, x: 30, sx: 1.06, sy: 0.92, fx: 'burst' }), step({ ms: 240 })
    ]
  },
  { id: 'tackle', name: '体当たり', for: 'attack', steps: [step({ pose: 'windup', ms: 200, x: -5, sx: 1.08, sy: 0.92 }), step({ pose: 'lunge', ms: 130, x: 30, rot: 4, sx: 1.08, ghost: true, fx: 'burst', hit: true }), step({ pose: 'slash', ms: 110, x: 24 }), step({ ms: 260 })] },
  {
    id: 'bodySlam', name: 'のしかかり', for: 'heavy',
    steps: [step({ pose: 'windup', ms: 260, x: -4, sx: 1.12, sy: 0.82 }), step({ pose: 'lunge', ms: 240, x: 22, y: 40, rot: -10, ghost: true }), step({ pose: 'slash', ms: 110, x: 32, sx: 1.15, sy: 0.85, fx: 'burst', hit: true }), step({ pose: 'slash', ms: 140, x: 28 }), step({ ms: 280 })]
  },
  { id: 'beamShot', name: 'ためてビーム', for: 'beam', steps: [step({ pose: 'windup', ms: 480, x: -2, fx: 'charge', shake: true }), step({ pose: 'slash', ms: 620, x: -5, fx: 'beam', hit: true }), step({ ms: 180 })] },
  { id: 'gather', name: '光を集める', for: 'charge', steps: [step({ pose: 'windup', ms: 700, fx: 'charge', shake: true }), step({ ms: 120 })] },
  { id: 'block', name: '身がまえる', for: 'guard', steps: [step({ pose: 'guard', ms: 120, x: -3 }), step({ pose: 'guard', ms: 220, x: -1 }), step({ ms: 140 })] },
  { id: 'knockback', name: 'のけぞる', for: 'hurt', steps: [step({ pose: 'hurt', ms: 80, x: -5, rot: -6, flash: true }), step({ pose: 'hurt', ms: 180, x: -3, rot: -3 }), step({ ms: 160 })] },
  { id: 'fall', name: '後ろに倒れる', for: 'down', steps: [step({ pose: 'hurt', ms: 120, x: -4, rot: -8, flash: true }), step({ pose: 'hurt', ms: 420, x: -9, rot: -78, y: 4 }), step({ pose: 'hurt', ms: 500, x: -9, rot: -78, y: 4, o: 0.35 })] },
  { id: 'vanish', name: '光ってつぶれる', for: 'down', steps: [step({ pose: 'hurt', ms: 90, flash: true, x: -3 }), step({ pose: 'hurt', ms: 260, shake: true, fx: 'burst' }), step({ pose: 'hurt', ms: 600, sx: 1.15, sy: 0.1, o: 0, flash: true })] },
  { id: 'hop', name: 'ぴょんぴょん', for: 'cheer', steps: [step({ ms: 160, y: 16 }), step({ ms: 140, sy: 0.92 }), step({ ms: 160, y: 16 }), step({ ms: 160 })] }
];
const preset = (id: string) => MOTION_PRESETS.find((p) => p.id === id)!.steps;
export const DEFAULT_MOTIONS: Record<MotionName, Step[]> = {
  attack: preset('dashSlash'), heavy: preset('jumpSlash'), beam: preset('beamShot'), charge: preset('gather'), guard: preset('block'), hurt: preset('knockback'), down: preset('fall'), cheer: preset('hop')
};
export const motionOf = (c: Character, name: MotionName): Step[] => (c.motions[name]?.length ? c.motions[name]! : DEFAULT_MOTIONS[name]);

export const HERO: Character = {
  id: 'hero', name: '冒険者', src: HERO_POSES.src, fw: HERO_POSES.fw, fh: HERO_POSES.fh, frames: HERO_POSES.frames, bodyX: HERO_BODY_X, facing: 'right', dot: 1.6, mouthX: 0.45, mouthY: 0.55,
  poses: { ready: POSE.ready, windup: POSE.windup, lunge: POSE.lunge, slash: POSE.slash, guard: POSE.guard, hurt: POSE.guard },
  motions: {}
};
export const SNAIL: Character = {
  id: 'snail', name: 'カタツムリ', src: BOSS_STILL.src, fw: BOSS_STILL.w, fh: BOSS_STILL.h, frames: 1, bodyX: 50, facing: 'left', dot: 2.1, mouthX: 0.03, mouthY: 0.84,
  poses: { ready: 0 },
  motions: { attack: preset('tackle'), heavy: preset('bodySlam'), down: preset('vanish') }
};
export const DEFAULT_CHARACTERS: Character[] = [HERO, SNAIL];
