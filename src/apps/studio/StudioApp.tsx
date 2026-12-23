// ゲーム工房：カードバトルのキャラ・動き・カード・敵を、プログラムを書かずに作る道具
// - 作りかけは自動でこの端末にしまう。サーバーには何も送らず、参加者のゲームにも影響しない
// - 「書き出し」のファイル（customGame.json）を src/apps/gamified/cards/ に置いてビルドすると、全員のゲームに入る
// - 入り口：管理画面の「設定」タブ、または URL の最後に #studio
import React, { useEffect, useRef, useState } from 'react';
import { Download, Layers, LogOut, Move, PersonStanding, Play, Redo2, RotateCcw, Skull, Undo2, Upload, Wrench } from 'lucide-react';
import { CardBattle } from '../gamified/cards/CardBattle';
import { BUILTIN, type GameData } from '../gamified/cards/gameData';
import { setDialogTheme, showAlert, showConfirm } from '../../lib/dialog';
import { CharacterTab } from './CharacterTab';
import { MotionTab } from './MotionTab';
import { CardTab } from './CardTab';
import { EnemyTab } from './EnemyTab';
import { exportProject, loadProject, readProject, saveProject } from './store';
import { B } from './ui';

const TABS = [
  { id: 'chara', name: 'キャラ', icon: <PersonStanding size={15} /> },
  { id: 'motion', name: '動き', icon: <Move size={15} /> },
  { id: 'card', name: 'カード', icon: <Layers size={15} /> },
  { id: 'enemy', name: '敵', icon: <Skull size={15} /> }
] as const;

export const StudioApp: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const [game, setGame] = useState<GameData | null>(null);
  const [past, setPast] = useState<GameData[]>([]);
  const [future, setFuture] = useState<GameData[]>([]);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('chara');
  const [chara, setChara] = useState('hero');
  const [saved, setSaved] = useState<'ok' | 'wait' | 'error'>('ok');
  const [trial, setTrial] = useState<GameData | null>(null);
  const lastPush = useRef(0);

  useEffect(() => {
    setDialogTheme('admin');
    loadProject().then(setGame, () => {
      setGame(BUILTIN);
      void showAlert('この端末にしまってあった作りかけを読み込めなかったので、初期のデータで始めます');
    });
    return () => setDialogTheme('light');
  }, []);
  // 自動でしまう
  const dirty = useRef(false);
  useEffect(() => {
    if (!game || !dirty.current) return;
    setSaved('wait');
    const id = setTimeout(() => saveProject(game).then(() => setSaved('ok'), () => setSaved('error')), 400);
    return () => clearTimeout(id);
  }, [game]);

  const change = (next: GameData) => {
    if (!game) return;
    dirty.current = true;
    // つまみを動かしている間の細かい変化は、1回分にまとめる
    const now = Date.now();
    if (now - lastPush.current > 700) setPast((p) => [...p.slice(-40), game]);
    lastPush.current = now;
    setFuture([]);
    setGame(next);
  };
  const undo = () => {
    if (!game || !past.length) return;
    lastPush.current = 0;
    setFuture((f) => [game, ...f]);
    setGame(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const redo = () => {
    if (!game || !future.length) return;
    lastPush.current = 0;
    setPast((p) => [...p, game]);
    setGame(future[0]);
    setFuture(future.slice(1));
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (trial || !(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest?.('input:not([type=range]):not([type=checkbox]),textarea')) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const load = async (file?: File) => {
    if (!file) return;
    try {
      const next = await readProject(file);
      if (await showConfirm('読み込むと、いまの作りかけと入れかわります（「戻す」で元に戻せます）。', { okLabel: '読み込む' })) {
        lastPush.current = 0;
        change(next);
      }
    } catch (e) {
      void showAlert(`読み込めませんでした：${e instanceof SyntaxError ? 'ファイルがこわれています' : (e as Error).message}`);
    }
  };

  if (!game) return <div className="min-h-screen bg-neutral-900 p-10 text-center text-xs text-neutral-400">読み込み中...</div>;
  return (
    <div className="min-h-screen bg-neutral-900 pb-16 text-neutral-100 antialiased">
      <header className="sticky top-0 z-30 border-b border-sky-900/50 bg-black shadow-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 pt-3">
          <div className="rounded-xl bg-sky-600 p-2"><Wrench size={18} /></div>
          <div className="mr-auto min-w-0">
            <h1 className="text-base font-bold">ゲーム工房</h1>
            <p className={`text-[10px] ${saved === 'error' ? 'font-bold text-red-400' : 'text-neutral-400'}`} role="status">
              {saved === 'ok' ? 'この端末に自動で保存しています' : saved === 'wait' ? '保存中…' : '保存できませんでした。「書き出し」で残してください'}
            </p>
          </div>
          <B className="!px-2.5" disabled={!past.length} onClick={undo} aria-label="戻す" title="戻す（Ctrl+Z）"><Undo2 size={15} /></B>
          <B className="!px-2.5" disabled={!future.length} onClick={redo} aria-label="やり直す" title="やり直す（Ctrl+Y）"><Redo2 size={15} /></B>
          <B k="main" onClick={() => setTrial(game)}><Play size={14} /> 遊んでみる</B>
          <B onClick={() => exportProject(game)}><Download size={14} /> 書き出し</B>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-xs font-bold hover:bg-neutral-700">
            <Upload size={14} /> 読み込み
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <B className="!px-2.5" aria-label="初期のデータに戻す" title="初期のデータに戻す" onClick={() => void showConfirm('カード・敵・キャラを全部、初期のデータに戻しますか？（「戻す」で元に戻せます）', { okLabel: '初期に戻す', danger: true }).then((ok) => { if (ok) { lastPush.current = 0; change(BUILTIN); setChara('hero'); } })}><RotateCcw size={14} /></B>
          <B className="!px-2.5" onClick={onExit} aria-label="工房を出る" title="工房を出る"><LogOut size={14} /></B>
        </div>
        <nav className="mx-auto mt-2 grid max-w-5xl grid-cols-4 px-1" aria-label="ゲーム工房のメニュー">
          {TABS.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} className={`flex items-center justify-center gap-1.5 border-b-2 py-2 text-xs font-bold ${tab === t.id ? 'border-sky-500 text-white' : 'border-transparent text-neutral-400 hover:text-white'}`}>
              {t.icon} {t.name}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl p-4">
        {tab === 'chara' && <CharacterTab game={game} sel={chara} onSel={setChara} change={change} />}
        {tab === 'motion' && <MotionTab game={game} sel={chara} onSel={setChara} change={change} />}
        {tab === 'card' && <CardTab game={game} change={change} />}
        {tab === 'enemy' && <EnemyTab game={game} change={change} onTry={setTrial} />}
      </main>
      {trial && <CardBattle game={trial} saveKey={null} onClose={() => setTrial(null)} />}
    </div>
  );
};
export default StudioApp;
