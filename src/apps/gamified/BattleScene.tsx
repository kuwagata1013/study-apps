// 週のボスとの戦闘の演出（学習を記録したとき、勉強した時間の分だけボスにダメージを与える）
// 冒険者が駆け寄って斬りつけ → ボスがゆれて体力が減る → 倒したときは撃破の演出。画面を押すと飛ばせる
// この間はほかのポップアップ（記録の内訳・レベルアップなど）を待たせ、終わってから順に出す
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { playSe } from '../../lib/sounds';
import { setDialogsPaused } from '../../lib/dialog';
import { formatMinutes } from './gameStatsUtils';
import type { Boss } from './weeklyBoss';
import './BattleScene.css';

export interface BattleInfo {
  key: number;
  boss: Boss;
  hp: number; // 体力（分）
  before: number; // 攻撃の前に与えていたダメージ（分）
  after: number; // 攻撃の後
}

type Phase = 'enter' | 'dash' | 'hit' | 'back' | 'down' | 'end';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const BattleScene: React.FC<{ battle: BattleInfo; hero: React.ReactNode; onDone: () => void }> = ({ battle, hero, onDone }) => {
  const { boss, hp, before, after } = battle;
  const damage = Math.max(0, after - before);
  const defeated = before < hp && after >= hp;
  const [phase, setPhase] = useState<Phase>('enter');
  const doneRef = useRef(false);
  const finish = useRef(onDone);
  finish.current = onDone;

  const end = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDialogsPaused(false);
    finish.current();
  };

  useEffect(() => {
    setDialogsPaused(true);
    const fast = reduced();
    const at = (ms: number, fn: () => void) => setTimeout(fn, fast ? ms / 3 : ms);
    const timers = [
      at(450, () => setPhase('dash')),
      at(700, () => {
        setPhase('hit');
        void playSe('se_attack');
      }),
      at(1150, () => setPhase('back'))
    ];
    if (defeated) {
      timers.push(
        at(1900, () => {
          setPhase('down');
          void playSe('se_boss_down');
          if (!fast) {
            confetti({ particleCount: 140, spread: 100, startVelocity: 45, origin: { x: 0.7, y: 0.5 }, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
          }
        }),
        at(4200, end)
      );
    } else {
      timers.push(at(3000, end));
    }
    return () => {
      timers.forEach(clearTimeout);
      // 途中で画面が消えても、ポップアップを止めたままにしない
      setDialogsPaused(false);
    };
    // 1回の戦闘につき1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.key]);

  const shown = phase === 'enter' || phase === 'dash' ? before : after;
  const left = Math.max(0, hp - shown);
  const ratio = hp > 0 ? left / hp : 0;
  const barColor = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';

  // 画面のいちばん上に出す（アプリの中の重なりの順に左右されないよう、body の直下に置く）
  return createPortal(
    <div
      className="battle-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/75 backdrop-blur-[2px] cursor-pointer"
      onClick={end}
      role="dialog"
      aria-label={`${boss.name}に ${formatMinutes(damage)} のダメージ${defeated ? '。撃破！' : ''}`}
    >
      <div className="w-[min(92vw,520px)] select-none">
        {/* ボスの名前と体力 */}
        <div className="mb-4 px-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-black text-white truncate">
              {boss.icon} {boss.name}
            </p>
            <p className="shrink-0 text-[11px] font-bold text-[#fdd69f]">
              HP {formatMinutes(left)} / {formatMinutes(hp)}
            </p>
          </div>
          <div className="mt-1.5 h-4 rounded-sm bg-black/70 border border-[#fdd69f]/40 overflow-hidden">
            <div className={`h-full transition-[width] duration-700 ease-out ${left === 0 ? 'bg-white/20' : barColor}`} style={{ width: `${ratio * 100}%` }} />
          </div>
        </div>

        {/* 戦う場面 */}
        <div className="battle-stage relative h-[220px] sm:h-[260px] rounded-xl overflow-hidden border border-[#fdd69f]/25">
          <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#2a1d12] to-transparent" />
          {/* 冒険者 */}
          <div className={`battle-hero absolute bottom-6 left-[12%] battle-hero--${phase}`}>{hero}</div>
          {/* ボス */}
          <div className={`battle-boss absolute bottom-8 right-[10%] battle-boss--${phase}`} aria-hidden>
            <span className="block text-[88px] sm:text-[110px] leading-none">{boss.icon}</span>
          </div>
          {/* 斬撃 */}
          {phase === 'hit' && <div className="battle-slash absolute bottom-16 right-[14%]" aria-hidden />}
          {/* ダメージの数字 */}
          {(phase === 'hit' || phase === 'back' || phase === 'down') && (
            <div className="battle-damage absolute right-[16%] bottom-[150px] sm:bottom-[180px] text-3xl sm:text-4xl font-black text-yellow-300" aria-hidden>
              -{formatMinutes(damage)}
            </div>
          )}
          {/* 撃破 */}
          {phase === 'down' && (
            <div className="battle-win absolute inset-0 flex items-center justify-center">
              <p className="text-4xl sm:text-5xl font-black text-[#fdd69f] tracking-widest">撃破！</p>
            </div>
          )}
        </div>

        <p className="mt-3 text-center text-[11px] text-white/50">
          {defeated ? 'ボスを倒しました！' : `勉強した ${formatMinutes(damage)} がダメージになりました`}（画面を押すと飛ばせます）
        </p>
      </div>
    </div>,
    document.body
  );
};

export default BattleScene;
