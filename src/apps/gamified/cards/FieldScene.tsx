// カードバトルの舞台：冒険の画面と同じ景色（選んでいる景色）を、1枚の絵にして引きのばす
import React, { useEffect, useRef } from 'react';
import { createRandom, layersOf, paintLayer, SCENERIES, TILE, type Scenery } from '../scenery';
import { mix, sceneColors, type Phase } from '../sceneTime';

const W = 320;
const H = 220;
const GROUND = 172; // 地面が始まる高さ
// 戦いが進むほど日が暮れていく
const PHASES: Phase[] = ['day', 'evening', 'night'];

const paint = (g: CanvasRenderingContext2D, scenery: Scenery, floor: number) => {
  const phase = PHASES[Math.max(0, Math.min(PHASES.length - 1, floor))];
  const colors = sceneColors({ phase, weather: 'sunny' }, scenery.sky);
  const r = createRandom(77);
  const sky = g.createLinearGradient(0, 0, 0, GROUND);
  colors.sky.forEach((c, i) => sky.addColorStop([0, 0.45, 0.75, 1][i], c));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  if (phase === 'night') {
    g.fillStyle = '#fdf6da';
    for (let i = 0; i < 60; i++) g.fillRect(Math.floor(r() * W), Math.floor(r() * 100), 1, 1);
  }
  // 太陽・夕日・月
  const [x, y, s] = phase === 'evening' ? [196, 92, 12] : [204, 44, 9];
  g.fillStyle = phase === 'night' ? '#fdf3c4' : phase === 'evening' ? '#ffe096' : '#fffbe0';
  for (let dy = -s; dy <= s; dy++) {
    const half = Math.floor(Math.sqrt(s * s - dy * dy) + 0.3);
    g.fillRect(x - half, y + dy, half * 2 + 1, 1);
  }
  // 遠景・中景・近景
  const art = layersOf(scenery);
  const tile = document.createElement('canvas');
  for (const [layer, tint, lift, shift] of [[art.far, colors.far, 22, 0], [art.mid, colors.mid, 14, 40], [art.near, colors.near, 0, 0]] as const) {
    paintLayer(tile, layer, tint, 1);
    for (let tx = -shift; tx < W; tx += TILE) g.drawImage(tile, tx, GROUND - lift - layer.height);
  }
  // 地面。手前ほど暗くして、粒を散らす
  const tinted = (c: string) => mix(c, colors.near.color, colors.near.amount);
  const [base, light, dark] = scenery.ground.map(tinted);
  for (let gy = GROUND; gy < H; gy++) {
    g.fillStyle = mix(base, '#141a14', ((gy - GROUND) / (H - GROUND)) * 0.5);
    g.fillRect(0, gy, W, 1);
  }
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() < 0.5 ? light : dark;
    g.fillRect(Math.floor(r() * W), GROUND + 2 + Math.floor(r() * (H - GROUND - 2)), r() < 0.4 ? 2 : 1, 1);
  }
};

export const FieldScene: React.FC<{ floor: number; scenery?: Scenery }> = ({ floor, scenery = SCENERIES[0] }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (g) paint(g, scenery, floor);
  }, [floor, scenery]);
  return <canvas ref={ref} width={W} height={H} className="cb-view" aria-hidden />;
};
