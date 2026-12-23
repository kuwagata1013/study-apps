// ゲーム工房「キャラ」：絵や動画を入れる → 背景を消してドット絵にする → ポーズに割り当てる → 手直し
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, ImagePlus, PaintBucket, Loader2, Pencil, Pipette, Plus, Trash2, Undo2, Video } from 'lucide-react';
import { POSES, SNAIL, type Character, type PoseName } from '../gamified/cards/characters';
import type { GameData } from '../gamified/cards/gameData';
import { showAlert, showConfirm } from '../../lib/dialog';
import { DEFAULT_CUT, eraseArea, joinFrames, loadImage, makeFrames, mergeSheets, seekTo, splitFrames, toImageData, type CutOptions, type RawFrame, type Sheet } from './pixelTools';
import { newId } from './store';
import { B, Check, checker, cls, Select, Slide, Text } from './ui';

// ドットの絵を1コマ映す
export const FrameView: React.FC<{ data: ImageData; className?: string; style?: React.CSSProperties }> = ({ data, className, style }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    ref.current?.getContext('2d')?.putImageData(data, 0, 0);
  }, [data]);
  return <canvas ref={ref} width={data.width} height={data.height} className={className} style={{ imageRendering: 'pixelated', ...style }} />;
};

// ===== 取り込み =====
let rawId = 1;
const Importer: React.FC<{ target: Character | null; onDone: (sheet: Sheet, mode: 'new' | 'replace' | 'add', name: string) => void; onCancel: () => void }> = ({ target, onDone, onCancel }) => {
  const [raws, setRaws] = useState<RawFrame[]>([]);
  const [opt, setOpt] = useState<CutOptions>(DEFAULT_CUT);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState('');
  const [video, setVideo] = useState<{ url: string; name: string } | null>(null);
  const [thumbs, setThumbs] = useState<{ t: number; url: string }[]>([]);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [name, setName] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const scan = useRef(0);
  const set = (p: Partial<CutOptions>) => setOpt((o) => ({ ...o, ...p }));

  useEffect(() => () => void (video && URL.revokeObjectURL(video.url)), [video]);
  useEffect(() => () => void scan.current++, []);
  // 設定を動かすたびに作り直す（少し待ってまとめて）
  useEffect(() => {
    if (!raws.length) {
      setSheet(null);
      return;
    }
    const id = setTimeout(() => setSheet(makeFrames(raws, opt)), 120);
    return () => clearTimeout(id);
  }, [raws, opt]);

  const addFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/'));
    const movie = files.find((f) => f.type.startsWith('video/'));
    if (!images.length && !movie) return void showAlert('絵（PNG・JPG など）か動画（MP4 など）を選んでください');
    if (movie) {
      scan.current++;
      setThumbs([]);
      setVideo({ url: URL.createObjectURL(movie), name: movie.name });
      set({ align: 'same' });
    }
    if (!name) setName((movie ?? images[0]).name.replace(/\.[^.]+$/, '').slice(0, 20));
    if (!images.length) return;
    setBusy('絵を読み込み中');
    const out: RawFrame[] = [];
    for (const f of images) {
      const url = URL.createObjectURL(f);
      try {
        const im = await loadImage(url);
        out.push({ id: rawId++, label: f.name, data: toImageData(im, im.naturalWidth, im.naturalHeight), dx: 0, dy: 0, zoom: 1 });
      } catch {
        void showAlert(`「${f.name}」を読み込めませんでした`);
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    if (raws.length + out.length > 1) set({ align: 'feet' });
    setRaws((r) => [...r, ...out].slice(0, 24));
    setBusy('');
  };

  // 動画：等間隔に12コマの見本を並べる
  const onVideoReady = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const me = ++scan.current;
    setDur(v.duration);
    setBusy('コマを並べています');
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = Math.round((160 * v.videoHeight) / v.videoWidth);
    const list: { t: number; url: string }[] = [];
    for (let i = 0; i < 12; i++) {
      const t = ((i + 0.5) / 12) * v.duration;
      await seekTo(v, t);
      if (scan.current !== me) return;
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      list.push({ t, url: c.toDataURL('image/jpeg', 0.7) });
      setThumbs([...list]);
    }
    setBusy('');
  };
  const grab = async (t: number) => {
    const v = videoRef.current;
    if (!v) return;
    await seekTo(v, t);
    setTime(t);
    const data = toImageData(v, v.videoWidth, v.videoHeight);
    setRaws((r) => [...r, { id: rawId++, label: `${t.toFixed(1)}秒`, data, dx: 0, dy: 0, zoom: 1 }].slice(0, 24));
  };
  const patch = (id: number, p: Partial<RawFrame>) => setRaws((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <label
        className="flex cursor-pointer flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-neutral-600 bg-neutral-900 p-6 text-center hover:border-sky-500"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void addFiles([...e.dataTransfer.files]);
        }}
      >
        <span className="flex gap-2 text-sky-400"><ImagePlus size={24} /><Video size={24} /></span>
        <span className="text-sm font-bold">絵か動画を選ぶ（ここに落としてもOK）</span>
        <span className="text-[11px] text-neutral-400">ふつうのイラスト・手描きの写真・ドット絵・動画。何枚でも一度に入れられます。端末の中だけで処理します</span>
        <input type="file" accept="image/*,video/*" multiple className="sr-only" onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      </label>

      {video && (
        <div className={`${cls.panel} space-y-3`}>
          <p className="text-xs font-bold text-neutral-300">使うコマをクリック（{raws.length} コマ選択中）{busy && <span className="ml-2 text-sky-400"><Loader2 size={12} className="inline animate-spin" /> {busy}</span>}</p>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {thumbs.map((t) => (
              <button key={t.t} type="button" disabled={!!busy} onClick={() => void grab(t.t)} className="relative overflow-hidden rounded border border-neutral-700 hover:border-sky-400">
                <img src={t.url} alt={`${t.t.toFixed(1)}秒のコマ`} className="w-full" />
                <span className="absolute bottom-0 right-0 bg-black/70 px-1 text-[10px]">{t.t.toFixed(1)}秒</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <video ref={videoRef} src={video.url} muted playsInline preload="auto" onLoadedData={() => void onVideoReady()} onError={() => void showAlert('この動画は、このブラウザでは開けませんでした（MP4 をおすすめします）')} className="w-full max-w-[280px] rounded border border-neutral-700" />
            <div className="flex-1 space-y-2">
              <Slide label="こまかく探す" unit="秒" value={time} min={0} max={dur || 1} step={0.04} onChange={(t) => { setTime(t); if (videoRef.current) videoRef.current.currentTime = t; }} />
              <B k="main" disabled={!!busy} onClick={() => void grab(time)}><Plus size={14} /> このコマを使う</B>
            </div>
          </div>
        </div>
      )}

      {raws.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
          <div className={`${cls.panel} space-y-3`}>
            <Select label="背景の消し方" value={opt.mode} onChange={(mode) => set({ mode })} options={[{ id: 'auto', name: 'おまかせ' }, { id: 'green', name: '緑の背景を消す' }, { id: 'edge', name: 'まわりの1色を消す（白など）' }, { id: 'none', name: '消さない' }]} />
            {opt.mode !== 'none' && <Slide label="消す強さ" value={opt.strength} min={0} max={100} onChange={(strength) => set({ strength })} />}
            <Slide label="ドットの細かさ（背の高さ）" unit="ドット" value={opt.height} min={24} max={160} onChange={(height) => set({ height })} />
            <Slide label="色の数（0 は減らさない）" value={opt.colors} min={0} max={64} step={4} onChange={(colors) => set({ colors })} />
            <Slide label="小さなゴミを消す" value={opt.specks} min={0} max={60} onChange={(specks) => set({ specks })} />
            <Check label="黒いふちどりを付ける" value={opt.outline} onChange={(outline) => set({ outline })} />
            <Select label="コマのそろえ方" value={opt.align} onChange={(align) => set({ align })} options={[{ id: 'same', name: '元の位置のまま（同じ動画）' }, { id: 'feet', name: '足もとでそろえる（べつべつの絵）' }]} />
          </div>
          <div className={`${cls.panel} space-y-3`}>
            {sheet ? (
              <>
                <p className="text-xs font-bold text-neutral-300">できあがり（1コマ {sheet.frames[0].width}×{sheet.frames[0].height} ドット）</p>
                <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
                  {raws.map((r, i) => ({ r, i, f: sheet.frames[sheet.ids?.indexOf(r.id) ?? i] })).map(({ r, i, f }) => (
                    <div key={r.id} className="space-y-1.5 rounded-lg border border-neutral-800 p-1.5">
                      <div className="flex h-[150px] items-end justify-center rounded" style={checker}>
                        {f ? <FrameView data={f} className="max-h-full max-w-full" style={{ height: 150, width: 'auto', objectFit: 'contain' }} /> : <p className="self-center text-[11px] text-neutral-300">何も残っていません</p>}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-neutral-400">
                        <span className="truncate">{i + 1}. {r.label}</span>
                        <button type="button" onClick={() => setRaws((x) => x.filter((y) => y.id !== r.id))} className="p-1 text-red-300" aria-label={`${i + 1}コマ目を外す`}><Trash2 size={13} /></button>
                      </div>
                      {raws.length > 1 && (
                        <details className="text-[11px] text-neutral-400">
                          <summary className="cursor-pointer">位置・大きさを直す</summary>
                          <Slide label="左右" value={r.dx} min={-30} max={30} onChange={(dx) => patch(r.id, { dx })} />
                          <Slide label="上下" value={r.dy} min={-30} max={30} onChange={(dy) => patch(r.id, { dy })} />
                          <Slide label="大きさ" value={r.zoom} min={0.5} max={1.6} step={0.02} onChange={(zoom) => patch(r.id, { zoom })} />
                        </details>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-neutral-400">足の間の白や影が残っても大丈夫。キャラにした後、「ドットを手直しする」の「まとめて消す」で1回押せば消えます。</p>
                <div className="flex flex-wrap items-end gap-2 border-t border-neutral-800 pt-3">
                  <div className="w-44"><Text label="キャラの名前" value={name} max={20} onChange={setName} /></div>
                  <B k="main" onClick={() => onDone(sheet, 'new', name)}>新しいキャラにする</B>
                  {target && <B onClick={() => onDone(sheet, 'add', name)}>「{target.name}」にコマを足す</B>}
                  {target && <B onClick={() => onDone(sheet, 'replace', name)}>「{target.name}」の絵を入れかえる</B>}
                </div>
              </>
            ) : (
              <p className="py-10 text-center text-xs text-neutral-400">{busy || '何も残っていません。「消す強さ」を下げるか、背景の消し方を変えてみてください'}</p>
            )}
          </div>
        </div>
      )}
      <B onClick={onCancel}>もどる</B>
    </div>
  );
};

// ===== ドットの手直し =====
const PixelEditor: React.FC<{ c: Character; frames: ImageData[]; index: number; onSave: (frames: ImageData[]) => void; onClose: () => void }> = ({ c, frames, index, onSave, onClose }) => {
  const [data, setData] = useState(frames[index]);
  const [past, setPast] = useState<ImageData[]>([]);
  const [tool, setTool] = useState<'erase' | 'area' | 'pen' | 'pick'>('area');
  const [color, setColor] = useState('#3b2a20');
  const [size, setSize] = useState(1);
  const [tol, setTol] = useState(40);
  const painting = useRef(false);
  const zoom = Math.max(2, Math.min(10, Math.floor(Math.min(760 / c.fw, 460 / c.fh))));
  const paint = (e: React.PointerEvent<HTMLDivElement>, start = false) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * c.fw);
    const y = Math.floor(((e.clientY - r.top) / r.height) * c.fh);
    if (tool === 'pick') {
      const i = (y * c.fw + x) * 4;
      if (data.data[i + 3]) setColor(`#${[0, 1, 2].map((k) => data.data[i + k].toString(16).padStart(2, '0')).join('')}`);
      setTool('pen');
      return;
    }
    if (start) setPast((p) => [...p.slice(-30), data]);
    if (tool === 'area') {
      if (start && x >= 0 && y >= 0 && x < c.fw && y < c.fh) setData(eraseArea(data, x, y, tol));
      return;
    }
    const next = new ImageData(new Uint8ClampedArray(data.data), c.fw, c.fh);
    const rgb = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
    const o = Math.floor((size - 1) / 2);
    for (let yy = y - o; yy < y - o + size; yy++)
      for (let xx = x - o; xx < x - o + size; xx++) {
        if (xx < 0 || yy < 0 || xx >= c.fw || yy >= c.fh) continue;
        next.data.set(tool === 'erase' ? [0, 0, 0, 0] : [...rgb, 255], (yy * c.fw + xx) * 4);
      }
    setData(next);
  };
  return (
    <div className={`${cls.panel} space-y-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <B k={tool === 'area' ? 'main' : 'sub'} aria-pressed={tool === 'area'} onClick={() => setTool('area')}><PaintBucket size={14} /> まとめて消す</B>
        <B k={tool === 'erase' ? 'main' : 'sub'} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}><Eraser size={14} /> 消しゴム</B>
        <B k={tool === 'pen' ? 'main' : 'sub'} aria-pressed={tool === 'pen'} onClick={() => setTool('pen')}><Pencil size={14} /> ペン</B>
        <B k={tool === 'pick' ? 'main' : 'sub'} aria-pressed={tool === 'pick'} onClick={() => setTool('pick')}><Pipette size={14} /> 絵から色を取る</B>
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-10 rounded bg-transparent" aria-label="ペンの色" />
        <div className="w-28">{tool === 'area' ? <Slide label="色の幅" value={tol} min={0} max={200} step={5} onChange={setTol} /> : <Slide label="太さ" value={size} min={1} max={8} onChange={setSize} />}</div>
        <B disabled={!past.length} onClick={() => { setData(past[past.length - 1]); setPast(past.slice(0, -1)); }}><Undo2 size={14} /> 1つ戻す</B>
      </div>
      <p className="text-[11px] text-neutral-400">{tool === 'area' ? '押したところと、つながっている似た色をまとめて消します（足の間の白・影など）。消えすぎたら「1つ戻す」で「色の幅」を下げてください' : tool === 'pick' ? '絵の中の色を押すと、その色のペンになります' : 'なぞったところを1ドットずつ直します'}</p>
      <div className="overflow-auto rounded" style={checker}>
        <div
          style={{ width: c.fw * zoom, height: c.fh * zoom, touchAction: 'none', cursor: 'crosshair' }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); painting.current = true; paint(e, true); }}
          onPointerMove={(e) => painting.current && tool !== 'pick' && paint(e)}
          onPointerUp={() => (painting.current = false)}
          onPointerCancel={() => (painting.current = false)}
        >
          <FrameView data={data} style={{ width: '100%', height: '100%' }} />
        </div>
      </div>
      <div className="flex gap-2">
        <B k="main" onClick={() => onSave(frames.map((f, i) => (i === index ? data : f)))}>この絵で保存</B>
        <B onClick={onClose}>やめる</B>
      </div>
    </div>
  );
};

export const CharacterTab: React.FC<{ game: GameData; sel: string; onSel: (id: string) => void; change: (g: GameData) => void }> = ({ game, sel, onSel, change }) => {
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [loaded, setLoaded] = useState<{ src: string; frames: ImageData[] } | null>(null);
  const c = game.characters.find((x) => x.id === sel) ?? game.characters[0];
  useEffect(() => {
    let off = false;
    splitFrames(c.src, c.fw, c.fh, c.frames).then((frames) => !off && setLoaded({ src: c.src, frames }), () => !off && setLoaded(null));
    return () => {
      off = true;
    };
  }, [c.src, c.fw, c.fh, c.frames]);
  const frames = useMemo(() => (loaded?.src === c.src ? loaded.frames : []), [loaded, c.src]);

  const save = (next: Character) => change({ ...game, characters: game.characters.map((x) => (x.id === c.id ? next : x)) });
  const done = async (s: Sheet, mode: 'new' | 'replace' | 'add', name: string) => {
    // コマの並び順に、よく使うポーズを仮に割り当てておく（あとで選び直せる）
    const guess = (n: number): Partial<Record<PoseName, number>> => (n >= 5 ? { ready: 0, windup: 1, lunge: 2, slash: 3, guard: 4 } : n === 4 ? { ready: 0, windup: 1, lunge: 2, slash: 3 } : n === 3 ? { ready: 0, windup: 1, lunge: 2, slash: 2 } : n === 2 ? { ready: 0, lunge: 1, slash: 1 } : { ready: 0 });
    if (mode === 'new') {
      const id = newId('chara');
      const fh = s.frames[0].height;
      const made: Character = {
        id, name: name || '新しいキャラ', src: joinFrames(s.frames), fw: s.frames[0].width, fh, frames: s.frames.length, bodyX: s.bodyX, facing: 'right', dot: Math.round((135 / fh) * 20) / 20, mouthX: 0.8, mouthY: 0.4, poses: guess(s.frames.length), motions: {}
      };
      change({ ...game, characters: [...game.characters, made] });
      onSel(id);
    } else {
      const all = mode === 'add' ? mergeSheets({ frames, bodyX: c.bodyX }, s) : s;
      save({ ...c, src: joinFrames(all.frames), fw: all.frames[0].width, fh: all.frames[0].height, frames: all.frames.length, bodyX: all.bodyX, poses: mode === 'add' ? c.poses : guess(all.frames.length) });
    }
    setImporting(false);
  };
  const remove = async () => {
    if (game.enemies.some((e) => e.character === c.id) || game.hero === c.id) return void showAlert('このキャラは使われています。先に「敵」タブや下の「主人公にする」で、別のキャラに変えてください');
    if (!(await showConfirm(`「${c.name}」を消しますか？`, { okLabel: '消す', danger: true }))) return;
    change({ ...game, characters: game.characters.filter((x) => x.id !== c.id) });
    onSel(game.hero);
  };

  if (importing) return <Importer target={c} onDone={(...a) => void done(...a)} onCancel={() => setImporting(false)} />;
  const builtin = c.id === 'hero' || c.id === SNAIL.id;
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        <B k="main" className="w-full" onClick={() => setImporting(true)}><ImagePlus size={15} /> 絵・動画から作る</B>
        {game.characters.map((x) => (
          <button key={x.id} type="button" onClick={() => { onSel(x.id); setEditing(null); }} aria-current={x.id === c.id} className={`flex w-full items-center gap-2 rounded-xl border p-2 text-left text-sm font-bold ${x.id === c.id ? 'border-sky-500 bg-sky-950/50' : 'border-neutral-800 bg-black hover:bg-neutral-800'}`}>
            <span className="flex h-10 w-12 shrink-0 items-center justify-center overflow-hidden">
              <span className="shrink-0" style={{ width: x.fw, height: x.fh, transform: `scale(${Math.min(40 / x.fh, x.frames > 1 ? 1 : 48 / x.fw)})`, backgroundImage: `url("${x.src}")`, imageRendering: 'pixelated' }} />
            </span>
            <span className="min-w-0 truncate">{x.name}</span>
            {game.hero === x.id && <span className="ml-auto shrink-0 text-[10px] text-sky-300">主人公</span>}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {editing !== null && frames[editing] ? (
          <PixelEditor key={editing} c={c} frames={frames} index={editing} onSave={(f) => { save({ ...c, src: joinFrames(f) }); setEditing(null); }} onClose={() => setEditing(null)} />
        ) : (
          <div className={`${cls.panel} space-y-3`}>
            <p className="text-xs font-bold text-neutral-300">ポーズごとに、使うコマを選ぶ（なければ「構え」を使います）</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {POSES.map((p) => {
                const f = c.poses[p.id];
                const shown = frames[f ?? c.poses.ready ?? 0];
                return (
                  <div key={p.id} className="space-y-1.5 rounded-lg border border-neutral-800 p-2">
                    <p className="text-[11px] font-bold">{p.name}</p>
                    <div className="flex h-[110px] items-end justify-center overflow-hidden rounded" style={checker}>
                      {shown && <FrameView data={shown} className={f === undefined ? 'opacity-30' : ''} style={{ height: 110, maxWidth: '100%', objectFit: 'contain' }} />}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: c.frames }, (_, i) => (
                        <button key={i} type="button" aria-pressed={f === i} aria-label={`${p.name}に${i + 1}コマ目を使う`} onClick={() => { const poses = { ...c.poses }; if (f === i && p.id !== 'ready') delete poses[p.id]; else poses[p.id] = i; save({ ...c, poses }); }} className={`h-7 min-w-7 rounded text-xs font-bold ${f === i ? 'bg-sky-600 text-white' : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'}`}>{i + 1}</button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-neutral-800 pt-3 text-[11px] font-bold text-neutral-400">
              ドットを手直しする：
              {frames.map((_, i) => <B key={i} className="!px-2.5 !py-1.5" onClick={() => setEditing(i)}><Pencil size={12} /> {i + 1}</B>)}
            </div>
          </div>
        )}
        <div className={`${cls.panel} grid gap-3 sm:grid-cols-2`}>
          <Text label="名前" value={c.name} max={20} onChange={(name) => save({ ...c, name })} />
          <Select label="絵の向き" value={c.facing} options={[{ id: 'right', name: '右を向いている' }, { id: 'left', name: '左を向いている' }]} onChange={(facing) => save({ ...c, facing })} />
          <Slide label="画面での大きさ" unit="倍" value={c.dot} min={0.4} max={4} step={0.05} onChange={(dot) => save({ ...c, dot })} />
          <Slide label="体のまん中（左から）" unit="ドット" value={c.bodyX} min={0} max={c.fw} onChange={(bodyX) => save({ ...c, bodyX })} />
          <Slide label="ビームの出るところ（左右）" value={c.mouthX} min={0} max={1} step={0.01} onChange={(mouthX) => save({ ...c, mouthX })} />
          <Slide label="ビームの出るところ（上下）" value={c.mouthY} min={0} max={1} step={0.01} onChange={(mouthY) => save({ ...c, mouthY })} />
          <div className="flex gap-2 sm:col-span-2">
            <B disabled={game.hero === c.id} onClick={() => change({ ...game, hero: c.id })}>主人公にする</B>
            {!builtin && <B k="danger" onClick={() => void remove()}><Trash2 size={14} /> このキャラを消す</B>}
          </div>
        </div>
      </div>
    </div>
  );
};
