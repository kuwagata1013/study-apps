// 休憩バトル（試作）：勉強の合間の休憩に遊ぶ、90秒のタイミングゲーム
// - 冒険者の番：ゲージの上を動く印を、光っているところで止める（タップ・クリック・スペースキー）→ 会心／命中／かすり
// - ボスの番：カタツムリが光をためてビームを撃つ。撃った瞬間にタップすると回避。早すぎると守りがくずれて当たる。ためるふりもある
// - 冒険者のハートは3つ。ボスを倒せば勝ち。ハートがなくなるか、時間切れで終わり
// 試作なので、週のボスの体力・EXP・研究データには何も影響しない
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { Heart, X } from 'lucide-react';
import { playSe } from '../../lib/sounds';
import { setDialogsPaused } from '../../lib/dialog';
import type { Boss } from './weeklyBoss';
import { BOSS_STILL, heroBox, POSE, poseStyle } from './battleSprites';
import './BattleScene.css';
import './BreakBattle.css';

const GAME_SECONDS = 90;
const BOSS_MAX_HP = 300;
const HEARTS = 3;
const DAMAGE = { crit: 40, hit: 20, graze: 8 } as const;
// 回避の受付：ビームを撃つ少し前から、撃った後しばらく（ミリ秒）
const DODGE_BEFORE = 90;
const DODGE_AFTER = 260;

type Stage = 'intro' | 'aim' | 'attack' | 'boss' | 'result';
type HeroAnim = 'enter' | 'idle' | 'windup' | 'dash' | 'hit' | 'return' | 'beam' | 'dodge';
type BossAnim = 'enter' | 'idle' | 'hit' | 'charging' | 'beam' | 'down';
type Grade = keyof typeof DAMAGE;
interface Popup {
  id: number;
  text: string;
  kind: 'crit' | 'hit' | 'graze' | 'dodge' | 'ouch' | 'info';
  side: 'hero' | 'boss';
}

const GRADE_LABEL: Record<Grade, string> = { crit: '会心！', hit: '命中', graze: 'かすり' };

export const BreakBattle: React.FC<{ boss: Boss; onClose: () => void; background?: React.ReactNode }> = ({ boss, onClose, background }) => {
  const [stage, setStage] = useState<Stage>('intro');
  const [heroAnim, setHeroAnim] = useState<HeroAnim>('enter');
  const [bossAnim, setBossAnim] = useState<BossAnim>('enter');
  const [pose, setPose] = useState<number>(POSE.ready);
  const [bossHp, setBossHp] = useState(BOSS_MAX_HP);
  const [hearts, setHearts] = useState(HEARTS);
  const [timeLeft, setTimeLeft] = useState(GAME_SECONDS);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [shaking, setShaking] = useState(false);
  const [chargeMs, setChargeMs] = useState(1200);
  const [zone, setZone] = useState({ center: 0.5, crit: 0.06, hit: 0.16 });
  const [result, setResult] = useState<'win' | 'lose' | 'timeup' | null>(null);
  const [stats, setStats] = useState({ crit: 0, hit: 0, graze: 0, dodge: 0, taken: 0, damage: 0 });

  // 画面の外から書きかえる値（毎コマの描き直しを避ける）
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const turn = useRef(0);
  const cursor = useRef(0);
  const cursorEl = useRef<HTMLDivElement>(null);
  const aimStart = useRef(0);
  const sweepMs = useRef(1100);
  const hpRef = useRef(BOSS_MAX_HP);
  const heartsRef = useRef(HEARTS);
  const startAt = useRef(0);
  const over = useRef(false);
  // ボスの番の状態
  const chargeEnd = useRef(0);
  const firedAt = useRef(0);
  const firing = useRef(false);
  const early = useRef(false);
  const dodged = useRef(false);
  const popupId = useRef(0);

  const at = useCallback((ms: number, fn: () => void) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const pop = useCallback((text: string, kind: Popup['kind'], side: Popup['side']) => {
    const id = ++popupId.current;
    setPopups((p) => [...p, { id, text, kind, side }]);
    timers.current.push(setTimeout(() => setPopups((p) => p.filter((x) => x.id !== id)), 1200));
  }, []);
  // 画面のゆれ（続けて起きても、毎回はじめから）
  const bump = () => {
    setShaking(false);
    requestAnimationFrame(() => setShaking(true));
    timers.current.push(setTimeout(() => setShaking(false), 340));
  };

  // ポップアップ（記録の内訳など）を、遊んでいる間は出さない
  useEffect(() => {
    setDialogsPaused(true);
    return () => {
      timers.current.forEach(clearTimeout);
      setDialogsPaused(false);
    };
  }, []);

  const finish = useCallback(
    (r: 'win' | 'lose' | 'timeup') => {
      if (over.current) return;
      over.current = true;
      clearTimers();
      setResult(r);
      if (r === 'win') {
        setBossAnim('down');
        void playSe('se_boss_down');
        confetti({ particleCount: 140, spread: 100, startVelocity: 45, origin: { x: 0.7, y: 0.5 }, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
        timers.current.push(setTimeout(() => setStage('result'), 1600));
      } else {
        setStage('result');
      }
    },
    []
  );

  // ===== 冒険者の番：ゲージ =====
  const startAim = useCallback(() => {
    if (over.current) return;
    turn.current += 1;
    const t = turn.current;
    // 回を重ねるごとに速く、会心の幅はせまく
    sweepMs.current = Math.max(480, 1150 - t * 55);
    setZone({ center: 0.22 + Math.random() * 0.56, crit: Math.max(0.03, 0.065 - t * 0.003), hit: 0.15 });
    setHeroAnim('idle');
    setBossAnim('idle');
    setPose(POSE.ready);
    aimStart.current = performance.now();
    setStage('aim');
  }, []);

  // ゲージの印を動かす（行って戻る）
  useEffect(() => {
    if (stage !== 'aim') return;
    let raf = 0;
    const loop = (now: number) => {
      const ph = ((now - aimStart.current) / sweepMs.current) % 2;
      const x = ph < 1 ? ph : 2 - ph;
      cursor.current = x;
      if (cursorEl.current) cursorEl.current.style.left = `${x * 100}%`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [stage]);

  const attack = useCallback(() => {
    const d = Math.abs(cursor.current - zone.center);
    const grade: Grade = d <= zone.crit ? 'crit' : d <= zone.hit ? 'hit' : 'graze';
    const dmg = DAMAGE[grade];
    setStage('attack');
    setHeroAnim('windup');
    setPose(POSE.windup);
    at(200, () => {
      setHeroAnim('dash');
      setPose(POSE.lunge);
    });
    at(350, () => {
      setHeroAnim('hit');
      setPose(POSE.slash);
      setBossAnim('hit');
      void playSe('se_attack');
      bump();
      hpRef.current = Math.max(0, hpRef.current - dmg);
      setBossHp(hpRef.current);
      setStats((s) => ({ ...s, [grade]: s[grade] + 1, damage: s.damage + dmg }));
      pop(`${GRADE_LABEL[grade]} -${dmg}`, grade, 'boss');
    });
    at(800, () => {
      setHeroAnim('return');
      setPose(POSE.ready);
      if (hpRef.current <= 0) {
        finish('win');
        return;
      }
      setBossAnim('idle');
    });
    at(1300, () => startBoss(false));
    // startBoss は下で定義（関数どうしが呼び合うため）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zone, at, pop, finish]);

  // ===== ボスの番：ためて、ビーム =====
  const fire = () => {
    if (over.current) return;
    firing.current = true;
    firedAt.current = performance.now();
    setBossAnim('beam');
    void playSe('se_boss_beam');
    at(DODGE_AFTER, () => {
      firing.current = false;
      if (dodged.current) return;
      // 当たった
      heartsRef.current -= 1;
      setHearts(heartsRef.current);
      setHeroAnim('beam');
      setPose(POSE.guard);
      bump();
      setStats((s) => ({ ...s, taken: s.taken + 1 }));
      pop(early.current ? '早すぎ！' : 'あたった…', 'ouch', 'hero');
    });
    at(950, () => {
      if (heartsRef.current <= 0) {
        finish('lose');
        return;
      }
      startAim();
    });
  };

  const startBoss = (afterFeint: boolean) => {
    if (over.current) return;
    setStage('boss');
    setHeroAnim('idle');
    setPose(POSE.ready);
    early.current = false;
    dodged.current = false;
    firing.current = false;
    const ms = 900 + Math.random() * 1300;
    setChargeMs(ms);
    setBossAnim('charging');
    chargeEnd.current = performance.now() + ms;
    // 2回目からは、ためるふり（途中でやめる）もある
    if (!afterFeint && turn.current >= 2 && Math.random() < 0.3) {
      const stop = ms * (0.45 + Math.random() * 0.25);
      chargeEnd.current = Infinity;
      at(stop, () => {
        setBossAnim('idle');
        pop('…？', 'info', 'boss');
      });
      at(stop + 550, () => startBoss(true));
      return;
    }
    at(ms, fire);
  };

  // ===== 押したとき =====
  const press = useCallback(() => {
    if (over.current) return;
    if (stage === 'aim') {
      attack();
      return;
    }
    if (stage !== 'boss' || dodged.current || early.current) return;
    const now = performance.now();
    const okBefore = !firing.current && chargeEnd.current - now <= DODGE_BEFORE;
    const okAfter = firing.current && now - firedAt.current <= DODGE_AFTER;
    if (okBefore || okAfter) {
      dodged.current = true;
      setHeroAnim('dodge');
      setPose(POSE.ready);
      setStats((s) => ({ ...s, dodge: s.dodge + 1 }));
      pop('回避！', 'dodge', 'hero');
      void playSe('se_reward');
    } else if (!firing.current) {
      // ためている途中で押した：守りがくずれる（このビームは必ず当たる）
      early.current = true;
      pop('早すぎ…', 'info', 'hero');
    }
  }, [stage, attack, pop]);

  // キーボード
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.code === 'Space' || e.key === 'Enter') {
        e.preventDefault();
        if (stage === 'intro') begin();
        else press();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, press, onClose]);

  // 残り時間
  useEffect(() => {
    if (stage === 'intro' || stage === 'result' || over.current) return;
    const id = setInterval(() => {
      const left = Math.max(0, GAME_SECONDS - Math.floor((performance.now() - startAt.current) / 1000));
      setTimeLeft(left);
      if (left <= 0) finish('timeup');
    }, 250);
    return () => clearInterval(id);
  }, [stage, finish]);

  const begin = () => {
    clearTimers();
    over.current = false;
    turn.current = 0;
    hpRef.current = BOSS_MAX_HP;
    heartsRef.current = HEARTS;
    setBossHp(BOSS_MAX_HP);
    setHearts(HEARTS);
    setTimeLeft(GAME_SECONDS);
    setStats({ crit: 0, hit: 0, graze: 0, dodge: 0, taken: 0, damage: 0 });
    setResult(null);
    setPopups([]);
    startAt.current = performance.now();
    startAim();
  };

  const ratio = bossHp / BOSS_MAX_HP;
  const barColor = ratio > 0.5 ? 'bg-rose-500' : ratio > 0.2 ? 'bg-orange-500' : 'bg-yellow-400';
  const hint =
    stage === 'aim'
      ? '光っているところで、タップ！'
      : stage === 'boss'
        ? 'ビームを撃つ瞬間にタップで回避（早すぎると当たる）'
        : stage === 'attack'
          ? ''
          : '';
  const chargeBits = useMemo(
    () =>
      Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2;
        return { dx: Math.cos(a) * 70, dy: Math.sin(a) * 50 };
      }),
    []
  );

  return createPortal(
    <div
      className="battle-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/92 backdrop-blur-sm select-none touch-manipulation"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        if (stage === 'aim' || stage === 'boss') press();
      }}
      role="dialog"
      aria-label="休憩バトル"
    >
      <div className="w-[min(94vw,560px)]">
        {/* 上：ボスの体力・残り時間・ハート */}
        <div className="mb-2 px-1 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-black text-white truncate">{boss.name}</p>
              <p className="shrink-0 text-[11px] font-bold text-[#fdd69f]">
                HP {bossHp} / {BOSS_MAX_HP}
              </p>
            </div>
            <div className="mt-1 h-3 rounded-sm bg-black/70 border border-[#fdd69f]/40 overflow-hidden">
              <div className={`h-full transition-[width] duration-300 ease-out ${barColor}`} style={{ width: `${ratio * 100}%` }} />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10"
            aria-label="休憩バトルを閉じる"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mb-2 px-1 flex items-center justify-between">
          <div className="flex gap-1" aria-label={`ハート ${hearts}`}>
            {Array.from({ length: HEARTS }, (_, i) => (
              <Heart key={i} size={18} className={i < hearts ? 'text-rose-400 fill-rose-400' : 'text-white/20'} />
            ))}
          </div>
          <p className={`text-sm font-black tabular-nums ${timeLeft <= 10 ? 'text-rose-300' : 'text-white/80'}`}>残り {timeLeft} 秒</p>
        </div>

        {/* 戦う場面 */}
        <div
          className={`bt-stage relative h-[210px] sm:h-[260px] rounded-xl overflow-hidden border border-[#fdd69f]/25 [--z:1.6] [--b:2.1] sm:[--z:2] sm:[--b:2.6] ${shaking ? 'bt-shake' : ''}`}
        >
          {background && (
            <div className="absolute left-0 bottom-0 w-[200%] h-[200%] origin-bottom-left scale-50 pointer-events-none" aria-hidden>
              {background}
            </div>
          )}
          <div className="absolute inset-0 bg-black/15 pointer-events-none" />

          {/* ボス */}
          <div
            className={`bt-boss absolute bottom-[14px] right-[3%] bb-boss--${bossAnim} ${bossAnim === 'hit' ? 'bt-boss--hit' : ''} ${bossAnim === 'down' ? 'bt-boss--down' : ''} ${bossAnim === 'beam' ? 'bt-boss--beam' : ''}`}
            style={{ width: `calc(${BOSS_STILL.w}px * var(--b))`, height: `calc(${BOSS_STILL.h}px * var(--b))` }}
            aria-hidden
          >
            <span className="bt-ground" />
            <img src={BOSS_STILL.src} alt="" draggable={false} className="bt-boss-img absolute inset-0 w-full h-full" />
            <div className="absolute left-[3%] top-[84%]">
              {bossAnim === 'charging' && (
                <>
                  {chargeBits.map((s, i) => (
                    <span
                      key={i}
                      className="bt-charge"
                      style={{ '--dx': `${s.dx}px`, '--dy': `${s.dy}px`, width: 4, height: 4, animationDelay: `${(i % 5) * 0.12}s` } as React.CSSProperties}
                    />
                  ))}
                  <span className="bt-charge-orb" style={{ animationDuration: `${chargeMs}ms` }} />
                </>
              )}
              {bossAnim === 'beam' && (
                <div className="bt-beam">
                  <span className="bt-beam-glow" />
                  <span className="bt-beam-core" />
                  <span className="bt-beam-hit" />
                </div>
              )}
            </div>
          </div>

          {/* 冒険者 */}
          {[3, 2, 1].map((n) => (
            <div key={n} className={`bt-hero bt-ghost bt-ghost-${n} bt-hero--${heroAnim}`} style={heroBox} aria-hidden>
              <div className="w-full h-full" style={poseStyle(pose)} />
            </div>
          ))}
          <div className={`bt-hero bt-hero--${heroAnim}`} style={heroBox} aria-hidden>
            <span className="bt-ground" />
            <div className="bt-hero-img w-full h-full" style={poseStyle(pose)} />
          </div>

          {/* 数字・ひとこと */}
          {popups.map((p) => (
            <div key={p.id} className={`bb-pop bb-pop--${p.kind} absolute ${p.side === 'boss' ? 'right-[14%] top-[8%]' : 'left-[6%] top-[8%]'}`} aria-hidden>
              {p.text}
            </div>
          ))}
          {result === 'win' && stage !== 'result' && (
            <div className="bt-win absolute inset-0 flex items-center justify-center">
              <p className="text-4xl sm:text-5xl font-black text-[#fdd69f] tracking-widest">撃破！</p>
            </div>
          )}

          {/* はじめ・結果 */}
          {stage === 'intro' && (
            <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-xl font-black text-[#fdd69f]">休憩バトル（試作）</p>
              <p className="text-[11px] text-white/80 leading-relaxed">
                ① ゲージの光っているところでタップ → 攻撃
                <br />② カタツムリがビームを撃つ瞬間にタップ → 回避
                <br />
                {GAME_SECONDS}秒以内に倒そう。ハートは{HEARTS}つ
              </p>
              <button type="button" onClick={begin} className="px-6 py-2 rounded-lg bg-[#fdd69f] text-[#3a2a1c] font-black hover:brightness-110">
                スタート
              </button>
            </div>
          )}
          {stage === 'result' && (
            <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center gap-2 px-6 text-center">
              <p className="text-2xl font-black text-[#fdd69f]">{result === 'win' ? '勝利！' : result === 'lose' ? 'やられた…' : '時間切れ'}</p>
              <p className="text-[11px] text-white/80 leading-relaxed">
                与えたダメージ {stats.damage}（会心 {stats.crit}・命中 {stats.hit}・かすり {stats.graze}）
                <br />
                回避 {stats.dodge}・当たった {stats.taken}
              </p>
              <div className="flex gap-2 pt-1">
                <button type="button" onClick={begin} className="px-4 py-1.5 rounded-lg bg-[#fdd69f] text-[#3a2a1c] text-sm font-black hover:brightness-110">
                  もう一回
                </button>
                <button type="button" onClick={onClose} className="px-4 py-1.5 rounded-lg bg-white/10 text-white text-sm font-bold hover:bg-white/20">
                  勉強に戻る
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ゲージ */}
        <div className={`mt-3 transition-opacity ${stage === 'aim' ? 'opacity-100' : 'opacity-35'}`}>
          <div className="relative h-7 rounded-md bg-black/60 border border-white/15 overflow-hidden">
            <div className="absolute inset-y-0 bg-yellow-400/35" style={{ left: `${(zone.center - zone.hit) * 100}%`, width: `${zone.hit * 200}%` }} />
            <div className="bb-crit absolute inset-y-0" style={{ left: `${(zone.center - zone.crit) * 100}%`, width: `${zone.crit * 200}%` }} />
            <div ref={cursorEl} className="absolute inset-y-[-2px] w-1.5 -ml-[3px] bg-white shadow-[0_0_8px_#fff]" style={{ left: '0%' }} />
          </div>
        </div>
        <p className="mt-2 h-4 text-center text-[11px] text-white/60">{hint}</p>
        <p className="mt-1 text-center text-[10px] text-white/35">試作です。週のボスの体力や EXP には影響しません（Esc か × で閉じる）</p>
      </div>
    </div>,
    document.body
  );
};

export default BreakBattle;
