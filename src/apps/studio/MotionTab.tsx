// ゲーム工房「動き」：ポーズ・位置・傾きを順に並べて動きを作る。ゲームと同じ部品で動かすので、見たとおりになる
import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Play, Plus, Repeat, RotateCcw, Trash2 } from 'lucide-react';
import { ActorView, type ActorHandle } from '../gamified/cards/ActorView';
import { FX, MOTION_PRESETS, MOTIONS, motionOf, POSES, step, type MotionName, type Step } from '../gamified/cards/characters';
import { characterOf, type GameData } from '../gamified/cards/gameData';
import { B, Check, cls, Select, Slide } from './ui';
import '../gamified/BattleScene.css';
import '../gamified/cards/cards.css';

export const MotionTab: React.FC<{ game: GameData; sel: string; onSel: (id: string) => void; change: (g: GameData) => void }> = ({ game, sel, onSel, change }) => {
  const c = game.characters.find((x) => x.id === sel) ?? game.characters[0];
  const [motion, setMotion] = useState<MotionName>('attack');
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [slow, setSlow] = useState(false);
  const [now, setNow] = useState(-1);
  const me = useRef<ActorHandle>(null);
  const other = useRef<ActorHandle>(null);
  const token = useRef(0);
  const steps = motionOf(c, motion);
  const cur = steps[Math.min(index, steps.length - 1)];
  const isHero = c.id === game.hero;
  const foe = characterOf(game, isHero ? (game.enemies[0]?.character ?? 'snail') : game.hero);

  const stop = () => {
    token.current++;
    me.current?.reset();
    other.current?.reset();
    setPlaying(false);
    setNow(-1);
  };
  useEffect(() => () => void token.current++, []);
  const save = (next: Step[] | null) => {
    if (playing) stop();
    const motions = { ...c.motions };
    if (next) motions[motion] = next;
    else delete motions[motion];
    change({ ...game, characters: game.characters.map((x) => (x.id === c.id ? { ...c, motions } : x)) });
  };
  const patch = (p: Partial<Step>) => save(steps.map((s, i) => (i === index ? { ...s, ...p } : s)));
  const play = async () => {
    const id = ++token.current;
    setPlaying(true);
    do {
      const speed = slow ? 0.3 : 1;
      await me.current?.play(steps, {
        speed, onStep: (i) => token.current === id && setNow(i),
        onHit: () => {
          if (['attack', 'heavy', 'beam'].includes(motion)) void other.current?.play('hurt', { speed });
        }
      });
      if (token.current !== id) return;
      await new Promise((r) => setTimeout(r, 350));
    } while (loop && token.current === id);
    if (token.current === id) {
      setPlaying(false);
      setNow(-1);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="キャラ" value={c.id} options={game.characters} onChange={(id) => { stop(); setIndex(0); onSel(id); }} />
        <Select label="どの動き" value={motion} options={MOTIONS} onChange={(m) => { stop(); setIndex(0); setMotion(m); }} />
        <Select
          label="型から選ぶ"
          value=""
          options={[{ id: '', name: '型を選ぶと入れかわります' }, ...[...MOTION_PRESETS].sort((a, b) => Number(b.for === motion) - Number(a.for === motion)).map((p) => ({ id: p.id, name: p.name }))]}
          onChange={(id) => { const p = MOTION_PRESETS.find((x) => x.id === id); if (p) { setIndex(0); save(p.steps.map((s) => ({ ...s }))); } }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div className="cb-stage bt-stage relative h-[250px] sm:h-[290px] overflow-hidden rounded-xl border border-neutral-700">
            <div className="absolute inset-x-0 bottom-0 h-6 bg-black/30" />
            <ActorView key={foe.id} ref={other} character={foe} side={isHero ? 'right' : 'left'} at={isHero ? 72 : 19} />
            <ActorView key={`me${c.id}`} ref={me} character={c} side={isHero ? 'left' : 'right'} at={isHero ? 19 : 72} still={playing ? null : cur} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <B k="main" onClick={() => (playing ? stop() : void play())}><Play size={14} /> {playing ? '止める' : '動かす'}</B>
            <Check label="くり返す" value={loop} onChange={setLoop} />
            <Check label="ゆっくり" value={slow} onChange={setSlow} />
            <span className="text-[11px] text-neutral-500">{Math.round(steps.reduce((s, x) => s + x.ms, 0)) / 1000}秒</span>
            <B className="ml-auto" disabled={!c.motions[motion]} onClick={() => { setIndex(0); save(null); }}><RotateCcw size={13} /> 初期の動きに戻す</B>
          </div>
          {/* 並び：幅が時間の長さ */}
          <div className="flex gap-1 overflow-x-auto pb-1" role="listbox" aria-label="動きの並び">
            {steps.map((s, i) => (
              <button key={i} type="button" role="option" aria-selected={i === index} onClick={() => { stop(); setIndex(i); }} style={{ flex: `${Math.max(60, s.ms)} 0 64px` }} className={`h-14 rounded-lg border px-1 text-left text-[10px] font-bold leading-tight ${now === i ? 'border-yellow-300 bg-yellow-900/40' : i === index ? 'border-sky-500 bg-sky-950' : 'border-neutral-700 bg-black hover:bg-neutral-800'}`}>
                <span className="block truncate">{i + 1}. {POSES.find((p) => p.id === s.pose)?.name}</span>
                <span className="block text-neutral-400">{s.ms / 1000}秒</span>
                <span className="block text-rose-300">{s.hit ? '★当たる' : ''}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <B disabled={steps.length >= 20} onClick={() => { save([...steps.slice(0, index + 1), step({}), ...steps.slice(index + 1)]); setIndex(index + 1); }}><Plus size={13} /> 次に足す</B>
            <B disabled={steps.length >= 20} onClick={() => { save([...steps.slice(0, index + 1), { ...cur, hit: false }, ...steps.slice(index + 1)]); setIndex(index + 1); }}><Copy size={13} /> 写しを足す</B>
            <B disabled={index === 0} aria-label="前へ" onClick={() => { const a = [...steps]; [a[index - 1], a[index]] = [a[index], a[index - 1]]; save(a); setIndex(index - 1); }}><ChevronLeft size={14} /></B>
            <B disabled={index >= steps.length - 1} aria-label="後ろへ" onClick={() => { const a = [...steps]; [a[index + 1], a[index]] = [a[index], a[index + 1]]; save(a); setIndex(index + 1); }}><ChevronRight size={14} /></B>
            <B k="danger" disabled={steps.length <= 1} onClick={() => { save(steps.filter((_, i) => i !== index)); setIndex(Math.max(0, index - 1)); }}><Trash2 size={13} /> 消す</B>
          </div>
        </div>

        <div className={`${cls.panel} space-y-2.5`}>
          <p className="text-xs font-bold text-sky-300"><Repeat size={12} className="inline" /> {index + 1}番目の形</p>
          <Select label="ポーズ" value={cur.pose} options={POSES} onChange={(pose) => patch({ pose })} />
          <Slide label="長さ" unit="秒" value={cur.ms / 1000} min={0.02} max={1.5} step={0.01} onChange={(v) => patch({ ms: Math.round(v * 1000) })} />
          <Slide label="前へ進む" unit="%" value={cur.x} min={-25} max={60} onChange={(x) => patch({ x })} />
          <Slide label="高さ（ジャンプ）" value={cur.y} min={-10} max={90} onChange={(y) => patch({ y })} />
          <Slide label="傾き（＋で前のめり）" unit="度" value={cur.rot} min={-180} max={180} onChange={(rot) => patch({ rot })} />
          <div className="grid grid-cols-2 gap-2">
            <Slide label="横の伸び" value={cur.sx} min={0.3} max={1.8} step={0.01} onChange={(sx) => patch({ sx })} />
            <Slide label="縦の伸び" value={cur.sy} min={0.1} max={1.8} step={0.01} onChange={(sy) => patch({ sy })} />
          </div>
          <Slide label="濃さ" value={cur.o} min={0} max={1} step={0.05} onChange={(o) => patch({ o })} />
          <Select label="光の効果" value={cur.fx} options={FX} onChange={(fx) => patch({ fx })} />
          <div className="grid grid-cols-2">
            <Check label="ここで当たる" value={cur.hit} onChange={(hit) => save(steps.map((s, i) => ({ ...s, hit: hit ? i === index : i === index ? false : s.hit })))} />
            <Check label="残像" value={cur.ghost} onChange={(ghost) => patch({ ghost })} />
            <Check label="白く光る" value={cur.flash} onChange={(flash) => patch({ flash })} />
            <Check label="震える" value={cur.shake} onChange={(shake) => patch({ shake })} />
          </div>
        </div>
      </div>
    </div>
  );
};
