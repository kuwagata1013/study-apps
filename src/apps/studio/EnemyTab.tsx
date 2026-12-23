// ゲーム工房「敵」：体力・見た目・行動の順番。自動で何百回も遊んで、難しさの目安を出す
import React, { useEffect, useRef, useState } from 'react';
import { Copy, Gauge, Plus, Swords, Trash2 } from 'lucide-react';
import { ActorView } from '../gamified/cards/ActorView';
import { cardDef, simulate, type Act, type EnemyDef, type Move, type SimResult } from '../gamified/cards/engine';
import { characterOf, type GameData } from '../gamified/cards/gameData';
import { showAlert, showConfirm } from '../../lib/dialog';
import { newId } from './store';
import { B, cls, Num, Select, Slide, Text } from './ui';
import '../gamified/BattleScene.css';
import '../gamified/cards/cards.css';

const ACTS: { id: Act['kind']; name: string }[] = [{ id: 'attack', name: '攻撃' }, { id: 'block', name: '守りを固める' }, { id: 'power', name: '怒り（攻撃アップ）' }, { id: 'sleepy', name: '眠気をさそう' }, { id: 'charge', name: '力をためる（見せるだけ）' }];
const makeAct = (k: Act['kind']): Act => (k === 'attack' ? { kind: k, min: 5, max: 8, style: 'ram' } : k === 'charge' ? { kind: k } : { kind: k, n: k === 'block' ? 8 : 1 });

const Moves: React.FC<{ moves: Move[]; min: number; onChange: (m: Move[]) => void }> = ({ moves, min, onChange }) => (
  <div className="space-y-2">
    {moves.map((m, i) => {
      const set = (p: Partial<Move>) => onChange(moves.map((x, j) => (j === i ? { ...x, ...p } : x)));
      return (
        <div key={i} className="space-y-2 rounded-lg border border-neutral-800 p-2.5">
          <div className="flex items-end gap-2">
            <div className="flex-1"><Text label={`${i + 1}番目の行動の名前`} value={m.name} max={16} onChange={(name) => set({ name })} /></div>
            <B k="danger" className="!px-2" disabled={moves.length <= min} aria-label="この行動を消す" onClick={() => onChange(moves.filter((_, j) => j !== i))}><Trash2 size={13} /></B>
          </div>
          {m.acts.map((a, k) => {
            const put = (n: Act) => set({ acts: m.acts.map((x, j) => (j === k ? n : x)) });
            return (
              <div key={k} className="flex flex-wrap items-end gap-2 rounded bg-neutral-900 p-2">
                <div className="w-40"><Select label="" value={a.kind} options={ACTS} onChange={(kind) => put(makeAct(kind))} /></div>
                {a.kind === 'attack' && (
                  <>
                    <Num label="最小" value={a.min} onChange={(v) => put({ ...a, min: v, max: Math.max(v, a.max) })} />
                    <Num label="最大" value={a.max} onChange={(v) => put({ ...a, max: v, min: Math.min(v, a.min) })} />
                    <div className="w-28"><Select label="見せ方" value={a.style} options={[{ id: 'ram', name: '体当たり' }, { id: 'beam', name: 'ビーム' }]} onChange={(style) => put({ ...a, style })} /></div>
                  </>
                )}
                {(a.kind === 'block' || a.kind === 'power' || a.kind === 'sleepy') && <Num label="量" value={a.n} min={1} onChange={(n) => put({ ...a, n })} />}
                <B k="danger" className="!px-2" aria-label="これを消す" onClick={() => set({ acts: m.acts.filter((_, j) => j !== k) })}><Trash2 size={13} /></B>
              </div>
            );
          })}
          <B disabled={m.acts.length >= 3} onClick={() => set({ acts: [...m.acts, makeAct('attack')] })}><Plus size={13} /> 同時にすることを足す</B>
        </div>
      );
    })}
    <B disabled={moves.length >= 8} onClick={() => onChange([...moves, { name: '新しい行動', acts: [makeAct('attack')] }])}><Plus size={13} /> 行動を足す</B>
  </div>
);

// 自動対戦で難しさを測る（画面が固まらないように少しずつ）
const Balance: React.FC<{ game: GameData }> = ({ game }) => {
  const [res, setRes] = useState<{ careful: SimResult; casual: SimResult; done: number } | null>(null);
  const token = useRef(0);
  const TOTAL = 200;
  // 数字を変えたら、前の結果は古いので消す
  useEffect(() => {
    token.current++;
    setRes(null);
  }, [game]);
  useEffect(() => () => void token.current++, []);
  const add = (a: SimResult | null, b: SimResult): SimResult => {
    if (!a) return b;
    const runs = a.runs + b.runs;
    const picks = new Map(a.picks.map((p) => [p.id, { ...p }]));
    for (const p of b.picks) {
      const q = picks.get(p.id) ?? { id: p.id, seen: 0, won: 0 };
      picks.set(p.id, { id: p.id, seen: q.seen + p.seen, won: q.won + p.won });
    }
    return { runs, wins: a.wins + b.wins, lostAt: a.lostAt.map((v, i) => v + b.lostAt[i]), turns: (a.turns * a.runs + b.turns * b.runs) / runs, picks: [...picks.values()] };
  };
  const start = async () => {
    const me = ++token.current;
    let careful: SimResult | null = null;
    let casual: SimResult | null = null;
    for (let done = 0; done < TOTAL; done += 10) {
      careful = add(careful, simulate(game, 10, 1000 + done * 104729, 0));
      casual = add(casual, simulate(game, 10, 5000 + done * 104729, 0.3));
      if (token.current !== me) return;
      setRes({ careful, casual, done: done + 10 });
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const pct = (s: SimResult) => Math.round((s.wins / s.runs) * 100);
  const running = !!res && res.done < TOTAL;
  const picks = res && !running ? res.careful.picks.map((p) => ({ ...p, r: p.won / p.seen })).filter((p) => p.seen >= 6).sort((a, b) => b.r - a.r) : [];
  const verdict = res && !running ? (pct(res.careful) > 90 ? 'かなり簡単です。敵の体力か攻撃を上げてみましょう' : pct(res.careful) < 40 ? 'かなり難しいです。敵を少し弱くしてみましょう' : 'ちょうどよい範囲です') : '';
  return (
    <div className={`${cls.panel} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold"><Gauge size={15} className="inline text-sky-400" /> 難しさを測る</p>
        <B k="main" disabled={running} onClick={() => void start()}>{running ? `対戦中 ${res.done} / ${TOTAL}` : `自動で${TOTAL}回遊ばせる`}</B>
      </div>
      {res ? (
        <>
          <div className="grid grid-cols-2 gap-2 text-center">
            {[{ n: '慎重に遊ぶ人', s: res.careful }, { n: 'ときどき適当な人', s: res.casual }].map(({ n, s }) => (
              <div key={n} className="rounded-lg bg-neutral-900 p-2">
                <p className="text-[11px] text-neutral-400">{n}の勝率</p>
                <p className="text-2xl font-black text-white">{pct(s)}%</p>
                <p className="text-[10px] text-neutral-400">負けた戦い 1戦目{s.lostAt[0]}・2戦目{s.lostAt[1]}・3戦目{s.lostAt[2]}／平均{s.turns.toFixed(0)}ターン</p>
              </div>
            ))}
          </div>
          {verdict && <p className="text-xs font-bold text-sky-300">{verdict}</p>}
          {picks.length > 5 && (
            <p className="text-[11px] leading-relaxed text-neutral-400">
              もらうと勝ちやすいカード：{picks.slice(0, 3).map((p) => cardDef(game, p.id).name).join('、')}
              <br />もらっても勝ちにくいカード：{picks.slice(-3).map((p) => cardDef(game, p.id).name).join('、')}
            </p>
          )}
        </>
      ) : (
        <p className="text-[11px] text-neutral-400">コンピューターが今のカードと敵で遊び、勝率の目安を出します。慎重に遊ぶ人で 60〜80% くらいが目安です。</p>
      )}
    </div>
  );
};

export const EnemyTab: React.FC<{ game: GameData; change: (g: GameData) => void; onTry: (g: GameData) => void }> = ({ game, change, onTry }) => {
  const [sel, setSel] = useState(game.enemies[0].id);
  const e = game.enemies.find((x) => x.id === sel) ?? game.enemies[0];
  const save = (p: Partial<EnemyDef>) => change({ ...game, enemies: game.enemies.map((x) => (x.id === e.id ? { ...e, ...p } : x)) });
  const add = (base: EnemyDef) => {
    const id = newId('enemy');
    change({ ...game, enemies: [...game.enemies, { ...base, id }] });
    setSel(id);
  };
  const remove = async () => {
    if (game.enemies.filter((x) => x.tier === e.tier).length <= 1) return void showAlert(`${e.tier}戦目の敵がいなくなるので消せません`);
    if (await showConfirm(`「${e.name}」を消しますか？`, { okLabel: '消す', danger: true })) change({ ...game, enemies: game.enemies.filter((x) => x.id !== e.id) });
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        <B k="main" className="w-full" onClick={() => add({ id: '', name: '新しい敵', note: '', tier: 1, hp: 42, stagger: 18, character: e.character, hue: 0, scale: 0.8, moves: [{ name: '攻撃', acts: [makeAct('attack')] }], rage: [] })}><Plus size={14} /> 新しい敵</B>
        {([1, 2, 3] as const).map((t) => (
          <div key={t} className="space-y-1">
            <p className="pt-1 text-[11px] font-bold text-neutral-500">{t}戦目（この中から1体が出る）</p>
            {game.enemies.filter((x) => x.tier === t).map((x) => (
              <button key={x.id} type="button" aria-current={x.id === e.id} onClick={() => setSel(x.id)} className={`w-full truncate rounded-xl border px-3 py-2 text-left text-sm font-bold ${x.id === e.id ? 'border-sky-500 bg-sky-950/50' : 'border-neutral-800 bg-black hover:bg-neutral-800'}`}>{x.name}</button>
            ))}
          </div>
        ))}
      </div>
      <div className="space-y-4">
        <Balance game={game} />
        <div className={`${cls.panel} grid gap-4 md:grid-cols-[240px_1fr]`}>
          <div className="cb-stage bt-stage relative aspect-[6/5] self-start overflow-hidden rounded-xl">
            <ActorView key={`${e.id}${e.character}`} character={characterOf(game, e.character)} side="right" at={55} hue={e.hue} scale={e.scale} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Text label="名前" value={e.name} max={16} onChange={(name) => save({ name })} />
            <Select label="見た目のキャラ" value={e.character} options={game.characters} onChange={(character) => save({ character })} />
            <Slide label="色ちがい" unit="度" value={e.hue} min={0} max={360} step={5} onChange={(hue) => save({ hue })} />
            <Slide label="大きさ" unit="倍" value={e.scale} min={0.4} max={1.6} step={0.02} onChange={(scale) => save({ scale })} />
            <Num label="体力" value={e.hp} min={1} max={999} onChange={(hp) => save({ hp })} />
            <Num label="体幹" value={e.stagger} min={1} max={999} onChange={(stagger) => save({ stagger })} />
            <Select label="何戦目に出る" value={String(e.tier) as '1' | '2' | '3'} options={[{ id: '1', name: '1戦目' }, { id: '2', name: '2戦目' }, { id: '3', name: '3戦目（ボス）' }]} onChange={(t) => game.enemies.filter((x) => x.tier === e.tier).length > 1 ? save({ tier: Number(t) as 1 | 2 | 3 }) : void showAlert(`${e.tier}戦目の敵がいなくなるので変えられません`)} />
          </div>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <B k="main" onClick={() => onTry({ ...game, enemies: [{ ...e, tier: 1 }, ...([2, 3] as const).map((tier) => ({ ...e, id: `${e.id}_${tier}`, tier }))] })}><Swords size={14} /> この敵とすぐ戦ってみる</B>
            <B onClick={() => add({ ...e, name: e.name })}><Copy size={13} /> 写しを作る</B>
            <B k="danger" onClick={() => void remove()}><Trash2 size={13} /> 消す</B>
          </div>
        </div>
        <div className={`${cls.panel} space-y-2`}>
          <p className="text-sm font-bold">行動の順番 <span className="text-[11px] font-normal text-neutral-400">上から順に、最後まで行ったら最初に戻る</span></p>
          <Moves moves={e.moves} min={1} onChange={(moves) => save({ moves })} />
        </div>
        <div className={`${cls.panel} space-y-2`}>
          <p className="text-sm font-bold">体力が半分を切ったら <span className="text-[11px] font-normal text-neutral-400">空なら変わらない</span></p>
          <Moves moves={e.rage} min={0} onChange={(rage) => save({ rage })} />
        </div>
      </div>
    </div>
  );
};
