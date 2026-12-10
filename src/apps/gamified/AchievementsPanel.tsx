// ゲーム版「戦績」タブの実績一覧（分類ごと。取ったものは色つき、まだのものは進み具合）
import React from 'react';
import { Medal } from 'lucide-react';
import { ACHIEVEMENTS, CATEGORY_LABEL, isUnlocked, type AchievementCategory, type AchievementStats } from './achievements';

const ORDER: AchievementCategory[] = ['time', 'day', 'focus', 'variety', 'habit', 'quest', 'boss'];

export const AchievementsPanel: React.FC<{ stats: AchievementStats }> = ({ stats }) => {
  const got = ACHIEVEMENTS.filter((a) => isUnlocked(a, stats)).length;
  return (
    <div className="bg-[#312117]/90 rounded-xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-white flex items-center gap-2">
          <Medal size={18} className="text-[#fdd69f]" /> 実績
        </h2>
        <p className="text-xs font-black text-[#fdd69f]">
          {got} / {ACHIEVEMENTS.length}
        </p>
      </div>
      <div className="h-2 rounded-full bg-black/50 overflow-hidden">
        <div className="h-full bg-[#fdd69f] transition-all" style={{ width: `${(got / ACHIEVEMENTS.length) * 100}%` }} />
      </div>
      {ORDER.map((cat) => {
        const list = ACHIEVEMENTS.filter((a) => a.category === cat);
        return (
          <section key={cat} className="space-y-1.5">
            <h3 className="text-[11px] font-bold text-[#fdd69f]/80">{CATEGORY_LABEL[cat]}</h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {list.map((a) => {
                const value = Math.min(a.target, a.value(stats));
                const done = value >= a.target;
                return (
                  <li
                    key={a.id}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border ${
                      done ? 'bg-gradient-to-r from-[#5a4029] to-[#3a281b] border-[#fdd69f]/60' : 'bg-black/20 border-white/10'
                    }`}
                  >
                    <span className={`text-2xl leading-none select-none ${done ? '' : 'grayscale opacity-40'}`} aria-hidden>
                      {a.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs font-black leading-snug ${done ? 'text-white' : 'text-white/60'}`}>
                        {a.name}
                        {done && <span className="sr-only">（取得済み）</span>}
                      </p>
                      <p className="text-[10px] text-white/50 leading-snug">{a.description}</p>
                      {!done && (
                        <div className="mt-1 flex items-center gap-1.5">
                          <div className="flex-1 h-1.5 rounded-full bg-black/50 overflow-hidden">
                            <div className="h-full bg-[#c98a3e]" style={{ width: `${(value / a.target) * 100}%` }} />
                          </div>
                          <span className="shrink-0 text-[9px] font-bold text-white/50">
                            {value}/{a.target}
                            {a.unit}
                          </span>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
};

export default AchievementsPanel;
