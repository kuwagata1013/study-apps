// ゲーム工房：カードバトルのキャラ・動き・カード・敵を、プログラムを書かずに作る道具
// - 作りかけは自動でこの端末にしまう。サーバーには何も送らず、参加者のゲームにも影響しない
// - 「書き出し」のファイル（customGame.json）を src/apps/gamified/cards/ に置いてビルドすると、全員のゲームに入る
// - 入り口：管理画面の「設定」タブ、または URL の最後に #studio
import React, { useEffect, useRef, useState } from 'react';
import { CardBattle } from '../gamified/cards/CardBattle';
import { BUILTIN, type GameData } from '../gamified/cards/gameData';
import { showAlert, showConfirm } from '../../lib/dialog';
import { CharacterTab } from './CharacterTab';
import { MotionTab } from './MotionTab';
import { CardTab } from './CardTab';
import { EnemyTab } from './EnemyTab';
import { exportProject, loadProject, readProject, saveProject } from './store';
import { LibraryScene } from '../gamified/cards/LibraryScene';
import { B } from './ui';
import './studio.css';

const TABS = [
  { id: 'chara', name: 'キャラ' },
  { id: 'motion', name: '動き' },
  { id: 'card', name: 'カード' },
  { id: 'enemy', name: '敵' }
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
    loadProject().then(setGame, () => {
      setGame(BUILTIN);
      void showAlert('この端末にしまってあった作りかけを読み込めなかったので、初期のデータで始めます');
    });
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

  if (!game) return <div className="gs-root p-10 text-center">読み込み中…</div>;
  return (
    <div className="gs-root">
      <header className="gs-head">
        <LibraryScene floor={0} />
        <div className="gs-wrap">
          <div className="mr-auto">
            <h1>ゲーム工房</h1>
            <p className={`gs-status ${saved === 'error' ? 'is-error' : ''}`} role="status">
              {saved === 'ok' ? 'この端末に自動で保存しています' : saved === 'wait' ? '保存中…' : '保存できませんでした。「書き出し」で残してください'}
            </p>
          </div>
          <B k="main" onClick={() => setTrial(game)}>遊んでみる</B>
          <B onClick={() => exportProject(game)}>書き出し</B>
          <label className="gs-btn focus-within:outline-2 focus-within:outline-[#f0d592]">
            読み込み
            <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          <B onClick={() => void showConfirm('カード・敵・キャラを全部、初期のデータに戻しますか？（「戻す」で元に戻せます）', { okLabel: '初期に戻す', danger: true }).then((ok) => { if (ok) { lastPush.current = 0; change(BUILTIN); setChara('hero'); } })}>初期に戻す</B>
          <B onClick={onExit}>工房を出る</B>
        </div>
      </header>
      <div className="gs-bar">
        <div className="gs-wrap">
          <nav className="gs-tabs" aria-label="ゲーム工房のメニュー">
            {TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined} className="gs-tab">{t.name}</button>
            ))}
          </nav>
          <B k="quiet" disabled={!past.length} onClick={undo} title="Ctrl+Z">戻す</B>
          <B k="quiet" disabled={!future.length} onClick={redo} title="Ctrl+Y">やり直す</B>
        </div>
      </div>
      <main className="gs-wrap gs-main">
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
