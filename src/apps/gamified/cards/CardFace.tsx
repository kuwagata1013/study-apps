// カード1枚の見た目：本の1ページ。左が背表紙（気力と縦書きの題名）なので、重ねて持っても何のカードか読める
import React from 'react';
import { attackRange, cardText, effective, type CardInst, type Rules, type Run } from './engine';
import { PixelIcon } from './icons';

export const Page: React.FC<{ kind: 'attack' | 'skill' | 'power' | 'junk'; title: string; icon: string; seal?: React.ReactNode; num?: React.ReactNode; lines: string[]; rare?: boolean; up?: boolean; dim?: boolean }> = ({ kind, title, icon, seal, num, lines, rare, up, dim }) => (
  <div className={`cb-page cb-page--${kind} ${rare ? 'is-rare' : ''} ${dim ? 'is-dim' : ''}`}>
    <div className="cb-page-in">
      <div className="cb-spine">
        {seal !== undefined && <span className="cb-seal">{seal}</span>}
        <span className={`cb-title ${title.length > 7 ? 'is-long' : ''}`}>{title}</span>
        {up && <span className="cb-up">改</span>}
      </div>
      <div className="cb-leaf">
        <div className="cb-plate">
          <PixelIcon name={icon} className="cb-print" />
        </div>
        {num !== undefined && <p className="cb-num">{num}</p>}
        <div className={`cb-text ${num === undefined ? 'is-large' : ''}`}>
          {lines.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      </div>
    </div>
  </div>
);

export const CardFace: React.FC<{ rules: Rules; inst: CardInst; run?: Run; dim?: boolean }> = ({ rules, inst, run, dim }) => {
  const c = effective(rules, inst);
  const [a, b] = run?.battle ? attackRange(rules, run, inst) : [c.min, c.max];
  const boosted = c.type === 'attack' && !c.fromBlock && a > c.min;
  const block = c.effects.find((e) => e.kind === 'block' && e.on === 'use');
  const attack = c.type === 'attack';
  // 大きな数字で出したものは、文で繰り返さない
  const lines = cardText(c).slice(attack && !c.fromBlock ? 1 : 0).filter((x) => attack || !block || x !== `守り ${block.n}`);
  const num = attack ? (
    <span className={boosted ? 'is-boosted' : ''}>
      {c.fromBlock && !run?.battle ? '守り' : a === b ? a : `${a}–${b}`}
      {c.hits > 1 && <small>×{c.hits}</small>}
    </span>
  ) : block ? (
    <><small>守り</small>{block.n}</>
  ) : undefined;
  return <Page kind={c.type} title={c.name.replace(/\+$/, '')} up={inst.up && c.type !== 'junk'} icon={c.icon} seal={c.cost} num={num} lines={lines} rare={c.rarity === 'rare'} dim={dim} />;
};
