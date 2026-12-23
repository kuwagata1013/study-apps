// カード1枚の見た目
import React from 'react';
import { attackRange, cardText, effective, type CardInst, type Rules, type Run } from './engine';
import { CardIcon } from './icons';

const TYPE = {
  attack: { name: '攻撃', cls: 'cb-card--attack' },
  skill: { name: 'わざ', cls: 'cb-card--skill' },
  power: { name: '習慣', cls: 'cb-card--power' },
  junk: { name: 'じゃま', cls: 'cb-card--junk' }
} as const;

export const CardFace: React.FC<{ rules: Rules; inst: CardInst; run?: Run; big?: boolean; dim?: boolean }> = ({ rules, inst, run, big, dim }) => {
  const c = effective(rules, inst);
  const t = TYPE[c.type];
  const [a, b] = run?.battle ? attackRange(rules, run, inst) : [c.min, c.max];
  const boosted = c.type === 'attack' && !c.fromBlock && a > c.min;
  const main = c.effects.find((e) => e.kind === 'block');
  return (
    <div className={`cb-card ${t.cls} ${big ? 'cb-card--big' : ''} ${dim ? 'cb-card--dim' : ''} ${c.rarity === 'rare' ? 'cb-card--rare' : ''}`}>
      <span className="cb-cost">{c.cost}</span>
      <p className={`cb-name ${inst.up ? 'text-lime-200' : ''}`}>{c.name}</p>
      <div className="cb-art">
        <CardIcon name={c.icon} size={big ? 34 : 24} />
      </div>
      <p className={`cb-num ${boosted ? 'text-lime-200' : ''}`}>
        {c.type === 'attack' ? (c.fromBlock && !run?.battle ? '守り' : a === b ? a : `${a}〜${b}`) : main ? `守${main.n}` : t.name}
        {c.hits > 1 && <span className="text-[0.75em]">×{c.hits}</span>}
      </p>
      {big && (
        <div className="cb-text">
          {cardText(c).map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      )}
    </div>
  );
};
