import React, { useState } from 'react';
import { Clock } from 'lucide-react';
import type { Away } from '../lib/timerStore';
import { GRACE_SECONDS, MAX_SECONDS, type TimerGuard } from '../lib/useTimerGuard';
import DialogFrame, { DIALOG_STYLES } from './DialogFrame';

type Theme = 'game' | 'light';

export const minutesText = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`;
};
const clockText = (ms: number) => {
  const d = new Date(ms);
  const time = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? time : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
};

// 何分勉強したかを選ぶ（増やせるのは、実際に過ぎた時間まで）
const TimePicker: React.FC<{ theme: Theme; value: number; max: number; onChange: (v: number) => void }> = ({ theme, value, max, onChange }) => {
  const s = DIALOG_STYLES[theme];
  const maxMin = Math.floor(max / 60);
  const min = Math.floor(value / 60);
  // いちばん上まで動かしたら、端数の秒も残す
  const set = (m: number) => onChange(m >= maxMin ? max : Math.max(0, m) * 60);
  const step = `h-11 text-sm font-black disabled:opacity-35 ${s.cancel}`;
  return (
    <div className={`mt-4 p-4 ${s.box}`}>
      <p className={`text-3xl font-black ${s.accent}`} aria-live="polite">
        {minutesText(value)}
      </p>
      <input
        type="range"
        min={0}
        max={maxMin}
        value={min}
        onChange={(e) => set(Number(e.target.value))}
        aria-label="勉強した時間（分）"
        aria-valuetext={minutesText(value)}
        className={`mt-3 w-full h-6 ${theme === 'game' ? 'accent-[#fdd69f]' : 'accent-gray-900'}`}
      />
      <div className="mt-2 grid grid-cols-4 gap-2">
        {[-10, -1, 1, 10].map((d) => (
          <button key={d} type="button" className={step} disabled={d < 0 ? min <= 0 : value >= max} onClick={() => set(min + d)}>
            {d > 0 ? `＋${d}分` : `−${-d}分`}
          </button>
        ))}
      </div>
    </div>
  );
};

const AwayDialog: React.FC<{ theme: Theme; away: Away; onDone: (seconds: number, full: number, resume: boolean) => void }> = ({ theme, away, onDone }) => {
  const s = DIALOG_STYLES[theme];
  const [full] = useState(() => Math.max(away.check, Math.min(MAX_SECONDS, away.check + Math.floor((Date.now() - away.since) / 1000))));
  const [value, setValue] = useState(away.check);
  return (
    <DialogFrame theme={theme} labelledBy="timer-away-title" wide onCancel={() => undefined}>
      <h2 id="timer-away-title" className="text-lg font-black">
        タイマーを止めておきました
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-left">
        {clockText(away.since)} に確かめましたが、返事がありませんでした。
        <br />
        <strong>ほんとうに勉強した時間</strong>を教えてください。
      </p>
      <TimePicker theme={theme} value={value} max={full} onChange={setValue} />
      {value < full && (
        <button type="button" onClick={() => setValue(full)} className={`mt-2 w-full py-2.5 text-xs font-bold ${s.cancel}`}>
          ずっと勉強していた（{minutesText(full)}）
        </button>
      )}
      <button data-autofocus onClick={() => onDone(value, full, false)} className={`mt-4 w-full py-3.5 text-sm font-black ${s.ok}`}>
        この時間にする
      </button>
      <button onClick={() => onDone(value, full, true)} className={`mt-2 w-full py-3 text-sm font-bold ${s.cancel}`}>
        この時間から、つづけて計測する
      </button>
    </DialogFrame>
  );
};

// 止め忘れの確認と、返事がなかったときの時間の直し
export const TimerGuardDialogs: React.FC<{
  theme: Theme;
  guard: TimerGuard;
  seconds: number;
  subject: string;
  onPause: () => void; // 「もう終わった」：止めて、時間を直す画面を出す
  onFix: (seconds: number, full: number, resume: boolean) => void;
}> = ({ theme, guard, seconds, subject, onPause, onFix }) => {
  const s = DIALOG_STYLES[theme];
  if (guard.away) return <AwayDialog theme={theme} away={guard.away} onDone={onFix} />;
  if (!guard.asking) return null;
  return (
    <DialogFrame theme={theme} labelledBy="timer-check-title" onCancel={guard.keepGoing}>
      <div className={`w-14 h-14 mx-auto rounded-full flex items-center justify-center ${s.icon}`}>
        <Clock size={28} />
      </div>
      <h2 id="timer-check-title" className="mt-3 text-lg font-black">
        まだ勉強していますか？
      </h2>
      <p className={`mt-1 text-sm font-bold ${s.sub}`}>
        {subject}　{minutesText(seconds)}
      </p>
      <button data-autofocus onClick={guard.keepGoing} className={`mt-4 w-full py-3.5 text-sm font-black ${s.ok}`}>
        はい、つづけます
      </button>
      <button onClick={onPause} className={`mt-2 w-full py-3 text-sm font-bold ${s.cancel}`}>
        もう終わっています
      </button>
      <p className={`mt-3 text-xs leading-relaxed text-balance ${s.sub}`}>{GRACE_SECONDS / 60}分のあいだ返事がなければ、タイマーを止めます</p>
    </DialogFrame>
  );
};

// 一時停止中に、自分で時間を短くする（止め忘れに気づいたとき）
export const TrimTimeDialog: React.FC<{ theme: Theme; seconds: number; onFix: (seconds: number) => void; onClose: () => void }> = ({ theme, seconds, onFix, onClose }) => {
  const s = DIALOG_STYLES[theme];
  const [value, setValue] = useState(seconds);
  return (
    <DialogFrame theme={theme} labelledBy="timer-trim-title" wide onCancel={onClose}>
      <h2 id="timer-trim-title" className="text-lg font-black">
        時間を短くする
      </h2>
      <p className="mt-2 text-sm leading-relaxed">止め忘れていた分を引いて、ほんとうに勉強した時間にしてください。</p>
      <TimePicker theme={theme} value={value} max={seconds} onChange={setValue} />
      <button data-autofocus disabled={value >= seconds} onClick={() => onFix(value)} className={`mt-4 w-full py-3.5 text-sm font-black disabled:opacity-40 ${s.ok}`}>
        この時間にする
      </button>
      <button onClick={onClose} className={`mt-2 w-full py-3 text-sm font-bold ${s.cancel}`}>
        やめる
      </button>
    </DialogFrame>
  );
};

// タイマー以外の画面を見ているときも、計測中だとわかるように出す帯。押すとタイマーに戻る
export const RunningBar: React.FC<{ theme: Theme; subject: string; time: string; active: boolean; onOpen: () => void }> = ({ theme, subject, time, active, onOpen }) => (
  <button
    onClick={onOpen}
    className={`w-full mb-3 px-4 py-3 flex items-center justify-between gap-3 text-sm font-bold rounded-xl ${
      theme === 'game' ? 'bg-[#fdd69f] text-[#312117]' : active ? 'bg-gray-900 text-white' : 'bg-amber-100 text-amber-900'
    }`}
  >
    <span className="min-w-0 truncate">
      {active ? '計測中' : 'まだ記録していません'}　{subject}　<span className="font-mono">{time}</span>
    </span>
    <span className="shrink-0 underline underline-offset-4">タイマーを開く</span>
  </button>
);
