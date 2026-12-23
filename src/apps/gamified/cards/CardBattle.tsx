// カードバトル：勉強の合間の休憩に遊ぶ、3連戦のカードゲーム（1回3〜5分。途中で閉じても続きから）
// ルールは engine.ts、カードや敵の中身は gameData.ts。ここは画面と演出だけ
// 週のボスの体力・EXP・研究データには影響しない
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { CircleHelp, FastForward, Flame, Heart, Layers, Moon, Shield, Swords, X, Zap } from 'lucide-react';
import { playSe } from '../../../lib/sounds';
import { setDialogsPaused } from '../../../lib/dialog';
import {
  actRange, attackRange, camp, cardText, canPlay, effective, endTurn, enemyDef, FLOORS, HAND, newRun, pickRelic, pickReward, playCard, RELICS, REST_HEAL, winChance,
  type CardInst, type GameEvent, type Run
} from './engine';
import { characterOf, type GameData } from './gameData';
import { ActorView, type ActorHandle } from './ActorView';
import { CardFace } from './CardFace';
import { CardIcon } from './icons';
import '../BattleScene.css';
import './cards.css';

interface Popup {
  id: number;
  text: string;
  kind: 'dmg' | 'big' | 'ouch' | 'info';
  side: 'hero' | 'enemy';
  row: number;
}
interface Dice {
  p: number;
  e: number;
  result: 'win' | 'lose' | 'tie' | null; // null は振っている間
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const loadRun = (key: string | null): Run | null => {
  if (!key) return null;
  try {
    const r = JSON.parse(localStorage.getItem(key) ?? 'null') as Run | null;
    return r?.v === 1 && Array.isArray(r.deck) && r.phase !== 'won' && r.phase !== 'lost' ? r : null;
  } catch {
    return null;
  }
};
const freshSeed = () => Math.floor(Math.random() * 2 ** 31);
const FAST_KEY = 'card_battle_fast';
const HELP_KEY = 'card_battle_help_seen';

const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: 'gold' | 'plain' }> = ({ tone = 'gold', className = '', ...p }) => (
  <button
    type="button"
    className={`rounded-lg px-4 py-2 text-sm font-black disabled:opacity-40 ${tone === 'gold' ? 'bg-[#fdd69f] text-[#3a2a1c] enabled:hover:brightness-110' : 'bg-white/10 text-white enabled:hover:bg-white/20'} ${className}`}
    {...p}
  />
);

const Help: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-label="あそびかた">
    <div className="max-w-sm rounded-xl border border-[#fdd69f]/40 bg-[#2a1c13] p-5 text-xs leading-relaxed text-white/90 space-y-2">
      <p className="text-base font-black text-[#fdd69f]">あそびかた</p>
      <p>① 気力（⚡3）を使ってカードを出す。敵が次にやることは、敵の上に出ている。</p>
      <p>
        ② 攻撃カードは、<b className="text-white">敵の攻撃にぶつける</b>と「打ち合い」。両方が数字を振って、大きいほうの勝ち。勝てば敵の攻撃を消してダメージ、負けるとその攻撃を受ける。
      </p>
      <p>③ 打ち合いに勝つと敵の「体幹」がけずれる。0 にすると敵は次のターンまで動けず、ダメージ 1.5倍。</p>
      <p>④ ぶつけなかった攻撃は「ターン終了」で飛んでくる。勝てそうにない攻撃は「守り」で防ごう。</p>
      <p>⑤ 3連戦。勝つたびにカードを1枚もらって、自分のデッキを強くする。</p>
      <Btn onClick={onClose} className="w-full">
        わかった
      </Btn>
    </div>
  </div>
);

export const CardBattle: React.FC<{
  game: GameData;
  saveKey: string | null; // 途中の状態をしまう場所（null ならしまわない）
  bossName?: string; // 3戦目の敵の名前を、週のボスに合わせる
  onClose: () => void;
  background?: React.ReactNode;
}> = ({ game, saveKey, bossName, onClose, background }) => {
  const [run, setRun] = useState<Run>(() => loadRun(saveKey) ?? newRun(game, freshSeed()));
  const [view, setView] = useState<Run>(run); // 演出に合わせて、順に進む見た目の状態
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ uid: number; dx: number; dy: number } | null>(null);
  const [popups, setPopups] = useState<Popup[]>([]);
  const [dice, setDice] = useState<Dice | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const [shaking, setShaking] = useState(false);
  const [help, setHelp] = useState(() => !localStorage.getItem(HELP_KEY));
  const [showDeck, setShowDeck] = useState(false);
  const [campPick, setCampPick] = useState<'upgrade' | 'remove' | null>(null);
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');

  const heroRef = useRef<ActorHandle>(null);
  const enemyRef = useRef<ActorHandle>(null);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const speed = useRef(1);
  const ids = useRef(0);
  const dragFrom = useRef<{ x: number; y: number; moved: boolean; wasSel: boolean } | null>(null);
  useEffect(() => {
    speed.current = fast ? 1.8 : 1;
  }, [fast]);
  useEffect(() => {
    alive.current = true;
    setDialogsPaused(true);
    return () => {
      alive.current = false;
      setDialogsPaused(false);
    };
  }, []);

  // 決まった結果はすぐしまう（演出の途中で閉じても、続きから遊べる）
  const commit = useCallback(
    (r: Run) => {
      setRun(r);
      if (!saveKey) return;
      try {
        if (r.phase === 'won' || r.phase === 'lost') localStorage.removeItem(saveKey);
        else localStorage.setItem(saveKey, JSON.stringify(r));
      } catch {
        // 端末がいっぱいのときは、しまわずに続ける
      }
    },
    [saveKey]
  );
  const jump = (r: Run) => {
    commit(r);
    setView(r);
    setSel(null);
    setCampPick(null);
    setPopups([]);
    heroRef.current?.reset();
    enemyRef.current?.reset();
  };

  const pop = useCallback((text: string, kind: Popup['kind'], side: Popup['side']) => {
    const id = ++ids.current;
    setPopups((p) => [...p, { id, text, kind, side, row: p.filter((x) => x.side === side).length % 3 }]);
    setTimeout(() => alive.current && setPopups((p) => p.filter((x) => x.id !== id)), 1100);
  }, []);
  const bump = () => {
    setShaking(false);
    requestAnimationFrame(() => alive.current && setShaking(true));
    setTimeout(() => alive.current && setShaking(false), 340);
  };
  const say = (text: string) => setBanner({ id: ++ids.current, text });

  // 出来事を順に演出する
  const show = async (r: Run, events: GameEvent[]) => {
    if (!events.length) return;
    busyRef.current = true;
    setBusy(true);
    setSel(null);
    commit(r);
    const sleep = (ms: number) => wait(ms / speed.current);
    for (let i = 0; i < events.length && alive.current; i++) {
      const ev = events[i];
      const next = events[i + 1];
      switch (ev.type) {
        case 'clash': {
          setView((v) => ({ ...ev.after, hp: v.hp, battle: ev.after.battle && { ...ev.after.battle, ehp: v.battle?.ehp ?? ev.after.battle.ehp } }));
          const t0 = performance.now();
          while (performance.now() - t0 < 380 / speed.current && alive.current) {
            setDice({ p: 1 + Math.floor(Math.random() * 20), e: 1 + Math.floor(Math.random() * 20), result: null });
            await wait(45);
          }
          setDice({ p: ev.p, e: ev.e, result: ev.result });
          if (ev.result === 'tie') {
            void playSe('se_attack');
            void heroRef.current?.play('guard', { speed: speed.current });
            void enemyRef.current?.play('hurt', { speed: speed.current });
            pop('相打ち', 'info', 'hero');
          }
          await sleep(ev.result === 'tie' ? 620 : 460);
          setDice(null);
          break;
        }
        case 'hitEnemy': {
          const multi = next?.type === 'hitEnemy';
          await heroRef.current?.play(ev.dmg >= 16 ? 'heavy' : 'attack', {
            speed: speed.current * (multi ? 1.7 : 1),
            onHit: () => {
              if (!alive.current) return;
              setView(ev.after);
              void playSe('se_attack');
              void enemyRef.current?.play('hurt', { speed: speed.current });
              if (ev.blocked > 0) pop(`防がれた ${ev.blocked}`, 'info', 'enemy');
              if (ev.dmg > 0) pop(`-${ev.dmg}`, ev.dmg >= 16 ? 'big' : 'dmg', 'enemy');
              if (ev.dmg >= 10) bump();
            }
          });
          break;
        }
        case 'hitPlayer':
          await enemyRef.current?.play(ev.style === 'beam' ? 'beam' : 'attack', {
            speed: speed.current,
            onHit: () => {
              if (!alive.current) return;
              setView(ev.after);
              void playSe(ev.style === 'beam' ? 'se_boss_beam' : 'se_attack');
              void heroRef.current?.play(ev.dmg > 0 ? 'hurt' : 'guard', { speed: speed.current });
              if (ev.dmg > 0) {
                pop(`-${ev.dmg}`, 'ouch', 'hero');
                bump();
              } else pop('防いだ！', 'info', 'hero');
            }
          });
          break;
        case 'gain':
          setView(ev.after);
          pop(ev.text, 'info', ev.side);
          await sleep(170);
          break;
        case 'break':
          setView(ev.after);
          say('体幹くずし！');
          bump();
          void playSe('se_crystal');
          void enemyRef.current?.play('hurt', { speed: speed.current });
          await sleep(750);
          break;
        case 'charge':
          pop('力をためている…', 'info', 'enemy');
          await enemyRef.current?.play('charge', { speed: speed.current });
          break;
        case 'rage':
          setView(ev.after);
          say('敵が本気を出した！');
          await enemyRef.current?.play('charge', { speed: speed.current });
          break;
        case 'turn':
          setView(ev.after);
          say('自分のターン');
          await sleep(300);
          break;
        case 'win':
          // 倒れる演出の間は戦いの場面のまま
          setView({ ...ev.after, phase: 'battle' });
          void playSe('se_boss_down');
          say('撃破！');
          void heroRef.current?.play('cheer', { speed: speed.current });
          await enemyRef.current?.play('down', { speed: speed.current });
          if (ev.after.phase === 'won') confetti({ particleCount: 140, spread: 100, startVelocity: 45, origin: { x: 0.5, y: 0.45 }, zIndex: 120, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
          await sleep(300);
          break;
        case 'lose':
          setView({ ...ev.after, phase: 'battle' });
          await heroRef.current?.play('down', { speed: speed.current });
          await sleep(300);
          break;
      }
    }
    if (!alive.current) return;
    setView(r);
    if (r.phase !== 'battle') {
      heroRef.current?.reset();
      if (r.phase !== 'won') enemyRef.current?.reset();
    }
    busyRef.current = false;
    setBusy(false);
  };

  const play = (uid: number, target: number | null) => {
    if (busyRef.current || !canPlay(game, run, uid)) return;
    const res = playCard(game, run, uid, target);
    void show(res.run, res.events.length ? res.events : [{ type: 'gain', text: '', side: 'hero', after: res.run }]);
  };
  const finishTurn = () => {
    if (busyRef.current || run.phase !== 'battle') return;
    const res = endTurn(game, run);
    void show(res.run, res.events);
  };

  const b = view.battle;
  const inBattle = view.phase === 'battle' && !!b;
  const selCard = inBattle && !busy ? b.hand.find((c) => c.uid === sel) : undefined;
  const selDef = selCard && effective(game, selCard);
  const selOk = !!selCard && canPlay(game, run, selCard.uid);
  const aiming = selOk && selDef?.type === 'attack';
  const needEnergyText = selCard && !selOk ? '気力が足りない' : '';

  // キーボード：1〜9 でカード、Enter で使う、E でターン終了
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
      if (e.key === 'Escape') {
        if (help) setHelp(false);
        else if (showDeck) setShowDeck(false);
        else if (sel !== null) setSel(null);
        else onClose();
        return;
      }
      if (!inBattle || busyRef.current || help || showDeck) return;
      const n = Number(e.key);
      if (n >= 1 && n <= (b?.hand.length ?? 0)) setSel(b!.hand[n - 1].uid);
      else if (e.key === 'Enter' && sel !== null) {
        e.preventDefault();
        play(sel, null);
      } else if (e.key === 'e' || e.key === 'E') finishTurn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // カードを引っぱって、敵の攻撃や敵本体に落とす（タップでも選べる）
  const onDown = (e: React.PointerEvent, c: CardInst) => {
    if (busy || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = { x: e.clientX, y: e.clientY, moved: false, wasSel: sel === c.uid };
    setSel(c.uid);
  };
  const onMove = (e: React.PointerEvent, c: CardInst) => {
    const f = dragFrom.current;
    if (!f || busy) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (!f.moved && Math.hypot(dx, dy) < 12) return;
    f.moved = true;
    setDrag({ uid: c.uid, dx, dy });
  };
  const onUp = (e: React.PointerEvent, c: CardInst) => {
    const f = dragFrom.current;
    dragFrom.current = null;
    setDrag(null);
    if (!f || busy) return;
    const isAttack = effective(game, c).type === 'attack';
    if (!f.moved) {
      // 選んであるカードをもう一度タップ：わざなら使う
      if (f.wasSel) {
        if (isAttack) setSel(null);
        else play(c.uid, null);
      }
      return;
    }
    const el = document.elementsFromPoint(e.clientX, e.clientY);
    const hit = el.map((x) => (x as HTMLElement).closest<HTMLElement>('[data-act]')).find(Boolean);
    const onStage = el.some((x) => (x as HTMLElement).closest('[data-stage]'));
    if (hit && isAttack) play(c.uid, Number(hit.dataset.act));
    else if (onStage) play(c.uid, null);
  };

  const enemy = b ? enemyDef(game, b.enemy) : null;
  const enemyName = enemy ? (enemy.id === 'boss' && bossName ? bossName : enemy.name) : '';
  const hero = characterOf(game, game.hero);
  const foe = characterOf(game, enemy?.character ?? 'snail');
  const relic = RELICS.find((x) => x.id === view.relic);
  const threat = useMemo(() => (b ? b.acts.filter((a) => !a.done && a.kind === 'attack').map((a) => actRange(b, a as { min: number; max: number })) : []), [b]);
  const worst = threat.reduce((s, r) => s + r[1], 0);
  const least = threat.reduce((s, r) => s + r[0], 0);
  const deckNow = view.deck;
  const handN = b?.hand.length ?? 0;

  const deckGrid = (cards: CardInst[], onPick?: (c: CardInst) => void, can: (c: CardInst) => boolean = () => true) => (
    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
      {cards.map((c) => (
        <button key={c.uid} type="button" disabled={!onPick || !can(c)} onClick={() => onPick?.(c)} className="h-[178px] enabled:hover:brightness-125 text-left">
          <CardFace rules={game} inst={campPick === 'upgrade' && can(c) ? { ...c, up: true } : c} big dim={!!onPick && !can(c)} />
        </button>
      ))}
    </div>
  );

  return createPortal(
    <div className="battle-overlay fixed inset-0 z-[90] overflow-y-auto bg-black/92 backdrop-blur-sm select-none text-white" role="dialog" aria-label="カードバトル">
      <div className="mx-auto flex min-h-full w-[min(96vw,620px)] flex-col justify-center py-2">
        {/* 上の帯 */}
        <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-bold text-white/70">
          <span className="text-[#fdd69f] font-black">{Math.min(FLOORS, view.floor + 1)} / {FLOORS} 戦目</span>
          {relic && (
            <span className="flex items-center gap-1 rounded bg-white/10 px-1.5 py-0.5" title={relic.text}>
              <CardIcon name={relic.icon} size={12} /> {relic.name}
            </span>
          )}
          <span className="flex-1" />
          <button type="button" onClick={() => setShowDeck(true)} className="flex items-center gap-1 rounded px-1.5 py-1.5 hover:bg-white/10" aria-label={`デッキを見る（${deckNow.length}枚）`}>
            <Layers size={15} /> {deckNow.length}
          </button>
          <button
            type="button"
            onClick={() => {
              setFast(!fast);
              localStorage.setItem(FAST_KEY, fast ? '0' : '1');
            }}
            aria-pressed={fast}
            className={`flex items-center gap-1 rounded px-1.5 py-1.5 hover:bg-white/10 ${fast ? 'text-[#fdd69f]' : ''}`}
          >
            <FastForward size={15} /> 早送り
          </button>
          <button type="button" onClick={() => setHelp(true)} className="rounded p-1.5 hover:bg-white/10" aria-label="あそびかた">
            <CircleHelp size={17} />
          </button>
          <button type="button" onClick={onClose} className="rounded p-1.5 hover:bg-white/10" aria-label="カードバトルを閉じる">
            <X size={18} />
          </button>
        </div>

        {inBattle && b && enemy && (
          <>
            {/* 敵の体力・体幹 */}
            <div className="mb-1.5 px-1">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <p className="truncate font-black">
                  {enemyName}
                  {b.epower > 0 && <span className="ml-1.5 text-orange-300"><Flame size={12} className="inline -mt-0.5" /> 怒り +{b.epower}</span>}
                  {b.weak > 0 && <span className="ml-1.5 text-purple-300">弱点 {b.weak}</span>}
                </p>
                <p className="shrink-0 font-bold text-[#fdd69f] tabular-nums">
                  {b.eblock > 0 && <span className="mr-1.5 text-sky-300"><Shield size={12} className="inline -mt-0.5" /> {b.eblock}</span>}
                  {b.ehp} / {b.emax}
                </p>
              </div>
              <div className="mt-0.5 h-3 overflow-hidden rounded-sm border border-[#fdd69f]/40 bg-black/70">
                <div className="h-full bg-rose-500 transition-[width] duration-300" style={{ width: `${(b.ehp / b.emax) * 100}%` }} />
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-[10px] font-bold text-amber-200">
                <span className="shrink-0">体幹</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-black/70 border border-amber-200/30">
                  <div className={`h-full transition-[width] duration-300 ${b.broken ? 'bg-white' : 'bg-amber-400'}`} style={{ width: `${b.broken ? 100 : (b.stag / b.stagMax) * 100}%` }} />
                </div>
                <span className="w-24 text-right tabular-nums">{b.broken ? 'くずれ中 ×1.5' : `${b.stag} / ${b.stagMax}`}</span>
              </div>
            </div>

            {/* 戦う場面 */}
            <div data-stage className={`cb-stage bt-stage relative h-[250px] sm:h-[290px] overflow-hidden rounded-xl border border-[#fdd69f]/25 ${shaking ? 'bt-shake' : ''}`}>
              {background && (
                <div className="absolute left-0 bottom-0 h-[200%] w-[200%] origin-bottom-left scale-50 pointer-events-none" aria-hidden>
                  {background}
                </div>
              )}
              <div className="absolute inset-0 bg-black/15 pointer-events-none" />
              <ActorView key={`e${view.floor}`} ref={enemyRef} character={foe} side="right" at={72} hue={enemy.hue} scale={enemy.scale} dizzy={b.broken > 0 && b.ehp > 0} />
              <ActorView ref={heroRef} character={hero} side="left" at={19} />

              {/* 敵本体をねらう */}
              {aiming && !busy && (
                <button type="button" onClick={() => play(selCard!.uid, null)} className="cb-target absolute bottom-2 right-2 h-[128px] w-[46%] rounded-xl border-2 border-dashed" aria-label="敵本体を攻撃する" />
              )}

              {/* 敵の予告 */}
              <div className="absolute right-2 top-2 flex max-w-[80%] flex-col items-end gap-1">
                <p className="rounded bg-black/60 px-1.5 text-[10px] font-bold text-white/85">{b.moveName}</p>
                <div className="flex gap-1.5">
                  {b.acts.map((a, i) => {
                    if (a.kind === 'attack') {
                      const r = actRange(b, a);
                      const ch = aiming && !a.done ? winChance(attackRange(game, run, selCard!), r) : null;
                      return (
                        <button
                          key={i}
                          type="button"
                          data-act={a.done ? undefined : i}
                          disabled={!aiming || a.done || busy}
                          onClick={() => play(selCard!.uid, i)}
                          aria-label={`敵の攻撃 ${r[0]}〜${r[1]}${ch ? `。打ち合いの勝率 ${Math.round(ch.win * 100)}%` : ''}`}
                          className={`cb-act cb-act--attack min-w-[62px] px-1.5 py-1 text-center ${a.done ? 'opacity-25' : ''} ${ch ? 'cb-target' : ''}`}
                        >
                          <span className={`flex items-center justify-center gap-1 text-sm font-black tabular-nums ${a.style === 'beam' ? 'text-lime-300' : 'text-rose-200'}`}>
                            {a.style === 'beam' ? <Zap size={13} /> : <Swords size={13} />}
                            {r[0]}〜{r[1]}
                          </span>
                          {ch && <span className={`block text-[11px] font-black ${ch.win >= 0.6 ? 'text-lime-300' : ch.win >= 0.35 ? 'text-yellow-200' : 'text-rose-300'}`}>勝率{Math.round(ch.win * 100)}%</span>}
                        </button>
                      );
                    }
                    return (
                      <span key={i} className={`cb-act flex items-center gap-1 px-2 py-1 text-xs font-black ${a.done ? 'opacity-25' : ''}`}>
                        {a.kind === 'block' && <><Shield size={13} className="text-sky-300" /> {a.n}</>}
                        {a.kind === 'power' && <><Flame size={13} className="text-orange-300" /> +{a.n}</>}
                        {a.kind === 'sleepy' && <><Moon size={13} className="text-purple-300" /> 眠気</>}
                        {a.kind === 'charge' && 'ため…'}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* 打ち合いの数字 */}
              {dice && (
                <div className="absolute inset-x-0 top-[36%] flex items-center justify-center gap-6 pointer-events-none">
                  <span className={`cb-die cb-die--hero ${dice.result === 'win' ? 'is-win' : dice.result === 'lose' ? 'is-lose' : ''}`}>{dice.p}</span>
                  <span className={`cb-die cb-die--enemy ${dice.result === 'lose' ? 'is-win' : dice.result === 'win' ? 'is-lose' : ''}`}>{dice.e}</span>
                </div>
              )}
              {popups.map((p) => (
                <div key={p.id} className={`cb-pop cb-pop--${p.kind}`} style={{ [p.side === 'enemy' ? 'right' : 'left']: p.side === 'enemy' ? '12%' : '6%', top: `${26 + p.row * 11}%` }} aria-hidden>
                  {p.text}
                </div>
              ))}
              {banner && (
                <div key={banner.id} className="cb-banner absolute inset-0 flex items-center justify-center pointer-events-none">
                  <p className="text-3xl font-black tracking-wider text-[#fdd69f]">{banner.text}</p>
                </div>
              )}
            </div>

            {/* 自分の体力 */}
            <div className="mt-1.5 flex items-center gap-2 px-1 text-xs font-black">
              <Heart size={15} className="shrink-0 fill-rose-400 text-rose-400" />
              <div className="relative h-4 flex-1 overflow-hidden rounded-sm border border-white/25 bg-black/70">
                <div className="h-full bg-emerald-500 transition-[width] duration-300" style={{ width: `${(view.hp / view.maxHp) * 100}%` }} />
                <span className="absolute inset-0 text-center text-[11px] leading-[14px] tabular-nums">{view.hp} / {view.maxHp}</span>
              </div>
              <span className={`flex items-center gap-0.5 tabular-nums ${b.block > 0 ? 'text-sky-300' : 'text-white/35'}`} aria-label={`守り ${b.block}`}>
                <Shield size={15} /> {b.block}
              </span>
              {b.focus > 0 && <span className="text-amber-300">集中+{b.focus}</span>}
              {b.next > 0 && <span className="text-lime-300">次+{b.next}</span>}
            </div>

            {/* 選んだカードの説明 */}
            <div className="mt-1.5 flex h-[54px] items-center gap-2 rounded-lg bg-white/[0.07] px-2.5" aria-live="polite">
              {selCard && selDef ? (
                <>
                  <div className="min-w-0 flex-1 text-[11px] leading-snug">
                    <p className="line-clamp-3">
                      <b className="text-[#fdd69f]">{selDef.name}</b>　{cardText(selDef, attackRange(game, view, selCard)).join('／')}
                    </p>
                  </div>
                  {selOk ? (
                    <Btn onClick={() => play(selCard.uid, null)} className="shrink-0 px-3 text-xs">
                      {aiming ? '敵をねらう' : '使う'}
                    </Btn>
                  ) : (
                    <span className="shrink-0 text-[11px] font-bold text-rose-300">{needEnergyText}</span>
                  )}
                </>
              ) : (
                <p className="text-[11px] text-white/60">
                  {busy ? '…' : threat.length ? `このまま終わると、${least === worst ? worst : `${least}〜${worst}`} の攻撃が来る（守り ${b.block}）` : 'いまは攻撃が来ない。思いきり攻めよう'}
                </p>
              )}
            </div>

            {/* 手札 */}
            <div className="relative z-10 mt-2 flex h-[116px] justify-center" style={{ '--n': handN } as React.CSSProperties}>
              {b.hand.map((c, i) => {
                const d = drag?.uid === c.uid ? drag : null;
                const on = sel === c.uid && !busy;
                const ok = canPlay(game, view, c.uid);
                return (
                  <button
                    key={c.uid}
                    type="button"
                    onPointerDown={(e) => onDown(e, c)}
                    onPointerMove={(e) => onMove(e, c)}
                    onPointerUp={(e) => onUp(e, c)}
                    onPointerCancel={() => {
                      dragFrom.current = null;
                      setDrag(null);
                    }}
                    onClick={(e) => e.detail === 0 && setSel(c.uid)}
                    aria-pressed={on}
                    aria-label={`${effective(game, c).name} 気力${effective(game, c).cost}`}
                    className={`cb-hand-card h-[112px] w-[82px] min-w-0 ${d ? 'is-dragging' : ''}`}
                    style={{
                      flex: '0 1 82px', marginInline: handN > 5 ? '1px' : '2px', transform: d ? `translate(${d.dx}px, ${d.dy}px) scale(1.05)` : on ? 'translateY(-12px) scale(1.08)' : undefined,
                      zIndex: d ? 30 : on ? 20 : i, pointerEvents: undefined, animationDelay: `${i * 40}ms`
                    }}
                  >
                    <CardFace rules={game} inst={c} run={view} dim={!ok && !busy} />
                  </button>
                );
              })}
            </div>

            {/* 気力・ターン終了 */}
            <div className="mt-1.5 flex items-center gap-3 px-1">
              <p className="flex items-center gap-1 text-lg font-black text-[#fdd69f]" aria-label={`気力 ${b.energy}`}>
                <Zap size={20} className="fill-[#fdd69f]" /> {b.energy}
                <span className="text-xs text-white/50">/ 3</span>
              </p>
              <p className="flex-1 text-[10px] text-white/45">
                山札 {b.draw.length}・捨て札 {b.discard.length}
              </p>
              <Btn onClick={finishTurn} disabled={busy} className={b.hand.some((c) => canPlay(game, view, c.uid)) ? '!bg-white/15 !text-white' : ''}>
                ターン終了
              </Btn>
            </div>
          </>
        )}

        {/* 持ち物えらび */}
        {view.phase === 'relic' && (
          <div className="space-y-4 rounded-xl border border-[#fdd69f]/25 bg-[#2a1c13] p-5">
            <div className="text-center">
              <p className="text-2xl font-black text-[#fdd69f]">カードバトル</p>
              <p className="mt-1 text-xs text-white/70">休憩に1回 3〜5分。持ち物を1つ選んで、3連戦へ</p>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {view.choices.map((id) => {
                const x = RELICS.find((y) => y.id === id)!;
                return (
                  <button key={id} type="button" onClick={() => jump(pickRelic(game, run, id))} className="flex items-center gap-3 rounded-lg border border-[#fdd69f]/35 bg-black/30 p-3 text-left hover:bg-[#fdd69f]/15 sm:flex-col sm:text-center">
                    <CardIcon name={x.icon} size={28} className="shrink-0 text-[#fdd69f]" />
                    <span>
                      <span className="block text-sm font-black">{x.name}</span>
                      <span className="block text-[11px] text-white/75">{x.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ごほうび */}
        {view.phase === 'reward' && (
          <div className="space-y-4 rounded-xl border border-[#fdd69f]/25 bg-[#2a1c13] p-4">
            <p className="text-center text-lg font-black text-[#fdd69f]">カードを1枚もらおう</p>
            <div className="grid grid-cols-3 gap-2">
              {view.choices.map((id) => (
                <button key={id} type="button" onClick={() => jump(pickReward(run, id))} className="h-[205px] transition hover:-translate-y-1 hover:brightness-125">
                  <CardFace rules={game} inst={{ uid: 0, id, up: false }} big />
                </button>
              ))}
            </div>
            <Btn tone="plain" onClick={() => jump(pickReward(run, null))} className="w-full">
              もらわない
            </Btn>
          </div>
        )}

        {/* ひと休み */}
        {view.phase === 'camp' && (
          <div className="space-y-3 rounded-xl border border-[#fdd69f]/25 bg-[#2a1c13] p-4">
            <div className="flex items-baseline justify-between">
              <p className="text-lg font-black text-[#fdd69f]">ひと休み</p>
              <p className="flex items-center gap-1 text-xs font-bold"><Heart size={13} className="fill-rose-400 text-rose-400" /> {view.hp} / {view.maxHp}</p>
            </div>
            {!campPick ? (
              <div className="grid gap-2">
                <Btn onClick={() => jump(camp(game, run, { kind: 'rest' }))} disabled={view.hp >= view.maxHp}>休む（体力 +{REST_HEAL}）</Btn>
                <Btn onClick={() => setCampPick('upgrade')} disabled={!deckNow.some((c) => !c.up)}>カードを1枚きたえる</Btn>
                <Btn onClick={() => setCampPick('remove')} disabled={deckNow.length <= HAND}>カードを1枚手放す</Btn>
              </div>
            ) : (
              <>
                <p className="text-xs text-white/75">{campPick === 'upgrade' ? 'きたえるカードを選ぶ（きたえた後の姿で出ています）' : '手放すカードを選ぶ（弱いカードを減らすと、強いカードが早く来る）'}</p>
                <div className="max-h-[56vh] overflow-y-auto pr-1">{deckGrid(deckNow, (c) => jump(camp(game, run, { kind: campPick, uid: c.uid })), (c) => campPick === 'remove' || !c.up)}</div>
                <Btn tone="plain" onClick={() => setCampPick(null)} className="w-full">もどる</Btn>
              </>
            )}
          </div>
        )}

        {/* 結果 */}
        {(view.phase === 'won' || view.phase === 'lost') && (
          <div className="space-y-4 rounded-xl border border-[#fdd69f]/25 bg-[#2a1c13] p-6 text-center">
            <p className="text-3xl font-black text-[#fdd69f]">{view.phase === 'won' ? '3連戦、勝利！' : `${view.floor + 1}戦目でやられた…`}</p>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              {[
                ['打ち合い', `${view.stats.clashWin}勝 ${view.stats.clashLose}敗`],
                ['体幹くずし', `${view.stats.breaks}回`],
                ['最大の一撃', `${view.stats.best}`],
                ['合計ダメージ', `${view.stats.damage}`]
              ].map(([k, v]) => (
                <div key={k} className="rounded bg-black/30 p-2">
                  <p className="text-[10px] text-white/60">{k}</p>
                  <p className="text-base font-black">{v}</p>
                </div>
              ))}
            </div>
            <div className="flex justify-center gap-2">
              <Btn onClick={() => jump(newRun(game, freshSeed()))}>もう一回</Btn>
              <Btn tone="plain" onClick={onClose}>{saveKey ? '勉強に戻る' : '閉じる'}</Btn>
            </div>
          </div>
        )}
        {!inBattle && <p className="mt-2 text-center text-[10px] text-white/45">試作です。週のボスの体力や EXP には影響しません</p>}
      </div>

      {showDeck && (
        <div className="fixed inset-0 z-20 overflow-y-auto bg-black/90 p-4" role="dialog" aria-label="デッキ">
          <div className="mx-auto max-w-[560px] space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-black text-[#fdd69f]">デッキ（{deckNow.length}枚）</p>
              <Btn tone="plain" onClick={() => setShowDeck(false)}>閉じる</Btn>
            </div>
            {deckGrid(deckNow)}
          </div>
        </div>
      )}
      {help && (
        <Help
          onClose={() => {
            localStorage.setItem(HELP_KEY, '1');
            setHelp(false);
          }}
        />
      )}
    </div>,
    document.body
  );
};
