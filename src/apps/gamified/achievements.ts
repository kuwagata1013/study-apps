// ゲーム版の実績（アチーブメント）
// - 取ったかどうかは、学習記録・クエストの受け取り・週のボスの撃破から毎回計算する（取り消されることはない）
// - 「もう知らせた実績」だけ端末に覚えておき（gamified_achievements_seen。サーバーにも同期される）、新しく取ったときに知らせる
// - EXP は渡さない（集めるだけ）
import { QUEST_SUBJECTS } from '../../lib/questConfig';
import { dayKey, logDay, logTime, weekStartOf } from './gameStatsUtils';
import type { QuestLog } from './dailyQuests';

export type AchievementCategory = 'time' | 'day' | 'focus' | 'variety' | 'habit' | 'quest' | 'boss';

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  time: '積み上げ',
  day: '1日の勉強',
  focus: '集中',
  variety: 'いろいろな教科',
  habit: '習慣',
  quest: 'クエスト',
  boss: '週のボス'
};

export interface AchievementInput {
  logs: QuestLog[];
  allClearDays: string[]; // クエストを全部達成してクリアボーナスを受け取った日
  bossWins: number; // 週のボスを倒した回数
}

export interface Achievement {
  id: string;
  category: AchievementCategory;
  icon: string;
  name: string;
  description: string;
  target: number;
  unit: string;
  // いまの値（target 以上で取ったことになる）
  value: (s: AchievementStats) => number;
}

// 実績の判定に使う集計（記録が変わったときに1回だけ計算する）
export interface AchievementStats {
  totalMinutes: number;
  sessions: number;
  bestDayMinutes: number;
  bestRunMinutes: number; // 止めずに続けた最長
  longestSessionMinutes: number; // 1回の記録の最長
  bestDaySubjects: number; // 1日に勉強した教科の数（その他をのぞく5教科）の最大
  subjectsWithHour: number; // 累計1時間以上勉強した教科の数（6教科）
  earlySessions: number; // 朝7時より前に始めた記録の数
  weekendWeeks: number; // 土日の両方に勉強した週の数
  countdownFinishes: number; // 減算タイマーを最後まで走りきった回数
  studyDays: number; // 勉強した日数
  allClears: number;
  bossWins: number;
}

const MAIN_SUBJECTS: readonly string[] = QUEST_SUBJECTS; // 国語・数学・英語・理科・社会
const ALL_SUBJECTS = [...QUEST_SUBJECTS, 'その他'];

const secondsOf = (l: QuestLog) => (typeof l.durationSeconds === 'number' && l.durationSeconds > 0 ? l.durationSeconds : l.durationMinutes * 60);

export const achievementStats = ({ logs, allClearDays, bossWins }: AchievementInput): AchievementStats => {
  const byDay = new Map<string, { minutes: number; subjects: Set<string> }>();
  const bySubject = new Map<string, number>();
  const weekend = new Map<string, Set<number>>(); // 週の月曜 → 勉強した曜日（6 = 土、0 = 日）
  let totalMinutes = 0;
  let bestRunSeconds = 0;
  let longestSession = 0;
  let earlySessions = 0;
  let countdownFinishes = 0;
  for (const l of logs) {
    const minutes = Math.max(0, l.durationMinutes || 0);
    totalMinutes += minutes;
    longestSession = Math.max(longestSession, minutes);
    bestRunSeconds = Math.max(bestRunSeconds, l.bestRunSeconds ?? 0);
    if (l.countdownMinutes) countdownFinishes += 1;
    bySubject.set(l.subject, (bySubject.get(l.subject) ?? 0) + minutes);

    const day = logDay(l);
    const key = dayKey(day);
    const d = byDay.get(key) ?? { minutes: 0, subjects: new Set<string>() };
    d.minutes += minutes;
    if (minutes > 0) d.subjects.add(l.subject);
    byDay.set(key, d);

    const wd = day.getDay();
    if (wd === 0 || wd === 6) {
      const wk = dayKey(weekStartOf(day));
      const set = weekend.get(wk) ?? new Set<number>();
      set.add(wd);
      weekend.set(wk, set);
    }

    // 始めた時刻（記録した時刻 − 勉強した時間）が午前4時〜7時
    const start = new Date(logTime(l).getTime() - secondsOf(l) * 1000);
    if (start.getHours() >= 4 && start.getHours() < 7) earlySessions += 1;
  }
  let bestDayMinutes = 0;
  let bestDaySubjects = 0;
  for (const d of byDay.values()) {
    bestDayMinutes = Math.max(bestDayMinutes, d.minutes);
    bestDaySubjects = Math.max(bestDaySubjects, MAIN_SUBJECTS.filter((s) => d.subjects.has(s)).length);
  }
  return {
    totalMinutes,
    sessions: logs.length,
    bestDayMinutes,
    bestRunMinutes: Math.floor(bestRunSeconds / 60),
    longestSessionMinutes: longestSession,
    bestDaySubjects,
    subjectsWithHour: ALL_SUBJECTS.filter((s) => (bySubject.get(s) ?? 0) >= 60).length,
    earlySessions,
    weekendWeeks: [...weekend.values()].filter((s) => s.size === 2).length,
    countdownFinishes,
    studyDays: [...byDay.values()].filter((d) => d.minutes > 0).length,
    allClears: allClearDays.length,
    bossWins
  };
};

const hours = (s: AchievementStats) => Math.floor(s.totalMinutes / 60);

export const ACHIEVEMENTS: Achievement[] = [
  // 積み上げ（累計の勉強時間・回数）
  { id: 'first-record', category: 'time', icon: '🌱', name: 'はじめの一歩', description: '初めて学習を記録する', target: 1, unit: '回', value: (s) => s.sessions },
  { id: 'total-10h', category: 'time', icon: '🎒', name: '駆け出しの旅', description: '累計10時間 勉強する', target: 10, unit: '時間', value: hours },
  { id: 'total-30h', category: 'time', icon: '🗺️', name: '遠くまで来た', description: '累計30時間 勉強する', target: 30, unit: '時間', value: hours },
  { id: 'total-100h', category: 'time', icon: '🏔️', name: '百時間の山', description: '累計100時間 勉強する', target: 100, unit: '時間', value: hours },
  { id: 'total-300h', category: 'time', icon: '🌌', name: '果てなき探究', description: '累計300時間 勉強する', target: 300, unit: '時間', value: hours },
  { id: 'sessions-50', category: 'time', icon: '📚', name: '記録の束', description: '50回 学習を記録する', target: 50, unit: '回', value: (s) => s.sessions },
  { id: 'sessions-200', category: 'time', icon: '📜', name: '冒険の書', description: '200回 学習を記録する', target: 200, unit: '回', value: (s) => s.sessions },
  // 1日の勉強
  { id: 'day-3h', category: 'day', icon: '☀️', name: 'よく学んだ日', description: '1日に3時間 勉強する', target: 180, unit: '分', value: (s) => s.bestDayMinutes },
  { id: 'day-5h', category: 'day', icon: '🔥', name: '燃える一日', description: '1日に5時間 勉強する', target: 300, unit: '分', value: (s) => s.bestDayMinutes },
  { id: 'day-8h', category: 'day', icon: '🌋', name: '限界突破', description: '1日に8時間 勉強する', target: 480, unit: '分', value: (s) => s.bestDayMinutes },
  // 集中
  { id: 'run-25', category: 'focus', icon: '🍅', name: '集中の芽', description: '止めずに25分 続ける', target: 25, unit: '分', value: (s) => s.bestRunMinutes },
  { id: 'run-60', category: 'focus', icon: '🎯', name: '一点集中', description: '止めずに60分 続ける', target: 60, unit: '分', value: (s) => s.bestRunMinutes },
  { id: 'run-120', category: 'focus', icon: '🧘', name: '無我の境地', description: '止めずに120分 続ける', target: 120, unit: '分', value: (s) => s.bestRunMinutes },
  { id: 'countdown-10', category: 'focus', icon: '⏳', name: '走りきる力', description: '減算タイマーを10回 最後まで走りきる', target: 10, unit: '回', value: (s) => s.countdownFinishes },
  // いろいろな教科
  { id: 'five-in-day', category: 'variety', icon: '🌈', name: '五教科めぐり', description: '1日で国語・数学・英語・理科・社会をすべて勉強する', target: 5, unit: '教科', value: (s) => s.bestDaySubjects },
  { id: 'all-subjects-1h', category: 'variety', icon: '🧭', name: 'まんべんなく', description: '6つの教科それぞれを累計1時間以上 勉強する', target: 6, unit: '教科', value: (s) => s.subjectsWithHour },
  // 習慣
  { id: 'days-7', category: 'habit', icon: '📅', name: '1週間分の足あと', description: '勉強した日が合わせて7日になる', target: 7, unit: '日', value: (s) => s.studyDays },
  { id: 'days-30', category: 'habit', icon: '🗓️', name: 'ひと月分の足あと', description: '勉強した日が合わせて30日になる', target: 30, unit: '日', value: (s) => s.studyDays },
  { id: 'days-100', category: 'habit', icon: '🏛️', name: '百日の積み重ね', description: '勉強した日が合わせて100日になる', target: 100, unit: '日', value: (s) => s.studyDays },
  { id: 'early-1', category: 'habit', icon: '🌅', name: '朝の冒険者', description: '朝7時より前に勉強を始める', target: 1, unit: '回', value: (s) => s.earlySessions },
  { id: 'early-10', category: 'habit', icon: '🐓', name: '早起きの達人', description: '朝7時より前に勉強を始めるのを10回', target: 10, unit: '回', value: (s) => s.earlySessions },
  { id: 'weekend-4', category: 'habit', icon: '🏕️', name: '週末の冒険者', description: '土曜と日曜の両方に勉強した週が4回', target: 4, unit: '週', value: (s) => s.weekendWeeks },
  // クエスト
  { id: 'allclear-1', category: 'quest', icon: '✅', name: 'クエスト完遂', description: 'デイリークエストを全部達成する', target: 1, unit: '日', value: (s) => s.allClears },
  { id: 'allclear-10', category: 'quest', icon: '🏅', name: '頼れる冒険者', description: 'デイリークエストを全部達成した日が10日', target: 10, unit: '日', value: (s) => s.allClears },
  { id: 'allclear-30', category: 'quest', icon: '🎖️', name: 'ギルドの誇り', description: 'デイリークエストを全部達成した日が30日', target: 30, unit: '日', value: (s) => s.allClears },
  // 週のボス
  { id: 'boss-1', category: 'boss', icon: '⚔️', name: 'はじめての勝利', description: '週のボスを倒す', target: 1, unit: '体', value: (s) => s.bossWins },
  { id: 'boss-4', category: 'boss', icon: '🛡️', name: 'ボスハンター', description: '週のボスを4体 倒す', target: 4, unit: '体', value: (s) => s.bossWins },
  { id: 'boss-12', category: 'boss', icon: '🐉', name: '魔物たちの天敵', description: '週のボスを12体 倒す', target: 12, unit: '体', value: (s) => s.bossWins }
];

export const isUnlocked = (a: Achievement, s: AchievementStats) => a.value(s) >= a.target;
export const unlockedIds = (s: AchievementStats) => ACHIEVEMENTS.filter((a) => isUnlocked(a, s)).map((a) => a.id);

// ===== もう知らせた実績 =====
const SEEN_KEY = 'gamified_achievements_seen';
// 覚えている一覧（まだ一度も覚えていなければ null）
export const loadSeenAchievements = (): string[] | null => {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (raw === null) return null;
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
export const saveSeenAchievements = (ids: string[]) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // 無視
  }
};
