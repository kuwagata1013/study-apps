// 管理画面「設定」：BGM と効果音の差し替え（試聴・ファイルの差し替え・名前・鳴らさない・初期に戻す）と変更履歴
import React, { useEffect, useState } from 'react';
import { History, Loader2, Music, Pause, Play, RotateCcw, Upload, Volume2, VolumeX, Pencil, Trash2 } from 'lucide-react';
import { BGM_SOURCES, type BgmId } from '../../lib/bgm';
import { testAlarm } from '../../lib/timerAlarm';
import {
  BGM_SLOTS,
  MAX_SOUND_BYTES,
  deleteSound,
  SE_SLOTS,
  loadSoundHistory,
  playSe,
  renameSound,
  resetSound,
  setSoundOff,
  slotInfo,
  soundName,
  uploadSound,
  useSoundOverrides,
  type SeId,
  type SoundHistoryRow,
  type SoundSlotInfo
} from '../../lib/sounds';
import { showAlert, showConfirm, showPrompt } from '../../lib/dialog';

const MODE_LABEL = { simple: 'シンプル版', gamified: 'ゲーム版', both: '両方' } as const;
const ACTION_LABEL: Record<string, string> = {
  replace: '差し替え',
  reset: '初期の音に戻す',
  off: '鳴らさない',
  on: '鳴らす',
  rename: '名前を変更',
  delete: '完全に削除'
};
const fmt = (d: Date) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export const SoundSettingsPanel: React.FC = () => {
  const overrides = useSoundOverrides();
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ slot: string; audio: HTMLAudioElement } | null>(null);
  const [history, setHistory] = useState<SoundHistoryRow[] | null>(null);

  useEffect(() => () => playing?.audio.pause(), [playing]);
  const reloadHistory = () =>
    loadSoundHistory()
      .then(setHistory)
      .catch((e) => {
        console.error('音の変更履歴を読めませんでした:', e);
        setHistory([]);
      });
  useEffect(() => {
    void reloadHistory();
  }, []);

  const run = async (slot: string, fn: () => Promise<void>, done?: string) => {
    setBusy(slot);
    try {
      await fn();
      if (done) await showAlert(done);
    } catch (e) {
      console.error(e);
      await showAlert(e instanceof Error ? e.message : '変更できませんでした。通信状態を確認してください');
    } finally {
      setBusy(null);
      void reloadHistory();
    }
  };

  const preview = (s: SoundSlotInfo) => {
    playing?.audio.pause();
    if (s.kind === 'se') {
      setPlaying(null);
      const o = overrides[s.id];
      if (s.id === 'se_timer_finish' && !o?.url) return testAlarm();
      void playSe(s.id as SeId, { force: true });
      return;
    }
    if (playing?.slot === s.id) return setPlaying(null);
    const o = overrides[s.id];
    const url = o?.url ?? BGM_SOURCES[s.id.replace(/^bgm_/, '') as BgmId];
    const audio = new Audio(url);
    audio.play().catch(() => showAlert('音を再生できませんでした'));
    setPlaying({ slot: s.id, audio });
  };

  const onFile = async (slot: string, input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    const info = slotInfo(slot);
    if (!file || !info) return;
    let name = '';
    if (info.kind === 'bgm') {
      const v = await showPrompt('アプリの BGM 一覧に出す曲名（空のままならファイル名）', file.name.replace(/\.[^.]+$/, '').slice(0, 40));
      if (v === null) return;
      name = v.trim() || file.name.replace(/\.[^.]+$/, '');
    }
    const emptySlot = info.kind === 'bgm' && !!overrides[slot]?.off;
    const what = emptySlot ? `空き枠（${MODE_LABEL[info.mode]}）に「${file.name}」（${sizeText(file.size)}）を入れます。` : `「${soundName(slot)}」を「${file.name}」（${sizeText(file.size)}）に差し替えます。`;
    if (!(await showConfirm(`${what}\n参加者には、次にアプリを開いたときから反映されます。`))) return;
    playing?.audio.pause();
    setPlaying(null);
    await run(slot, () => uploadSound(slot, file, name), '差し替えました');
  };

  const row = (s: SoundSlotInfo) => {
    const o = overrides[s.id];
    const replaced = !!o && o.chunks > 0;
    const off = !!o?.off;
    const isBusy = busy === s.id;
    const deleted = s.kind === 'bgm' && off; // BGM を完全に削除した枠（アプリに出ない）
    const renamed = s.kind === 'bgm' && !!o && !off && !!o.name;
    const btn = 'flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition disabled:opacity-40';
    return (
      <li key={s.id} className="p-3 bg-neutral-900 rounded-2xl border border-neutral-800 space-y-2">
        <div className="flex items-start gap-3">
          <button
            onClick={() => preview(s)}
            disabled={isBusy || deleted}
            className="p-2 bg-sky-600/20 text-sky-400 rounded-xl shrink-0 disabled:opacity-40"
            aria-label={`${s.name}を試聴`}
          >
            {playing?.slot === s.id ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-white flex items-center gap-2 flex-wrap">
              {deleted ? <span className="text-neutral-500">（空き枠）</span> : s.kind === 'bgm' ? soundName(s.id) : s.name}
              <span className="px-1.5 py-0.5 rounded bg-neutral-800 text-[9px] text-neutral-400">{MODE_LABEL[s.mode]}</span>
              {off && (
                <span className="px-1.5 py-0.5 rounded bg-rose-900/60 text-[9px] text-rose-200">
                  {s.kind === 'bgm' ? '削除済み（アプリに出ない）' : '鳴らさない'}
                </span>
              )}
            </p>
            {s.when && <p className="text-[10px] text-neutral-500">{s.when}</p>}
            <p className={`text-[10px] mt-0.5 ${replaced ? 'text-amber-300' : 'text-neutral-500'}`}>
              {deleted
                ? '「曲を入れる」で新しい曲を入れられます'
                : replaced
                  ? `${s.kind === 'bgm' ? '入れた曲' : '差し替え中'}：${o.fileName}（${sizeText(o.size)}・${fmt(new Date(o.version))}）`
                  : s.kind === 'bgm'
                    ? `初期の曲「${s.name}」${renamed ? '（名前だけ変更）' : ''}`
                    : '初期の音'}
            </p>
          </div>
          {isBusy && <Loader2 size={16} className="animate-spin text-sky-400 shrink-0" />}
        </div>
        <div className="flex flex-wrap gap-1.5 pl-11">
          <label
            className={`${btn} bg-sky-600/20 border-sky-700 text-sky-300 hover:bg-sky-600/30 ${busy ? 'opacity-40 pointer-events-none' : 'cursor-pointer'}`}
          >
            <Upload size={12} /> {deleted ? '曲を入れる' : '差し替える'}
            <input type="file" accept="audio/*" className="hidden" data-slot={s.id} disabled={!!busy} onChange={(e) => void onFile(s.id, e.currentTarget)} />
          </label>
          {s.kind === 'bgm' && !deleted && (
            <button
              className={`${btn} bg-neutral-800 border-neutral-700 text-neutral-200`}
              disabled={!!busy}
              onClick={async () => {
                const v = await showPrompt(
                  'アプリの BGM 一覧に出す曲名（空にすると、初期の曲は初期の名前、入れた曲はファイル名に戻ります）',
                  soundName(s.id)
                );
                if (v === null) return;
                const name = v.trim() === (replaced ? o.fileName : s.name) ? '' : v;
                await run(s.id, () => renameSound(s.id, replaced && !name.trim() ? o.fileName : name));
              }}
            >
              <Pencil size={12} /> 名前を変える
            </button>
          )}
          {s.kind === 'bgm' && !deleted && (
            <button
              className={`${btn} bg-rose-950/60 border-rose-900 text-rose-200`}
              disabled={!!busy}
              onClick={async () => {
                const ok = await showConfirm(
                  `「${soundName(s.id)}」を完全に削除しますか？\n${replaced ? '入れたファイルも消え、元に戻せません。' : ''}${MODE_LABEL[s.mode]}の BGM 一覧から消え、参加者には次にアプリを開いたときから出なくなります（流していた人は止まります）。\n空いた枠には「曲を入れる」で新しい曲を入れられます。`
                );
                if (ok) await run(s.id, () => deleteSound(s.id));
              }}
            >
              <Trash2 size={12} /> 完全に削除
            </button>
          )}
          {s.kind === 'se' && (
            <button
              className={`${btn} bg-neutral-800 border-neutral-700 text-neutral-200`}
              disabled={!!busy}
              onClick={() => run(s.id, () => setSoundOff(s.id, !off))}
            >
              {off ? <Volume2 size={12} /> : <VolumeX size={12} />} {off ? '鳴らす' : '鳴らさない'}
            </button>
          )}
          {o && (
            <button
              className={`${btn} bg-neutral-800 border-neutral-700 text-neutral-200`}
              disabled={!!busy}
              onClick={async () => {
                if (await showConfirm(`「${s.name}」を初期の${s.kind === 'bgm' ? '曲' : '音'}に戻しますか？${replaced ? '\n入れたファイルは消えます。' : ''}`))
                  await run(s.id, () => resetSound(s.id));
              }}
            >
              <RotateCcw size={12} /> 初期の{s.kind === 'bgm' ? '曲' : '音'}に戻す
            </button>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="bg-black rounded-3xl p-6 border border-neutral-800 space-y-4 shadow-xl">
      <div>
        <h2 className="text-sm font-bold text-white flex items-center gap-2">
          <Music size={18} className="text-sky-400" /> BGM・効果音
        </h2>
        <p className="text-[11px] text-neutral-400 mt-1 leading-relaxed">
          ▶ で試聴、「差し替える」で自分の音声ファイル（MP3・WAV・M4A など、{MAX_SOUND_BYTES / 1024 / 1024}MB まで）に入れ替えます。
          変更は参加者全員に、次にアプリを開いたときから反映されます。
        </p>
        <p className="text-[11px] text-amber-300/90 mt-1 leading-relaxed">
          研究期間の途中で変えると、比較の条件が変わります。BGM は研究データの「BGMの利用状況」と行動の記録に、差し替えた版ごとに分けて残ります。
        </p>
      </div>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-white">BGM（各モード3曲まで）</h3>
        <p className="text-[10px] text-neutral-500">
          「完全に削除」で曲を消して枠を空けられます（全部消すと、その版では BGM を流せなくなります）。空いた枠には「曲を入れる」で自分の曲を入れられます。
          「名前を変える」はどの曲にも使えます。シンプル版とゲーム版で曲の数をそろえると、研究の条件がそろいます。
        </p>
        <p className="text-[10px] text-amber-300/90">曲はモードごとに別々です。シンプル版の枠に入れた曲は、ゲーム版には出ません（両方で流すなら、それぞれの枠に入れてください）。</p>
        <div className="grid lg:grid-cols-2 gap-3">
          {(['simple', 'gamified'] as const).map((m) => {
            const slots = BGM_SLOTS.filter((b) => b.mode === m);
            const shown = slots.filter((b) => !overrides[b.id]?.off).length;
            return (
              <div key={m} className="space-y-2">
                <p className="text-[11px] font-bold text-sky-300">
                  {MODE_LABEL[m]}の BGM <span className="text-neutral-500 font-normal">（アプリに出る曲：{shown}曲）</span>
                </p>
                <ul className="space-y-2">{slots.map(row)}</ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-white">効果音</h3>
        <p className="text-[10px] text-neutral-500">
          効果音は最初の5秒まで鳴ります（タイマー終了の音だけは最大30秒くり返します）。参加者は BGM の画面で効果音のオン・オフと音量を変えられます。
        </p>
        <ul className="grid lg:grid-cols-2 gap-2">{SE_SLOTS.map(row)}</ul>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
          <History size={14} className="text-sky-400" /> 変更の履歴（新しい順・50件まで）
        </h3>
        {history === null ? (
          <p className="text-[11px] text-neutral-500">読み込み中…</p>
        ) : history.length === 0 ? (
          <p className="text-[11px] text-neutral-500">まだ変更はありません</p>
        ) : (
          <ul className="divide-y divide-neutral-800 text-[11px]">
            {history.map((h) => (
              <li key={h.id} className="py-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="text-neutral-500 tabular-nums">{h.at ? fmt(h.at) : '-'}</span>
                <span className="font-bold text-white">{slotInfo(h.slot)?.name ?? h.slot}</span>
                <span className="text-sky-300">
                  {h.slot.startsWith('bgm_') && h.action === 'off'
                    ? '一覧から削除'
                    : h.slot.startsWith('bgm_') && h.action === 'on'
                      ? '一覧に戻す'
                      : (ACTION_LABEL[h.action] ?? h.action)}
                </span>
                {h.fileName && <span className="text-neutral-400">{h.fileName}</span>}
                {h.name && <span className="text-neutral-400">「{h.name}」</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

export default SoundSettingsPanel;
