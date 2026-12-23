// ゲーム工房「カード」：数字と効果を選ぶだけで作れる。説明文は自動で付く
import React, { useState } from 'react';
import { CardFace } from '../gamified/cards/CardFace';
import type { CardDef, Effect, EffectKind, Trigger } from '../gamified/cards/engine';
import type { GameData } from '../gamified/cards/gameData';
import { ICONS, PixelIcon } from '../gamified/cards/icons';
import { showAlert, showConfirm } from '../../lib/dialog';
import { newId } from './store';
import { B, Check, cls, Num, Select, Text } from './ui';

const KINDS: { id: EffectKind; name: string }[] = [
  { id: 'block', name: '守りを得る' }, { id: 'draw', name: 'カードを引く' }, { id: 'energy', name: '気力を得る' }, { id: 'next', name: '次の攻撃を強く' }, { id: 'focus', name: '集中（ずっと攻撃を強く）' }, { id: 'weak', name: '敵を弱点にする' },
  { id: 'stagger', name: '体幹をけずる' }, { id: 'heal', name: '体力を回復' }, { id: 'hurt', name: '体力を失う' }, { id: 'grow', name: '使うたび強くなる' }, { id: 'sleepy', name: '眠気が混ざる' }, { id: 'habitBlock', name: '毎ターン守り' }, { id: 'habitDraw', name: '毎ターン多く引く' }
];
const WHEN: { id: Trigger; name: string }[] = [{ id: 'use', name: '使ったとき' }, { id: 'hit', name: '当たったとき' }, { id: 'win', name: '打ち合いに勝ったとき' }, { id: 'lose', name: '打ち合いに負けたとき' }];

export const CardTab: React.FC<{ game: GameData; change: (g: GameData) => void }> = ({ game, change }) => {
  const [sel, setSel] = useState(game.cards[0].id);
  const c = game.cards.find((x) => x.id === sel) ?? game.cards[0];
  const save = (p: Partial<CardDef>) => change({ ...game, cards: game.cards.map((x) => (x.id === c.id ? { ...c, ...p } : x)) });
  const add = (base: CardDef) => {
    const id = newId('card');
    change({ ...game, cards: [...game.cards, { ...base, id }] });
    setSel(id);
  };
  const effects = (es: Effect[]) => save({ effects: es });
  const deck = game.cards.reduce((s, x) => s + x.starter, 0);
  const remove = async () => {
    if (deck - c.starter < 5) return void showAlert('最初のデッキが5枚より少なくなるので消せません');
    if (await showConfirm(`「${c.name}」を消しますか？`, { okLabel: '消す', danger: true })) {
      change({ ...game, cards: game.cards.filter((x) => x.id !== c.id) });
      setSel(game.cards.find((x) => x.id !== c.id)!.id);
    }
  };
  const view = (id: string, up = false) => ({ uid: 0, id, up });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      <div className="space-y-4 max-lg:order-2">
        <div className="flex items-center justify-between">
          <p className="gs-dim">{game.cards.length}種類（最初のデッキは {deck}枚）</p>
          <B k="main" onClick={() => add({ id: '', name: '新しいカード', type: 'attack', cost: 1, min: 4, max: 7, hits: 1, effects: [], starter: 0, rarity: 'common', icon: 'Star' })}>新しいカード</B>
        </div>
        <div className="gs-cards">
          {game.cards.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === c.id} aria-label={x.name} onClick={() => setSel(x.id)}>
              <CardFace rules={game} inst={view(x.id)} />
            </button>
          ))}
        </div>
      </div>

      <div className={`${cls.panel} space-y-3 self-start`}>
        <div className="flex justify-center gap-3">
          <div className="text-center gs-dim"><div className="w-[136px]"><CardFace rules={game} inst={view(c.id)} /></div>ふつう</div>
          <div className="text-center gs-dim"><div className="w-[136px]"><CardFace rules={game} inst={view(c.id, true)} /></div>きたえた後（自動）</div>
        </div>
        <Text label="名前" value={c.name} max={12} onChange={(name) => save({ name })} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="種類" value={c.type as 'attack' | 'skill' | 'power'} options={[{ id: 'attack', name: '攻撃' }, { id: 'skill', name: 'わざ' }, { id: 'power', name: '習慣（ずっと続く）' }]} onChange={(type) => save({ type, hits: type === 'attack' ? Math.max(1, c.hits) : 0, fromBlock: undefined, ...(type === 'attack' && c.max === 0 ? { min: 4, max: 7 } : {}) })} />
          <Num label="気力（使うのに必要）" value={c.cost} max={9} onChange={(cost) => save({ cost })} />
        </div>
        {c.type === 'attack' && (
          <>
            <div className="flex flex-wrap gap-3">
              {!c.fromBlock && <Num label="最小" value={c.min} onChange={(min) => save({ min, max: Math.max(min, c.max) })} />}
              {!c.fromBlock && <Num label="最大" value={c.max} onChange={(max) => save({ max, min: Math.min(max, c.min) })} />}
              <Num label="回数" value={c.hits} min={1} max={9} onChange={(hits) => save({ hits })} />
            </div>
            <Check label="数字を振らず、いまの守りの値で攻撃する" value={!!c.fromBlock} onChange={(v) => save({ fromBlock: v || undefined })} />
          </>
        )}
        <div className="space-y-2">
          <p className="gs-title">効果</p>
          {c.effects.map((e, i) => {
            const set = (p: Partial<Effect>) => effects(c.effects.map((x, j) => (j === i ? { ...x, ...p } : x)));
            return (
              <div key={i} className="flex flex-wrap items-end justify-between gap-2 gs-row">
                <div className="w-full space-y-2">
                  <Select label="" value={e.kind} options={KINDS} onChange={(kind) => set({ kind })} />
                  {c.type === 'attack' && <Select label="" value={e.on} options={WHEN} onChange={(on) => set({ on })} />}
                </div>
                <Num label="" value={e.n} min={1} onChange={(n) => set({ n })} />
                <B k="danger" aria-label="効果を消す" onClick={() => effects(c.effects.filter((_, j) => j !== i))}>消す</B>
              </div>
            );
          })}
          <B disabled={c.effects.length >= 5} onClick={() => effects([...c.effects, { on: 'use', kind: 'block', n: 5 }])}>効果を足す</B>
        </div>
        {c.type !== 'power' && <Check label="使うとこの戦いでは消える" value={!!c.exhaust} onChange={(v) => save({ exhaust: v || undefined })} />}
        <div className="grid grid-cols-2 gap-3">
          <Select label="ごほうびでの出やすさ" value={c.rarity} options={[{ id: 'common', name: 'よく出る' }, { id: 'rare', name: 'めったに出ない' }, { id: 'none', name: '出ない' }]} onChange={(rarity) => save({ rarity })} />
          <Num label="最初のデッキの枚数" value={c.starter} max={10} onChange={(starter) => deck - c.starter + starter >= 5 && save({ starter })} />
        </div>
        <div>
          <p className="mb-1 gs-dim">絵</p>
          <div className="grid max-h-[180px] grid-cols-7 gap-1 overflow-y-auto">
            {Object.keys(ICONS).map((k) => (
              <button key={k} type="button" aria-label={k} aria-pressed={c.icon === k} onClick={() => save({ icon: k })} className="gs-icon"><PixelIcon name={k} className="block h-8 w-8" /></button>
            ))}
          </div>
        </div>
        <div className="flex gap-2 border-t border-[#a8854a]/45 pt-3">
          <B onClick={() => add({ ...c, name: c.name, starter: 0 })}>写しを作る</B>
          <B k="danger" onClick={() => void remove()}>消す</B>
        </div>
      </div>
    </div>
  );
};
