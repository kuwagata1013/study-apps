// ゲーム版「クエスト」タブの「週のボス」：自分のボスと、グループのみんなで挑むボス
import React, { useEffect, useState } from 'react';
import { Gamepad2, Gift, Swords, UsersRound } from 'lucide-react';
import { fetchMembers, fetchMyGroups, type Group } from '../../lib/groups';
import type { PlayerProfile } from '../../lib/players';
import { formatMinutes, studyNow, weekStartOf } from './gameStatsUtils';
import { weekMinutesOf } from './PlayerRanking';
import { BOSS_STILL_URL } from './battleSprites';
import { BOSS_HP_MAX, BOSS_HP_MIN, BOSS_REWARD_EXP, bossOfWeek, RAID_HP_PER_MEMBER, type BossWeek } from './weeklyBoss';

// 体力のバー（残り）
const HpBar: React.FC<{ hp: number; damage: number; small?: boolean }> = ({ hp, damage, small }) => {
  const left = Math.max(0, hp - damage);
  const ratio = hp > 0 ? left / hp : 0;
  const color = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';
  return (
    <div className={`relative ${small ? 'h-3' : 'h-5'} rounded-sm bg-black/60 border border-[#fdd69f]/30 overflow-hidden`}>
      <div className={`h-full transition-all duration-700 ${left === 0 ? 'bg-white/20' : color}`} style={{ width: `${ratio * 100}%` }} />
      {!small && (
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white [text-shadow:0_1px_0_rgba(0,0,0,0.8)]">
          {left === 0 ? '撃破！' : `HP ${formatMinutes(left)} / ${formatMinutes(hp)}`}
        </span>
      )}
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

// グループのみんなで挑む（メンバーの今週の勉強時間の合計がダメージ）
const GroupRaids: React.FC<{ uid: string }> = ({ uid }) => {
  const [raids, setRaids] = useState<{ group: Group; members: PlayerProfile[] }[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const groups = await fetchMyGroups(uid);
        const list = await Promise.all(groups.map(async (group) => ({ group, members: await fetchMembers(group).catch(() => []) })));
        if (!cancelled) setRaids(list);
      } catch (e) {
        console.warn('グループを読み込めませんでした:', e);
        if (!cancelled) setRaids([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const boss = bossOfWeek(weekStartOf(studyNow()));
  if (raids === null) return <p className="text-[11px] text-white/50">グループを読み込み中…</p>;
  if (raids.length === 0)
    return <p className="text-[11px] text-white/55 leading-relaxed">グループに入ると、メンバーみんなの勉強時間を合わせてボスに挑めます（フレンドタブの「グループ」から）。</p>;
  return (
    <div className="space-y-2">
      {raids.map(({ group, members }) => {
        const count = Math.max(1, group.members.length);
        const hp = RAID_HP_PER_MEMBER * count;
        const contributions = members.map((p) => ({ p, m: weekMinutesOf(p) })).sort((a, b) => b.m - a.m);
        const damage = contributions.reduce((a, c) => a + c.m, 0);
        const top = contributions.filter((c) => c.m > 0).slice(0, 3);
        return (
          <div key={group.code} className="rounded-lg border border-[#fdd69f]/20 bg-black/20 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-black text-white truncate">
                {boss.icon} {group.name}（{count}人）
              </p>
              <p className="shrink-0 text-[10px] font-bold text-[#fdd69f]/80">
                {damage >= hp ? '撃破！' : `${formatMinutes(damage)} / ${formatMinutes(hp)}`}
              </p>
            </div>
            <HpBar hp={hp} damage={damage} small />
            {top.length > 0 && (
              <p className="text-[10px] text-white/55 truncate">
                活躍：{top.map((c) => `${c.p.name || '冒険者'} ${formatMinutes(c.m)}`).join('・')}
              </p>
            )}
          </div>
        );
      })}
      <p className="text-[10px] text-white/40">体力は1人あたり {formatMinutes(RAID_HP_PER_MEMBER)}。みんなの今週の勉強時間の合計がダメージになります。</p>
    </div>
  );
};

export const BossPanel: React.FC<{
  uid: string | null;
  current: BossWeek;
  previous: BossWeek;
  onClaim: (week: BossWeek, el: HTMLElement) => void;
  onPlayBreak?: () => void; // 休憩バトル（試作）を開く
}> = ({ uid, current, previous, onClaim, onPlayBreak }) => (
  <div className="relative bg-[#312117]/90 rounded-xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20 space-y-3">
    <h2 className="text-base font-bold text-white flex items-center gap-2">
      <Swords size={18} className="text-[#fdd69f]" /> 週のボス
    </h2>
    {previous.defeated && !previous.claimed && <BossCard week={previous} label="先週のボス" onClaim={onClaim} />}
    <BossCard week={current} label="今週のボス（月曜の朝4時に入れかわります）" onClaim={onClaim} />
    {onPlayBreak && (
      <button
        type="button"
        onClick={onPlayBreak}
        className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#fdd69f]/40 bg-[#fdd69f]/10 px-3 py-2.5 text-sm font-black text-[#fdd69f] hover:bg-[#fdd69f]/20"
      >
        <Gamepad2 size={16} /> 休憩バトル（試作）
        <span className="text-[10px] font-bold text-[#fdd69f]/60">90秒のタイミングゲーム</span>
      </button>
    )}
    <p className="text-[10px] text-white/40 leading-relaxed">
      体力は、前の2週の勉強時間の平均より少し多めです（{formatMinutes(BOSS_HP_MIN)}〜{formatMinutes(BOSS_HP_MAX)}）。
    </p>
    {uid && (
      <div className="pt-1 space-y-2">
        <h3 className="text-xs font-bold text-[#fdd69f] flex items-center gap-1.5">
          <UsersRound size={14} /> みんなで討伐
        </h3>
        <GroupRaids uid={uid} />
      </div>
    )}
  </div>
);

export default BossPanel;
