// カードバトル：勉強の合間の休憩に遊ぶ、3連戦のカードゲーム（1回は長くても5分。遊べる条件と EXP は playLimit.ts）
// ルールは engine.ts、カードや敵の中身は gameData.ts。ここは画面と演出だけ
// 週のボスの体力には影響しない
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import { playSe } from '../../../lib/sounds';
import { setDialogsPaused } from '../../../lib/dialog';
import {
  actRange, attackRange, camp, cardText, canPlay, effective, endTurn, enemyDef, HAND, newRun, pickRelic, pickReward, playCard, RELICS, REST_HEAL, winChance,
  type CardInst, type GameEvent, type Run
} from './engine';
import { characterOf, type GameData } from './gameData';
import { ActorView, type ActorHandle } from './ActorView';
import { CardFace, Page } from './CardFace';
import { FieldScene } from './FieldScene';
import { DAILY_EXP, fullExp, LIMIT_MS, loadRun, STUDY_MINUTES } from './playLimit';
import type { Scenery } from '../scenery';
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
const freshSeed = () => Math.floor(Math.random() * 2 ** 31);
const FAST_KEY = 'card_battle_fast';
const COACH_KEY = 'card_battle_coach'; // はじめての人への一言を、どこまで見たか
const KANJI = ['一', '二', '三'];
const VERDICT = { win: '打ち勝った', lose: '押し負けた', tie: '相打ち' } as const;

// 残り時間
const Clock: React.FC<{ end: number }> = ({ end }) => {
  const read = () => Math.max(0, Math.ceil((end - Date.now()) / 1000));
  const [left, setLeft] = useState(read);
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000))), 250);
    return () => clearInterval(t);
  }, [end]);
  return <span className={`cb-clock ${left <= 60 ? 'is-late' : ''}`} role="timer">残り {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>;
};

// 打ち合いの数字。負けたほうは、まっぷたつに裂ける
const Roll: React.FC<{ side: 'hero' | 'foe'; n: number; fate: 'win' | 'lose' | 'tie' | null }> = ({ side, n, fate }) => (
  <span className={`cb-roll cb-roll--${side} ${fate === 'win' ? 'is-win' : ''}`}>
    {fate === 'lose' || fate === 'tie' ? (
      <>
        <span className="cb-half cb-half--a">{n}</span>
        <span className="cb-half cb-half--b">{n}</span>
        <span className="invisible">{n}</span>
      </>
    ) : (
      n
    )}
  </span>
);

export const CardBattle: React.FC<{
  game: GameData;
  saveKey: string | null; // 途中の状態をしまう場所（null ならしまわない）
  bossName?: string; // 3戦目の敵の名前を、週のボスに合わせる
  scenery?: Scenery; // 冒険の画面で選んでいる景色
  onStart?: (startedAt: number) => void; // 時計が動きだした（1回分を使った）
  onFinish?: (run: Run) => number; // 終わった。もらえた EXP を返す
  onClose: () => void;
}> = ({ game, saveKey, bossName, scenery, onStart, onFinish, onClose }) => {
  const [run, setRun] = useState<Run>(() => loadRun(saveKey) ?? newRun(game, freshSeed()));
  const [view, setView] = useState<Run>(run); // 演出に合わせて、順に進む見た目の状態
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [carry, setCarry] = useState<{ uid: number; dx: number; dy: number } | null>(null); // 指で運んでいるカード（攻撃は糸だけがのびる）
  const [popups, setPopups] = useState<Popup[]>([]);
  const [dice, setDice] = useState<Dice | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const [shaking, setShaking] = useState(false);
  const [sheet, setSheet] = useState<'menu' | 'deck' | 'rules' | null>(null);
  const [coach, setCoach] = useState(() => Number(localStorage.getItem(COACH_KEY) ?? 0));
  const [choice, setChoice] = useState<string | null>(null); // 選んだだけで、まだ決めていないもの
  const [over, setOver] = useState<string | null>(null); // いま重ねている先
  const [short, setShort] = useState(false);
  const [gained, setGained] = useState(0); // もらえた EXP
  const [campPick, setCampPick] = useState<'upgrade' | 'remove' | null>(null);
  const [fast, setFast] = useState(() => localStorage.getItem(FAST_KEY) === '1');

  const heroRef = useRef<ActorHandle>(null);
  const enemyRef = useRef<ActorHandle>(null);
  const alive = useRef(true);
  const busyRef = useRef(false);
  const runRef = useRef(run);
  const speed = useRef(1);
  const ids = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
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
      runRef.current = r;
      if (!saveKey) return;
      if ((r.phase === 'won' || r.phase === 'lost') && onFinish) setGained(onFinish(r));
      try {
        if (r.phase === 'won' || r.phase === 'lost') localStorage.removeItem(saveKey);
        else localStorage.setItem(saveKey, JSON.stringify(r));
      } catch {
        // 端末がいっぱいのときは、しまわずに続ける
      }
    },
    [saveKey, onFinish]
  );
  const jump = (r: Run) => {
    commit(r);
    setView(r);
    setSel(null);
    setCampPick(null);
    setChoice(null);
    setPopups([]);
    heroRef.current?.reset();
    enemyRef.current?.reset();
  };

  // 時間切れ。演出の途中なら早送りして、終わったところで決着にする
  const timeUp = useRef<() => void>(() => {});
  useEffect(() => {
    timeUp.current = () => {
      const r = runRef.current;
      if (!r.startedAt || r.phase === 'won' || r.phase === 'lost' || Date.now() < r.startedAt + LIMIT_MS) return;
      if (busyRef.current) {
        speed.current = 8;
        return;
      }
      setSheet(null);
      setCarry(null);
      jump({ ...r, phase: 'lost', timeUp: r.phase === 'battle' ? 'battle' : 'between' });
    };
  });
  useEffect(() => {
    const t = setInterval(() => timeUp.current(), 250);
    return () => clearInterval(t);
  }, []);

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
          setBanner(null); // 急いで操作したとき、前の帯が数字に重ならないように
          const t0 = performance.now();
          while (performance.now() - t0 < 420 / speed.current && alive.current) {
            setDice({ p: 1 + Math.floor(Math.random() * 20), e: 1 + Math.floor(Math.random() * 20), result: null });
            await wait(50);
          }
          setDice({ p: ev.p, e: ev.e, result: ev.result });
          if (ev.result === 'tie') {
            void playSe('se_attack');
            void heroRef.current?.play('guard', { speed: speed.current });
            void enemyRef.current?.play('hurt', { speed: speed.current });
          }
          if (ev.result !== 'tie') bump();
          await sleep(620);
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
              } else pop('防いだ', 'info', 'hero');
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
          say('体幹くずし');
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
          say('敵が本気を出した');
          await enemyRef.current?.play('charge', { speed: speed.current });
          break;
        case 'turn':
          setView(ev.after);
          say(`${ev.after.battle?.turn ?? 1}ターン目`);
          await sleep(260);
          break;
        case 'win':
          // 倒れる演出の間は戦いの場面のまま
          setView({ ...ev.after, phase: 'battle' });
          void playSe('se_boss_down');
          say('討ち取った');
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

  const expired = () => !!run.startedAt && Date.now() >= run.startedAt + LIMIT_MS;
  const play = (uid: number, target: number | null) => {
    if (busyRef.current || expired() || !canPlay(game, run, uid)) return;
    const res = playCard(game, run, uid, target);
    void show(res.run, res.events.length ? res.events : [{ type: 'gain', text: '', side: 'hero', after: res.run }]);
  };
  const finishTurn = () => {
    if (busyRef.current || expired() || run.phase !== 'battle') return;
    const res = endTurn(game, run);
    void show(res.run, res.events);
  };

  const b = view.battle;
  const inBattle = view.phase === 'battle' && !!b;
  const selCard = inBattle && !busy ? b.hand.find((c) => c.uid === sel) : undefined;
  const selIsAttack = !!selCard && effective(game, selCard).type === 'attack';
  const aiming = selIsAttack && !!selCard;
  const advanceCoach = (n: number) => {
    if (coach >= n) return;
    setCoach(n);
    localStorage.setItem(COACH_KEY, String(n));
  };

  // 気力が足りないカードは持ち上げず、気力のほうを見せる
  const lack = () => {
    setSel(null);
    setShort(true);
    setTimeout(() => alive.current && setShort(false), 420);
  };
  const cast = (uid: number, target: number | null) => {
    advanceCoach(1);
    play(uid, target);
  };
  const close = () => {
    advanceCoach(2);
    finishTurn();
  };

  // キーボード：1〜9 でカード、Enter で使う（攻撃は敵本体へ）、E でターン終了
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea,select')) return;
      if (e.key === 'Escape') {
        if (sheet) setSheet(null);
        else if (sel !== null) setSel(null);
        else setSheet('menu');
        return;
      }
      if (!inBattle || busyRef.current || sheet) return;
      const n = Number(e.key);
      if (n >= 1 && n <= (b?.hand.length ?? 0)) {
        const c = b!.hand[n - 1];
        if (canPlay(game, run, c.uid)) setSel(c.uid);
        else lack();
      } else if (e.key === 'Enter' && sel !== null) {
        e.preventDefault();
        cast(sel, null);
      } else if (e.key === 'e' || e.key === 'E') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ===== カードを相手に重ねる（引っぱっても、カード→相手の順にタップしてもよい） =====
  // 攻撃カードからは金の糸がのびる。React を通さず直接動かして、指に遅れないようにする
  const drawThread = (x: number, y: number) => {
    const root = rootRef.current;
    const card = root?.querySelector('.cb-held.is-picked');
    if (!root || !card || !threadRef.current) return;
    const o = root.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const x0 = c.left + c.width / 2 - o.left;
    const y0 = c.top + 8 - o.top;
    threadRef.current.setAttribute('d', `M${x0} ${y0} Q${x0} ${Math.min(y0, y - o.top) - 40} ${x - o.left} ${y - o.top}`);
    dotRef.current?.setAttribute('cx', String(x - o.left));
    dotRef.current?.setAttribute('cy', String(y - o.top));
  };
  const spotAt = (x: number, y: number) => document.elementsFromPoint(x, y).map((e) => (e as HTMLElement).closest<HTMLElement>('[data-spot]')?.dataset.spot).find(Boolean) ?? null;
  const dropOn = (uid: number, spot: string | null) => {
    setOver(null);
    if (spot === null) return;
    cast(uid, /^\d+$/.test(spot) ? Number(spot) : null);
  };
  const onDown = (e: React.PointerEvent, c: CardInst) => {
    if (busy || e.button > 0) return;
    if (!canPlay(game, run, c.uid)) return lack();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = { x: e.clientX, y: e.clientY, moved: false, wasSel: sel === c.uid };
    setSel(c.uid);
  };
  const onMove = (e: React.PointerEvent, c: CardInst) => {
    const f = dragFrom.current;
    if (!f || busy) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (!f.moved && Math.hypot(dx, dy) < 10) return;
    f.moved = true;
    setOver(spotAt(e.clientX, e.clientY));
    if (effective(game, c).type === 'attack') drawThread(e.clientX, e.clientY);
    else setCarry({ uid: c.uid, dx, dy });
  };
  const onUp = (e: React.PointerEvent, c: CardInst) => {
    const f = dragFrom.current;
    dragFrom.current = null;
    setCarry(null);
    threadRef.current?.setAttribute('d', '');
    dotRef.current?.setAttribute('cx', '-99');
    if (!f || busy) return;
    if (f.moved) dropOn(c.uid, spotAt(e.clientX, e.clientY));
    else if (f.wasSel) setSel(null);
  };

  const enemy = b ? enemyDef(game, b.enemy) : null;
  const enemyName = enemy ? (enemy.id === 'boss' && bossName ? bossName : enemy.name) : '';
  const hero = characterOf(game, game.hero);
  const foe = characterOf(game, enemy?.character ?? 'snail');
  const relic = RELICS.find((x) => x.id === view.relic);
  const threat = b ? b.acts.flatMap((a) => (!a.done && a.kind === 'attack' ? [actRange(b, a)] : [])) : [];
  const sum = (k: 0 | 1) => Math.max(0, threat.reduce((s, r) => s + r[k], 0) - (b?.block ?? 0));
  const [least, worst] = [sum(0), sum(1)];
  const spent = !!b && !busy && !b.hand.some((c) => canPlay(game, view, c.uid));
  const pct = (n: number, of: number) => `${Math.max(0, Math.min(100, (n / of) * 100))}%`;
  const range = ([x, y]: [number, number]) => (x === y ? `${x}` : `${x}–${y}`);
  const oddsColor = (w: number) => (w >= 0.5 ? '#c9f08a' : w >= 0.3 ? '#ffe08f' : '#ff9d84');
  const picked = choice && view.phase === 'reward' ? { uid: 0, id: choice, up: false } : null;
  const campCard = campPick ? view.deck.find((c) => String(c.uid) === choice) : undefined;

  const topBar = (text: string) => (
    <header className="cb-top">
      <p>{text}</p>
      {view.startedAt && view.phase !== 'won' && view.phase !== 'lost' && <Clock end={view.startedAt + LIMIT_MS} />}
      <button type="button" className="cb-link" onClick={() => setSheet('menu')}>メニュー</button>
    </header>
  );

  return createPortal(
    <div ref={rootRef} className={`cb-root ${dice ? 'is-clash' : ''}`} role="dialog" aria-label="カードバトル">
      {inBattle && b && enemy && (
        <>
          <div className={`cb-scene ${shaking ? 'bt-shake' : ''}`} onPointerDown={(e) => !(e.target as HTMLElement).closest('button') && setSel(null)}>
            <FieldScene floor={view.floor} scenery={scenery} />
            <div className="cb-shade" />
            <div className="cb-dark" />
            <div className="cb-field cb-stage">
              <ActorView key={`e${view.floor}`} ref={enemyRef} character={foe} side="right" at={70} hue={enemy.hue} scale={enemy.scale} dizzy={b.broken > 0 && b.ehp > 0} />
              <ActorView ref={heroRef} character={hero} side="left" at={25} />

              {/* 敵の体力と体幹 */}
              <div className="cb-vital cb-vital--foe">
                <div className="cb-vital-row">
                  <b>{b.ehp}</b>
                  <span>{enemyName}</span>
                  {b.eblock > 0 && <span className="cb-guard" aria-label={`敵の守り ${b.eblock}`}>{b.eblock}</span>}
                </div>
                <div className="cb-bar"><i style={{ width: pct(b.ehp, b.emax), background: 'linear-gradient(#d8432c, #7f1a10)' }} /></div>
                <div className="cb-poise"><i style={{ width: b.broken ? '0%' : pct(b.stag, b.stagMax) }} /></div>
                <p className="cb-note">
                  {b.broken ? <b style={{ color: '#f0d592' }}>くずれている（ダメージ1.5倍）</b> : `体幹 ${b.stag}`}
                  {b.epower > 0 && `　怒り+${b.epower}`}
                  {b.weak > 0 && `　弱点${b.weak}`}
                </p>
              </div>
              {/* 自分の体力。しま模様は、このまま終えると減る分 */}
              <div className="cb-vital cb-vital--hero">
                <div className="cb-vital-row">
                  <b>{view.hp}</b>
                  {b.block > 0 && <span className="cb-guard" aria-label={`守り ${b.block}`}>{b.block}</span>}
                </div>
                <div className="cb-bar">
                  <i style={{ width: pct(view.hp, view.maxHp), background: 'linear-gradient(#7fae5b, #39602a)' }} />
                  {!busy && worst > 0 && <i className="is-threat" style={{ left: pct(view.hp - worst, view.maxHp), width: pct(Math.min(worst, view.hp), view.maxHp) }} />}
                </div>
                <p className="cb-note">
                  {!busy && worst > 0 ? <span style={{ color: '#ffb59e' }}>このままだと −{range([least, worst])}</span> : [b.focus > 0 && `集中+${b.focus}`, b.next > 0 && `次の攻撃+${b.next}`].filter(Boolean).join('　')}
                </p>
              </div>

              {/* 敵がこれからすること */}
              {!dice && b.ehp > 0 && (
                <div className="cb-intents">
                  <p className="cb-move">{b.moveName}</p>
                  <div className="cb-slots">
                    {b.acts.map((a, i) => {
                      if (a.kind !== 'attack')
                        return (
                          <div key={i} className="cb-slotbox">
                            <span className={`cb-slot cb-slot--other ${a.done ? 'is-done' : ''}`}>{a.kind === 'block' ? `守り ${a.n}` : a.kind === 'power' ? `怒り +${a.n}` : a.kind === 'sleepy' ? '眠気' : 'ため'}</span>
                          </div>
                        );
                      const r = actRange(b, a);
                      const ch = aiming && !a.done ? winChance(attackRange(game, run, selCard!), r) : null;
                      return (
                        <div key={i} data-spot={ch ? i : undefined} className={`cb-slotbox ${ch ? 'is-aim' : ''} ${over === String(i) ? 'is-over' : ''}`}>
                          <button type="button" disabled={!ch} onClick={() => cast(selCard!.uid, i)} aria-label={`敵の攻撃 ${range(r)}${ch ? `にぶつける。勝率 ${Math.round(ch.win * 100)}%` : ''}`} className={`cb-slot ${a.style === 'beam' ? 'cb-slot--beam' : ''} ${a.done ? 'is-done' : ''}`}>
                            {range(r)}
                          </button>
                          {ch && <span className="cb-odds" style={{ color: oddsColor(ch.win) }}>勝率{Math.round(ch.win * 100)}%</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 重ねる先：攻撃は敵、それ以外は自分 */}
              {aiming && (
                <button type="button" data-spot="foe" onClick={() => cast(selCard!.uid, null)} className={`cb-aim ${over === 'foe' ? 'is-over' : ''}`} style={{ right: '4%', width: '46%', bottom: 'var(--floor)', height: 'calc(112 * var(--px))' }}>
                  <span>本体を斬る</span>
                </button>
              )}
              {selCard && !aiming && (
                <button type="button" data-spot="self" onClick={() => cast(selCard.uid, null)} className={`cb-aim ${over === 'self' ? 'is-over' : ''}`} style={{ left: '5%', width: '34%', bottom: 'var(--floor)', height: 'calc(142 * var(--px))' }}>
                  <span>自分に使う</span>
                </button>
              )}

              {popups.map((p) => (
                <div key={p.id} className={`cb-pop cb-pop--${p.kind}`} style={{ left: p.side === 'enemy' ? '70%' : '24%', bottom: `calc(var(--floor) + (${p.side === 'enemy' ? 118 : 140} - ${p.row * 26}) * var(--px))` }} aria-hidden>
                  {p.text}
                </div>
              ))}
            </div>
            {dice && (
              <div className="cb-clash" aria-live="polite">
                <Roll side="hero" n={dice.p} fate={dice.result} />
                <Roll side="foe" n={dice.e} fate={dice.result === 'win' ? 'lose' : dice.result === 'lose' ? 'win' : dice.result} />
                {dice.result && <p className="cb-verdict">{VERDICT[dice.result]}</p>}
              </div>
            )}
            {banner && <p key={banner.id} className="cb-cry">{banner.text}</p>}
            {!busy && coach === 0 && <p className="cb-coach">{selCard ? (aiming ? '赤い札に重ねると、敵の攻撃と打ち合う' : '光っているところに重ねる') : 'カードを引っぱって、相手に重ねる'}</p>}
            {!busy && coach === 1 && !selCard && <p className="cb-coach">赤い札が残ったまま終えると、その攻撃を受ける</p>}
            {topBar(`第${KANJI[view.floor] ?? view.floor + 1}戦`)}
          </div>

          <div className="cb-desk">
            <div className={`cb-will ${short ? 'is-short' : ''}`} aria-label={`気力 ${b.energy}`}>
              {Array.from({ length: Math.max(3, b.energy) }, (_, i) => <i key={i} className={i < b.energy ? 'is-lit' : ''} />)}
              <span>{short ? '気力が足りない' : '気力'}</span>
            </div>
            <button type="button" className={`cb-btn ${spent ? 'is-ready' : ''}`} disabled={busy} onClick={close}>ターン終了</button>
          </div>

          <div className="cb-hand" style={{ '--n': b.hand.length } as React.CSSProperties}>
            {b.hand.map((c, i) => {
              const n = b.hand.length;
              const on = sel === c.uid && !busy;
              const d = carry?.uid === c.uid ? carry : null;
              const def = effective(game, c);
              return (
                <button
                  key={c.uid}
                  type="button"
                  onPointerDown={(e) => onDown(e, c)}
                  onPointerMove={(e) => onMove(e, c)}
                  onPointerUp={(e) => onUp(e, c)}
                  onPointerCancel={() => {
                    dragFrom.current = null;
                    setCarry(null);
                    setOver(null);
                    threadRef.current?.setAttribute('d', '');
                  }}
                  onClick={(e) => e.detail === 0 && (canPlay(game, run, c.uid) ? setSel(c.uid) : lack())}
                  aria-pressed={on}
                  aria-label={`${def.name}。気力${def.cost}。${cardText(def, attackRange(game, view, c)).join('。')}`}
                  className={`cb-held ${on ? 'is-picked' : ''} ${d ? 'is-carried' : ''}`}
                  style={{ '--i': i - (n - 1) / 2, '--ox': `${n > 1 ? (i / (n - 1)) * 100 : 50}%`, zIndex: i, animationDelay: `${i * 35}ms`, ...(d ? { transform: `translate(${d.dx}px, ${d.dy - 18}px) scale(1.1)` } : {}) } as React.CSSProperties}
                >
                  <CardFace rules={game} inst={c} run={view} dim={!canPlay(game, view, c.uid) && !busy} />
                </button>
              );
            })}
          </div>
          <svg className="cb-thread" aria-hidden><path ref={threadRef} d="" /><circle ref={dotRef} cx={-99} cy={-99} r={6} /></svg>
        </>
      )}

      {!inBattle && (
        <>
          <div className="cb-room-bg"><FieldScene floor={view.floor} scenery={scenery} /></div>
          {topBar(view.phase !== 'reward' && view.phase !== 'camp' ? '' : `第${KANJI[view.floor] ?? view.floor + 1}戦のあと`)}
        </>
      )}

      {view.phase === 'relic' && (
        <div className={`cb-room ${choice ? 'has-pick' : ''}`}>
          <h2>何を持っていく？</h2>
          <p className="cb-room-sub">三連戦のあいだ、ずっと効きます{saveKey && <><br />選ぶと始まります。制限時間は5分です</>}</p>
          <div className="cb-choices">
            {view.choices.map((id) => {
              const x = RELICS.find((y) => y.id === id)!;
              return (
                <button key={id} type="button" className="cb-choice" aria-pressed={choice === id} aria-label={`${x.name}。${x.text}`} onClick={() => setChoice(id)}>
                  <Page kind="power" title={x.name} icon={x.icon} lines={[x.text]} />
                </button>
              );
            })}
          </div>
          <p className="cb-detail">{choice && RELICS.find((x) => x.id === choice)?.text}</p>
          <div className="cb-actions">
            <button type="button" className={`cb-btn ${choice ? 'is-ready' : ''}`} disabled={!choice} onClick={() => {
              const next = pickRelic(game, run, choice!);
              if (saveKey) {
                next.startedAt = Date.now();
                onStart?.(next.startedAt);
              }
              jump(next);
            }}>これを持って行く</button>
          </div>
        </div>
      )}

      {view.phase === 'reward' && (
        <div className={`cb-room ${choice ? 'has-pick' : ''}`}>
          <h2>一枚、持ち帰る</h2>
          <p className="cb-room-sub">選んだカードはデッキに加わります</p>
          <div className="cb-choices">
            {view.choices.map((id) => (
              <button key={id} type="button" className="cb-choice" aria-pressed={choice === id} aria-label={effective(game, { id, up: false }).name} onClick={() => setChoice(id)}>
                <CardFace rules={game} inst={{ uid: 0, id, up: false }} />
              </button>
            ))}
          </div>
          <p className="cb-detail">{picked && <><b>{effective(game, picked).name}</b>{cardText(effective(game, picked)).join('。')}</>}</p>
          <div className="cb-actions">
            <button type="button" className={`cb-btn ${choice ? 'is-ready' : ''}`} disabled={!choice} onClick={() => jump(pickReward(run, choice))}>デッキに入れる</button>
            <button type="button" className="cb-link" onClick={() => jump(pickReward(run, null))}>もらわずに進む</button>
          </div>
        </div>
      )}

      {view.phase === 'camp' && (
        <div className={`cb-room ${choice ? 'has-pick' : ''}`}>
          <h2>{campPick === 'upgrade' ? 'どれをきたえる？' : campPick === 'remove' ? 'どれを手放す？' : '次の戦いの前に'}</h2>
          <p className="cb-room-sub">{campPick === 'upgrade' ? 'きたえた後の姿で並んでいます' : campPick === 'remove' ? '弱いカードを減らすと、強いカードが早く手に来ます' : `一つだけできます。体力 ${view.hp} / ${view.maxHp}`}</p>
          {!campPick ? (
            <div className="cb-choices">
              <button type="button" className="cb-choice" disabled={view.hp >= view.maxHp} aria-label="休む" onClick={() => jump(camp(game, run, { kind: 'rest' }))}>
                <Page kind="skill" title="休む" icon="BedDouble" lines={[view.hp >= view.maxHp ? '体力は満タンです' : `体力が ${REST_HEAL} もどる`]} dim={view.hp >= view.maxHp} />
              </button>
              <button type="button" className="cb-choice" disabled={!view.deck.some((c) => !c.up)} aria-label="きたえる" onClick={() => setCampPick('upgrade')}>
                <Page kind="attack" title="きたえる" icon="Hammer" lines={['デッキの1枚を強くする']} />
              </button>
              <button type="button" className="cb-choice" disabled={view.deck.length <= HAND} aria-label="手放す" onClick={() => setCampPick('remove')}>
                <Page kind="junk" title="手放す" icon="Wind" lines={['デッキから1枚を外す']} />
              </button>
            </div>
          ) : (
            <>
              <div className="cb-shelf">
                {view.deck.filter((c) => campPick === 'remove' || !c.up).map((c) => (
                  <button key={c.uid} type="button" aria-pressed={choice === String(c.uid)} aria-label={effective(game, c).name} onClick={() => setChoice(String(c.uid))}>
                    <CardFace rules={game} inst={campPick === 'upgrade' ? { ...c, up: true } : c} />
                  </button>
                ))}
              </div>
              <div className="cb-actions sticky bottom-0">
                <button type="button" className={`cb-btn ${campCard ? 'is-ready' : ''}`} disabled={!campCard} onClick={() => campCard && jump(camp(game, run, { kind: campPick, uid: campCard.uid }))}>{campPick === 'upgrade' ? 'きたえる' : '手放す'}</button>
                <button type="button" className="cb-btn" onClick={() => { setCampPick(null); setChoice(null); }}>もどる</button>
              </div>
            </>
          )}
        </div>
      )}

      {(view.phase === 'won' || view.phase === 'lost') && (
        <div className="cb-room">
          <h2 style={{ fontSize: 40, marginTop: '4dvh' }}>{view.phase === 'won' ? '三連戦、勝利' : view.timeUp ? '時間切れ' : '敗北'}</h2>
          <p className="cb-room-sub">{view.phase === 'won' ? '冒険の道に静けさがもどった' : view.timeUp ? '5分たったので、ここまでの成績で終わりです' : `${enemyName}に、第${KANJI[view.floor] ?? view.floor + 1}戦で敗れた`}</p>
          <dl className="cb-ledger">
            {saveKey && <div><dt>手に入れた EXP</dt><dd>+{gained}</dd></div>}
            {saveKey && gained < fullExp(view) && <p className="cb-room-sub">カードバトルの EXP は1日 {DAILY_EXP} までです</p>}
            {[['打ち合い', `${view.stats.clashWin}勝 ${view.stats.clashLose}敗`], ['体幹をくずした', `${view.stats.breaks}回`], ['最大の一撃', view.stats.best], ['与えたダメージ', view.stats.damage]].map(([k, v]) => (
              <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
            ))}
          </dl>
          <div className="cb-actions">
            {!saveKey && <button type="button" className="cb-btn is-ready" onClick={() => jump(newRun(game, freshSeed()))}>もう一度挑む</button>}
            <button type="button" className={`cb-btn ${saveKey ? 'is-ready' : ''}`} onClick={onClose}>{saveKey ? '勉強に戻る' : '工房に戻る'}</button>
          </div>
          {saveKey && <p className="cb-room-sub">あと{STUDY_MINUTES}分勉強すると、また遊べます</p>}
        </div>
      )}

      {sheet === 'menu' && (
        <div className="cb-sheet" role="dialog" aria-label="メニュー">
          <h2>メニュー</h2>
          <div className="cb-menu">
            <button type="button" className="cb-btn is-ready" onClick={() => setSheet(null)}>続ける</button>
            <button type="button" className="cb-btn" onClick={() => setSheet('deck')}>デッキを見る（{view.deck.length}枚）</button>
            <button type="button" className="cb-btn" onClick={() => setSheet('rules')}>ルール</button>
            <button type="button" className="cb-btn" aria-pressed={fast} onClick={() => { setFast(!fast); localStorage.setItem(FAST_KEY, fast ? '0' : '1'); }}>演出の速さ：{fast ? '速い' : 'ふつう'}</button>
            <button type="button" className="cb-btn" onClick={onClose}>{saveKey ? '閉じて勉強に戻る' : '工房に戻る'}</button>
          </div>
          <p className="cb-room-sub">{relic && `持ち物「${relic.name}」：${relic.text}`}{saveKey && <><br />閉じても時計は進みます。残り時間のうちなら続きから遊べます。</>}</p>
        </div>
      )}
      {sheet === 'deck' && (
        <div className="cb-sheet" role="dialog" aria-label="デッキ">
          <h2>デッキ</h2>
          {inBattle && b && <p className="cb-room-sub">山札 {b.draw.length}枚　捨て札 {b.discard.length}枚</p>}
          <div className="cb-shelf">{view.deck.map((c) => <CardFace key={c.uid} rules={game} inst={c} />)}</div>
          <button type="button" className="cb-btn sticky bottom-0 shrink-0" onClick={() => setSheet(null)}>閉じる</button>
        </div>
      )}
      {sheet === 'rules' && (
        <div className="cb-sheet" role="dialog" aria-label="ルール">
          <h2>ルール</h2>
          <ul className="cb-rules">
            <li><b>カードを相手に重ねる。</b>攻撃は敵へ、守りやわざは自分へ。左上の数字だけ気力を使う。</li>
            <li><b>敵の頭上の赤い札</b>は、敵がこれからする攻撃。攻撃カードを重ねると打ち合いになり、数字の大きいほうが勝つ。勝てばその攻撃を消してダメージ、負けるとその攻撃を受ける。</li>
            <li><b>打ち合いに勝つと体幹がけずれる。</b>なくなると敵は次のターンまで動けず、ダメージが1.5倍になる。</li>
            <li><b>残った赤い札</b>は、ターンを終えると飛んでくる。勝てそうにないときは守りを固める。</li>
          </ul>
          <button type="button" className="cb-btn" onClick={() => setSheet(null)}>閉じる</button>
        </div>
      )}
    </div>,
    document.body
  );
};
