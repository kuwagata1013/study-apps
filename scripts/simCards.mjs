// カードバトルの難易度の目安：node scripts/simCards.mjs（自動対戦の勝率。慎重・ときどき適当・全部適当）
import { simulate } from '../src/apps/gamified/cards/engine.ts';
import { DEFAULT_RULES } from '../src/apps/gamified/cards/content.ts';
const scale = Number(process.argv[2] ?? 1);
const rules = scale === 1 ? DEFAULT_RULES : {
  ...DEFAULT_RULES,
  enemies: DEFAULT_RULES.enemies.map((e) => {
    const up = (ms) => ms.map((m) => ({ ...m, acts: m.acts.map((a) => (a.kind === 'attack' ? { ...a, min: Math.round(a.min * scale), max: Math.round(a.max * scale) } : a)) }));
    return { ...e, hp: Math.round(e.hp * scale), stagger: Math.round(e.stagger * scale), moves: up(e.moves), rage: up(e.rage) };
  })
};
for (const careless of [0, 0.3, 1]) {
  const s = simulate(rules, 1000, 5, careless);
  console.log(`適当さ${careless} 勝率 ${((100 * s.wins) / s.runs).toFixed(1)}% 負けた戦い ${s.lostAt} 平均 ${s.turns.toFixed(1)}番`);
  if (!careless) console.log(s.picks.map((p) => `${p.id}:${Math.round((100 * p.won) / p.seen)}(${p.seen})`).join(' '));
}
