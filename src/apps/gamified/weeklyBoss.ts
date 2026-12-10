// ゲーム版の「週のボス」
// - 毎週（月曜の午前4時〜次の月曜の午前4時）1体のボスが出る。その週の勉強時間（分）がそのままダメージになる
// - ボスはその週の全員で同じ（週の番号で決まる）。体力は人ごとで、前の2週の勉強時間から決まる（がんばった分だけ少し強くなる）
// - 倒したら報酬の EXP を1回だけ受け取れる。受け取った週を覚えておく（gamified_boss_wins。サーバーにも同期される）
// - グループの「みんなで討伐」は、メンバーの今週の勉強時間の合計で、人数分の体力のボスに挑む（表示だけで報酬はない）
import { dayKey, logDay, weekStartOf, type StatsLog } from './gameStatsUtils';

export interface Boss {
  icon: string;
  name: string;
  note: string;
}

// ボスは毎週同じカタツムリ（絵は戦闘の演出と同じ）。名前と一言だけ週ごとに入れかわる
export const BOSSES: Boss[] = [
  { icon: '🐌', name: 'のろいの大カタツムリ', note: '「あとでやろう」とささやき、時間をのろくする' },
  { icon: '🐌', name: '通知のカタツムリ', note: 'スマホの通知のように何度もビームを撃ってくる' },
  { icon: '🐌', name: 'からにこもる大カタツムリ', note: '机に向かうまでがいちばん重い' },
  { icon: '🐌', name: '夜ふかしのカタツムリ', note: '夜ふかしを誘う、闇のビーム' },
  { icon: '🐌', name: 'ぐずぐずカタツムリ', note: 'やることを全部ぬるぬるにからめ取る' },
  { icon: '🐌', name: '集中を吸うカタツムリ', note: '集中を少しずつ吸い取っていく' },
  { icon: '🐌', name: 'テスト前の大カタツムリ', note: 'テスト前に目を覚まして暴れだす' },
  { icon: '🐌', name: 'やる気を凍らすカタツムリ', note: '冷たいビームでやる気を凍らせる' }
];

export const BOSS_REWARD_EXP = 500;
// 体力（分）：前の2週の平均の 1.1 倍（30分単位で切り上げ）。5時間〜50時間
export const BOSS_HP_MIN = 300;
export const BOSS_HP_MAX = 3000;
const BOSS_HP_DEFAULT = BOSS_HP_MIN; // 前の2週に記録がないとき
// みんなで討伐：1人あたりの体力（分）
export const RAID_HP_PER_MEMBER = 600;

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

// 週の番号（2024-01-01 の月曜を 0 とする）。ボスを全員で同じにするために使う
const weekIndex = (monday: Date) => Math.round((new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()).getTime() - new Date(2024, 0, 1).getTime()) / (7 * DAY_MS));
export const bossOfWeek = (monday: Date): Boss => BOSSES[((weekIndex(monday) % BOSSES.length) + BOSSES.length) % BOSSES.length];

// 週ごとの勉強時間（分）。キーは週の月曜（YYYY-MM-DD）
const minutesByWeek = (logs: StatsLog[]) => {
  const m = new Map<string, number>();
  for (const l of logs) {
    const k = dayKey(weekStartOf(logDay(l)));
    m.set(k, (m.get(k) ?? 0) + Math.max(0, l.durationMinutes || 0));
  }
  return m;
};

export const bossHp = (byWeek: Map<string, number>, monday: Date) => {
  const prev = [1, 2].map((i) => byWeek.get(dayKey(addDays(monday, -7 * i))) ?? 0).filter((v) => v > 0);
  if (prev.length === 0) return BOSS_HP_DEFAULT;
  const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
  const hp = Math.ceil((avg * 1.1) / 30) * 30;
  return Math.min(BOSS_HP_MAX, Math.max(BOSS_HP_MIN, hp));
};

export interface BossWeek {
  weekKey: string; // 月曜（YYYY-MM-DD）
  monday: Date;
  boss: Boss;
  hp: number;
  damage: number; // その週の勉強時間（分）
  defeated: boolean;
  claimed: boolean;
  daysLeft: number; // 今週なら残りの日数（今日を含む）。先週なら 0
}

const weekOf = (byWeek: Map<string, number>, monday: Date, wins: string[], now: Date): BossWeek => {
  const weekKey = dayKey(monday);
  const hp = bossHp(byWeek, monday);
  const damage = byWeek.get(weekKey) ?? 0;
  const end = addDays(monday, 7);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return {
    weekKey,
    monday,
    boss: bossOfWeek(monday),
    hp,
    damage,
    defeated: damage >= hp,
    claimed: wins.includes(weekKey),
    daysLeft: Math.max(0, Math.round((end.getTime() - today.getTime()) / DAY_MS))
  };
};

// 今週のボスと、先週のボス（先週倒して報酬をまだ受け取っていなければ受け取れるように）
export const bossWeeks = (logs: StatsLog[], wins: string[], now: Date) => {
  const byWeek = minutesByWeek(logs);
  const monday = weekStartOf(now);
  return {
    current: weekOf(byWeek, monday, wins, now),
    previous: { ...weekOf(byWeek, addDays(monday, -7), wins, now), daysLeft: 0 }
  };
};

// ===== 倒して報酬を受け取った週 =====
const WINS_KEY = 'gamified_boss_wins';
export const loadBossWins = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(WINS_KEY) || '[]');
    return Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : [];
  } catch {
    return [];
  }
};
export const saveBossWins = (weeks: string[]) => {
  try {
    localStorage.setItem(WINS_KEY, JSON.stringify([...new Set(weeks)]));
  } catch {
    // 無視
  }
};

// 倒したことを知らせた週（同じ週に何度も知らせない）
const NOTIFIED_KEY = 'gamified_boss_notified';
export const bossNotified = (weekKey: string) => {
  try {
    return localStorage.getItem(NOTIFIED_KEY) === weekKey;
  } catch {
    return true;
  }
};
export const setBossNotified = (weekKey: string) => {
  try {
    localStorage.setItem(NOTIFIED_KEY, weekKey);
  } catch {
    // 無視
  }
};
