// カードバトルの初期のカードと敵。ゲーム工房で作り直したものは customGame.json に入れると、こちらの代わりに使われる
import type { CardDef, EnemyDef, Effect, Rules } from './engine';

const atk = (id: string, name: string, cost: number, min: number, max: number, icon: string, effects: Effect[] = [], more: Partial<CardDef> = {}): CardDef => ({
  id, name, type: 'attack', cost, min, max, hits: 1, effects, starter: 0, rarity: 'common', icon, ...more
});
const skill = (id: string, name: string, cost: number, icon: string, effects: Effect[], more: Partial<CardDef> = {}): CardDef => ({
  id, name, type: 'skill', cost, min: 0, max: 0, hits: 0, effects, starter: 0, rarity: 'common', icon, ...more
});

export const CARDS: CardDef[] = [
  // 最初のデッキ
  atk('stab', 'ひと突き', 1, 4, 7, 'Sword', [], { starter: 4, rarity: 'none' }),
  skill('guard', '身を守る', 1, 'Shield', [{ on: 'use', kind: 'block', n: 6 }], { starter: 4, rarity: 'none' }),
  atk('heavy', '大ぶり', 2, 9, 14, 'Axe', [], { starter: 1, rarity: 'none' }),
  skill('breath', '深呼吸', 0, 'Wind', [{ on: 'use', kind: 'next', n: 3 }, { on: 'use', kind: 'draw', n: 1 }], { starter: 1, rarity: 'none' }),
  // 攻撃
  atk('quick', '小テスト', 0, 3, 5, 'Zap'),
  atk('double', '二段斬り', 1, 3, 6, 'Swords', [], { hits: 2 }),
  atk('gamble', 'ヤマ勘', 1, 1, 16, 'Dices'),
  atk('steady', '基礎固め', 1, 7, 7, 'Hammer'),
  atk('parry', '見切り', 1, 5, 9, 'Eye', [{ on: 'win', kind: 'block', n: 5 }]),
  atk('weakpoint', '苦手つぶし', 1, 5, 8, 'Target', [{ on: 'hit', kind: 'weak', n: 2 }]),
  atk('trip', '足ばらい', 1, 4, 7, 'Footprints', [{ on: 'hit', kind: 'stagger', n: 7 }]),
  atk('review', 'くり返し復習', 1, 4, 6, 'Repeat', [{ on: 'use', kind: 'grow', n: 3 }]),
  atk('counter', '論破', 2, 9, 12, 'MessageSquareQuote', [{ on: 'win', kind: 'energy', n: 2 }]),
  atk('cram', '一夜漬け', 0, 9, 13, 'MoonStar', [{ on: 'use', kind: 'sleepy', n: 1 }], { rarity: 'rare' }),
  atk('shieldbash', '守りの一撃', 1, 0, 0, 'ShieldAlert', [], { fromBlock: true, rarity: 'rare' }),
  atk('final', '渾身の一撃', 3, 17, 25, 'Flame', [], { rarity: 'rare' }),
  atk('flurry', '問題集100本', 2, 4, 6, 'Library', [], { hits: 4, rarity: 'rare' }),
  // わざ
  skill('prep', '予習', 1, 'BookOpen', [{ on: 'use', kind: 'draw', n: 3 }]),
  skill('wall', '鉄壁ノート', 2, 'NotebookPen', [{ on: 'use', kind: 'block', n: 15 }]),
  skill('flash', '暗記カード', 1, 'Layers', [{ on: 'use', kind: 'block', n: 5 }, { on: 'use', kind: 'draw', n: 1 }]),
  skill('idea', 'ひらめき', 0, 'Lightbulb', [{ on: 'use', kind: 'next', n: 5 }]),
  skill('nap', '仮眠', 1, 'BedDouble', [{ on: 'use', kind: 'heal', n: 9 }], { exhaust: true }),
  skill('pomodoro', 'ポモドーロ', 0, 'Timer', [{ on: 'use', kind: 'energy', n: 2 }], { exhaust: true, rarity: 'rare' }),
  skill('allnighter', '気合い', 0, 'HeartPulse', [{ on: 'use', kind: 'draw', n: 2 }, { on: 'use', kind: 'energy', n: 1 }, { on: 'use', kind: 'hurt', n: 4 }]),
  // ずっと続く
  skill('focus', '集中モード', 1, 'Crosshair', [{ on: 'use', kind: 'focus', n: 2 }], { type: 'power', rarity: 'rare' }),
  skill('habit', '毎日の習慣', 1, 'CalendarCheck', [{ on: 'use', kind: 'habitBlock', n: 4 }], { type: 'power' }),
  skill('earlybird', '早起き', 1, 'Sunrise', [{ on: 'use', kind: 'habitDraw', n: 1 }], { type: 'power', rarity: 'rare' })
];

const ram = (min: number, max: number) => ({ kind: 'attack', min, max, style: 'ram' }) as const;
const beam = (min: number, max: number) => ({ kind: 'attack', min, max, style: 'beam' }) as const;

export const ENEMIES: EnemyDef[] = [
  {
    id: 'baby', name: 'ちびカタツムリ', note: '数は打つが、一発は軽い', tier: 1, hp: 34, stagger: 14, character: 'snail', hue: 60, scale: 0.72,
    moves: [
      { name: 'とびつき', acts: [ram(4, 8), ram(4, 8)] },
      { name: '体当たり', acts: [ram(9, 13)] },
      { name: 'からにこもる', acts: [{ kind: 'block', n: 8 }, ram(4, 8)] }
    ],
    rage: []
  },
  {
    id: 'drowsy', name: 'うとうとカタツムリ', note: '眠気をさそって手札をじゃまする', tier: 1, hp: 37, stagger: 16, character: 'snail', hue: 220, scale: 0.78,
    moves: [
      { name: 'あくび', acts: [{ kind: 'sleepy', n: 1 }, ram(6, 9)] },
      { name: '寝返り', acts: [ram(10, 14)] },
      { name: '寝ぼけ体当たり', acts: [ram(6, 8), ram(6, 8)] }
    ],
    rage: []
  },
  {
    id: 'spiky', name: 'いらいらカタツムリ', note: 'ほうっておくと怒りがたまる', tier: 2, hp: 54, stagger: 22, character: 'snail', hue: 290, scale: 0.88,
    moves: [
      { name: 'いらいら', acts: [{ kind: 'power', n: 2 }, ram(7, 10)] },
      { name: '連続体当たり', acts: [ram(6, 9), ram(6, 9)] },
      { name: '八つ当たり', acts: [ram(12, 18)] }
    ],
    rage: []
  },
  {
    id: 'armored', name: 'がんこなカタツムリ', note: '固い殻と、ためてからの一撃', tier: 2, hp: 51, stagger: 24, character: 'snail', hue: 150, scale: 0.92,
    moves: [
      { name: '殻を固める', acts: [{ kind: 'block', n: 12 }, ram(8, 12)] },
      { name: '力をためる', acts: [{ kind: 'charge' }, ram(4, 8)] },
      { name: 'がんこビーム', acts: [beam(18, 24)] }
    ],
    rage: []
  },
  {
    id: 'boss', name: '大カタツムリ', note: '体力が半分を切ると本気を出す', tier: 3, hp: 86, stagger: 30, character: 'snail', hue: 0, scale: 1,
    moves: [
      { name: 'のしかかり', acts: [ram(8, 12), ram(7, 10)] },
      { name: 'のろい', acts: [{ kind: 'sleepy', n: 1 }, { kind: 'charge' }, ram(7, 11)] },
      { name: '大ビーム', acts: [beam(19, 26)] }
    ],
    rage: [
      { name: '本気の体当たり', acts: [ram(7, 11), ram(7, 11), ram(7, 11)] },
      { name: '光をためる', acts: [{ kind: 'charge' }, { kind: 'block', n: 10 }, ram(9, 13)] },
      { name: '極太ビーム', acts: [beam(23, 32)] }
    ]
  }
];

export const DEFAULT_RULES: Rules = { cards: CARDS, enemies: ENEMIES };
