// ゲーム版「クエスト」タブの「週のボス」
import React from 'react';
import { Gift, Swords } from 'lucide-react';
import { formatMinutes } from './gameStatsUtils';
import { BOSS_STILL_URL } from './battleSprites';
import { BOSS_HP_MAX, BOSS_HP_MIN, BOSS_REWARD_EXP, type BossWeek } from './weeklyBoss';

// 体力のバー（残り）
const HpBar: React.FC<{ hp: number; damage: number }> = ({ hp, damage }) => {
  const left = Math.max(0, hp - damage);
  const ratio = hp > 0 ? left / hp : 0;
  const color = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';
  return (
    <div className="relative h-5 rounded-sm bg-black/60 border border-[#fdd69f]/30 overflow-hidden">
      <div className={`h-full transition-all duration-700 ${left === 0 ? 'bg-white/20' : color}`} style={{ width: `${ratio * 100}%` }} />
      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white [text-shadow:0_1px_0_rgba(0,0,0,0.8)]">
        {left === 0 ? '撃破！' : `HP ${formatMinutes(left)} / ${formatMinutes(hp)}`}
      </span>
    </div>
  );
};

const BossCard: React.FC<{ week: BossWeek; label: string; onClaim: (week: BossWeek, el: HTMLElement) => void }> = ({ week, label, onClaim }) => {
  const { boss, hp, damage, defeated, claimed, daysLeft } = week;
  const left = Math.max(0, hp - damage);
  return (
    <div
      className={`rounded-lg border px-3.5 py-3 space-y-2.5 ${
        defeated && !claimed ? 'bg-gradient-to-r from-[#5a4029] to-[#3a281b] border-[#fdd69f]/70' : 'bg-gradient-to-r from-[#4a3424]/80 to-[#312117]/80 border-[#fdd69f]/25'
      }`}
    >
      <div className="flex items-center gap-3">
        <img
          src={BOSS_STILL_URL}
          alt=""
          aria-hidden
          draggable={false}
          className={`w-[90px] h-auto shrink-0 select-none [image-rendering:pixelated] ${defeated ? 'grayscale opacity-50' : 'boss-idle'}`}
        />
        <div className="flex-1 min-w-0">
          <p className="text-[10px] font-bold text-[#fdd69f]/70">{label}</p>
          <p className="text-sm font-black text-white leading-snug">{boss.name}</p>
          <p className="text-[10px] text-white/55 leading-snug">{boss.note}</p>
        </div>
      </div>
      <HpBar hp={hp} damage={damage} />
      <div className="flex items-center justify-between gap-2 min-h-[30px]">
        <p className="text-[11px] text-white/70 leading-snug">
          {defeated
            ? claimed
              ? '倒しました。報酬は受け取り済みです'
              : '倒しました！ 報酬を受け取りましょう'
            : daysLeft > 0
              ? `今週の勉強時間 ${formatMinutes(damage)} がダメージに。あと ${formatMinutes(left)}（残り${daysLeft}日）`
              : '倒せませんでした'}
        </p>
        {defeated && !claimed && (
          <button
            onClick={(e) => onClaim(week, e.currentTarget)}
            className="quest-claim-btn shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#fdd69f] hover:bg-[#ffe3b8] text-[#312117] text-[11px] font-black"
          >
            <Gift size={13} /> 受け取る +{BOSS_REWARD_EXP}
          </button>
        )}
      </div>
    </div>
  );
};

export const BossPanel: React.FC<{
  current: BossWeek;
  previous: BossWeek;
  onClaim: (week: BossWeek, el: HTMLElement) => void;
}> = ({ current, previous, onClaim }) => (
  <div className="relative bg-[#312117]/90 rounded-xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20 space-y-3">
    <h2 className="text-base font-bold text-white flex items-center gap-2">
      <Swords size={18} className="text-[#fdd69f]" /> 週のボス
    </h2>
    {previous.defeated && !previous.claimed && <BossCard week={previous} label="先週のボス" onClaim={onClaim} />}
    <BossCard week={current} label="今週のボス（月曜の朝4時に入れかわります）" onClaim={onClaim} />
    <p className="text-[10px] text-white/40 leading-relaxed">
      体力は、前の2週の勉強時間の平均より少し多めです（{formatMinutes(BOSS_HP_MIN)}〜{formatMinutes(BOSS_HP_MAX)}）。
    </p>
  </div>
);

export default BossPanel;
