// 戦績タブの「連続学習」「継続率」「学習の流れ（グラフ）」
import React, { useMemo, useState } from 'react';
import { ChevronDown, Flame, Gem, HelpCircle, Sprout, Brain, Footprints, Activity, Clock } from 'lucide-react';
import {
  CRYSTAL_STREAK_STEP,
  STREAK_BONUS_MAX,
  STREAK_BONUS_STEP,
  STREAK_MILESTONES,
  bestStreak,
  continuity,
  dayKey,
  formatMinutes,
  logDay,
  logTime,
  streakBonusRate,
  streakUntilYesterday,
  studyNow,
  studyStreak,
  weekStartOf,
  type StatsLog
} from './gameStatsUtils';
import { DAY_START_HOUR } from '../../lib/studyDay';

const card = 'bg-[#312117]/90 rounded-3xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20';

// ===== 連続学習 =====
export const StreakPanel: React.FC<{ logs: StatsLog[]; protectedDays: string[]; lifeTokens: number }> = ({
  logs,
  protectedDays,
  lifeTokens
}) => {
  const [open, setOpen] = useState(false);
  const streak = studyStreak(logs, protectedDays);
  const best = Math.max(streak, bestStreak(logs, protectedDays));
  const studiedToday = logs.some((l) => dayKey(logDay(l)) === dayKey(studyNow()));
  // 今日の連続ボーナス（昨日までの連続で決まる）と、明日のボーナス（今日学習した場合）
  const bonusToday = Math.round(streakBonusRate(streakUntilYesterday(logs, protectedDays)) * 100);
  const streakIfToday = studiedToday ? streak : streak + 1;
  const bonusTomorrow = Math.round(streakBonusRate(streakIfToday) * 100);
  const maxBonus = Math.round(STREAK_BONUS_MAX * 100);
  const daysToMaxBonus = Math.ceil(STREAK_BONUS_MAX / STREAK_BONUS_STEP);
  const toCrystal = CRYSTAL_STREAK_STEP - (streak % CRYSTAL_STREAK_STEP);
  const next = STREAK_MILESTONES.find((m) => m.days > streak);
  const prevDays = [...STREAK_MILESTONES].reverse().find((m) => m.days <= streak)?.days ?? 0;
  const reached = [...STREAK_MILESTONES].reverse().find((m) => m.days <= streak);
  const milestoneRatio = next ? ((streak - prevDays) / (next.days - prevDays)) * 100 : 100;

  return (
    <div className={`${card} space-y-4`}>
      <div className="flex items-center gap-4">
        <div className="relative w-20 h-20 shrink-0 rounded-2xl bg-gradient-to-br from-orange-500/30 to-[#312117] border border-orange-400/40 flex flex-col items-center justify-center">
          <Flame size={22} className={streak > 0 ? 'fill-orange-400 text-orange-400' : 'text-white/30'} />
          <span className="text-2xl font-black text-white leading-none mt-0.5">{streak}</span>
          <span className="text-[9px] font-bold text-white/60">日連続</span>
        </div>
        <div className="flex-1 min-w-0 space-y-1">
          <h3 className="text-sm font-black text-white">連続学習</h3>
          {reached && <p className="text-[11px] font-bold text-orange-300">🏅「{reached.name}」</p>}
          <p className="text-[11px] text-white/75">
            {studiedToday
              ? '今日の分は達成済み！ 明日も1分から続けよう'
              : streak > 0
                ? `今日学習すると ${streak + 1} 日連続に。今日中（午前${DAY_START_HOUR}時まで）に1回記録しよう`
                : '今日1回記録すれば、連続1日目のスタート！'}
          </p>
          <p className="text-[10px] text-white/50">これまでの最長：{best} 日</p>
        </div>
      </div>

      {/* 次の節目 */}
      {next && (
        <div>
          <div className="flex justify-between text-[10px] text-white/70">
            <span>
              次の節目 <span className="font-bold text-[#fdd69f]">{next.days}日「{next.name}」</span>
            </span>
            <span className="font-bold text-white">あと {next.days - streak} 日</span>
          </div>
          <div className="mt-1 h-2 w-full bg-[#4a3424] rounded-full overflow-hidden">
            <div className="h-full rounded-full bg-gradient-to-r from-orange-500 to-yellow-300" style={{ width: `${milestoneRatio}%` }} />
          </div>
        </div>
      )}

      {/* 続けるともらえるもの */}
      <div className="grid grid-cols-2 gap-2">
        <div className="p-3 rounded-2xl bg-[#1f140d] border border-[#fdd69f]/15">
          <p className="text-[10px] font-bold text-white/65 flex items-center gap-1">
            <Flame size={11} className="text-orange-400" /> 連続ボーナス
          </p>
          <p className="text-lg font-black text-orange-300">+{bonusToday}%</p>
          <p className="text-[10px] text-white/55">
            {bonusToday >= maxBonus ? `最大（+${maxBonus}%）！ 毎回の EXP が1.5倍` : `明日は +${bonusTomorrow}%（${daysToMaxBonus}日で最大 +${maxBonus}%）`}
          </p>
        </div>
        <div className="p-3 rounded-2xl bg-[#1f140d] border border-[#fdd69f]/15">
          <p className="text-[10px] font-bold text-white/65 flex items-center gap-1">
            <Gem size={11} className="text-cyan-300" /> ライフクリスタル
          </p>
          <p className="text-lg font-black text-cyan-300">× {lifeTokens}</p>
          <p className="text-[10px] text-white/55">次の1個まで あと {toCrystal} 日</p>
        </div>
      </div>

      {/* 連続学習ってなに？ なぜ大事？ */}
      <div className="rounded-2xl border border-[#fdd69f]/20 bg-[#1f140d]/70">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-xs font-bold text-[#fdd69f]"
        >
          <HelpCircle size={14} /> 連続学習ってなに？ どうして続けるといいの？
          <ChevronDown size={14} className={`ml-auto transition ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div className="px-3 pb-3 space-y-3 text-[11px] leading-relaxed text-white/80">
            <section className="space-y-1">
              <p className="font-black text-white">📅 数え方</p>
              <p>
                1日に1回でも学習を記録（1分以上）すると「学習した日」になります。それが毎日つながった日数が連続学習です。
                日付は<b className="text-[#fdd69f]">午前{DAY_START_HOUR}時</b>に切り替わるので、夜ふかしして0時を過ぎても、その日の分として数えます。
              </p>
              <p>
                1日休んでも、<b className="text-cyan-300">ライフクリスタル</b>を持っていれば自動で1個使って記録を守ります（次に開いたとき）。
              </p>
            </section>
            <section className="space-y-1">
              <p className="font-black text-white">🎁 続けるともらえるもの</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>
                  連続ボーナス：昨日までの連続1日ごとに、学習時間の EXP が +{Math.round(STREAK_BONUS_STEP * 100)}%（最大 +{maxBonus}%）。
                </li>
                <li>連続{CRYSTAL_STREAK_STEP}日ごとに、休んだ日を守るライフクリスタルが1個。</li>
                <li>節目の日数（{STREAK_MILESTONES.map((m) => m.days).join('・')}日）でバッジが変わります。</li>
              </ul>
            </section>
            <section className="space-y-2">
              <p className="font-black text-white">💡 どうして毎日続けるといいの？</p>
              <div className="flex gap-2">
                <Sprout size={16} className="shrink-0 text-emerald-400 mt-0.5" />
                <p>
                  <b className="text-white">習慣になる。</b>
                  同じ行動を毎日くり返すと、だんだん「やる気を出さなくても自然にできる」習慣に変わっていきます。
                  ある研究では、習慣になるまでにかかった日数は平均で<b className="text-[#fdd69f]">約66日</b>でした（人によって大きく違います）。
                </p>
              </div>
              <div className="flex gap-2">
                <Brain size={16} className="shrink-0 text-sky-400 mt-0.5" />
                <p>
                  <b className="text-white">忘れにくくなる。</b>
                  一度にまとめて長くやるより、日を分けて少しずつくり返すほうが記憶に残りやすいことがわかっています（分散学習）。
                  毎日ふれることで、前の日の内容を思い出すきっかけにもなります。
                </p>
              </div>
              <div className="flex gap-2">
                <Footprints size={16} className="shrink-0 text-orange-300 mt-0.5" />
                <p>
                  <b className="text-white">始めるのが楽になる。</b>
                  いちばん大変なのは「勉強を始めること」。5分だけでも毎日机に向かうと、取りかかるハードルが下がり、気づけば長く続けられるようになります。
                </p>
              </div>
              <p className="text-white/60">
                大事なのは長さより「毎日つなぐこと」。忙しい日は1分でも大丈夫。休んでしまっても、また今日から始めれば OK です。
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};

// ===== 継続率（輪のグラフ） =====
const Ring: React.FC<{ rate: number; color: string; label: string; sub: string }> = ({ rate, color, label, sub }) => {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center gap-1 min-w-0">
      <div className="relative w-20 h-20">
        <svg viewBox="0 0 80 80" className="w-20 h-20 -rotate-90" aria-hidden="true">
          <circle cx="40" cy="40" r={r} fill="none" stroke="#4a3424" strokeWidth="9" />
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${c * rate} ${c}`}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-base font-black text-white">{Math.round(rate * 100)}%</span>
      </div>
      <span className="text-[11px] font-bold text-white text-center">{label}</span>
      <span className="text-[10px] text-white/55 text-center">{sub}</span>
    </div>
  );
};

export const ContinuityPanel: React.FC<{ logs: StatsLog[] }> = ({ logs }) => {
  const week = continuity(logs, 7);
  const month = continuity(logs, 30);
  const all = continuity(logs, null);
  const message =
    all.total === 0
      ? '記録すると、学習した日の割合がここに出ます'
      : month.rate >= 0.8
        ? 'すばらしい！ ほとんど毎日学習できています'
        : month.rate >= 0.5
          ? '2日に1回以上のペース。あと少しで毎日の習慣に！'
          : '少しずつでも学習する日を増やしていこう';
  return (
    <div className={`${card} space-y-4`}>
      <div>
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Activity size={16} className="text-[#fdd69f]" /> 継続率（学習した日の割合）
        </h3>
        <p className="text-[10px] text-white/55 mt-1">始めてから日が浅いときは、始めた日から数えます</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Ring rate={week.rate} color="#34d399" label="直近7日" sub={`${week.studied} / ${week.total} 日`} />
        <Ring rate={month.rate} color="#fdd69f" label="直近30日" sub={`${month.studied} / ${month.total} 日`} />
        <Ring rate={all.rate} color="#7dd3fc" label="始めてから" sub={`${all.studied} / ${all.total} 日`} />
      </div>
      <p className="text-[11px] font-bold text-center text-[#fdd69f]">{message}</p>
    </div>
  );
};

// ===== 週ごとの学習時間（直近8週） =====
export const WeeklyTrend: React.FC<{ logs: StatsLog[] }> = ({ logs }) => {
  const weeks = useMemo(() => {
    const thisWeek = weekStartOf(studyNow());
    const list = Array.from({ length: 8 }, (_, i) => {
      const start = new Date(thisWeek);
      start.setDate(start.getDate() - (7 - i) * 7);
      return { key: dayKey(start), label: `${start.getMonth() + 1}/${start.getDate()}`, minutes: 0, days: new Set<string>() };
    });
    for (const l of logs) {
      const day = logDay(l);
      const w = list.find((x) => x.key === dayKey(weekStartOf(day)));
      if (w) {
        w.minutes += l.durationMinutes;
        w.days.add(dayKey(day));
      }
    }
    return list;
  }, [logs]);
  const max = Math.max(60, ...weeks.map((w) => w.minutes));
  // 先週までの平均（使い始める前の週は入れない）
  const before = weeks.slice(0, 7);
  const firstUsed = before.findIndex((w) => w.minutes > 0);
  const used = firstUsed < 0 ? [] : before.slice(firstUsed);
  const avg = used.length ? used.reduce((s, w) => s + w.minutes, 0) / used.length : 0;
  const H = 120;
  return (
    <div className={`${card} space-y-3`}>
      <h3 className="text-sm font-bold text-white flex items-center gap-2">
        <Activity size={16} className="text-[#fdd69f]" /> 週ごとの学習時間（直近8週）
      </h3>
      {avg > 0 && (
        <p className="text-[10px] text-white/65 flex items-center gap-1.5">
          <span className="inline-block w-4 border-t border-dashed border-sky-300" />
          先週までの1週間の平均 <b className="text-sky-300">{formatMinutes(avg)}</b>
        </p>
      )}
      <div className="relative">
        {avg > 0 && (
          <div className="absolute inset-x-0 border-t border-dashed border-sky-300/70 pointer-events-none" style={{ bottom: 34 + (avg / max) * H }} />
        )}
        <div className="grid grid-cols-8 gap-1.5 items-end" style={{ height: H + 34 }}>
          {weeks.map((w, i) => {
            const isThis = i === weeks.length - 1;
            return (
              <div key={w.key} className="flex flex-col items-center justify-end h-full gap-1 min-w-0" title={`${w.label}の週 ${formatMinutes(w.minutes)}・${w.days.size}日`}>
                <div
                  className={`w-full max-w-[28px] rounded-t-md ${isThis ? 'bg-gradient-to-t from-[#e0a65c] to-[#ffe9c7]' : 'bg-gradient-to-t from-[#7a5536] to-[#b98a5a]'}`}
                  style={{ height: w.minutes ? Math.max(4, (w.minutes / max) * H) : 2 }}
                />
                <span className={`text-[9px] font-bold leading-none ${isThis ? 'text-yellow-300' : 'text-white/55'}`}>{isThis ? '今週' : w.label}</span>
                <span className="text-[9px] text-white/40 leading-none">{w.days.size}日</span>
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-[10px] text-white/50">棒の下の数字は、その週に学習した日数です。日付はその週の月曜日。</p>
    </div>
  );
};

// ===== 学習した時間帯 =====
const SLOTS = [
  { label: '朝', range: '4〜9時', from: 4, to: 9 },
  { label: '昼', range: '9〜15時', from: 9, to: 15 },
  { label: '夕方', range: '15〜19時', from: 15, to: 19 },
  { label: '夜', range: '19〜23時', from: 19, to: 23 },
  { label: '深夜', range: '23〜4時', from: 23, to: 28 }
];
export const TimeOfDay: React.FC<{ logs: StatsLog[] }> = ({ logs }) => {
  const slots = useMemo(() => {
    const out = SLOTS.map((s) => ({ ...s, minutes: 0 }));
    for (const l of logs) {
      // 記録した時刻は学習を終えた時刻なので、学習時間ぶん戻して始めた時刻で分ける
      const start = new Date(logTime(l).getTime() - l.durationMinutes * 60000);
      const h = start.getHours() < 4 ? start.getHours() + 24 : start.getHours();
      const slot = out.find((s) => h >= s.from && h < s.to);
      if (slot) slot.minutes += l.durationMinutes;
    }
    return out;
  }, [logs]);
  const total = slots.reduce((s, x) => s + x.minutes, 0);
  const top = total ? [...slots].sort((a, b) => b.minutes - a.minutes)[0] : null;
  return (
    <div className={`${card} space-y-3`}>
      <h3 className="text-sm font-bold text-white flex items-center gap-2">
        <Clock size={16} className="text-[#fdd69f]" /> 学習した時間帯
      </h3>
      {total === 0 ? (
        <p className="text-xs text-white/50 text-center py-4">まだ記録がありません</p>
      ) : (
        <>
          <div className="space-y-2">
            {slots.map((s) => (
              <div key={s.label} className="flex items-center gap-2 text-[11px]">
                <span className="w-16 shrink-0 font-bold text-white">
                  {s.label}
                  <span className="block text-[9px] font-normal text-white/45">{s.range}</span>
                </span>
                <div className="flex-1 h-3 bg-[#4a3424] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${s === top ? 'bg-[#fdd69f]' : 'bg-[#b98a5a]'}`}
                    style={{ width: `${(s.minutes / total) * 100}%` }}
                  />
                </div>
                <span className="w-16 shrink-0 text-right text-white/70">{formatMinutes(s.minutes)}</span>
              </div>
            ))}
          </div>
          {top && (
            <p className="text-[11px] text-center text-[#fdd69f] font-bold">
              いちばん多いのは「{top.label}」。毎日同じ時間帯に学習すると習慣にしやすくなります
            </p>
          )}
        </>
      )}
    </div>
  );
};
