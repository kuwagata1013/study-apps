// タイマーの止め忘れ対策（両モード共通。研究条件をそろえるため、時間も文言も同じにする）
// - 加算で、何も操作がないまま CHECK_SECONDS 続いたら「まだ勉強していますか？」と確かめる
// - GRACE_SECONDS のあいだ返事がなければ止める。何分勉強したかは、戻ってきた本人が決める
// - 画面を閉じていた・スマホが眠っていた間に過ぎていたときも、開いたときに同じ扱いになる
// 減算は目標時間で自分から止まるので、確かめない
import { useEffect, useRef, useState } from 'react';
import { fireCheck, stopAlarm } from './timerAlarm';
import { trackEvent } from './researchEvents';
import type { Away } from './timerStore';

export const CHECK_SECONDS = 60 * 60;
export const GRACE_SECONDS = 10 * 60;
// 「ずっと勉強していた」を選べる上限（何日も開かなかったときに、とんでもない時間を記録しないように）
export const MAX_SECONDS = 12 * 60 * 60;

interface Options {
  active: boolean; // 計測中か
  countup: boolean;
  seconds: number; // 計測した秒数
  subject: string;
  initial?: { confirmed?: number; away?: Away | null };
  onStop: () => void; // 返事がないので計測を止める
}

export const useTimerGuard = ({ active, countup, seconds, subject, initial, onStop }: Options) => {
  const [confirmed, setConfirmed] = useState(initial?.confirmed ?? 0);
  const [away, setAway] = useState<Away | null>(initial?.away ?? null);
  const idle = seconds - confirmed;
  const watching = active && countup && !away;
  const asking = watching && idle >= CHECK_SECONDS && idle < CHECK_SECONDS + GRACE_SECONDS;
  const expired = watching && idle >= CHECK_SECONDS + GRACE_SECONDS;

  const secondsRef = useRef(seconds);
  const askingRef = useRef(asking);
  useEffect(() => {
    secondsRef.current = seconds;
    askingRef.current = asking || expired;
  }, [seconds, asking, expired]);

  // 開始・再開したとき（読み直して続きから始めたときは除く）と、画面に触ったときは「勉強している」とみなす
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      if (active) return;
    }
    if (active) setConfirmed(secondsRef.current);
  }, [active]);
  useEffect(() => {
    if (!watching) return;
    const touch = () => {
      if (!askingRef.current) setConfirmed(secondsRef.current);
    };
    document.addEventListener('pointerdown', touch, { passive: true });
    document.addEventListener('keydown', touch);
    return () => {
      document.removeEventListener('pointerdown', touch);
      document.removeEventListener('keydown', touch);
    };
  }, [watching]);

  useEffect(() => {
    if (!asking) return;
    fireCheck(subject);
    trackEvent('timer_check', { label: subject, seconds: secondsRef.current });
    return stopAlarm;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);

  useEffect(() => {
    if (!expired) return;
    const check = confirmed + CHECK_SECONDS;
    setAway({ check, since: Date.now() - (seconds - check) * 1000 });
    trackEvent('timer_autostop', { label: subject, seconds: check });
    onStop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expired]);

  return {
    confirmed,
    asking,
    away,
    keepGoing: () => setConfirmed(secondsRef.current),
    // 記録・リセットしたとき、止め忘れの時間を直し終えたとき
    clear: (at = 0) => {
      setAway(null);
      setConfirmed(at);
    }
  };
};
export type TimerGuard = ReturnType<typeof useTimerGuard>;
