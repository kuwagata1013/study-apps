// 「学習記録アプリに送る」：学校の学習記録アプリへ、選んだ日の教科別の学習時間を自動で記入する
// 流れ：日付を選ぶ → 送る内容を確認 → 送る（学習記録アプリが新しいタブで開き、Tampermonkey のスクリプトが記入・保存）→ 結果
import React, { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Loader2, Send, Settings2, XCircle } from 'lucide-react';
import {
  GAKUSHU_KEYS,
  GAKUSHU_KEY_LABEL,
  GakushuError,
  type GakushuEntry,
  type GakushuKey,
  type GakushuResult,
  type GakushuScope,
  type LogLike,
  TODAY_OPEN_HOUR,
  addDays,
  buildSubjects,
  entryProblem,
  gakushuTimeout,
  gakushuUrl,
  loadHistory,
  loadSubjectMap,
  recordSent,
  saveSubjectMap,
  sendToGakushu,
  sentStatus,
  todayKey,
  todayOpen,
  totalMinutes
} from '../lib/gakushu';

type Theme = 'light' | 'game';
const STYLE: Record<Theme, Record<string, string>> = {
  light: {
    card: 'bg-white rounded-3xl p-6 shadow-sm border border-gray-100 space-y-3',
    title: 'text-base font-bold text-gray-900',
    text: 'text-gray-700',
    sub: 'text-gray-500',
    box: 'bg-gray-50 border border-gray-200 rounded-2xl',
    row: 'border-gray-200',
    primary: 'bg-gray-900 hover:bg-gray-800 text-white',
    secondary: 'bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-200',
    input: 'bg-white border border-gray-300 text-gray-900',
    warn: 'bg-amber-50 border border-amber-200 text-amber-900'
  },
  game: {
    card: 'bg-[#312117]/90 rounded-3xl p-6 shadow-xl border border-[#fdd69f]/20 space-y-3',
    title: 'text-base font-bold text-white',
    text: 'text-white/85',
    sub: 'text-white/50',
    box: 'bg-[#1f140d] border border-[#fdd69f]/15 rounded-2xl',
    row: 'border-[#fdd69f]/10',
    primary: 'bg-[#fdd69f] hover:bg-[#ffe3b8] text-[#312117]',
    secondary: 'bg-[#1f140d] hover:bg-[#4a3424] text-white border border-[#fdd69f]/15',
    input: 'bg-[#312117] border border-[#fdd69f]/30 text-white',
    warn: 'bg-amber-900/30 border border-amber-500/30 text-amber-100'
  }
};

const DAYS_SHOWN = 14; // 選べる日数（今日から何日前まで）
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const dayLabel = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return `${m}/${d}（${WEEK[new Date(y, m - 1, d).getDay()]}）`;
};
const timeLabel = (ms: number) => {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

type Step = 'pick' | 'confirm' | 'sending' | 'result';

export const GakushuSender: React.FC<{ logs: LogLike[]; theme: Theme; scope: GakushuScope }> = ({ logs, theme, scope }) => {
  const s = STYLE[theme];
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>('pick');
  const [map, setMap] = useState(loadSubjectMap);
  const [history, setHistory] = useState(() => loadHistory(scope));
  const [showMap, setShowMap] = useState(false);
  const yesterday = addDays(todayKey(), -1);
  const [picked, setPicked] = useState<Set<string>>(() => new Set([yesterday]));
  const [results, setResults] = useState<GakushuResult[] | null>(null);
  const [error, setError] = useState<GakushuError | null>(null);
  const [sentEntries, setSentEntries] = useState<GakushuEntry[]>([]);

  // 選べる日（今日〜13日前。今日は17時から）
  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(todayKey(), -i));

  const entryOf = (date: string): GakushuEntry => ({ date, subjects: buildSubjects(logs, date, map) });

  // 記録に出てくる教科（対応表の編集用）
  const subjectNames = useMemo(() => {
    const set = new Set(Object.keys(map));
    logs.forEach((l) => l.subject && set.add(l.subject));
    return [...set];
  }, [logs, map]);

  const toggle = (d: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(d)) n.delete(d);
      else n.add(d);
      return n;
    });

  // 今週分（月曜〜昨日。17時を過ぎていれば今日も）
  const pickThisWeek = () => {
    const t = todayKey();
    const [y, m, d] = t.split('-').map(Number);
    const back = (new Date(y, m - 1, d).getDay() + 6) % 7; // 月曜から何日目か
    const n = new Set<string>();
    for (let i = back; i >= 1; i--) n.add(addDays(t, -i));
    if (todayOpen()) n.add(t);
    setPicked(n);
  };

  const chosen = [...picked].sort().map(entryOf);
  const sendable = chosen.filter((e) => !entryProblem(e));
  const skipped = chosen.map((e) => ({ e, why: entryProblem(e) })).filter((x) => x.why);

  // 送る（クリックの処理の中で、待つ前に呼ぶ：ポップアップのブロックを避けるため）
  const send = (entries: GakushuEntry[]) => {
    if (entries.length === 0) return;
    const p = sendToGakushu(entries, { url: gakushuUrl(), timeoutMs: gakushuTimeout() });
    setSentEntries(entries);
    setError(null);
    setResults(null);
    setStep('sending');
    p.then((r) => {
      setResults(r);
      setHistory(recordSent(scope, entries, r));
      setStep('result');
    }).catch((e) => {
      setError(e instanceof GakushuError ? e : new GakushuError('remote', String(e?.message ?? e)));
      setStep('result');
    });
  };

  const badge = (date: string) => {
    const st = sentStatus(history, date, buildSubjects(logs, date, map));
    if (st === 'none') return null;
    const r = history[date];
    return st === 'sent' ? (
      <span className="px-1.5 py-0.5 rounded bg-emerald-600/20 text-emerald-500 text-[9px] font-bold" title={`${timeLabel(r.sentAt)} に送信`}>
        送信済み {timeLabel(r.sentAt)}
      </span>
    ) : (
      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[9px] font-bold" title={`${timeLabel(r.sentAt)} に送ったあとで記録が変わりました`}>
        送信後に記録を変更
      </span>
    );
  };

  const btn = 'px-4 py-2.5 rounded-2xl text-xs font-bold transition flex items-center justify-center gap-2 disabled:opacity-40';
  // 失敗した日（もう一度送るときは、今の記録で作り直す）
  const failed = (results ?? [])
    .filter((r) => !r.ok && sentEntries.some((e) => e.date === r.date))
    .map((r) => entryOf(r.date))
    .filter((e) => !entryProblem(e));

  return (
    <div className={s.card}>
      <button className="w-full flex items-center justify-between" onClick={() => setOpen((o) => !o)}>
        <span className={`${s.title} flex items-center gap-2`}>
          <Send size={18} /> 学習記録アプリに送る
        </span>
        {open ? <ChevronUp size={18} className={s.sub} /> : <ChevronDown size={18} className={s.sub} />}
      </button>
      {!open && <p className={`text-[11px] ${s.sub}`}>学校の学習記録アプリに、教科ごとの学習時間を自動で記入します（パソコンの Chrome・Edge）</p>}

      {open && step === 'pick' && (
        <div className="space-y-3">
          <p className={`text-[11px] leading-relaxed ${s.sub}`}>
            送る日を選んでください。ふだんは翌朝に「昨日」の分を送ります。今日の分は{TODAY_OPEN_HOUR}時から送れます。
            午前4時までの学習は前の日の分になります。
          </p>
          <div className="flex gap-2">
            <button className={`${btn} ${s.secondary} flex-1`} onClick={() => setPicked(new Set([yesterday]))}>昨日だけ</button>
            <button className={`${btn} ${s.secondary} flex-1`} onClick={pickThisWeek}>今週分</button>
          </div>
          <ul className={`${s.box} divide-y ${s.row}`}>
            {days.map((d) => {
              const sub = buildSubjects(logs, d, map);
              const total = totalMinutes(sub);
              const why = entryProblem({ date: d, subjects: sub });
              const todayLocked = d === todayKey() && !todayOpen();
              return (
                <li key={d} className={`flex items-center gap-2 px-3 py-2 text-xs ${s.row}`}>
                  <input type="checkbox" checked={picked.has(d)} disabled={todayLocked} onChange={() => toggle(d)} aria-label={`${dayLabel(d)}を送る`} />
                  <span className={`w-20 font-bold ${s.text}`}>{d === todayKey() ? '今日' : d === yesterday ? '昨日' : dayLabel(d)}</span>
                  <span className={`flex-1 ${total ? s.text : s.sub}`}>{total ? `${total}分` : '記録なし'}{todayLocked && `（${TODAY_OPEN_HOUR}時から送れます）`}</span>
                  {!todayLocked && why && total > 0 && <span className="text-[10px] text-rose-500">{why}</span>}
                  {badge(d)}
                </li>
              );
            })}
          </ul>
          <button className={`${btn} ${s.primary} w-full`} disabled={picked.size === 0} onClick={() => setStep('confirm')}>
            送る内容を確認する（{picked.size}日）
          </button>

          <button className={`text-[11px] flex items-center gap-1 ${s.sub}`} onClick={() => setShowMap((v) => !v)}>
            <Settings2 size={12} /> 教科の対応表 {showMap ? '▲' : '▼'}
          </button>
          {showMap && (
            <div className={`${s.box} p-3 space-y-2`}>
              <p className={`text-[10px] ${s.sub}`}>このアプリの教科を、学習記録アプリのどの教科として送るか。表にない教科は「その他」に合算します。</p>
              {subjectNames.map((name) => (
                <label key={name} className={`flex items-center justify-between gap-2 text-xs ${s.text}`}>
                  <span className="truncate">{name}</span>
                  <select
                    className={`rounded-lg px-2 py-1 text-xs ${s.input}`}
                    value={map[name] ?? 'other'}
                    onChange={(e) => {
                      const next = { ...map, [name]: e.target.value as GakushuKey };
                      setMap(next);
                      saveSubjectMap(next);
                    }}
                  >
                    {GAKUSHU_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {GAKUSHU_KEY_LABEL[k]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>
      )}

      {open && step === 'confirm' && (
        <div className="space-y-3">
          <p className={`text-xs font-bold ${s.text}`}>この内容で送ります</p>
          {sendable.length > 0 ? (
            <div className={`${s.box} overflow-x-auto`}>
              <table className={`w-full text-[11px] ${s.text}`}>
                <thead>
                  <tr className={s.sub}>
                    <th className="text-left px-2 py-1.5">日付</th>
                    {GAKUSHU_KEYS.map((k) => (
                      <th key={k} className="px-1 py-1.5 font-normal">{GAKUSHU_KEY_LABEL[k]}</th>
                    ))}
                    <th className="px-2 py-1.5">合計</th>
                  </tr>
                </thead>
                <tbody>
                  {sendable.map((e) => (
                    <tr key={e.date} className={`border-t ${s.row}`}>
                      <td className="px-2 py-1.5 font-bold whitespace-nowrap">{dayLabel(e.date)}</td>
                      {GAKUSHU_KEYS.map((k) => (
                        <td key={k} className="px-1 py-1.5 text-center">{e.subjects?.[k] ?? '—'}</td>
                      ))}
                      <td className="px-2 py-1.5 text-center font-bold">{totalMinutes(e.subjects ?? {})}分</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={`text-xs ${s.sub}`}>送れる日がありません。</p>
          )}
          {skipped.length > 0 && (
            <div className={`${s.warn} rounded-2xl p-3 text-[11px] space-y-0.5`}>
              <p className="font-bold">送らない日</p>
              {skipped.map(({ e, why }) => (
                <p key={e.date}>
                  {dayLabel(e.date)}：{why}
                </p>
              ))}
            </div>
          )}
          <p className={`text-[10px] leading-relaxed ${s.sub}`}>
            学習記録アプリが新しいタブで開き、自動で記入・保存します。教科の欄はこの内容で上書きされます（—の教科は空欄になります）。
            起床・就寝の時刻と振り返りは、学習記録アプリに入っている内容がそのまま残ります。
          </p>
          <div className="flex gap-2">
            <button className={`${btn} ${s.secondary} flex-1`} onClick={() => setStep('pick')}>戻る</button>
            <button className={`${btn} ${s.primary} flex-1`} disabled={sendable.length === 0} onClick={() => send(sendable)}>
              <ExternalLink size={14} /> 送る（{sendable.length}日）
            </button>
          </div>
        </div>
      )}

      {open && step === 'sending' && (
        <div className={`${s.box} p-4 text-xs space-y-2 ${s.text}`}>
          <p className="font-bold flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" /> 学習記録アプリで記入しています…
          </p>
          <p className={`text-[11px] leading-relaxed ${s.sub}`}>
            開いたタブでログインを求められたら、Google でログインしてください（最大5分待ちます）。記入が終わると、ここに結果が出ます。
          </p>
        </div>
      )}

      {open && step === 'result' && (
        <div className="space-y-3">
          {error ? (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-3 text-[11px] space-y-1.5 text-rose-600">
              <p className="font-bold">送れませんでした：{error.message}</p>
              {error.kind === 'popup' && (
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>アドレスバーの右端に出る「ポップアップがブロックされました」のマークを押し、このサイトのポップアップを「常に許可」にしてください。</li>
                  <li>許可したら、もう一度「送る」を押してください。</li>
                </ul>
              )}
              {error.kind === 'notReady' && (
                <ul className="list-disc pl-4 space-y-0.5">
                  <li>開いたタブで、学習記録アプリに Google でログインできているか確かめてください。</li>
                  <li>Tampermonkey が入っていて、受信スクリプトが「有効」になっているか確かめてください。</li>
                  <li>受信スクリプトの送信元（ALLOWED_ORIGINS）に、このアプリのアドレス（{window.location.origin}）が入っているか確かめてください。</li>
                </ul>
              )}
              {error.kind === 'noResult' && <p>学習記録アプリのタブで保存できたか確かめ、必要ならもう一度送ってください。</p>}
            </div>
          ) : (
            <ul className={`${s.box} divide-y ${s.row}`}>
              {(results ?? []).map((r) => (
                <li key={r.date} className={`flex items-center gap-2 px-3 py-2 text-xs ${s.text}`}>
                  {r.ok ? <CheckCircle2 size={16} className="text-emerald-500 shrink-0" /> : <XCircle size={16} className="text-rose-500 shrink-0" />}
                  <span className="w-20 font-bold">{dayLabel(r.date)}</span>
                  <span className={`flex-1 ${r.ok ? '' : 'text-rose-500'}`}>{r.message}</span>
                </li>
              ))}
              {results && results.length === 0 && <li className={`px-3 py-2 text-xs ${s.sub}`}>結果が空でした</li>}
            </ul>
          )}
          <div className="flex gap-2">
            <button className={`${btn} ${s.secondary} flex-1`} onClick={() => setStep('pick')}>日付の選択に戻る</button>
            {error ? (
              <button className={`${btn} ${s.primary} flex-1`} onClick={() => send(sentEntries.map((e) => entryOf(e.date)).filter((e) => !entryProblem(e)))}>もう一度送る</button>
            ) : (
              failed.length > 0 && (
                <button className={`${btn} ${s.primary} flex-1`} onClick={() => send(failed)}>
                  失敗した日をもう一度送る（{failed.length}日）
                </button>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
