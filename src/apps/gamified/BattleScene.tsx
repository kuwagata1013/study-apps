// 週のボスとの戦闘の演出（学習を記録したとき、勉強した時間の分だけボスにダメージを与える）
// キャラは止まった絵1枚ずつ。動きはすべてプログラム（CSS）で付ける：
//   ため → 残像を残して踏みこむ → 斬撃・火花・画面のゆれ（当たった瞬間に少し止める） → 元の位置へ戻る
//   倒したとき：ボスが点滅して光の粒になってくずれる →「撃破！」
//   倒しきれないとき：ボスが震えて光を集める → ビームで反撃 → 冒険者がたえる
// 画面を押すと飛ばせる。この間はほかのポップアップ（記録の内訳・レベルアップなど）を待たせ、終わってから順に出す
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { playSe } from '../../lib/sounds';
import { setDialogsPaused } from '../../lib/dialog';
import { formatMinutes } from './gameStatsUtils';
import type { Boss } from './weeklyBoss';
import { BOSS_STILL, HERO_BODY_X, HERO_POSES, POSE } from './battleSprites';
import './BattleScene.css';

export interface BattleInfo {
  key: number;
  boss: Boss;
  hp: number; // 体力（分）
  before: number; // 攻撃の前に与えていたダメージ（分）
  after: number; // 攻撃の後
}

type Phase = 'enter' | 'windup' | 'dash' | 'hit' | 'return' | 'down' | 'charge' | 'beam' | 'after';

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 飛び散る粒（ドット絵に合わせて四角）。向きと距離は決まった乱数で作る
const rand = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
};
const sparks = (n: number, seed: number, dist: [number, number]) => {
  const r = rand(seed);
  return Array.from({ length: n }, () => {
    const a = r() * Math.PI * 2;
    const d = dist[0] + r() * (dist[1] - dist[0]);
    return { dx: Math.cos(a) * d, dy: Math.sin(a) * d, size: r() < 0.3 ? 6 : 4, delay: r() * 0.08 };
  });
};

// 冒険者のコマ（1ドット＝var(--z) px）。体のまん中が場面の左から 3% あたりに来るように置く
const heroBox: React.CSSProperties = {
  width: `calc(${HERO_POSES.fw}px * var(--z))`,
  height: `calc(${HERO_POSES.fh}px * var(--z))`,
  left: `calc(3% - ${HERO_BODY_X - 34}px * var(--z))`
};
const poseStyle = (pose: number): React.CSSProperties => ({
  backgroundImage: `url(${HERO_POSES.src})`,
  backgroundRepeat: 'no-repeat',
  backgroundSize: `calc(${HERO_POSES.fw * HERO_POSES.frames}px * var(--z)) 100%`,
  backgroundPosition: `calc(${-pose * HERO_POSES.fw}px * var(--z)) 0`,
  imageRendering: 'pixelated'
});

// 時間割（ミリ秒）
const T = {
  windup: 450,
  dash: 680,
  hit: 840,
  back: 1250,
  down: 1650,
  downEnd: 4300,
  charge: 1750,
  beam: 2650,
  after: 3450,
  end: 4300
};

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
  const hitSparks = useMemo(() => sparks(14, 7, [30, 80]), []);
  const dustBits = useMemo(() => sparks(36, 19, [20, 110]), []);
  const chargeBits = useMemo(() => sparks(12, 31, [40, 90]), []);

  const end = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setDialogsPaused(false);
    finish.current();
  };

  useEffect(() => {
    setDialogsPaused(true);
    const k = reduced() ? 1 / 3 : 1;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms * k));
    at(T.windup, () => setPhase('windup'));
    at(T.dash, () => setPhase('dash'));
    at(T.hit, () => {
      setPhase('hit');
      void playSe('se_attack');
    });
    at(T.back, () => setPhase('return'));
    if (defeated) {
      at(T.down, () => {
        setPhase('down');
        void playSe('se_boss_down');
        if (!reduced()) confetti({ particleCount: 140, spread: 100, startVelocity: 45, origin: { x: 0.7, y: 0.5 }, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
      });
      at(T.downEnd, end);
    } else {
      at(T.charge, () => setPhase('charge'));
      at(T.beam, () => {
        setPhase('beam');
        void playSe('se_boss_beam');
      });
      at(T.after, () => setPhase('after'));
      at(T.end, end);
    }
    return () => {
      timers.forEach(clearTimeout);
      // 途中で画面が消えても、ポップアップを止めたままにしない
      setDialogsPaused(false);
    };
    // 1回の戦闘につき1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battle.key]);

  const hitDone = !(phase === 'enter' || phase === 'windup' || phase === 'dash');
  const shownDamage = hitDone ? after : before;
  const left = Math.max(0, hp - shownDamage);
  const ratio = hp > 0 ? left / hp : 0;
  const barColor = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';
  const shaking = phase === 'hit' || phase === 'beam';
  // 冒険者のポーズ：ため → 踏みこみ（突き）→ 斬る → 構え。ビームを受けるときは守りの構え
  const heroPose =
    phase === 'windup' ? POSE.windup : phase === 'dash' ? POSE.lunge : phase === 'hit' ? POSE.slash : phase === 'beam' ? POSE.guard : POSE.ready;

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

        {/* 戦う場面。--z は冒険者のドット1つの大きさ、--b はボスのドット1つの大きさ */}
        <div className={`bt-stage relative h-[210px] sm:h-[260px] rounded-xl overflow-hidden border border-[#fdd69f]/25 [--z:1.6] [--b:2.1] sm:[--z:2] sm:[--b:2.6] ${shaking ? 'bt-shake' : ''}`}>
          {/* 背景：ゲーム画面の森を半分の大きさで映す（景色は止めておく） */}
          {background && (
            <div className="absolute left-0 bottom-0 w-[200%] h-[200%] origin-bottom-left scale-50 pointer-events-none" aria-hidden>
              {background}
            </div>
          )}
          <div className="absolute inset-0 bg-black/15 pointer-events-none" />
          {/* 当たった瞬間の白い光 */}
          {phase === 'hit' && <div className="bt-flash absolute inset-0 pointer-events-none" />}

          {/* ボス（右） */}
          <div
            className={`bt-boss absolute bottom-[14px] right-[3%] bt-boss--${phase}`}
            style={{ width: `calc(${BOSS_STILL.w}px * var(--b))`, height: `calc(${BOSS_STILL.h}px * var(--b))` }}
            aria-hidden
          >
            <span className="bt-ground" />
            <img src={BOSS_STILL.src} alt="" draggable={false} className="bt-boss-img absolute inset-0 w-full h-full" />

            {/* 斬撃と火花 */}
            {phase === 'hit' && (
              <>
                <svg className="bt-slash absolute -left-[6%] -top-[30%] w-[70%] h-[130%] overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
                  <path className="bt-slash-glow" d="M8 92 Q 30 6 96 22" pathLength={100} vectorEffect="non-scaling-stroke" />
                  <path className="bt-slash-core" d="M8 92 Q 30 6 96 22" pathLength={100} vectorEffect="non-scaling-stroke" />
                </svg>
                <div className="absolute left-[26%] top-[42%]">
                  {hitSparks.map((s, i) => (
                    <span
                      key={i}
                      className="bt-spark"
                      style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, width: s.size, height: s.size, animationDelay: `${s.delay}s` } as React.CSSProperties}
                    />
                  ))}
                </div>
              </>
            )}

            {/* 倒れる：光の粒になってくずれる */}
            {phase === 'down' && (
              <div className="absolute left-[55%] top-[45%]">
                {dustBits.map((s, i) => (
                  <span
                    key={i}
                    className={`bt-dust ${i % 3 === 0 ? 'is-green' : i % 3 === 1 ? 'is-purple' : ''}`}
                    style={{ '--dx': `${s.dx * 1.4}px`, '--dy': `${s.dy - 60}px`, width: s.size, height: s.size, animationDelay: `${0.5 + s.delay * 6}s` } as React.CSSProperties}
                  />
                ))}
              </div>
            )}

            {/* 反撃：光を集めて（口の前）→ ビーム */}
            <div className="absolute left-[3%] top-[84%]">
              {phase === 'charge' &&
                chargeBits.map((s, i) => (
                  <span
                    key={i}
                    className="bt-charge"
                    style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, width: s.size, height: s.size, animationDelay: `${(i % 6) * 0.12}s` } as React.CSSProperties}
                  />
                ))}
              {phase === 'charge' && <span className="bt-charge-orb" />}
              {phase === 'beam' && (
                <div className="bt-beam">
                  <span className="bt-beam-glow" />
                  <span className="bt-beam-core" />
                  <span className="bt-beam-hit" />
                </div>
              )}
            </div>
          </div>

          {/* 冒険者（左）。場面に合わせてポーズのコマを切りかえる。残像は同じ動きを少し遅れて追いかける */}
          {[3, 2, 1].map((n) => (
            <div key={n} className={`bt-hero bt-ghost bt-ghost-${n} bt-hero--${phase}`} style={heroBox} aria-hidden>
              <div className="w-full h-full" style={poseStyle(heroPose)} />
            </div>
          ))}
          <div className={`bt-hero bt-hero--${phase}`} style={heroBox} aria-hidden>
            <span className="bt-ground" />
            <div className="bt-hero-img w-full h-full" style={poseStyle(heroPose)} />
          </div>

          {/* ダメージの数字 */}
          {(phase === 'hit' || phase === 'return' || phase === 'down') && (
            <div className="bt-damage absolute right-[16%] top-[10%] text-3xl sm:text-4xl font-black text-yellow-300" aria-hidden>
              -{formatMinutes(damage)}
            </div>
          )}
          {/* 反撃をたえた */}
          {(phase === 'beam' || phase === 'after') && (
            <div className="bt-endure absolute left-[5%] top-[10%] text-lg sm:text-xl font-black text-sky-200" aria-hidden>
              たえた！
            </div>
          )}
          {/* 撃破 */}
          {phase === 'down' && (
            <div className="bt-win absolute inset-0 flex items-center justify-center">
              <p className="text-4xl sm:text-5xl font-black text-[#fdd69f] tracking-widest">撃破！</p>
            </div>
          )}
        </div>

        <p className="mt-3 text-center text-[11px] text-white/50">
          {defeated
            ? 'ボスを倒しました！'
            : phase === 'charge' || phase === 'beam' || phase === 'after'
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
