// 研究データの画面で使う図（ライブラリは使わず、HTML の棒で描く）
import React, { useState } from 'react';

// モードの色（どの図でも同じ。暗い背景で色覚の違いがあっても見分けられる組み合わせ）
export const MODE_COLORS = { simple: '#338ced', gamified: '#e76624' } as const;
export type ChartMode = keyof typeof MODE_COLORS;
export const MODE_NAMES: Record<ChartMode, string> = { simple: 'シンプル', gamified: 'ゲーム' };

export const shortTime = (seconds: number) => {
  const m = Math.round(seconds / 60);
  if (seconds > 0 && m === 0) return '1分未満';
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}時間${m % 60 ? `${m % 60}分` : ''}` : `${m}分`;
};

export const ModeMark: React.FC<{ mode: string }> = ({ mode }) =>
  mode === 'simple' || mode === 'gamified' ? (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: MODE_COLORS[mode] }} />
      {MODE_NAMES[mode]}
    </span>
  ) : (
    <span>{mode || '-'}</span>
  );

export interface TimeBucket {
  key: string;
  label: string; // 軸に出す短い名前（10/3）
  title: string; // くわしい名前（10月3日（金））
  simple: number; // 秒
  gamified: number;
  people: number;
}

// 目盛り：4本くらいに収まる、きりのよい間隔（分）
const STEPS = [5, 10, 15, 30, 60, 120, 180, 300, 600, 1200, 3000, 6000, 12000, 30000, 60000];
const axisOf = (maxSeconds: number) => {
  const max = maxSeconds / 60;
  const step = STEPS.find((x) => max / x <= 4) ?? STEPS[STEPS.length - 1];
  const count = Math.max(1, Math.ceil(max / step));
  return { max: step * count * 60, ticks: Array.from({ length: count + 1 }, (_, i) => i * step * 60) };
};

// 日（または週）ごとの勉強時間。モードを積み上げる
export const TimeChart: React.FC<{ buckets: TimeBucket[]; unit: string }> = ({ buckets, unit }) => {
  const [active, setActive] = useState<number | null>(null);
  const { max, ticks } = axisOf(Math.max(...buckets.map((b) => b.simple + b.gamified), 60));
  const every = Math.ceil(buckets.length / 8);
  const now = active === null ? null : buckets[active];
  const both = buckets.some((b) => b.simple) && buckets.some((b) => b.gamified);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-neutral-300 min-h-6">
        {now ? (
          <p>
            <strong className="text-white">{now.title}</strong>　合計 {shortTime(now.simple + now.gamified)}
            {both && `（シンプル ${shortTime(now.simple)}・ゲーム ${shortTime(now.gamified)}）`}・{now.people}人
          </p>
        ) : (
          (['simple', 'gamified'] as const).filter((m) => buckets.some((b) => b[m])).map((m) => <ModeMark key={m} mode={m} />)
        )}
      </div>
      <div className="mt-3 flex" onMouseLeave={() => setActive(null)}>
        <div className="relative w-14 shrink-0 h-52 text-xs text-neutral-400">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 translate-y-1/2 whitespace-nowrap" style={{ bottom: `${(t / max) * 100}%` }}>
              {t === 0 ? '0' : shortTime(t)}
            </span>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="relative h-52">
            {ticks.map((t) => (
              <span key={t} className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-neutral-600' : 'bg-neutral-800'}`} style={{ bottom: `${(t / max) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {buckets.map((b, i) => (
                <div
                  key={b.key}
                  tabIndex={0}
                  role="img"
                  aria-label={`${b.title} 合計${shortTime(b.simple + b.gamified)} シンプル${shortTime(b.simple)} ゲーム${shortTime(b.gamified)} ${b.people}人`}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  onClick={() => setActive(i)}
                  className={`flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-0.5 px-px outline-none ${active === i ? 'bg-white/10' : ''}`}
                >
                  {(['gamified', 'simple'] as const).map((m) =>
                    b[m] > 0 ? (
                      <span
                        key={m}
                        className="w-full max-w-6 shrink-0"
                        style={{
                          height: `max(2px, calc(${(b[m] / max) * 100}% - ${m === 'gamified' && b.simple ? 2 : 0}px))`,
                          background: MODE_COLORS[m],
                          borderRadius: m === 'gamified' || !b.gamified ? '4px 4px 0 0' : 0
                        }}
                      />
                    ) : null
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="relative h-6 mt-1 text-xs text-neutral-400">
            {buckets.map((b, i) =>
              i % every === 0 ? (
                <span key={b.key} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / buckets.length) * 100}%` }}>
                  {b.label}
                </span>
              ) : null
            )}
          </div>
        </div>
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-neutral-300 py-1">数字の表で見る</summary>
        <div className="mt-2 max-h-72 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="text-neutral-400">
              <tr>
                {[unit, 'シンプル', 'ゲーム', '合計', '人数'].map((h) => (
                  <th key={h} className="py-1.5 pr-4 font-normal whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.key} className="border-t border-neutral-800">
                  <td className="py-1.5 pr-4 whitespace-nowrap">{b.title}</td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{shortTime(b.simple)}</td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{shortTime(b.gamified)}</td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{shortTime(b.simple + b.gamified)}</td>
                  <td className="py-1.5 pr-4 whitespace-nowrap">{b.people}人</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
};

// 横の棒（名前・棒・数字）
export const BarRows: React.FC<{ rows: { key: string; name: React.ReactNode; value: number; text: string; color?: string }[] }> = ({ rows }) => {
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <div className="space-y-2.5">
      {rows.map((r) => (
        <div key={r.key} className="grid grid-cols-[6rem_1fr_6.5rem] items-center gap-3 text-sm">
          <span className="text-neutral-300 truncate">{r.name}</span>
          <span className="h-4">
            <span
              className="block h-full rounded-r"
              style={{ width: max > 0 ? `${(r.value / max) * 100}%` : 0, minWidth: r.value > 0 ? 2 : 0, background: r.color ?? '#338ced' }}
            />
          </span>
          <span className="text-white font-bold tabular-nums whitespace-nowrap">{r.text}</span>
        </div>
      ))}
    </div>
  );
};
