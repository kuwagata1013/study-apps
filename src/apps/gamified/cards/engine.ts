// カードバトルのルール（画面から独立。ゲーム・ゲーム工房・自動対戦のどれからも使う）
// - 1回の挑戦（Run）＝持ち物えらび → 3連戦。戦いの間にカードを1枚もらい、休む・鍛える・手放すのどれかをえらぶ
// - 自分の番：気力3・手札5枚。カードを出すとその場で効果が出る。敵は次にやることを予告している
// - 攻撃カードは「敵本体」か「予告された攻撃」にぶつけられる。攻撃にぶつけると打ち合い（両方が数字を振り、大きいほうが勝ち）
//   勝ち：敵のその攻撃を消してダメージ＋体幹もけずる ／ 負け：その攻撃を受ける ／ 同じ：両方とも消える
// - 体幹が0になると敵はくずれる：その番の残りと次の番は動けず、受けるダメージ1.5倍
// - 乱数の種は Run の中に持つ（閉じて開き直しても、同じ手なら同じ結果）

export type Trigger = 'use' | 'hit' | 'win' | 'lose';
export type EffectKind =
  | 'block'
  | 'draw'
  | 'energy'
  | 'focus'
  | 'next'
  | 'heal'
  | 'hurt'
  | 'weak'
  | 'stagger'
  | 'sleepy'
  | 'grow'
  | 'habitBlock'
  | 'habitDraw';
export interface Effect {
  on: Trigger;
  kind: EffectKind;
  n: number;
}
export interface CardDef {
  id: string;
  name: string;
  type: 'attack' | 'skill' | 'power' | 'junk';
  cost: number;
  min: number; // 攻撃の数字（攻撃カードだけ）
  max: number;
  hits: number;
  fromBlock?: boolean; // 数字を振らず、いまの守りの値で攻撃する
  effects: Effect[];
  exhaust?: boolean; // 使うとこの戦いの間は消える
  starter: number; // 最初のデッキに入る枚数
  rarity: 'common' | 'rare' | 'none'; // none はごほうびに出ない
  icon: string;
}

export type Act =
  | { kind: 'attack'; min: number; max: number; style: 'ram' | 'beam' }
  | { kind: 'block'; n: number }
  | { kind: 'power'; n: number }
  | { kind: 'sleepy'; n: number }
  | { kind: 'charge' };
export interface Move {
  name: string;
  acts: Act[];
}
export interface EnemyDef {
  id: string;
  name: string;
  note: string;
  tier: 1 | 2 | 3; // 何戦目に出るか
  hp: number;
  stagger: number;
  character: string;
  hue: number; // 色ちがい（度）
  scale: number;
  moves: Move[]; // 上から順にくり返す
  rage: Move[]; // 体力が半分を切ったらこちらに変わる（空なら変わらない）
}
export interface Rules {
  cards: CardDef[];
  enemies: EnemyDef[];
}

export interface CardInst {
  uid: number;
  id: string;
  up: boolean;
}
export type ActState = Act & { done: boolean };
export interface Battle {
  enemy: string;
  turn: number;
  ehp: number;
  emax: number;
  eblock: number;
  epower: number;
  weak: number;
  stag: number;
  stagMax: number;
  broken: number;
  raged: boolean;
  moveIdx: number;
  moveName: string;
  acts: ActState[];
  block: number;
  energy: number;
  focus: number;
  next: number;
  habitBlock: number;
  habitDraw: number;
  grow: Record<string, number>;
  charm: boolean;
  draw: CardInst[];
  hand: CardInst[];
  discard: CardInst[];
}
export type Phase = 'relic' | 'battle' | 'reward' | 'camp' | 'won' | 'lost';
export interface Run {
  v: 1;
  seed: number;
  phase: Phase;
  floor: number;
  hp: number;
  maxHp: number;
  deck: CardInst[];
  nextUid: number;
  relic: string;
  choices: string[];
  battle: Battle | null;
  startedAt?: number; // 時計が動きだした時刻（工房のためし遊びには無い）
  timeUp?: 'battle' | 'between'; // 時間切れで終わったとき、どこにいたか
  stats: { turns: number; clashWin: number; clashLose: number; damage: number; breaks: number; best: number };
}

export type EventBody =
  | { type: 'clash'; p: number; e: number; result: 'win' | 'lose' | 'tie'; act: number }
  | { type: 'hitEnemy'; dmg: number; blocked: number }
  | { type: 'hitPlayer'; dmg: number; blocked: number; style: 'ram' | 'beam' }
  | { type: 'gain'; text: string; side: 'hero' | 'enemy' }
  | { type: 'break' }
  | { type: 'charge' }
  | { type: 'rage' }
  | { type: 'turn' }
  | { type: 'win' }
  | { type: 'lose' };
// after：この出来事が終わった時点の状態（画面はこれを順に映す）
export type GameEvent = EventBody & { after: Run };

export const MAX_ENERGY = 3;
export const HAND = 5;
export const HAND_MAX = 9;
export const START_HP = 50;
export const FLOORS = 3;

export const RELICS = [
  { id: 'whetstone', icon: 'Gem', name: '砥石', text: '攻撃の数字がいつも +1' },
  { id: 'redpen', icon: 'PenLine', name: '赤ペン', text: '打ち合いに勝つたび、守り +3' },
  { id: 'clock', icon: 'AlarmClock', name: '目覚まし時計', text: '戦いの最初のターンだけ、2枚多く引いて気力 +1' },
  { id: 'bottle', icon: 'Milk', name: '水筒', text: '戦いに勝つたび、体力 +8' },
  { id: 'charm', icon: 'Shield', name: '合格お守り', text: '戦いごとに1回だけ、打ち合いの負けを引き分けにする' },
  { id: 'book', icon: 'BookOpen', name: '分厚い参考書', text: '打ち合いに勝ったときの体幹けずりが 1.5倍' }
] as const;

// Run の写し（structuredClone は遅く、自動対戦で何万回も呼ぶので手で写す）
const clone = (r: Run): Run => ({
  ...r,
  deck: r.deck.map((c) => ({ ...c })),
  choices: [...r.choices],
  stats: { ...r.stats },
  battle: r.battle && {
    ...r.battle,
    acts: r.battle.acts.map((a) => ({ ...a })),
    grow: { ...r.battle.grow },
    draw: [...r.battle.draw],
    hand: [...r.battle.hand],
    discard: [...r.battle.discard]
  }
});
let quiet = false; // 自動対戦の間は、画面用の途中の状態を作らない

// 乱数（mulberry32）。種を Run に書き戻す
const rand = (r: Run) => {
  r.seed = (r.seed + 0x6d2b79f5) | 0;
  let t = r.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const roll = (r: Run, min: number, max: number) => min + Math.floor(rand(r) * (max - min + 1));
const shuffle = <T>(r: Run, xs: T[]) => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand(r) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const SLEEPY: CardDef = { id: 'sleepy', name: '眠気', type: 'junk', cost: 1, min: 0, max: 0, hits: 0, effects: [], exhaust: true, starter: 0, rarity: 'none', icon: 'Moon' };
export const cardDef = (rules: Rules, id: string): CardDef => (id === 'sleepy' ? SLEEPY : (rules.cards.find((c) => c.id === id) ?? SLEEPY));

// 鍛えたカード（規則で自動的に強くするので、カードを作る人は決めなくてよい）
export const effective = (rules: Rules, inst: { id: string; up: boolean }): CardDef => {
  const c = cardDef(rules, inst.id);
  if (!inst.up || c.type === 'junk') return c;
  if (c.type === 'attack' && !c.fromBlock) {
    const d = c.hits > 1 ? 1 : c.cost >= 2 ? 4 : 2;
    return { ...c, name: `${c.name}+`, min: c.min + d, max: c.max + d + (c.hits > 1 ? 1 : 0) };
  }
  if (c.cost > 0 && (c.type === 'power' || c.fromBlock)) return { ...c, name: `${c.name}+`, cost: c.cost - 1 };
  const plus: Partial<Record<EffectKind, number>> = { block: 3, heal: 4, next: 3 };
  let done = false;
  const effects = c.effects.map((e) => {
    if (done || e.kind === 'hurt' || e.kind === 'sleepy') return e;
    done = true;
    return { ...e, n: e.n + (plus[e.kind] ?? 1) };
  });
  return { ...c, name: `${c.name}+`, effects };
};

// カードの説明文（効果から自動で作る）
const EFFECT_TEXT: Record<EffectKind, (n: number) => string> = {
  block: (n) => `守り ${n}`,
  draw: (n) => `${n}枚引く`,
  energy: (n) => `気力 +${n}`,
  focus: (n) => `この戦いの間、攻撃の数字 +${n}`,
  next: (n) => `次の攻撃の数字 +${n}`,
  heal: (n) => `体力 +${n}`,
  hurt: (n) => `体力を ${n} 失う`,
  weak: (n) => `${n}ターンの間、敵が受けるダメージ1.5倍`,
  stagger: (n) => `体幹を ${n} けずる`,
  sleepy: (n) => `捨て札に「眠気」を ${n}枚入れる`,
  grow: (n) => `使うたび、このカードの数字 +${n}`,
  habitBlock: (n) => `毎ターンのはじめに守り ${n}`,
  habitDraw: (n) => `毎ターン ${n}枚多く引く`
};
const TRIGGER_TEXT: Record<Trigger, string> = { use: '', hit: '当たると、', win: '打ち合いに勝つと、', lose: '打ち合いに負けると、' };
export const cardText = (c: CardDef, range: [number, number] = [c.min, c.max]): string[] => {
  if (c.type === 'junk') return ['効果なし。使うと消える（手札のじゃまをする）'];
  const out: string[] = [];
  if (c.type === 'attack') out.push(c.fromBlock ? 'いまの守りの値で攻撃' : `${range[0]}〜${range[1]} で攻撃${c.hits > 1 ? `（${c.hits}回。打ち合うのは最初の1回）` : ''}`);
  for (const e of c.effects) out.push(TRIGGER_TEXT[e.on] + EFFECT_TEXT[e.kind](e.n));
  if (c.type === 'power') out.push('この戦いの間ずっと続く');
  else if (c.exhaust) out.push('使うとこの戦いでは消える');
  return out;
};

export const enemyDef = (rules: Rules, id: string) => rules.enemies.find((e) => e.id === id) ?? rules.enemies[0];
const actsLeft = (b: Battle) => b.acts.filter((a) => !a.done);

// 攻撃の数字の幅（いまの集中などを足したもの）
export const attackRange = (rules: Rules, run: Run, inst: CardInst): [number, number] => {
  const b = run.battle;
  const c = effective(rules, inst);
  if (!b) return [c.min, c.max];
  const plus = b.focus + b.next + (b.grow[inst.uid] ?? 0) + (run.relic === 'whetstone' ? 1 : 0);
  return c.fromBlock ? [b.block + plus, b.block + plus] : [c.min + plus, c.max + plus];
};
export const actRange = (b: Battle, a: { min: number; max: number }): [number, number] => [a.min + b.epower, a.max + b.epower];
export const winChance = ([a, b]: [number, number], [c, d]: [number, number]) => {
  let win = 0;
  let tie = 0;
  for (let x = a; x <= b; x++) {
    for (let y = c; y <= d; y++) {
      if (x > y) win++;
      else if (x === y) tie++;
    }
  }
  const all = (b - a + 1) * (d - c + 1);
  return { win: win / all, tie: tie / all };
};

const drawCards = (r: Run, n: number) => {
  const b = r.battle!;
  for (let i = 0; i < n && b.hand.length < HAND_MAX; i++) {
    if (b.draw.length === 0) {
      if (b.discard.length === 0) return;
      b.draw = shuffle(r, b.discard);
      b.discard = [];
    }
    b.hand.push(b.draw.pop()!);
  }
};

const plan = (rules: Rules, b: Battle) => {
  if (b.broken > 0) {
    b.acts = [];
    b.moveName = 'くずれて動けない';
    return;
  }
  const e = enemyDef(rules, b.enemy);
  const list = b.raged && e.rage.length ? e.rage : e.moves;
  const m = list[b.moveIdx % Math.max(1, list.length)];
  b.moveIdx++;
  b.moveName = m?.name ?? '';
  b.acts = (m?.acts ?? []).map((a) => ({ ...a, done: false }));
};

const startBattle = (rules: Rules, r: Run) => {
  const tier = Math.min(FLOORS, r.floor + 1);
  const pool = rules.enemies.filter((e) => e.tier === tier);
  const e = (pool.length ? pool : rules.enemies)[Math.floor(rand(r) * (pool.length || rules.enemies.length))];
  r.battle = {
    enemy: e.id, turn: 1, ehp: e.hp, emax: e.hp, eblock: 0, epower: 0, weak: 0, stag: e.stagger, stagMax: e.stagger, broken: 0, raged: false, moveIdx: 0, moveName: '', acts: [],
    block: 0, energy: MAX_ENERGY + (r.relic === 'clock' ? 1 : 0), focus: 0, next: 0, habitBlock: 0, habitDraw: 0, grow: {}, charm: r.relic === 'charm',
    draw: shuffle(r, r.deck.map((c) => ({ ...c }))), hand: [], discard: []
  };
  r.phase = 'battle';
  plan(rules, r.battle);
  drawCards(r, HAND + (r.relic === 'clock' ? 2 : 0));
};

export const newRun = (rules: Rules, seed: number): Run => {
  const r: Run = {
    v: 1, seed, phase: 'relic', floor: 0, hp: START_HP, maxHp: START_HP, deck: [], nextUid: 1, relic: '', choices: [], battle: null,
    stats: { turns: 0, clashWin: 0, clashLose: 0, damage: 0, breaks: 0, best: 0 }
  };
  for (const c of rules.cards) for (let i = 0; i < c.starter; i++) r.deck.push({ uid: r.nextUid++, id: c.id, up: false });
  r.choices = shuffle(r, RELICS.map((x) => x.id)).slice(0, 3);
  return r;
};

export const pickRelic = (rules: Rules, run: Run, id: string): Run => {
  if (run.phase !== 'relic' || !run.choices.includes(id)) return run;
  const r = clone(run);
  r.relic = id;
  r.choices = [];
  startBattle(rules, r);
  return r;
};

const rewardCards = (rules: Rules, r: Run) => {
  const common = shuffle(r, rules.cards.filter((c) => c.rarity === 'common'));
  const rare = shuffle(r, rules.cards.filter((c) => c.rarity === 'rare'));
  const out: string[] = [];
  for (let i = 0; i < 3; i++) {
    const wantRare = (i === 0 && r.floor >= 1) || rand(r) < 0.25;
    const c = (wantRare ? rare.pop() ?? common.pop() : common.pop() ?? rare.pop());
    if (c) out.push(c.id);
  }
  return out;
};

// ごほうびのカード（null はもらわない）
export const pickReward = (run: Run, id: string | null): Run => {
  if (run.phase !== 'reward' || (id !== null && !run.choices.includes(id))) return run;
  const r = clone(run);
  if (id) r.deck.push({ uid: r.nextUid++, id, up: false });
  r.choices = [];
  r.phase = 'camp';
  return r;
};
export const REST_HEAL = 16;
export const camp = (rules: Rules, run: Run, action: { kind: 'rest' } | { kind: 'upgrade' | 'remove'; uid: number }): Run => {
  if (run.phase !== 'camp') return run;
  const r = clone(run);
  if (action.kind === 'rest') r.hp = Math.min(r.maxHp, r.hp + REST_HEAL);
  else if (action.kind === 'upgrade') {
    const c = r.deck.find((x) => x.uid === action.uid);
    if (!c || c.up) return run;
    c.up = true;
  } else {
    if (r.deck.length <= HAND) return run;
    r.deck = r.deck.filter((x) => x.uid !== action.uid);
  }
  r.floor++;
  startBattle(rules, r);
  return r;
};

export const canPlay = (rules: Rules, run: Run, uid: number) => {
  const b = run.battle;
  const inst = b?.hand.find((c) => c.uid === uid);
  return !!b && !!inst && run.phase === 'battle' && effective(rules, inst).cost <= b.energy;
};

// 出来事を順に積む
const recorder = (r: Run) => {
  const events: GameEvent[] = [];
  return { events, push: (e: EventBody) => {
    if (!quiet) events.push({ ...e, after: clone(r) });
  } };
};
type Rec = ReturnType<typeof recorder>;

const hurtPlayer = (r: Run, n: number, style: 'ram' | 'beam', rec: Rec) => {
  const b = r.battle!;
  const blocked = Math.min(b.block, n);
  b.block -= blocked;
  r.hp = Math.max(0, r.hp - (n - blocked));
  rec.push({ type: 'hitPlayer', dmg: n - blocked, blocked, style });
  if (r.hp <= 0) {
    r.phase = 'lost';
    rec.push({ type: 'lose' });
  }
};
const hitEnemy = (r: Run, n: number, rec: Rec) => {
  const b = r.battle!;
  const raw = b.weak > 0 || b.broken > 0 ? Math.floor(n * 1.5) : n;
  const blocked = Math.min(b.eblock, raw);
  b.eblock -= blocked;
  const dmg = raw - blocked;
  b.ehp = Math.max(0, b.ehp - dmg);
  r.stats.damage += dmg;
  r.stats.best = Math.max(r.stats.best, dmg);
  rec.push({ type: 'hitEnemy', dmg, blocked });
};
const cutStagger = (r: Run, n: number, rec: Rec) => {
  const b = r.battle!;
  if (b.broken > 0 || b.ehp <= 0) return;
  b.stag = Math.max(0, b.stag - n);
  if (b.stag > 0) return;
  b.broken = 2; // この番と次の番
  b.acts.forEach((a) => (a.done = true));
  r.stats.breaks++;
  rec.push({ type: 'break' });
};
const checkWin = (rules: Rules, r: Run, rec: Rec) => {
  const b = r.battle!;
  if (r.phase !== 'battle') return true;
  if (b.ehp > 0) {
    if (!b.raged && b.ehp <= b.emax / 2 && enemyDef(rules, b.enemy).rage.length) {
      b.raged = true;
      b.moveIdx = 0;
      rec.push({ type: 'rage' });
    }
    return false;
  }
  if (r.relic === 'bottle') r.hp = Math.min(r.maxHp, r.hp + 8);
  if (r.floor >= FLOORS - 1) r.phase = 'won';
  else {
    r.phase = 'reward';
    r.choices = rewardCards(rules, r);
  }
  rec.push({ type: 'win' });
  return true;
};

const applyEffects = (r: Run, inst: CardInst, effects: Effect[], on: Trigger, rec: Rec) => {
  const b = r.battle!;
  for (const e of effects) {
    if (e.on !== on || r.phase !== 'battle') continue;
    const say = (text: string, side: 'hero' | 'enemy' = 'hero') => rec.push({ type: 'gain', text, side });
    switch (e.kind) {
      case 'block': b.block += e.n; say(`守り +${e.n}`); break;
      case 'draw': drawCards(r, e.n); say(`${e.n}枚引く`); break;
      case 'energy': b.energy += e.n; say(`気力 +${e.n}`); break;
      case 'focus': b.focus += e.n; say(`集中 +${e.n}`); break;
      case 'next': b.next += e.n; say(`次の攻撃 +${e.n}`); break;
      case 'heal': r.hp = Math.min(r.maxHp, r.hp + e.n); say(`体力 +${e.n}`); break;
      case 'hurt': r.hp = Math.max(1, r.hp - e.n); say(`体力 -${e.n}`); break;
      case 'weak': b.weak += e.n; say('弱点！', 'enemy'); break;
      case 'stagger': say(`体幹 -${e.n}`, 'enemy'); cutStagger(r, e.n, rec); break;
      case 'sleepy': for (let i = 0; i < e.n; i++) b.discard.push({ uid: r.nextUid++, id: 'sleepy', up: false }); say('眠気…'); break;
      case 'grow': b.grow[inst.uid] = (b.grow[inst.uid] ?? 0) + e.n; break;
      case 'habitBlock': b.habitBlock += e.n; say(`毎ターン 守り +${e.n}`); break;
      case 'habitDraw': b.habitDraw += e.n; say(`毎ターン ${e.n}枚多く引く`); break;
    }
  }
};

// カードを出す。target は打ち合う相手の攻撃（acts の番号）。null なら敵本体
export const playCard = (rules: Rules, run: Run, uid: number, target: number | null): { run: Run; events: GameEvent[] } => {
  if (!canPlay(rules, run, uid)) return { run, events: [] };
  const r = clone(run);
  const b = r.battle!;
  const inst = b.hand.find((c) => c.uid === uid)!;
  const c = effective(rules, inst);
  const range = attackRange(rules, r, inst);
  const rec = recorder(r);
  b.energy -= c.cost;
  b.hand = b.hand.filter((x) => x.uid !== uid);
  if (c.type === 'attack') {
    b.next = 0;
    const act = target === null ? undefined : b.acts[target];
    let hits = c.hits;
    let landed = false;
    if (act && act.kind === 'attack' && !act.done && target !== null) {
      const p = roll(r, range[0], range[1]);
      const e = roll(r, ...actRange(b, act));
      let result: 'win' | 'lose' | 'tie' = p > e ? 'win' : p < e ? 'lose' : 'tie';
      if (result === 'lose' && b.charm) {
        b.charm = false;
        result = 'tie';
      }
      act.done = true;
      if (result === 'win') r.stats.clashWin++;
      if (result === 'lose') r.stats.clashLose++;
      rec.push({ type: 'clash', p, e, result, act: target });
      if (result === 'win') {
        hitEnemy(r, p, rec);
        landed = true;
        hits--;
        cutStagger(r, Math.floor(p * (r.relic === 'book' ? 1.5 : 1)), rec);
        if (r.relic === 'redpen') b.block += 3;
        if (b.ehp > 0) applyEffects(r, inst, c.effects, 'win', rec);
      } else {
        hits = 0;
        if (result === 'lose') {
          hurtPlayer(r, e, act.style, rec);
          applyEffects(r, inst, c.effects, 'lose', rec);
        }
      }
    }
    for (; hits > 0 && b.ehp > 0 && r.phase === 'battle'; hits--) {
      hitEnemy(r, roll(r, range[0], range[1]), rec);
      landed = true;
    }
    if (landed && b.ehp > 0) applyEffects(r, inst, c.effects, 'hit', rec);
  }
  if (b.ehp > 0) applyEffects(r, inst, c.effects, 'use', rec);
  if (c.type !== 'power' && !c.exhaust) b.discard.push(inst);
  checkWin(rules, r, rec);
  return { run: r, events: rec.events };
};

export const endTurn = (rules: Rules, run: Run): { run: Run; events: GameEvent[] } => {
  if (run.phase !== 'battle' || !run.battle) return { run, events: [] };
  const r = clone(run);
  const b = r.battle!;
  const rec = recorder(r);
  b.eblock = 0;
  for (const a of b.acts) {
    if (a.done || r.phase !== 'battle') continue;
    a.done = true;
    if (a.kind === 'attack') hurtPlayer(r, roll(r, ...actRange(b, a)), a.style, rec);
    else if (a.kind === 'block') {
      b.eblock += a.n;
      rec.push({ type: 'gain', text: `守り +${a.n}`, side: 'enemy' });
    } else if (a.kind === 'power') {
      b.epower += a.n;
      rec.push({ type: 'gain', text: `怒り +${a.n}`, side: 'enemy' });
    } else if (a.kind === 'sleepy') {
      for (let i = 0; i < a.n; i++) b.discard.push({ uid: r.nextUid++, id: 'sleepy', up: false });
      rec.push({ type: 'gain', text: '眠気をさそわれた…', side: 'hero' });
    } else rec.push({ type: 'charge' });
  }
  if (r.phase !== 'battle') return { run: r, events: rec.events };
  // 次の番へ
  if (b.weak > 0) b.weak--;
  if (b.broken > 0) {
    b.broken--;
    if (b.broken === 0) b.stag = b.stagMax;
  }
  b.turn++;
  r.stats.turns++;
  b.block = b.habitBlock;
  b.energy = MAX_ENERGY;
  b.discard.push(...b.hand);
  b.hand = [];
  plan(rules, b);
  drawCards(r, HAND + b.habitDraw);
  rec.push({ type: 'turn' });
  return { run: r, events: rec.events };
};

// ===== 自動対戦（難易度の目安を測る） =====
const mid = ([a, b]: [number, number]) => (a + b) / 2;
const botPlay = (rules: Rules, r: Run): { uid: number; target: number | null } | null => {
  const b = r.battle!;
  const threat = actsLeft(b).reduce((s, a) => s + (a.kind === 'attack' ? mid(actRange(b, a)) : 0), 0);
  const danger = Math.max(0, threat - b.block);
  let best: { uid: number; target: number | null } | null = null;
  let bestScore = 0;
  for (const inst of b.hand) {
    const c = effective(rules, inst);
    if (c.cost > b.energy) continue;
    const consider = (score: number, target: number | null) => {
      const s = score / Math.max(0.5, c.cost);
      if (s > bestScore) {
        bestScore = s;
        best = { uid: inst.uid, target };
      }
    };
    let bonus = 0;
    for (const e of c.effects) {
      const w = e.on === 'use' ? 1 : 0.6;
      const v: Record<EffectKind, number> = {
        block: Math.min(e.n, danger) * 1.1, draw: e.n * 2.5, energy: e.n * 4, focus: e.n * 5, next: e.n * 0.8, heal: r.hp < r.maxHp - e.n ? e.n : 0, hurt: r.hp > 15 ? -e.n * 0.8 : -99,
        weak: 4, stagger: b.broken ? 0 : e.n * 0.7, sleepy: -3 * e.n, grow: e.n, habitBlock: e.n * 3, habitDraw: e.n * 6
      };
      bonus += v[e.kind] * w;
    }
    if (c.type === 'junk') consider(0.3, null);
    else if (c.type !== 'attack') consider(bonus, null);
    else {
      const range = attackRange(rules, r, inst);
      const dmg = mid(range) * (b.weak || b.broken ? 1.5 : 1);
      consider(dmg * c.hits + bonus + (dmg * c.hits >= b.ehp + b.eblock ? 100 : 0), null);
      b.acts.forEach((a, i) => {
        if (a.done || a.kind !== 'attack') return;
        const er = actRange(b, a);
        const p = winChance(range, er);
        consider(p.win * (dmg * c.hits + mid(range) * 0.4) + (p.win + p.tie) * Math.min(danger, mid(er)) + bonus, i);
      });
    }
  }
  return best;
};

export interface SimResult {
  runs: number;
  wins: number;
  lostAt: number[]; // 何戦目で負けたか
  turns: number; // 1回の挑戦の平均の番数
  picks: { id: string; seen: number; won: number }[]; // もらったカードごとの勝率
}
export const simulate = (rules: Rules, runs: number, seed = 1, careless = 0): SimResult => {
  quiet = true;
  try {
    return runSim(rules, runs, seed, careless);
  } finally {
    quiet = false;
  }
};
const runSim = (rules: Rules, runs: number, seed: number, careless: number): SimResult => {
  const res: SimResult = { runs, wins: 0, lostAt: [0, 0, 0], turns: 0, picks: [] };
  const picks = new Map<string, { seen: number; won: number }>();
  for (let k = 0; k < runs; k++) {
    let r = newRun(rules, seed + k * 7919);
    const pick = (n: number) => Math.floor(rand(r) * n);
    const got: string[] = [];
    for (let guard = 0; guard < 600 && r.phase !== 'won' && r.phase !== 'lost'; guard++) {
      if (r.phase === 'relic') r = pickRelic(rules, r, r.choices[pick(r.choices.length)]);
      else if (r.phase === 'reward') {
        const id = r.choices[pick(r.choices.length)] ?? null;
        if (id) got.push(id);
        r = pickReward(r, id);
      } else if (r.phase === 'camp') {
        const up = r.deck.filter((c) => !c.up);
        r = r.hp < r.maxHp * 0.6 || !up.length ? camp(rules, r, { kind: 'rest' }) : camp(rules, r, { kind: 'upgrade', uid: up[pick(up.length)].uid });
      } else {
        let mv = botPlay(rules, r);
        if (mv && careless && rand(r) < careless) {
          const ok = r.battle!.hand.filter((c) => canPlay(rules, r, c.uid));
          mv = ok.length ? { uid: ok[pick(ok.length)].uid, target: null } : null;
        }
        if (r.battle!.turn > 60) break; // 終わらない戦い
        r = (mv ? playCard(rules, r, mv.uid, mv.target) : endTurn(rules, r)).run;
      }
    }
    const won = r.phase === 'won';
    if (won) res.wins++;
    else res.lostAt[Math.min(2, r.floor)]++;
    res.turns += r.stats.turns / runs;
    for (const id of got) {
      const p = picks.get(id) ?? { seen: 0, won: 0 };
      p.seen++;
      if (won) p.won++;
      picks.set(id, p);
    }
  }
  res.picks = [...picks].map(([id, p]) => ({ id, ...p })).sort((a, b) => b.won / b.seen - a.won / a.seen);
  return res;
};
