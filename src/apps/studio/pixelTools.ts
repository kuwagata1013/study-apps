// ゲーム工房：絵・動画のコマから、背景を消してドット絵のコマを作る（すべて端末の中で処理。どこにも送らない）
export interface RawFrame {
  id: number;
  label: string;
  data: ImageData;
  dx: number; // 位置の手直し（ドット）
  dy: number;
  zoom: number; // 大きさの手直し
}
export interface CutOptions {
  mode: 'auto' | 'green' | 'edge' | 'none'; // 背景の消し方
  strength: number; // 0〜100
  height: number; // できあがりの背の高さ（ドット。1枚目の絵の高さ）
  colors: number; // 色数（0 なら減らさない）
  outline: boolean;
  specks: number; // これより小さい離れた点を消す
  align: 'same' | 'feet'; // same：同じ動画のコマ（元の位置のまま）／ feet：べつべつの絵（足もとでそろえる）
}
export const DEFAULT_CUT: CutOptions = { mode: 'auto', strength: 50, height: 80, colors: 32, outline: false, specks: 6, align: 'same' };

const MAX_SIDE = 1280;
export const toImageData = (src: CanvasImageSource, w: number, h: number): ImageData => {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
};

const green = (d: Uint8ClampedArray, i: number) => d[i + 1] - Math.max(d[i], d[i + 2]);

// ふちの色の中央値＝背景の色とみなす
const borderColor = (im: ImageData) => {
  const px: number[][] = [[], [], []];
  let clear = 0;
  let n = 0;
  const add = (x: number, y: number) => {
    const i = (y * im.width + x) * 4;
    n++;
    if (im.data[i + 3] < 20) clear++;
    else for (let k = 0; k < 3; k++) px[k].push(im.data[i + k]);
  };
  const sx = Math.max(1, Math.floor(im.width / 60));
  const sy = Math.max(1, Math.floor(im.height / 60));
  for (let x = 0; x < im.width; x += sx) { add(x, 0); add(x, im.height - 1); }
  for (let y = 0; y < im.height; y += sy) { add(0, y); add(im.width - 1, y); }
  const med = px.map((a) => a.sort((p, q) => p - q)[a.length >> 1] ?? 0);
  return { rgb: med, clear: clear / n > 0.4 };
};

// 残すところ＝1
const maskOf = (im: ImageData, o: CutOptions): Uint8Array => {
  const { width: w, height: h, data: d } = im;
  const m = new Uint8Array(w * h);
  for (let p = 0; p < m.length; p++) m[p] = d[p * 4 + 3] > 127 ? 1 : 0;
  if (o.mode === 'none') return m;
  const bg = borderColor(im);
  if (o.mode === 'auto' && bg.clear) return m; // はじめから透明な絵
  const isGreen = o.mode === 'green' || (o.mode === 'auto' && bg.rgb[1] - Math.max(bg.rgb[0], bg.rgb[2]) > 60);
  if (isGreen) {
    const limit = 85 - o.strength * 0.8; // 50 で 45
    for (let p = 0; p < m.length; p++) if (green(d, p * 4) > limit) m[p] = 0;
    return m;
  }
  // ふちからつながっている、背景に近い色だけを消す（体の中の白い服などは残る）
  const tol = 12 + o.strength * 1.1;
  const near = (p: number) => {
    const i = p * 4;
    return Math.abs(d[i] - bg.rgb[0]) + Math.abs(d[i + 1] - bg.rgb[1]) + Math.abs(d[i + 2] - bg.rgb[2]) < tol * 1.7;
  };
  const stack: number[] = [];
  const seen = new Uint8Array(w * h);
  const push = (p: number) => {
    if (seen[p] || (m[p] && !near(p))) return;
    seen[p] = 1;
    stack.push(p);
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!;
    m[p] = 0;
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  return m;
};

interface Box { x0: number; y0: number; x1: number; y1: number }
// 小さなゴミに引っぱられないように、1列・1行に少し以上あるところだけで囲む
const boxOf = (m: Uint8Array, w: number, h: number): Box | null => {
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { cols[x]++; rows[y]++; }
  const min = 3;
  const x0 = cols.findIndex((v) => v >= min);
  const y0 = rows.findIndex((v) => v >= min);
  if (x0 < 0 || y0 < 0) return null;
  return { x0, y0, x1: cols.findLastIndex((v) => v >= min) + 1, y1: rows.findLastIndex((v) => v >= min) + 1 };
};
const feetX = (m: Uint8Array, w: number, b: Box) => {
  let s = 0;
  let n = 0;
  for (let y = Math.floor(b.y1 - (b.y1 - b.y0) * 0.2); y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) if (m[y * w + x]) { s += x; n++; }
  return n ? s / n : (b.x0 + b.x1) / 2;
};

const removeSpecks = (im: ImageData, min: number) => {
  const { width: w, height: h, data: d } = im;
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !d[s * 4 + 3]) continue;
    const group = [s];
    seen[s] = 1;
    for (let k = 0; k < group.length; k++) {
      const x = group[k] % w;
      const y = (group[k] - x) / w;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const q = ny * w + nx;
          if (!seen[q] && d[q * 4 + 3]) { seen[q] = 1; group.push(q); }
        }
    }
    if (group.length < min) for (const p of group) d[p * 4 + 3] = 0;
  }
};

// 全部のコマで同じ色の組を使う（k平均法）。コマを切りかえても色がちらつかない
const reduceColors = (ims: ImageData[], k: number) => {
  const all: number[][] = [];
  for (const im of ims) for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) all.push([im.data[i], im.data[i + 1], im.data[i + 2]]);
  if (all.length <= k) return;
  const stride = Math.max(1, Math.floor(all.length / 5000));
  const pts = all.filter((_, i) => i % stride === 0);
  const dist = (a: number[], b: number[]) => (a[0] - b[0]) ** 2 * 0.8 + (a[1] - b[1]) ** 2 * 1.2 + (a[2] - b[2]) ** 2 * 0.7;
  // いちばん離れた色から順に選んで始める
  const cen = [pts[0]];
  const far = pts.map((p) => dist(p, cen[0]));
  while (cen.length < k) {
    let bi = 0;
    for (let i = 1; i < pts.length; i++) if (far[i] > far[bi]) bi = i;
    if (far[bi] < 4) break;
    const c = pts[bi];
    cen.push(c);
    pts.forEach((p, i) => (far[i] = Math.min(far[i], dist(p, c))));
  }
  const nearest = (p: number[]) => {
    let b = 0;
    let bd = Infinity;
    for (let i = 0; i < cen.length; i++) {
      const v = dist(p, cen[i]);
      if (v < bd) { bd = v; b = i; }
    }
    return b;
  };
  for (let t = 0; t < 8; t++) {
    const sum = cen.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      const s = sum[nearest(p)];
      s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    sum.forEach((s, i) => s[3] && (cen[i] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]));
  }
  for (const im of ims)
    for (let i = 0; i < im.data.length; i += 4) {
      if (!im.data[i + 3]) continue;
      const c = cen[nearest([im.data[i], im.data[i + 1], im.data[i + 2]])];
      im.data[i] = c[0]; im.data[i + 1] = c[1]; im.data[i + 2] = c[2];
    }
};

const addOutline = (im: ImageData) => {
  const { width: w, height: h, data: d } = im;
  const solid = new Uint8Array(w * h);
  for (let p = 0; p < solid.length; p++) solid[p] = d[p * 4 + 3] ? 1 : 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (solid[p]) continue;
      if ((x > 0 && solid[p - 1]) || (x < w - 1 && solid[p + 1]) || (y > 0 && solid[p - w]) || (y < h - 1 && solid[p + w])) d.set([28, 20, 26, 255], p * 4);
    }
};

export interface Sheet {
  frames: ImageData[];
  bodyX: number;
  ids?: number[]; // どの元の絵から作ったか（何も残らなかった絵は抜ける）
}
export const makeFrames = (raws: RawFrame[], o: CutOptions): Sheet | null => {
  const cut = raws.map((r) => {
    const m = maskOf(r.data, o);
    return { r, m, box: boxOf(m, r.data.width, r.data.height) };
  });
  const first = cut.find((c) => c.box);
  if (!first?.box) return null;
  const cell0 = Math.max(0.5, (first.box.y1 - first.box.y0) / o.height); // 1ドットが元の絵の何 px か
  const same = o.align === 'same' && cut.every((c) => c.r.data.width === first.r.data.width && c.r.data.height === first.r.data.height);
  const footX0 = feetX(first.m, first.r.data.width, first.box);
  // コマごとに、元の絵の足もとの点を、できあがりの (0, 0) に合わせる
  const parts = cut.filter((c) => c.box).map((c) => {
    const box = c.box!;
    const cell = (same ? cell0 : cell0 * (c.r.data.height / first.r.data.height)) / c.r.zoom;
    const ax = same ? footX0 : feetX(c.m, c.r.data.width, box);
    const ay = same ? first.box!.y1 : box.y1;
    return { c, cell, ax, ay, l: Math.floor((box.x0 - ax) / cell) + c.r.dx, r: Math.ceil((box.x1 - ax) / cell) + c.r.dx, t: Math.floor((box.y0 - ay) / cell) + c.r.dy, b: Math.ceil((box.y1 - ay) / cell) + c.r.dy };
  });
  const L = Math.min(...parts.map((p) => p.l)) - 1;
  const R = Math.max(...parts.map((p) => p.r)) + 1;
  const T = Math.min(...parts.map((p) => p.t)) - 1;
  const B = Math.max(...parts.map((p) => p.b), 0) + (o.outline ? 1 : 0);
  const W = Math.min(600, R - L);
  const H = Math.min(400, B - T);
  const frames = parts.map(({ c, cell, ax, ay }) => {
    const out = new ImageData(W, H);
    const { width: w, height: h, data: d } = c.r.data;
    const greenBg = green(new Uint8ClampedArray(borderColor(c.r.data).rgb), 0) > 60;
    const st = Math.max(1, Math.floor(cell / 7));
    for (let gy = 0; gy < H; gy++)
      for (let gx = 0; gx < W; gx++) {
        const x0 = ax + (gx + L - c.r.dx) * cell;
        const y0 = ay + (gy + T - c.r.dy) * cell;
        const pick: [number, number][] = []; // [明るさ, 位置]
        let n = 0;
        for (let y = Math.floor(y0); y < Math.max(Math.floor(y0) + 1, Math.floor(y0 + cell)); y += st)
          for (let x = Math.floor(x0); x < Math.max(Math.floor(x0) + 1, Math.floor(x0 + cell)); x += st) {
            n++;
            if (x < 0 || y < 0 || x >= w || y >= h || !c.m[y * w + x]) continue;
            const i = (y * w + x) * 4;
            pick.push([d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, i]);
          }
        if (pick.length < n * 0.5 || !pick.length) continue;
        // 明るさが真ん中の点の色を使う（混ぜないので、色がにごらない）
        pick.sort((a, b) => a[0] - b[0]);
        const i = pick[pick.length >> 1][1];
        const q = (gy * W + gx) * 4;
        out.data[q] = d[i];
        out.data[q + 1] = greenBg ? Math.min(d[i + 1], Math.max(d[i], d[i + 2]) + 25) : d[i + 1]; // 緑の照り返しをおさえる
        out.data[q + 2] = d[i + 2];
        out.data[q + 3] = 255;
      }
    if (o.specks > 1) removeSpecks(out, o.specks);
    return out;
  });
  if (o.colors > 0) reduceColors(frames, o.colors);
  if (o.outline) frames.forEach(addOutline);
  return { frames, bodyX: Math.round(-L), ids: parts.map((p) => p.c.r.id) };
};

// 押したところから、つながっている似た色をまとめて消す（足の間の白・影など）
export const eraseArea = (im: ImageData, x: number, y: number, tol: number): ImageData => {
  const { width: w, height: h } = im;
  const out = new ImageData(new Uint8ClampedArray(im.data), w, h);
  const d = im.data;
  const s = (y * w + x) * 4;
  if (!d[s + 3]) return out;
  const seen = new Uint8Array(w * h);
  const stack = [y * w + x];
  const gone: number[] = [];
  seen[stack[0]] = 1;
  while (stack.length) {
    const p = stack.pop()!;
    gone.push(p);
    out.data[p * 4 + 3] = 0;
    const px = p % w;
    for (const q of [px > 0 ? p - 1 : -1, px < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (q < 0 || q >= w * h || seen[q] || !d[q * 4 + 3]) continue;
      seen[q] = 1;
      const i = q * 4;
      if (Math.abs(d[i] - d[s]) + Math.abs(d[i + 1] - d[s + 1]) + Math.abs(d[i + 2] - d[s + 2]) <= tol) stack.push(q);
    }
  }
  // 境目のにじんだ色（消した色に少し近い）を、2ドットぶんだけ追いかけて消す
  const around = (p: number) => {
    const px = p % w;
    const list: number[] = [];
    for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) if (px + dx >= 0 && px + dx < w && p + dy + dx >= 0 && p + dy + dx < w * h) list.push(p + dy + dx);
    return list;
  };
  let edge = [...gone];
  for (let k = 0; k < 2; k++) {
    const next: number[] = [];
    for (const p of edge)
      for (const q of around(p)) {
        const i = q * 4;
        if (!out.data[i + 3] || Math.abs(d[i] - d[s]) + Math.abs(d[i + 1] - d[s + 1]) + Math.abs(d[i + 2] - d[s + 2]) > tol * 2.4) continue;
        out.data[i + 3] = 0;
        next.push(q);
      }
    gone.push(...next);
    edge = next;
  }
  // 消したところのとなりにできた、小さなかけらも消す
  const checked = new Uint8Array(w * h);
  for (const p of gone)
    for (const start of around(p)) {
      if (checked[start] || !out.data[start * 4 + 3]) continue;
      const group = [start];
      checked[start] = 1;
      for (let k = 0; k < group.length; k++)
        for (const q of around(group[k])) if (!checked[q] && out.data[q * 4 + 3]) { checked[q] = 1; group.push(q); }
      if (group.length < 16) for (const q of group) out.data[q * 4 + 3] = 0;
    }
  return out;
};

// ===== 横に並べた1枚の絵との行き来 =====
const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d', { willReadFrequently: true })! };
};
export const joinFrames = (frames: ImageData[]): string => {
  const { c, g } = canvasOf(frames[0].width * frames.length, frames[0].height);
  frames.forEach((f, i) => g.putImageData(f, i * f.width, 0));
  return c.toDataURL('image/png');
};
export const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => reject(new Error('絵を読み込めませんでした'));
    im.src = src;
  });
export const splitFrames = async (src: string, fw: number, fh: number, n: number): Promise<ImageData[]> => {
  const im = await loadImage(src);
  const { g } = canvasOf(fw * n, fh);
  g.drawImage(im, 0, 0);
  return Array.from({ length: n }, (_, i) => g.getImageData(i * fw, 0, fw, fh));
};
// 大きさのちがうコマどうしを、足もと（下のふち）と体のまん中でそろえて1つにする
export const mergeSheets = (a: Sheet, b: Sheet): Sheet => {
  const all = [...a.frames.map((f) => ({ f, x: a.bodyX })), ...b.frames.map((f) => ({ f, x: b.bodyX }))];
  const left = Math.ceil(Math.max(...all.map((v) => v.x)));
  const right = Math.ceil(Math.max(...all.map((v) => v.f.width - v.x)));
  const h = Math.max(...all.map((v) => v.f.height));
  return {
    bodyX: left,
    frames: all.map(({ f, x }) => {
      const { c, g } = canvasOf(left + right, h);
      g.putImageData(f, Math.round(left - x), h - f.height);
      return g.getImageData(0, 0, c.width, c.height);
    })
  };
};

// ===== 動画からコマを取る =====
export const seekTo = (v: HTMLVideoElement, t: number) =>
  new Promise<void>((resolve) => {
    const target = Math.min(Math.max(0, t), Math.max(0, (v.duration || 0) - 0.02));
    if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return resolve();
    const done = () => {
      clearTimeout(id);
      v.removeEventListener('seeked', done);
      resolve();
    };
    const id = setTimeout(done, 3000);
    v.addEventListener('seeked', done);
    v.currentTime = target;
  });
