// 週のボスとの戦闘の演出（学習を記録したとき、勉強した時間の分だけボスにダメージを与える）
// 冒険者が踏みこんで剣で斬る → ボスが光ってゆれ、体力が減る →
//   倒したとき：ボスが消えて「撃破！」
//   倒しきれないとき：ボスがためてビームで反撃 → 冒険者がたえる
// 画面を押すと飛ばせる。この間はほかのポップアップ（記録の内訳・レベルアップなど）を待たせ、終わってから順に出す
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { playSe } from '../../lib/sounds';
import { setDialogsPaused } from '../../lib/dialog';
import { formatMinutes } from './gameStatsUtils';
import type { Boss } from './weeklyBoss';
import {
  BOSS_BEAM,
  BOSS_BEAM_FROM,
  BOSS_IDLE,
  HERO_ATTACK,
  HERO_HIT_FRAME,
  HERO_IDLE,
  type SpriteSheet
} from './battleSprites';
import './BattleScene.css';

export interface BattleInfo {
  key: number;
  boss: Boss;
  hp: number; // 体力（分）
  before: number; // 攻撃の前に与えていたダメージ（分）
  after: number; // 攻撃の後
}

type Phase = 'enter' | 'attack' | 'hit' | 'recover' | 'down' | 'counter' | 'endure' | 'end';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// コマ割り画像を順に映す。loop でなければ最後のコマで止まる。frame を知らせる（攻撃が当たる瞬間などに使う）
const Sprite: React.FC<{
  sheet: SpriteSheet;
  scale: string; // CSS の倍率（例：var(--k)）
  loop?: boolean;
  speed?: number;
  onFrame?: (frame: number) => void;
  className?: string;
}> = ({ sheet, scale, loop = true, speed = 1, onFrame, className }) => {
  const [frame, setFrame] = useState(0);
  const onFrameRef = useRef(onFrame);
  useLayoutEffect(() => {
    onFrameRef.current = onFrame;
  });
  useEffect(() => {
    let raf = 0;
    let last = -1;
    const start = performance.now();
    const tick = (now: number) => {
      const raw = Math.floor(((now - start) / 1000) * sheet.fps * speed);
      const f = loop ? raw % sheet.frames : Math.min(sheet.frames - 1, raw);
      if (f !== last) {
        last = f;
        setFrame(f);
        onFrameRef.current?.(f);
      }
      if (loop || raw < sheet.frames - 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [sheet, loop, speed]);
  const col = frame % sheet.cols;
  const row = Math.floor(frame / sheet.cols);
  const rows = Math.ceil(sheet.frames / sheet.cols);
  return (
    <div
      className={className}
      style={{
        width: `calc(${sheet.fw}px * ${scale})`,
        height: `calc(${sheet.fh}px * ${scale})`,
        backgroundImage: `url(${sheet.src})`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `calc(${sheet.fw * sheet.cols}px * ${scale}) calc(${sheet.fh * rows}px * ${scale})`,
        backgroundPosition: `calc(${-col * sheet.fw}px * ${scale}) calc(${-row * sheet.fh}px * ${scale})`,
        imageRendering: 'pixelated'
      }}
    />
  );
};

// background：戦う場面の背景（ゲーム画面と同じ森の景色を渡す）
export const BattleScene: React.FC<{ battle: BattleInfo; onDone: () => void; background?: React.ReactNode }> = ({ battle, onDone, background }) => {
  const { boss, hp, before, after } = battle;
  const damage = Math.max(0, after - before);
  const defeated = before < hp && after >= hp;
  const [phase, setPhase] = useState<Phase>('enter');
  const doneRef = useRef(false);
  const finish = useRef(onDone);
  useLayoutEffect(() => {
    finish.current = onDone;
  });
  const fast = useRef(reduced()).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const at = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, fast ? ms / 3 : ms));

  const end = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDialogsPaused(false);
    finish.current();
  };

  useEffect(() => {
    setDialogsPaused(true);
    at(500, () => setPhase('attack'));
    const list = timers.current;
    return () => {
      list.forEach(clearTimeout);
      // 途中で画面が消えても、ポップアップを止めたままにしない
      setDialogsPaused(false);
    };
    // 1回の戦闘につき1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.key]);

  // 斬った瞬間：ボスが光ってゆれ、ダメージの数字と体力の減り
  const onHeroFrame = (f: number) => {
    if (phase === 'attack' && f >= HERO_HIT_FRAME) {
      setPhase('hit');
      void playSe('se_attack');
    }
  };
  // 攻撃が終わったら：倒した → 撃破／倒しきれない → 反撃
  const onAttackEnd = (f: number) => {
    if (f < HERO_ATTACK.frames - 1 || (phase !== 'hit' && phase !== 'attack')) return;
    setPhase('recover');
    if (defeated) {
      at(350, () => {
        setPhase('down');
        void playSe('se_boss_down');
        if (!fast) confetti({ particleCount: 140, spread: 100, startVelocity: 45, origin: { x: 0.7, y: 0.5 }, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
      });
      at(2600, end);
    } else {
      at(500, () => setPhase('counter'));
    }
  };
  const onBeamFrame = (f: number) => {
    if (phase === 'counter' && f >= BOSS_BEAM_FROM) {
      setPhase('endure');
      void playSe('se_boss_beam');
    }
    if (f >= BOSS_BEAM.frames - 1 && !doneRef.current) at(700, end);
  };

  const shownDamage = phase === 'enter' || phase === 'attack' ? before : after;
  const left = Math.max(0, hp - shownDamage);
  const ratio = hp > 0 ? left / hp : 0;
  const barColor = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';
  const heroAttacking = phase === 'attack' || phase === 'hit';
  const bossBeaming = phase === 'counter' || phase === 'endure';

  // 画面のいちばん上に出す（アプリの中の重なりの順に左右されないよう、body の直下に置く）
  return createPortal(
    <div
      className="battle-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-[2px] cursor-pointer"
      onClick={end}
      role="dialog"
      aria-label={`${boss.name}に ${formatMinutes(damage)} のダメージ${defeated ? '。撃破！' : ''}`}
    >
      <div className="w-[min(94vw,560px)] select-none">
        {/* ボスの名前と体力 */}
        <div className="mb-3 px-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-black text-white truncate">{boss.name}</p>
            <p className="shrink-0 text-[11px] font-bold text-[#fdd69f]">
              HP {formatMinutes(left)} / {formatMinutes(hp)}
            </p>
          </div>
          <div className="mt-1.5 h-4 rounded-sm bg-black/70 border border-[#fdd69f]/40 overflow-hidden">
            <div className={`h-full transition-[width] duration-700 ease-out ${left === 0 ? 'bg-white/20' : barColor}`} style={{ width: `${ratio * 100}%` }} />
          </div>
        </div>

        {/* 戦う場面。--k はコマの表示倍率（スマホは小さめ） */}
        <div className="battle-stage relative h-[210px] sm:h-[260px] rounded-xl overflow-hidden border border-[#fdd69f]/25 [--k:0.6] sm:[--k:0.7]">
          {/* 背景：ゲーム画面の森を半分の大きさで映す（景色は止めておく） */}
          {background && (
            <div className="absolute left-0 bottom-0 w-[200%] h-[200%] origin-bottom-left scale-50 pointer-events-none" aria-hidden>
              {background}
            </div>
          )}
          <div className="absolute inset-0 bg-black/15 pointer-events-none" />

          {/* ボス（右）：右下にそろえる。ビームはコマの左端まで伸びる */}
          <div className={`battle-boss absolute bottom-[14px] -right-[4%] battle-boss--${phase}`} aria-hidden>
            {bossBeaming ? (
              <Sprite key="beam" sheet={BOSS_BEAM} scale="var(--k)" loop={false} onFrame={onBeamFrame} />
            ) : (
              <Sprite key="idle" sheet={BOSS_IDLE} scale="var(--k)" />
            )}
          </div>

          {/* 冒険者（左）：攻撃のときは前へ踏みこむ */}
          <div className={`battle-hero absolute bottom-[10px] -left-[2%] sm:left-[6%] battle-hero--${phase}`} aria-hidden>
            {heroAttacking ? (
              <Sprite
                key="attack"
                sheet={HERO_ATTACK}
                scale="var(--k)"
                loop={false}
                onFrame={(f) => {
                  onHeroFrame(f);
                  onAttackEnd(f);
                }}
              />
            ) : (
              <Sprite key="idle" sheet={HERO_IDLE} scale="var(--k)" />
            )}
          </div>

          {/* ダメージの数字 */}
          {(phase === 'hit' || phase === 'recover' || phase === 'down') && (
            <div className="battle-damage absolute right-[18%] top-[14%] text-3xl sm:text-4xl font-black text-yellow-300" aria-hidden>
              -{formatMinutes(damage)}
            </div>
          )}
          {/* 反撃をたえた */}
          {phase === 'endure' && (
            <div className="battle-endure absolute left-[6%] top-[12%] text-lg sm:text-xl font-black text-sky-200" aria-hidden>
              たえた！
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
          {defeated
            ? 'ボスを倒しました！'
            : phase === 'counter' || phase === 'endure'
              ? 'ボスの反撃！ でも冒険者はたえた'
              : `勉強した ${formatMinutes(damage)} がダメージになります`}
          （画面を押すと飛ばせます）
        </p>
      </div>
    </div>,
    document.body
  );
};

export default BattleScene;
