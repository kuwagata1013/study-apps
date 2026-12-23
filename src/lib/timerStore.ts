// 計測中のタイマーを端末に残しておく（両モード共通）。iPhone などは画面を消している間やほかのアプリを使っている間に
// ページを読み直すことがあり、そのままだと計測中の時間が消えて記録できなくなるため。
// （端末ごとの一時的な状態なので、gamified_ / simple_ で始まる名前にせず、アカウントの同期には乗せない）
import type { StudyMode } from './researchLog';

export interface SavedTimer {
  uid: string | null;
  seconds: number; // 計測した秒数（減算でも、経過した秒数）
  active: boolean;
  at: number; // 保存した時刻（計測中なら、ここからの経過も足す）
  mode: 'countup' | 'countdown';
  target: number;
  subject: string;
  runSeconds: number; // 止めずに続けている秒数（ゲーム版の集中ボーナス）
  bestRun: number;
  sessionStart: number | null;
  // 止め忘れ対策（useTimerGuard）
  confirmed?: number; // 最後に「勉強している」とわかったときの計測秒数
  away?: Away | null; // 返事がなくて止めた状態（まだ直していない）
  trimmed?: number; // 止め忘れとして引いた秒数
}
// check = 確認を出したときの計測秒数、since = その時刻
export interface Away {
  check: number;
  since: number;
}

const keyOf = (mode: StudyMode) => `timer_running_${mode}`;

export const restoreTimer = (mode: StudyMode, uid: string | null): (SavedTimer & { finished: boolean }) | null => {
  try {
    const t = JSON.parse(localStorage.getItem(keyOf(mode)) ?? 'null') as SavedTimer | null;
    if (!t || t.uid !== uid || !(t.seconds >= 0)) return null;
    let { seconds, runSeconds, active } = t;
    let finished = false;
    if (active) {
      const limit = t.mode === 'countdown' ? t.target * 60 : Infinity;
      const step = Math.min(Math.max(0, Math.floor((Date.now() - t.at) / 1000)), Math.max(0, limit - seconds));
      seconds += step;
      runSeconds += step;
      if (seconds >= limit) {
        active = false;
        finished = true;
      }
    }
    return { ...t, seconds, runSeconds, active, finished };
  } catch {
    return null;
  }
};

export const saveTimer = (mode: StudyMode, t: Omit<SavedTimer, 'at'> | null) => {
  try {
    if (!t) localStorage.removeItem(keyOf(mode));
    else localStorage.setItem(keyOf(mode), JSON.stringify({ ...t, at: Date.now() }));
  } catch {
    // 保存できなくても計測は続ける
  }
};
