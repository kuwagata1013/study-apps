// カードバトルの舞台：夜の図書館。キャラと同じドット絵になるように、小さな絵をプログラムで描いて引きのばす
import React, { useEffect, useRef } from 'react';
import { createRandom } from '../scenery';

const W = 320;
const H = 220;
const HORIZON = 164;
// 戦いが進むほど、窓の外が不穏になる
const NIGHT = [
  { sky: '#2c4668', glow: '#9fb9d6' },
  { sky: '#40356b', glow: '#b3a2dc' },
  { sky: '#6b1f27', glow: '#e08a72' }
];
const BOOKS = ['#5b2a23', '#6d4527', '#2d3c4c', '#43492f', '#7a6032', '#452a3c', '#39302a', '#4d1f24'];

const paint = (g: CanvasRenderingContext2D, floor: number) => {
  const r = createRandom(77);
  const px = (c: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  };
  const night = NIGHT[Math.min(NIGHT.length - 1, floor)];
  px('#1a110c', 0, 0, W, H);
  // 本棚
  for (let bay = 0; bay < 5; bay++) {
    const x0 = bay * 64 + 4;
    if (bay === 2) continue;
    for (let y = 2; y < HORIZON - 6; y += 27) {
      px('#120b08', x0, y, 56, 23);
      let x = x0 + 1;
      while (x < x0 + 53) {
        const w = 2 + Math.floor(r() * 4);
        const h = 13 + Math.floor(r() * 8);
        if (r() < 0.09) {
          x += 4;
          continue;
        }
        const c = BOOKS[Math.floor(r() * BOOKS.length)];
        const bw = Math.min(w, x0 + 55 - x);
        px(c, x, y + 23 - h, bw, h);
        px('rgba(255,225,170,0.14)', x, y + 23 - h, 1, h);
        if (w > 3 && r() < 0.6) px('#a8854a', x + 1, y + 23 - h + 3, bw - 2, 1);
        x += w + (r() < 0.2 ? 1 : 0);
      }
      px('#4a2f1d', x0, y + 23, 56, 3);
      px('#6b4629', x0, y + 23, 56, 1);
    }
  }
  // まん中の窓
  const wx = 130;
  px('#2a1a12', wx, 0, 60, HORIZON);
  g.fillStyle = night.sky;
  g.beginPath();
  g.moveTo(wx + 7, 136);
  g.lineTo(wx + 7, 46);
  g.quadraticCurveTo(wx + 7, 14, wx + 30, 8);
  g.quadraticCurveTo(wx + 53, 14, wx + 53, 46);
  g.lineTo(wx + 53, 136);
  g.fill();
  g.fillStyle = night.glow;
  g.beginPath();
  g.arc(wx + 38, 44, 8, 0, 7);
  g.fill();
  g.fillStyle = night.sky;
  g.beginPath();
  g.arc(wx + 34, 42, 7, 0, 7);
  g.fill();
  for (let i = 0; i < 12; i++) px(night.glow, wx + 10 + r() * 40, 24 + r() * 96, 1, 1);
  px('#1a100b', wx + 29, 8, 2, 128);
  for (const y of [48, 78, 108]) px('#1a100b', wx + 7, y, 46, 2);
  px('#5b3a23', wx + 3, 136, 54, 4);
  // 柱
  for (let i = 0; i <= 5; i++) {
    const x = i * 64 - 4;
    px('#2b1a11', x, 0, 8, HORIZON);
    px('#4a2f1d', x + 1, 0, 2, HORIZON);
    px('#8d6b39', x - 1, 26, 10, 2);
    px('#8d6b39', x - 1, HORIZON - 8, 10, 2);
  }
  // 奥を暗く沈めて、手前のキャラを浮かせる
  px('rgba(10,6,4,0.36)', 0, 0, W, HORIZON);
  // 灯り
  for (const x of [64, 128, 192, 256]) {
    const l = g.createRadialGradient(x, 82, 1, x, 82, 40);
    l.addColorStop(0, 'rgba(255,196,104,0.5)');
    l.addColorStop(1, 'rgba(255,170,70,0)');
    g.fillStyle = l;
    g.fillRect(x - 40, 42, 80, 80);
    px('#8d6b39', x - 3, 90, 6, 2);
    px('#e9dcb8', x - 1, 85, 2, 5);
    px('#ffd98a', x - 1, 81, 2, 4);
    px('#fff6d8', x, 82, 1, 2);
  }
  // 石の床（奥に向かって細かくなる）
  for (let y = HORIZON; y < H; y++) {
    const d = y - 128;
    const v = Math.floor(1500 / d);
    for (let x = 0; x < W; x++) {
      const u = Math.floor(((x - 160) / d) * 2.2 + 100);
      const near = (y - HORIZON) / (H - HORIZON);
      const dark = (u + v) % 2 === 0;
      const base = dark ? 34 : 46;
      const c = base * (0.75 + near * 0.45);
      g.fillStyle = `rgb(${c * 1.12 | 0},${c * 0.86 | 0},${c * 0.72 | 0})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  px('#0f0906', 0, HORIZON, W, 2);
  // じゅうたん
  px('#4b1518', 0, 176, W, 26);
  px('#5d1b1d', 0, 178, W, 22);
  px('#a8854a', 0, 177, W, 1);
  px('#a8854a', 0, 200, W, 1);
  for (let x = 4; x < W; x += 16) {
    px('#7a5a2e', x, 188, 3, 1);
    px('#7a5a2e', x + 1, 187, 1, 3);
  }
  // 窓から床に落ちる光
  g.fillStyle = `${night.glow}22`;
  g.beginPath();
  g.moveTo(140, HORIZON);
  g.lineTo(182, HORIZON);
  g.lineTo(214, H);
  g.lineTo(116, H);
  g.fill();
};

export const LibraryScene: React.FC<{ floor: number }> = ({ floor }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (g) paint(g, floor);
  }, [floor]);
  return <canvas ref={ref} width={W} height={H} className="cb-library" aria-hidden />;
};
