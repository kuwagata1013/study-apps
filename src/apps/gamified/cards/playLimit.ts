// カードバトルで遊べる条件と、もらえる EXP
// ・前に遊んでから、その日に25分勉強すると1回遊べる（ためておくことはできない）
// ・1回は長くても5分。時間になったら、そこまでの成績で終わる
// ・EXP は勉強より得にならないよう少なめで、1日の上限がある（25分の勉強 = 500 EXP）
import { dayKey, logDay, logTime, studyNow, type StatsLog } from '../gameStatsUtils';
import type { Run } from './engine';

export const STUDY_MINUTES = 25;
export const LIMIT_MS = 5 * 60 * 1000;
const EXP_PER_FOE = 20;
const EXP_TRY = 10; // 1体も倒せなかったとき
export const DAILY_EXP = 180;

export interface Play {
  id: string; // 遊び始めた時刻（Date.now()）
  dateKey: string;
  exp?: number; // もらった EXP（終わるまでは無い）
}
const KEY = 'gamified_card_plays'; // 記録と同じくアカウントごとに同期される
export const loadPlays = (): Play[] => {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Play[];
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};
export const savePlays = (plays: Play[]) => localStorage.setItem(KEY, JSON.stringify(plays));

// あと何分勉強すれば遊べるか（0 なら遊べる）
export const studyMinutesLeft = (logs: (StatsLog & { durationSeconds?: number })[], plays: Play[]) => {
  const last = Math.max(0, ...plays.map((p) => Number(p.id) || 0));
  const today = dayKey(studyNow());
  const seconds = logs
    .filter((l) => dayKey(logDay(l)) === today && logTime(l).getTime() > last)
    .reduce((n, l) => n + (l.durationSeconds ?? l.durationMinutes * 60), 0);
  return Math.max(0, Math.ceil(STUDY_MINUTES - seconds / 60));
};

// 倒した数。時間切れのときは、次の戦いの前（ごほうび・休けい）なら今の敵も数える
export const beatenOf = (r: Run) => (r.phase === 'won' ? 3 : r.floor + (r.timeUp === 'between' ? 1 : 0));
export const fullExp = (r: Run) => beatenOf(r) * EXP_PER_FOE || EXP_TRY;
export const expFor = (r: Run, plays: Play[]) => {
  const today = dayKey(studyNow());
  const got = plays.filter((p) => p.dateKey === today).reduce((n, p) => n + (p.exp ?? 0), 0);
  return Math.max(0, Math.min(fullExp(r), DAILY_EXP - got));
};

export const loadRun = (key: string | null): Run | null => {
  if (!key) return null;
  try {
    const r = JSON.parse(localStorage.getItem(key) ?? 'null') as Run | null;
    if (r?.v !== 1 || !Array.isArray(r.deck) || r.phase === 'won' || r.phase === 'lost') return null;
    return r.phase === 'relic' || r.startedAt ? r : null; // 時間の決まりがなかったころの続きは捨てる
  } catch {
    return null;
  }
};
