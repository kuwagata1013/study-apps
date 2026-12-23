import React, { useEffect, useMemo, useState } from 'react';
import { studyDate, studyDayKey, studyNow } from '../../lib/studyDay';
import { FileSpreadsheet } from 'lucide-react';
import { collection, getDocs, orderBy, query } from 'firebase/firestore';
import { fetchAdminUids } from '../../lib/admins';
import { db } from '../../firebase';
import { DATASET_NAME_MAX, datasetLabel, fetchDatasetInfo, renameDataset, setRecordingDataset } from '../../lib/dataset';
import { downloadXlsx, type Sheet } from '../../lib/xlsx';
import { showAlert, showConfirm } from '../../lib/dialog';
import { BarRows, MODE_COLORS, MODE_NAMES, ModeMark, shortTime, TimeChart, type TimeBucket } from './researchCharts';

// ===== 型と変換 =====

type ModeFilter = 'all' | 'simple' | 'gamified';

interface LogRecord {
  id: string;
  dataset: number;
  participantKey: string;
  participantLabel: string;
  hasParticipantId: boolean;
  participantId: string;
  uid: string;
  deviceId: string;
  mode: string;
  subject: string;
  durationSeconds: number;
  startedAt: Date | null;
  endedAt: Date | null;
  memo: string;
  timerType: string;
  level: number | null;
  expGained: number | null;
  userAgent: string;
  trimmedSeconds: number; // 止め忘れとして本人が引いた秒数
}

interface Stats {
  participants: number;
  count: number;
  totalSeconds: number;
}

interface ParticipantRow extends Stats {
  key: string;
  label: string;
  hasParticipantId: boolean;
  modes: string[];
  studyDays: number;
  first: Date | null;
  last: Date | null;
}

const toDate = (v: any): Date | null => (v?.toDate ? v.toDate() : null);

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateTimeText = (d: Date | null) =>
  d ? `${dateKey(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` : '';

const durationText = (sec: number) => {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}時間${m}分`;
  if (m > 0) return `${m}分${s % 60}秒`;
  return `${s}秒`;
};

const modeLabel = (mode: string) =>
  mode === 'simple' ? 'シンプル' : mode === 'gamified' ? 'ゲーム' : mode || '-';

// 参加者IDがない記録は、ログインUIDか端末IDで仮にまとめる
const participantOf = (d: any) => {
  const participantId = typeof d.participantId === 'string' ? d.participantId : '';
  const uid = d.uid || 'anonymous';
  const deviceId = d.deviceId || '';
  const fallbackKey = uid !== 'anonymous' ? `uid:${uid}` : `device:${deviceId}`;
  const fallbackLabel = uid !== 'anonymous' ? `ID未入力（UID ${uid.slice(0, 6)}…）` : `ID未入力（端末 ${deviceId}）`;
  return {
    participantKey: participantId ? `pid:${participantId}` : fallbackKey,
    participantLabel: participantId || fallbackLabel,
    hasParticipantId: !!participantId,
    participantId,
    uid,
    deviceId
  };
};

// データ番号のない記録（この機能より前のもの）はデータ1として扱う
const datasetOf = (d: any) => (Number.isInteger(d.dataset) && d.dataset >= 1 ? d.dataset : 1);

const toRecord = (id: string, d: any): LogRecord => {
  const durationSeconds =
    typeof d.durationSeconds === 'number' ? d.durationSeconds : (d.durationMinutes ?? 0) * 60;
  return {
    id,
    dataset: datasetOf(d),
    ...participantOf(d),
    mode: d.mode || '',
    subject: d.subject || '',
    durationSeconds,
    startedAt: toDate(d.startedAt),
    endedAt: toDate(d.createdAt),
    memo: d.memo || '',
    timerType: d.timerType || '',
    level: typeof d.level === 'number' ? d.level : null,
    expGained: typeof d.expGained === 'number' ? d.expGained : null,
    userAgent: d.userAgent || '',
    trimmedSeconds: typeof d.trimmedSeconds === 'number' ? d.trimmedSeconds : 0
  };
};

// ===== 行動データ（researchEvents） =====

interface EventRecord {
  id: string;
  dataset: number;
  participantKey: string;
  participantLabel: string;
  hasParticipantId: boolean;
  participantId: string;
  uid: string;
  deviceId: string;
  sessionId: string;
  mode: string;
  screen: string;
  type: string;
  label: string;
  variant: string; // 管理者が差し替えた BGM の版（初期の曲なら空）
  seconds: number | null;
  count: number | null;
  at: Date | null;
}

const EVENT_LABELS: Record<string, string> = {
  app_launch: '起動',
  app_resume: '再開（5分以上離れた後）',
  bgm_select: 'BGM選択',
  bgm_play: 'BGM再生',
  bgm_stop: 'BGM停止',
  tap_summary: 'タップ集計',
  quest_add: 'クエスト追加',
  quest_complete: 'クエスト達成',
  quest_claim: 'クエスト報酬の受け取り',
  scenery_change: '景色の変更',
  quest_uncomplete: 'クエスト達成取消',
  quest_delete: 'クエスト削除',
  timer_start: 'タイマー開始',
  timer_pause: 'タイマー一時停止',
  timer_reset: 'タイマーリセット',
  timer_finish: 'カウントダウン終了',
  timer_check: '「まだ勉強していますか？」を表示',
  timer_autostop: '返事がなくタイマーを自動停止',
  timer_trim: '止め忘れの時間を引いた',
  guide: '使い方の案内',
  crystal_gain: 'ライフクリスタル獲得',
  crystal_use: 'ライフクリスタル使用',
  focus_bonus: '集中ボーナス',
  achievement_unlock: '実績を獲得',
  boss_defeat: '週のボスを撃破',
  boss_claim: '週のボスの報酬',
  card_battle: 'カードバトル'
};
const eventLabel = (type: string) => EVENT_LABELS[type] ?? type;

const toEventRecord = (id: string, d: any): EventRecord => ({
  id,
  dataset: datasetOf(d),
  ...participantOf(d),
  sessionId: d.sessionId || '',
  mode: d.mode || '',
  screen: d.screen || '',
  type: d.type || '',
  label: d.label || '',
  variant: typeof d.variant === 'string' ? d.variant : '',
  seconds: typeof d.seconds === 'number' ? d.seconds : null,
  count: typeof d.count === 'number' ? d.count : null,
  at: toDate(d.clientAt) ?? toDate(d.createdAt)
});

interface BehaviorRow {
  key: string;
  label: string;
  hasParticipantId: boolean;
  launches: number;
  launchDays: number; // 起動した日数
  spanDays: number; // 最初の起動日〜最後の起動日（両端を含む日数）
  launchesPerDay: number;
  topBgm: string; // いちばん長く再生したBGM
  resumes: number;
  bgmPlays: number;
  bgmSeconds: number;
  taps: number;
  tapSeconds: number;
  questAdds: number;
  questCompletes: number;
  questDeletes: number;
  timerStarts: number;
  timerPauses: number;
  timerResets: number;
  studySeconds: number;
  studyCount: number;
}

// BGM の名前（モードごとに曲が違う。'rain' は両方にあるので、モードと組みで見分ける）
const BGM_NAMES: Record<string, Record<string, string>> = {
  gamified: { cyber: 'サイバー', lofi: 'Lo-Fi', rain: 'ディープ雨' },
  simple: { rain: '雨の音', waves: '波の音', cafe: 'カフェ' }
};
// 管理者が差し替えた曲は、差し替えた版を後ろに付けて分ける
const bgmLabel = (mode: string, id: string, variant = '') =>
  (BGM_NAMES[mode]?.[id] ?? (id || '(不明)')) + (variant ? `［${variant}］` : '');

interface BgmRow {
  key: string;
  mode: string;
  track: string;
  variant: string;
  name: string;
  selects: number;
  plays: number;
  seconds: number;
  participants: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
// 2つの日付のあいだの日数（両端を含む。時刻は無視）
const daysBetween = (a: Date, b: Date) =>
  Math.round(
    (new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
      new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) /
      DAY_MS
  ) + 1;

const tapsPerMinute = (taps: number, seconds: number) => (seconds > 0 ? (taps / seconds) * 60 : 0);
const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;

const statsOf = (logs: LogRecord[]): Stats => ({
  participants: new Set(logs.map((l) => l.participantKey)).size,
  count: logs.length,
  totalSeconds: logs.reduce((sum, l) => sum + l.durationSeconds, 0)
});

const downloadCsv = (filename: string, headers: string[], rows: unknown[][]) => {
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const body = [headers, ...rows].map((r) => r.map(escape).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// ===== 表示部品 =====

type View = 'summary' | 'people' | 'logs' | 'behavior' | 'manage';
const VIEWS: { id: View; label: string }[] = [
  { id: 'summary', label: 'まとめ' },
  { id: 'people', label: '参加者' },
  { id: 'logs', label: '学習の記録' },
  { id: 'behavior', label: '行動' },
  { id: 'manage', label: 'データの管理' }
];
type LogKind = 'all' | 'long' | 'trimmed';

interface PersonRow {
  key: string;
  label: string;
  hasParticipantId: boolean;
  modes: string[];
  total: number;
  count: number;
  average: number;
  days: number;
  last: Date | null;
  launches: number;
}
type SortKey = 'label' | 'total' | 'days' | 'count' | 'average' | 'last' | 'launches';
const SORTS: [SortKey, string][] = [
  ['label', '参加者'],
  ['total', '勉強時間'],
  ['days', '勉強した日'],
  ['count', '記録'],
  ['average', '1回平均'],
  ['last', '最後の記録'],
  ['launches', '起動']
];

const PAGE = 50; // 一覧で一度に出す件数
const LONG_SECONDS = 3 * 60 * 60; // 止め忘れかもしれない長さ
const QUIET_DAYS = 3; // これだけ記録がなければ知らせる
const MAX_DAILY = 45; // これより長い期間は、週ごとにまとめる

const SCREEN_NAMES: Record<string, string> = {
  timer: 'タイマー', calendar: 'カレンダー', stats: '統計', bgm: 'BGM', profile: '設定', todo: 'クエスト', friends: 'フレンド'
};

const shortDateTime = (d: Date) =>
  `${d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()}/`}${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${pad(d.getMinutes())}`;
const daysAgo = (d: Date) => daysBetween(studyDate(d), studyNow()) - 1;
const agoText = (d: Date) => {
  const n = daysAgo(d);
  return n <= 0 ? '今日' : n === 1 ? '昨日' : `${n}日前`;
};

// 日ごと（長い期間は週ごと）の勉強時間。記録のない日も 0 として並べる
const bucketsOf = (logs: LogRecord[], from: string, to: string): { weekly: boolean; list: TimeBucket[] } => {
  const dated = logs.filter((l) => l.endedAt).map((l) => ({ log: l, key: studyDayKey(l.endedAt as Date) }));
  if (dated.length === 0) return { weekly: false, list: [] };
  const keys = dated.map((x) => x.key).sort();
  const parse = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d);
  };
  const first = parse(from && from <= keys[0] ? from : keys[0]);
  const last = parse(to && to >= keys[keys.length - 1] ? to : keys[keys.length - 1]);
  const weekly = daysBetween(first, last) > MAX_DAILY;
  const monday = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const list = new Map<string, TimeBucket & { set: Set<string> }>();
  const short = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
  for (let d = weekly ? monday(first) : first; d <= last; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (weekly ? 7 : 1))) {
    const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 6);
    const title = weekly ? `${short(d)}〜${short(end)}` : `${d.getMonth() + 1}月${d.getDate()}日（${'日月火水木金土'[d.getDay()]}）`;
    list.set(dateKey(d), { key: dateKey(d), label: short(d), title, simple: 0, gamified: 0, people: 0, set: new Set() });
  }
  dated.forEach(({ log, key }) => {
    const b = list.get(weekly ? dateKey(monday(parse(key))) : key);
    if (!b) return;
    if (log.mode === 'simple' || log.mode === 'gamified') b[log.mode] += log.durationSeconds;
    b.set.add(log.participantKey);
  });
  return { weekly, list: [...list.values()].map(({ set, ...b }) => ({ ...b, people: set.size })) };
};

const th = 'px-3 py-2.5 whitespace-nowrap font-bold text-left';
const thNum = 'px-3 py-2.5 whitespace-nowrap font-bold text-right';
const td = 'px-3 py-2.5 whitespace-nowrap';
const tdNum = 'px-3 py-2.5 whitespace-nowrap text-right tabular-nums';

const Panel: React.FC<{ title: string; note?: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, note, action, children }) => (
  <section className="bg-neutral-950 border border-neutral-800 rounded-lg p-4 sm:p-5 min-w-0">
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-base font-bold text-white">{title}</h3>
        {note && <p className="mt-0.5 text-sm text-neutral-400">{note}</p>}
      </div>
      {action}
    </div>
    {children}
  </section>
);

// 大事な数字を横に並べる
const Figures: React.FC<{ items: [string, string, string?][] }> = ({ items }) => (
  <dl className="flex flex-wrap gap-x-10 gap-y-4 py-1">
    {items.map(([label, value, sub]) => (
      <div key={label}>
        <dt className="text-sm text-neutral-400">{label}</dt>
        <dd className="mt-0.5 text-2xl font-bold text-white">{value}</dd>
        {sub && <dd className="text-sm text-neutral-400">{sub}</dd>}
      </div>
    ))}
  </dl>
);

const TableBox: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="overflow-x-auto -mx-4 sm:mx-0">
    <table className="w-full text-sm text-neutral-200 [&_thead]:text-neutral-400 [&_tbody_tr:hover]:bg-neutral-900">{children}</table>
  </div>
);

const EmptyRow: React.FC<{ span: number; text: string }> = ({ span, text }) => (
  <tr>
    <td colSpan={span} className="py-10 text-center text-neutral-400">{text}</td>
  </tr>
);

const PersonLink: React.FC<{ label: string; ok: boolean; onClick: () => void }> = ({ label, ok, onClick }) => (
  <button onClick={onClick} className={`font-bold underline underline-offset-4 decoration-neutral-600 hover:decoration-current ${ok ? 'text-white' : 'text-amber-300'}`}>
    {label}
  </button>
);

const CheckItem: React.FC<{ text: string; note: string; action: string; onClick: () => void }> = ({ text, note, action, onClick }) => (
  <li className="py-3 flex flex-wrap items-center justify-between gap-3">
    <span>
      <strong className="text-white">{text}</strong>
      <span className="block text-neutral-400">{note}</span>
    </span>
    <button onClick={onClick} className="h-10 px-4 text-sm font-bold rounded-lg border border-neutral-600 hover:bg-neutral-800">
      {action}
    </button>
  </li>
);

const More: React.FC<{ total: number; shown: number; onMore: () => void }> = ({ total, shown, onMore }) =>
  total > shown ? (
    <button onClick={onMore} className="mt-4 w-full h-11 text-sm font-bold rounded-lg border border-neutral-600 hover:bg-neutral-800">
      もっと見る（あと {total - shown}件）
    </button>
  ) : null;

// ===== 本体 =====

export const ResearchDataPanel: React.FC = () => {
  const [logs, setLogs] = useState<LogRecord[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [eventError, setEventError] = useState('');
  // 記録期間：現在のデータ番号と、表示するデータ（'all' または番号）
  const [currentDataset, setCurrentDataset] = useState<number | null>(null);
  const [datasetFilter, setDatasetFilter] = useState<string>('');
  const [isStartingNext, setIsStartingNext] = useState(false);
  // データの名前（{ '1': '予備実験', ... }）と、名前の編集
  const [datasetNames, setDatasetNames] = useState<Record<string, string>>({});
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [isSavingName, setIsSavingName] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [participantFilter, setParticipantFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // 管理者（Google でログインした研究者）の記録を集計から除く（最初は除く）
  const [adminUids, setAdminUids] = useState<Set<string>>(new Set());
  const [excludeAdmins, setExcludeAdmins] = useState(true);

  const fetchLogs = async () => {
    setIsLoading(true);
    setError('');
    setEventError('');
    const [logResult, eventResult, datasetResult, adminResult] = await Promise.allSettled([
      getDocs(query(collection(db, 'researchLogs'), orderBy('createdAt', 'desc'))),
      getDocs(query(collection(db, 'researchEvents'), orderBy('createdAt', 'desc'))),
      fetchDatasetInfo(),
      fetchAdminUids()
    ]);
    if (adminResult.status === 'fulfilled') setAdminUids(new Set(adminResult.value));
    else console.error('管理者一覧の読み込みエラー:', adminResult.reason);
    if (datasetResult.status === 'fulfilled') {
      const { current, names } = datasetResult.value;
      setCurrentDataset(current);
      setDatasetNames(names);
      // 最初は現在のデータを表示する
      setDatasetFilter((prev) => prev || String(current));
    }
    if (logResult.status === 'fulfilled') {
      setLogs(logResult.value.docs.map((doc) => toRecord(doc.id, doc.data())));
    } else {
      console.error('DB読み込みエラー:', logResult.reason);
      setError('ログを読み込めませんでした。管理者として登録されたアカウントでログインしているか確認してください。');
    }
    if (eventResult.status === 'fulfilled') {
      setEvents(eventResult.value.docs.map((doc) => toEventRecord(doc.id, doc.data())));
    } else {
      console.error('行動データ読み込みエラー:', eventResult.reason);
      setEventError('行動データ（researchEvents）を読み込めませんでした。');
    }
    setLoadedAt(new Date());
    setIsLoading(false);
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  // 参加者の選択肢（全期間・全モード）
  const isAdminRecord = useMemo(() => (r: { uid: string }) => excludeAdmins && adminUids.has(r.uid), [excludeAdmins, adminUids]);
  const participantOptions = useMemo(() => {
    const map = new Map<string, string>();
    logs.forEach((l) => !isAdminRecord(l) && map.set(l.participantKey, l.participantLabel));
    events.forEach((e) => !isAdminRecord(e) && map.set(e.participantKey, e.participantLabel));
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'ja'));
  }, [logs, events, isAdminRecord]);

  // 管理者の記録の件数（除いた件数として表示する）
  const adminCounts = useMemo(
    () => ({ logs: logs.filter((l) => adminUids.has(l.uid)).length, events: events.filter((e) => adminUids.has(e.uid)).length }),
    [logs, events, adminUids]
  );

  // 絞り込み条件（記録・行動データ共通）
  const matches = useMemo(
    () => (r: { uid: string; mode: string; participantKey: string; dataset: number }, at: Date | null) => {
      if (isAdminRecord(r)) return false;
      if (datasetFilter && datasetFilter !== 'all' && String(r.dataset) !== datasetFilter) return false;
      if (modeFilter !== 'all' && r.mode !== modeFilter) return false;
      if (participantFilter !== 'all' && r.participantKey !== participantFilter) return false;
      const day = at ? studyDayKey(at) : ''; // 1日の区切りは午前4時（図や学習日数と同じ）
      if (dateFrom && (!day || day < dateFrom)) return false;
      if (dateTo && (!day || day > dateTo)) return false;
      return true;
    },
    [datasetFilter, modeFilter, participantFilter, dateFrom, dateTo, isAdminRecord]
  );

  const filtered = useMemo(() => logs.filter((l) => matches(l, l.endedAt)), [logs, matches]);
  const filteredEvents = useMemo(() => events.filter((e) => matches(e, e.at)), [events, matches]);

  // 参加者ごとの行動データ（学習時間は researchLogs から）
  const behaviorRows = useMemo<BehaviorRow[]>(() => {
    const rows = new Map<string, BehaviorRow>();
    const rowOf = (r: { participantKey: string; participantLabel: string; hasParticipantId: boolean }) => {
      let row = rows.get(r.participantKey);
      if (!row) {
        row = {
          key: r.participantKey, label: r.participantLabel, hasParticipantId: r.hasParticipantId,
          launches: 0, launchDays: 0, spanDays: 0, launchesPerDay: 0, topBgm: '', resumes: 0, bgmPlays: 0, bgmSeconds: 0, taps: 0, tapSeconds: 0,
          questAdds: 0, questCompletes: 0, questDeletes: 0,
          timerStarts: 0, timerPauses: 0, timerResets: 0, studySeconds: 0, studyCount: 0
        };
        rows.set(r.participantKey, row);
      }
      return row;
    };
    // 起動した日・最初と最後の起動・BGMごとの再生時間（参加者ごと）
    const launchDays = new Map<string, Set<string>>();
    const launchRange = new Map<string, { first: Date; last: Date }>();
    const bgmSeconds = new Map<string, Map<string, number>>();
    filteredEvents.forEach((e) => {
      const row = rowOf(e);
      if (e.type === 'app_launch' && e.at) {
        if (!launchDays.has(e.participantKey)) launchDays.set(e.participantKey, new Set());
        launchDays.get(e.participantKey)!.add(studyDayKey(e.at));
        const r = launchRange.get(e.participantKey);
        if (!r) launchRange.set(e.participantKey, { first: e.at, last: e.at });
        else {
          if (e.at < r.first) r.first = e.at;
          if (e.at > r.last) r.last = e.at;
        }
      }
      if (e.type === 'bgm_stop' && e.label) {
        if (!bgmSeconds.has(e.participantKey)) bgmSeconds.set(e.participantKey, new Map());
        const m = bgmSeconds.get(e.participantKey)!;
        const name = bgmLabel(e.mode, e.label, e.variant);
        m.set(name, (m.get(name) ?? 0) + (e.seconds ?? 0));
      }
      switch (e.type) {
        case 'app_launch': row.launches++; break;
        case 'app_resume': row.resumes++; break;
        case 'bgm_play': row.bgmPlays++; break;
        case 'bgm_stop': row.bgmSeconds += e.seconds ?? 0; break;
        case 'tap_summary': row.taps += e.count ?? 0; row.tapSeconds += e.seconds ?? 0; break;
        case 'quest_add': row.questAdds++; break;
        case 'quest_complete': row.questCompletes++; break;
        case 'quest_uncomplete': row.questCompletes--; break;
        case 'quest_delete': row.questDeletes++; break;
        case 'timer_start': row.timerStarts++; break;
        case 'timer_pause': row.timerPauses++; break;
        case 'timer_reset': row.timerResets++; break;
      }
    });
    filtered.forEach((l) => {
      const row = rowOf(l);
      row.studySeconds += l.durationSeconds;
      row.studyCount++;
    });
    rows.forEach((row) => {
      row.launchDays = launchDays.get(row.key)?.size ?? 0;
      const r = launchRange.get(row.key);
      row.spanDays = r ? daysBetween(r.first, r.last) : 0;
      row.launchesPerDay = row.spanDays > 0 ? row.launches / row.spanDays : 0;
      const top = [...(bgmSeconds.get(row.key) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0];
      row.topBgm = top && top[1] > 0 ? top[0] : '';
    });
    return [...rows.values()].sort((a, b) => a.label.localeCompare(b.label, 'ja'));
  }, [filteredEvents, filtered]);

  // 参加者の平均（起動/日）。起動の記録がある参加者だけで平均する
  const avgLaunchesPerDay = useMemo(() => {
    const list = behaviorRows.filter((r) => r.spanDays > 0);
    return list.length ? list.reduce((t, r) => t + r.launchesPerDay, 0) / list.length : 0;
  }, [behaviorRows]);

  // BGM ごとの利用状況
  const bgmRows = useMemo<BgmRow[]>(() => {
    const rows = new Map<string, BgmRow & { people: Set<string> }>();
    filteredEvents.forEach((e) => {
      if (!['bgm_select', 'bgm_play', 'bgm_stop'].includes(e.type) || !e.label) return;
      const key = `${e.mode}:${e.label}:${e.variant}`;
      let row = rows.get(key);
      if (!row) {
        row = { key, mode: e.mode, track: e.label, variant: e.variant, name: bgmLabel(e.mode, e.label, e.variant), selects: 0, plays: 0, seconds: 0, participants: 0, people: new Set() };
        rows.set(key, row);
      }
      if (e.type === 'bgm_select') row.selects++;
      if (e.type === 'bgm_play') {
        row.plays++;
        row.people.add(e.participantKey);
      }
      if (e.type === 'bgm_stop') row.seconds += e.seconds ?? 0;
    });
    return [...rows.values()]
      .map(({ people, ...r }) => ({ ...r, participants: people.size }))
      .sort((a, b) => b.seconds - a.seconds || b.plays - a.plays);
  }, [filteredEvents]);
  const bgmTotalSeconds = bgmRows.reduce((t, r) => t + r.seconds, 0);

  const behaviorTotal = useMemo(
    () =>
      behaviorRows.reduce(
        (t, r) => ({
          launches: t.launches + r.launches,
          bgmPlays: t.bgmPlays + r.bgmPlays,
          bgmSeconds: t.bgmSeconds + r.bgmSeconds,
          taps: t.taps + r.taps,
          tapSeconds: t.tapSeconds + r.tapSeconds,
          questCompletes: t.questCompletes + r.questCompletes,
          questAdds: t.questAdds + r.questAdds
        }),
        { launches: 0, bgmPlays: 0, bgmSeconds: 0, taps: 0, tapSeconds: 0, questCompletes: 0, questAdds: 0 }
      ),
    [behaviorRows]
  );

  const total = useMemo(() => statsOf(filtered), [filtered]);

  const modeRows = useMemo(
    () =>
      (['simple', 'gamified'] as const).map((mode) => ({
        mode,
        ...statsOf(filtered.filter((l) => l.mode === mode))
      })),
    [filtered]
  );

  const participantRows = useMemo<ParticipantRow[]>(() => {
    const groups = new Map<string, LogRecord[]>();
    filtered.forEach((l) => {
      const list = groups.get(l.participantKey) ?? [];
      list.push(l);
      groups.set(l.participantKey, list);
    });
    return [...groups.entries()]
      .map(([key, list]) => {
        const times = list.map((l) => l.endedAt).filter((d): d is Date => !!d).map((d) => d.getTime());
        return {
          key,
          label: list[0].participantLabel,
          hasParticipantId: list[0].hasParticipantId,
          modes: [...new Set(list.map((l) => l.mode))],
          studyDays: new Set(list.map((l) => (l.endedAt ? studyDayKey(l.endedAt) : ''))).size,
          first: times.length ? new Date(Math.min(...times)) : null,
          last: times.length ? new Date(Math.max(...times)) : null,
          ...statsOf(list)
        };
      })
      .sort((a, b) => b.totalSeconds - a.totalSeconds);
  }, [filtered]);

  // 選べるデータ番号（1 〜 現在の番号、記録にある最大の番号）
  const datasetOptions = useMemo(() => {
    const max = Math.max(currentDataset ?? 1, ...logs.map((l) => l.dataset), ...events.map((e) => e.dataset));
    return Array.from({ length: max }, (_, i) => i + 1);
  }, [currentDataset, logs, events]);

  const labelOf = (n: number) => datasetLabel(n, datasetNames);
  const datasetText = datasetFilter === 'all' || !datasetFilter ? '全データ' : labelOf(Number(datasetFilter));
  const filePrefix = datasetFilter === 'all' || !datasetFilter ? 'all' : `data${datasetFilter}`;

  const handleStartNext = async () => {
    if (currentDataset === null) {
      showAlert('現在のデータ番号を読み込めていません。「最新の状態に更新」を押してからもう一度お試しください。');
      return;
    }
    // 前のデータに戻しているときも、次は今までで一番大きい番号の次から
    const next = (datasetOptions[datasetOptions.length - 1] ?? currentDataset) + 1;
    const ok = (await showConfirm(
      `${labelOf(next)} の記録を開始しますか？

` +
        `・これ以降の学習ログと行動データは「${labelOf(next)}」として保存されます
` +
        `・${labelOf(currentDataset)} までの記録は消えず、この画面で切り替えて見られます
` +
        `・参加者が次にアプリを開くと、端末のレベル・EXP・クエスト・学習履歴が初期化されます（参加者IDは残ります。今の進み具合は端末とサーバーにしまわれ、あとで「このデータの記録に戻す」と、別の端末でも戻ります）`
    ));
    if (!ok) return;
    setIsStartingNext(true);
    try {
      await setRecordingDataset(next);
      setCurrentDataset(next);
      setDatasetFilter(String(next));
      showAlert(`${labelOf(next)} を開始しました。名前は「名前を変更」から付けられます。`);
    } catch (e) {
      console.error('データ切り替えエラー:', e);
      showAlert('切り替えに失敗しました。管理者アカウントでログインしているか確認してください。');
    } finally {
      setIsStartingNext(false);
    }
  };

  // 表示中のデータの名前を変える
  const selectedDataset = datasetFilter && datasetFilter !== 'all' ? Number(datasetFilter) : null;

  // 前のデータ（または後のデータ）の記録に戻す
  const [isSwitching, setIsSwitching] = useState(false);
  const handleSwitchTo = async (n: number) => {
    if (currentDataset === null || n === currentDataset) return;
    const ok = (await showConfirm(
      `記録するデータを「${labelOf(currentDataset)}」から「${labelOf(n)}」に切り替えますか？

` +
        `・これ以降の学習ログと行動データは「${labelOf(n)}」として保存されます（${labelOf(currentDataset)} の記録は消えません）
` +
        `・参加者が次にアプリを開くと、端末の進み具合が ${labelOf(n)} のときのものに戻ります
` +
        `  （${labelOf(currentDataset)} の進み具合は端末にしまわれます。端末にもサーバーにも ${labelOf(n)} の進み具合が無いアカウントは最初からになります）
` +
        `・あとでまた「${labelOf(currentDataset)}」に戻すこともできます`
    ));
    if (!ok) return;
    setIsSwitching(true);
    try {
      await setRecordingDataset(n);
      setCurrentDataset(n);
      showAlert(`記録するデータを「${labelOf(n)}」に切り替えました。`);
    } catch (e) {
      console.error('データ切り替えエラー:', e);
      showAlert('切り替えに失敗しました。管理者アカウントでログインしているか確認してください。');
    } finally {
      setIsSwitching(false);
    }
  };
  const handleSaveName = async () => {
    if (selectedDataset === null || nameDraft === null || currentDataset === null) return;
    const clean = nameDraft.trim().slice(0, DATASET_NAME_MAX);
    setIsSavingName(true);
    try {
      await renameDataset(selectedDataset, clean, currentDataset);
      setDatasetNames((prev) => {
        const next = { ...prev };
        if (clean) next[String(selectedDataset)] = clean;
        else delete next[String(selectedDataset)];
        return next;
      });
      setNameDraft(null);
    } catch (e) {
      console.error('名前の変更エラー:', e);
      showAlert('名前を変更できませんでした。管理者アカウントでログインしているか確認してください。');
    } finally {
      setIsSavingName(false);
    }
  };

  const isFiltered = modeFilter !== 'all' || participantFilter !== 'all' || !!dateFrom || !!dateTo;
  const clearFilters = () => {
    setModeFilter('all');
    setParticipantFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const today = dateKey(new Date());

  // 出力する表（CSV と Excel で共通）
  const logsTable = (): Sheet => ({
    name: '学習記録',
    headers: [
      'データ', 'データ名', 'ログID', '参加者ID', 'UID', '端末ID', 'モード', '教科', '学習時間(秒)', '学習時間(分)',
      '開始日時', '終了日時', 'タイマー種別', 'レベル', '獲得EXP', 'メモ', 'ユーザーエージェント', '止め忘れで引いた時間(秒)'
    ],
    rows: filtered.map((l) => [
      l.dataset, labelOf(l.dataset), l.id, l.participantId, l.uid, l.deviceId, l.mode, l.subject, l.durationSeconds,
      Math.round((l.durationSeconds / 60) * 10) / 10, dateTimeText(l.startedAt), dateTimeText(l.endedAt),
      l.timerType, l.level ?? '', l.expGained ?? '', l.memo, l.userAgent, l.trimmedSeconds || ''
    ])
  });

  const participantsTable = (): Sheet => ({
    name: '参加者別',
    headers: ['参加者', '参加者ID入力', 'モード', '記録数', '学習日数', '合計学習時間(分)', '1回平均(分)', '最初の記録', '最後の記録'],
    rows: participantRows.map((r) => [
      r.label,
      r.hasParticipantId ? 'あり' : 'なし',
      r.modes.map(modeLabel).join('/'),
      r.count,
      r.studyDays,
      Math.round((r.totalSeconds / 60) * 10) / 10,
      Math.round((r.totalSeconds / 60 / r.count) * 10) / 10,
      dateTimeText(r.first),
      dateTimeText(r.last)
    ])
  });

  const behaviorTable = (): Sheet => ({
    name: '行動集計',
    headers: [
      '参加者', '参加者ID入力', '起動回数', '起動した日数', '期間(日)', '起動/日', '再開回数', 'BGM再生回数', 'BGM再生時間(分)', 'よく使ったBGM',
      'タップ数', '表示時間(分)', 'タップ/分', 'クエスト追加', 'クエスト達成', 'クエスト削除',
      'タイマー開始', 'タイマー一時停止', 'タイマーリセット', '学習記録数', '合計学習時間(分)'
    ],
    rows: behaviorRows.map((r) => [
      r.label, r.hasParticipantId ? 'あり' : 'なし', r.launches, r.launchDays, r.spanDays, round2(r.launchesPerDay), r.resumes, r.bgmPlays,
      round1(r.bgmSeconds / 60), r.topBgm, r.taps, round1(r.tapSeconds / 60), round1(tapsPerMinute(r.taps, r.tapSeconds)),
      r.questAdds, r.questCompletes, r.questDeletes, r.timerStarts, r.timerPauses, r.timerResets,
      r.studyCount, round1(r.studySeconds / 60)
    ])
  });

  const bgmTable = (): Sheet => ({
    name: 'BGM別',
    headers: ['モード', '曲ID', '曲名', '差し替え版', '選択回数', '再生回数', '再生時間(分)', '再生時間の割合(%)', '再生した人数'],
    rows: bgmRows.map((r) => [
      modeLabel(r.mode), r.track, bgmLabel(r.mode, r.track), r.variant || '初期の曲', r.selects, r.plays, round1(r.seconds / 60),
      bgmTotalSeconds > 0 ? round1((r.seconds / bgmTotalSeconds) * 100) : 0, r.participants
    ])
  });

  const eventsTable = (): Sheet => ({
    name: '行動記録',
    headers: [
      'データ', 'データ名', 'イベントID', '日時', '参加者ID', 'UID', '端末ID', '起動ID', 'モード', '画面',
      '種類', '種類（日本語）', '内容', '差し替え版', '秒数', '回数'
    ],
    rows: filteredEvents.map((e) => [
      e.dataset, labelOf(e.dataset), e.id, dateTimeText(e.at), e.participantId, e.uid, e.deviceId, e.sessionId, e.mode, e.screen,
      e.type, eventLabel(e.type), e.label, e.variant, e.seconds ?? '', e.count ?? ''
    ])
  });

  const exportCsv = (file: string, table: Sheet) => {
    if (table.rows.length === 0) {
      showAlert('出力できるデータがありません');
      return;
    }
    downloadCsv(file, table.headers, table.rows);
  };
  const exportLogsCsv = () => exportCsv(`research_logs_${filePrefix}_${today}.csv`, logsTable());
  const exportParticipantsCsv = () => exportCsv(`participant_summary_${filePrefix}_${today}.csv`, participantsTable());
  const exportBehaviorCsv = () => exportCsv(`behavior_summary_${filePrefix}_${today}.csv`, behaviorTable());
  const exportBgmCsv = () => exportCsv(`bgm_summary_${filePrefix}_${today}.csv`, bgmTable());
  const exportEventsCsv = () => exportCsv(`research_events_${filePrefix}_${today}.csv`, eventsTable());

  // 4つの表をシートに分けて、1つの Excel ファイルにまとめる
  const exportXlsx = () => {
    if (filtered.length === 0 && filteredEvents.length === 0) {
      showAlert('出力できるデータがありません');
      return;
    }
    const about: Sheet = {
      name: '説明',
      headers: ['項目', '内容'],
      rows: [
        ['対象データ', datasetText],
        ['モード', modeFilter === 'all' ? 'すべて' : modeLabel(modeFilter)],
        ['参加者', participantFilter === 'all' ? '全員' : participantFilter],
        ['期間', dateFrom || dateTo ? `${dateFrom || '最初'} 〜 ${dateTo || '最後'}` : 'すべて'],
        ['管理者アカウントの記録', excludeAdmins ? `除いた（管理者 ${adminUids.size} 人）` : '含む'],
        ['出力日時', dateTimeText(new Date())],
        ['学習記録', `${filtered.length} 件`],
        ['行動記録', `${filteredEvents.length} 件`]
      ]
    };
    downloadXlsx(`research_${filePrefix}_${today}.xlsx`, [about, participantsTable(), behaviorTable(), bgmTable(), logsTable(), eventsTable()]);
  };

  const eventDetail = (e: EventRecord) => {
    if (e.type === 'tap_summary') {
      return `${e.count ?? 0} 回 / ${durationText(e.seconds ?? 0)}（${round1(tapsPerMinute(e.count ?? 0, e.seconds ?? 0))} 回/分）`;
    }
    if (e.type === 'app_launch') return `この端末で通算 ${e.count ?? '-'} 回目`;
    if (e.type === 'guide') return e.variant === 'finished' ? '最後まで見た' : `途中で閉じた（${e.count ?? 0}個目）`;
    const parts = [e.type.startsWith('bgm_') && e.label ? bgmLabel(e.mode, e.label, e.variant) : e.label];
    if (e.seconds !== null && e.type !== 'timer_start') parts.push(durationText(e.seconds));
    if (e.count !== null && e.type.startsWith('quest')) parts.push(`目標 ${e.count} 分`);
    return parts.filter(Boolean).join(' / ') || '-';
  };

  // ===== 図と見やすい一覧のための集計 =====
  const [view, setView] = useState<View>('summary');
  const [logKind, setLogKind] = useState<LogKind>('all');
  const [eventType, setEventType] = useState('');
  const [logLimit, setLogLimit] = useState(PAGE);
  const [eventLimit, setEventLimit] = useState(PAGE);
  const [sort, setSort] = useState<{ by: SortKey; asc: boolean }>({ by: 'total', asc: false });

  const buckets = useMemo(() => bucketsOf(filtered, dateFrom, dateTo), [filtered, dateFrom, dateTo]);

  const subjectRows = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach((l) => map.set(l.subject || '（なし）', (map.get(l.subject || '（なし）') ?? 0) + l.durationSeconds));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  // 参加者の一覧：アプリを開いただけで、まだ記録がない人も出す
  const people = useMemo<PersonRow[]>(() => {
    const byKey = new Map(participantRows.map((r) => [r.key, r]));
    const lastSeen = new Map<string, { at: Date; modes: Set<string> }>();
    filteredEvents.forEach((e) => {
      const x = lastSeen.get(e.participantKey) ?? { at: e.at ?? new Date(0), modes: new Set<string>() };
      if (e.at && e.at > x.at) x.at = e.at;
      if (e.mode === 'simple' || e.mode === 'gamified') x.modes.add(e.mode);
      lastSeen.set(e.participantKey, x);
    });
    return behaviorRows
      .filter((b) => byKey.has(b.key) || (lastSeen.get(b.key)?.modes.size ?? 0) > 0)
      .map((b) => {
        const p = byKey.get(b.key);
        return {
          key: b.key,
          label: b.label,
          hasParticipantId: b.hasParticipantId,
          modes: p?.modes ?? [...(lastSeen.get(b.key)?.modes ?? [])],
          total: b.studySeconds,
          count: b.studyCount,
          average: b.studyCount ? b.studySeconds / b.studyCount : 0,
          days: p?.studyDays ?? 0,
          last: p?.last ?? null,
          launches: b.launches
        };
      });
  }, [participantRows, behaviorRows, filteredEvents]);
  const sortedPeople = useMemo(() => {
    const value = (p: PersonRow) => (sort.by === 'last' ? (p.last?.getTime() ?? 0) : p[sort.by]);
    return [...people].sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const d = typeof x === 'string' ? x.localeCompare(String(y), 'ja', { numeric: true }) : x - Number(y);
      return (sort.asc ? d : -d) || a.label.localeCompare(b.label, 'ja', { numeric: true });
    });
  }, [people, sort]);

  const longLogs = filtered.filter((l) => l.durationSeconds >= LONG_SECONDS);
  const trimmedLogs = filtered.filter((l) => l.trimmedSeconds > 0);
  // しばらく記録がない人：いま記録中のデータを、期間を区切らずに見ているときだけ意味がある
  const quiet =
    selectedDataset !== null && selectedDataset === currentDataset && !dateFrom && !dateTo
      ? people.filter((p) => p.hasParticipantId && (!p.last || daysAgo(p.last) >= QUIET_DAYS))
      : [];

  const shownLogs = logKind === 'long' ? longLogs : logKind === 'trimmed' ? trimmedLogs : filtered;
  const shownEvents = eventType ? filteredEvents.filter((e) => e.type === eventType) : filteredEvents;
  const eventTypes = [...new Set(filteredEvents.map((e) => e.type))].sort((a, b) => eventLabel(a).localeCompare(eventLabel(b), 'ja'));

  const openView = (v: View) => {
    setView(v);
    setLogLimit(PAGE);
    setEventLimit(PAGE);
  };
  const openLogs = (kind: LogKind) => {
    setLogKind(kind);
    openView('logs');
  };
  const openPerson = (key: string) => {
    setParticipantFilter(key);
    openView('people');
    window.scrollTo({ top: 0 });
  };
  const setPeriod = (days: number) => {
    const to = new Date();
    setDateTo('');
    setDateFrom(days ? studyDayKey(new Date(to.getTime() - (days - 1) * DAY_MS)) : '');
  };

  const person = participantFilter === 'all' ? null : (people.find((p) => p.key === participantFilter) ?? null);
  const personBehavior = participantFilter === 'all' ? null : (behaviorRows.find((r) => r.key === participantFilter) ?? null);
  const empty = isLoading ? '読み込み中...' : '条件に合うデータがありません';

  const field = 'h-10 px-3 text-sm border border-neutral-600 rounded-lg bg-neutral-900 text-white focus:outline-none focus:ring-2 focus:ring-sky-500';
  const plain = 'h-10 px-4 text-sm font-bold rounded-lg border border-neutral-600 text-neutral-100 hover:bg-neutral-800 disabled:opacity-50 whitespace-nowrap';
  const csvButton = (label: string, onClick: () => void) => (
    <button onClick={onClick} className={plain}>
      {label}（CSV）
    </button>
  );

  const logTable = (list: LogRecord[], limit: number, withPerson: boolean) => (
    <TableBox>
      <thead>
        <tr>
          <th className={th}>日時</th>
          {withPerson && <th className={th}>参加者</th>}
          <th className={th}>モード</th>
          <th className={th}>教科</th>
          <th className={thNum}>勉強時間</th>
          <th className={th}>メモ</th>
        </tr>
      </thead>
      <tbody>
        {list.length === 0 && <EmptyRow span={6} text={empty} />}
        {list.slice(0, limit).map((l) => (
          <tr key={l.id} className="border-t border-neutral-800">
            <td className={td}>{l.endedAt ? shortDateTime(l.endedAt) : '直近'}</td>
            {withPerson && (
              <td className={td}>
                <PersonLink label={l.participantLabel} ok={l.hasParticipantId} onClick={() => openPerson(l.participantKey)} />
              </td>
            )}
            <td className={td}><ModeMark mode={l.mode} /></td>
            <td className={td}>{l.subject}</td>
            <td className={tdNum}>
              <strong className="text-white">{durationText(l.durationSeconds)}</strong>
              {l.durationSeconds >= LONG_SECONDS && <span className="block text-xs text-amber-300">3時間以上</span>}
              {l.trimmedSeconds > 0 && <span className="block text-xs text-neutral-400">止め忘れ {shortTime(l.trimmedSeconds)} を引いた</span>}
            </td>
            <td className="px-3 py-2.5 min-w-40 max-w-md break-words text-neutral-300">{l.memo || ''}</td>
          </tr>
        ))}
      </tbody>
    </TableBox>
  );

  return (
    <div className="space-y-5">
      {/* 見る範囲（この下のすべての画面・出力に効く） */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-white">研究データ</h2>
          <div className="flex flex-wrap items-center gap-2">
            {loadedAt && <span className="text-sm text-neutral-400">{pad(loadedAt.getHours())}:{pad(loadedAt.getMinutes())} 時点</span>}
            <button onClick={fetchLogs} disabled={isLoading} className={plain}>
              {isLoading ? '読み込み中...' : '更新'}
            </button>
            <button onClick={exportXlsx} className="h-10 px-4 text-sm font-bold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white flex items-center gap-2">
              <FileSpreadsheet size={16} /> Excel で保存
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-end gap-3">
          <label className="text-sm text-neutral-300 min-w-0">
            データ
            <select value={datasetFilter} onChange={(e) => setDatasetFilter(e.target.value)} className={`${field} mt-1 block w-full`}>
              {datasetOptions.map((n) => (
                <option key={n} value={n}>{labelOf(n)}{n === currentDataset ? '（記録中）' : ''}</option>
              ))}
              <option value="all">すべてのデータ</option>
            </select>
          </label>
          <label className="text-sm text-neutral-300 min-w-0">
            モード
            <select value={modeFilter} onChange={(e) => setModeFilter(e.target.value as ModeFilter)} className={`${field} mt-1 block w-full`}>
              <option value="all">両方</option>
              <option value="simple">シンプル</option>
              <option value="gamified">ゲーム</option>
            </select>
          </label>
          <label className="text-sm text-neutral-300 min-w-0">
            参加者
            <select value={participantFilter} onChange={(e) => setParticipantFilter(e.target.value)} className={`${field} mt-1 block w-full lg:max-w-56`}>
              <option value="all">全員</option>
              {participantOptions.map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label className="text-sm text-neutral-300 min-w-0">
            期間
            <select
              value={!dateFrom && !dateTo ? '0' : !dateTo && dateFrom === studyDayKey(new Date(Date.now() - 6 * DAY_MS)) ? '7' : !dateTo && dateFrom === studyDayKey(new Date(Date.now() - 29 * DAY_MS)) ? '30' : 'custom'}
              onChange={(e) => (e.target.value === 'custom' ? setDateTo(studyDayKey()) : setPeriod(Number(e.target.value)))}
              className={`${field} mt-1 block w-full`}
            >
              <option value="0">すべて</option>
              <option value="7">最近7日</option>
              <option value="30">最近30日</option>
              <option value="custom">日付で選ぶ</option>
            </select>
          </label>
          {dateTo && (
            <div className="col-span-2 flex items-center gap-2 text-neutral-300">
              <input type="date" aria-label="開始日" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={`${field} min-w-0 flex-1`} />
              〜
              <input type="date" aria-label="終了日" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={`${field} min-w-0 flex-1`} />
            </div>
          )}
          {isFiltered && (
            <button onClick={clearFilters} className="h-10 px-2 text-sm text-sky-300 underline underline-offset-4 text-left">
              条件をもとに戻す
            </button>
          )}
        </div>
        {error && <p role="alert" className="text-sm text-red-300 font-bold">{error}</p>}
        {eventError && <p role="alert" className="text-sm text-red-300 font-bold">{eventError}</p>}
      </section>

      <nav className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-neutral-700" aria-label="研究データの見かた">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            onClick={() => openView(v.id)}
            aria-current={view === v.id ? 'page' : undefined}
            className={`shrink-0 px-4 py-3 text-sm font-bold border-b-[3px] -mb-px ${view === v.id ? 'border-white text-white' : 'border-transparent text-neutral-400 hover:text-white'}`}
          >
            {v.label}
          </button>
        ))}
      </nav>

      {/* ===== まとめ ===== */}
      {view === 'summary' && (
        <div className="space-y-5">
          <Figures
            items={[
              ['参加者', `${total.participants}人`],
              ['勉強時間の合計', shortTime(total.totalSeconds)],
              ['記録の数', `${total.count}件`],
              ['1回あたりの平均', total.count ? shortTime(total.totalSeconds / total.count) : '-'],
              ['1人あたりの合計', total.participants ? shortTime(total.totalSeconds / total.participants) : '-']
            ]}
          />

          {(longLogs.length > 0 || trimmedLogs.length > 0 || quiet.length > 0) && (
            <Panel title="確認したいこと">
              <ul className="divide-y divide-neutral-800 text-sm">
                {longLogs.length > 0 && (
                  <CheckItem text={`1回で3時間以上の記録が ${longLogs.length} 件`} note="タイマーの止め忘れかもしれません" action="記録を見る" onClick={() => openLogs('long')} />
                )}
                {trimmedLogs.length > 0 && (
                  <CheckItem text={`止め忘れの時間を引いた記録が ${trimmedLogs.length} 件`} note="参加者が自分で時間を短く直した記録です" action="記録を見る" onClick={() => openLogs('trimmed')} />
                )}
                {quiet.length > 0 && (
                  <li className="py-3">
                    <p className="font-bold text-white">{QUIET_DAYS}日以上、記録がない人が {quiet.length} 人</p>
                    <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
                      {quiet.slice(0, 20).map((p) => (
                        <span key={p.key}>
                          <PersonLink label={p.label} ok onClick={() => openPerson(p.key)} />
                          <span className="text-neutral-400">（{p.last ? agoText(p.last) : 'まだ記録なし'}）</span>
                        </span>
                      ))}
                      {quiet.length > 20 && <span className="text-neutral-400">ほか {quiet.length - 20} 人</span>}
                    </p>
                  </li>
                )}
              </ul>
            </Panel>
          )}

          <Panel title={buckets.weekly ? '週ごとの勉強時間' : '日ごとの勉強時間'} note={buckets.weekly ? '期間が長いので、月曜から日曜までの1週間ずつまとめています' : '1日の区切りは午前4時です'}>
            {filtered.length === 0 ? <p className="py-8 text-center text-neutral-400">{empty}</p> : <TimeChart buckets={buckets.list} unit={buckets.weekly ? '週' : '日'} />}
          </Panel>

          <div className="grid lg:grid-cols-2 gap-5">
            <Panel title="モードのくらべ" note={`シンプル ${modeRows[0].participants}人・ゲーム ${modeRows[1].participants}人。両方使った人は、それぞれに数えています`}>
              <div className="space-y-5">
                {(
                  [
                    ['1人あたりの勉強時間', (r) => (r.participants ? r.totalSeconds / r.participants : 0), shortTime],
                    ['1回あたりの勉強時間', (r) => (r.count ? r.totalSeconds / r.count : 0), shortTime],
                    ['1人あたりの記録の数', (r) => (r.participants ? r.count / r.participants : 0), (v) => `${round1(v)}件`]
                  ] as [string, (r: Stats) => number, (v: number) => string][]
                ).map(([name, value, text]) => (
                  <div key={name}>
                    <p className="mb-2 text-sm font-bold text-white">{name}</p>
                    <BarRows
                      rows={modeRows.map((r) => ({
                        key: r.mode,
                        name: MODE_NAMES[r.mode],
                        value: value(r),
                        text: r.count ? text(value(r)) : '記録なし',
                        color: MODE_COLORS[r.mode]
                      }))}
                    />
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="教科ごとの勉強時間">
              {subjectRows.length === 0 ? (
                <p className="py-8 text-center text-neutral-400">{empty}</p>
              ) : (
                <BarRows
                  rows={subjectRows.map(([name, sec]) => ({
                    key: name,
                    name,
                    value: sec,
                    text: `${shortTime(sec)}`,
                    color: '#8b8b8b'
                  }))}
                />
              )}
            </Panel>
          </div>
        </div>
      )}

      {/* ===== 参加者 ===== */}
      {view === 'people' && participantFilter === 'all' && (
        <Panel title={`参加者 ${people.length}人`} note="名前を押すと、その人だけのくわしい記録を見られます。見出しを押すと並べかえます" action={csvButton('参加者別', exportParticipantsCsv)}>
          <TableBox>
            <thead>
              <tr>
                {SORTS.map(([by, label]) => (
                  <th key={by} className={by === 'label' ? th : thNum} aria-sort={sort.by === by ? (sort.asc ? 'ascending' : 'descending') : 'none'}>
                    <button onClick={() => setSort({ by, asc: sort.by === by ? !sort.asc : by === 'label' })} className={`font-bold hover:text-white ${sort.by === by ? 'text-white' : ''}`}>
                      {label}
                      <span aria-hidden className="inline-block w-4 text-center">{sort.by === by ? (sort.asc ? '▲' : '▼') : ''}</span>
                    </button>
                  </th>
                ))}
                <th className={th}>モード</th>
              </tr>
            </thead>
            <tbody>
              {sortedPeople.length === 0 && <EmptyRow span={8} text={empty} />}
              {sortedPeople.map((p) => (
                <tr key={p.key} className="border-t border-neutral-800">
                  <td className={td}><PersonLink label={p.label} ok={p.hasParticipantId} onClick={() => openPerson(p.key)} /></td>
                  <td className={tdNum}><strong className="text-white">{shortTime(p.total)}</strong></td>
                  <td className={tdNum}>{p.days}日</td>
                  <td className={tdNum}>{p.count}件</td>
                  <td className={tdNum}>{p.count ? shortTime(p.average) : '-'}</td>
                  <td className={tdNum}>{p.last ? agoText(p.last) : 'まだなし'}</td>
                  <td className={tdNum}>{p.launches}回</td>
                  <td className={td}><span className="flex gap-3">{p.modes.map((m) => <ModeMark key={m} mode={m} />)}</span></td>
                </tr>
              ))}
            </tbody>
          </TableBox>
        </Panel>
      )}
      {view === 'people' && participantFilter !== 'all' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-4">
            <button onClick={() => setParticipantFilter('all')} className={plain}>全員の一覧に戻る</button>
            <h3 className="text-xl font-bold text-white">{participantOptions.find(([k]) => k === participantFilter)?.[1] ?? ''}</h3>
          </div>
          <Figures
            items={[
              ['勉強時間の合計', shortTime(total.totalSeconds)],
              ['勉強した日', `${person?.days ?? 0}日`],
              ['記録の数', `${total.count}件`],
              ['1回あたりの平均', total.count ? shortTime(total.totalSeconds / total.count) : '-'],
              ['最後の記録', person?.last ? agoText(person.last) : 'まだなし']
            ]}
          />
          {filtered.length > 0 && (
            <Panel title={buckets.weekly ? '週ごとの勉強時間' : '日ごとの勉強時間'}>
              <TimeChart buckets={buckets.list} unit={buckets.weekly ? '週' : '日'} />
            </Panel>
          )}
          {personBehavior && (
            <Panel title="アプリの使い方">
              <dl className="grid sm:grid-cols-2 gap-x-10 text-sm">
                {[
                  ['起動', `${personBehavior.launches}回（1日あたり ${round1(personBehavior.launchesPerDay)}回）`],
                  ['タイマー', `開始 ${personBehavior.timerStarts}・一時停止 ${personBehavior.timerPauses}・リセット ${personBehavior.timerResets}`],
                  ['BGM', personBehavior.bgmPlays ? `${personBehavior.bgmPlays}回・${shortTime(personBehavior.bgmSeconds)}${personBehavior.topBgm ? `（よく使う曲：${personBehavior.topBgm}）` : ''}` : '使っていない'],
                  ['クエスト', `達成 ${personBehavior.questCompletes}件`],
                  ['画面のタップ', `${personBehavior.taps}回（1分あたり ${round1(tapsPerMinute(personBehavior.taps, personBehavior.tapSeconds))}回）`],
                  ['画面を開いていた時間', shortTime(personBehavior.tapSeconds)]
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-2.5 border-b border-neutral-800">
                    <dt className="text-neutral-400 shrink-0">{k}</dt>
                    <dd className="text-right text-white">{v}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          )}
          <Panel title="この人の学習記録" action={csvButton('記録', exportLogsCsv)}>
            {logTable(filtered, logLimit, false)}
            <More total={filtered.length} shown={logLimit} onMore={() => setLogLimit(logLimit + PAGE)} />
          </Panel>
        </div>
      )}

      {/* ===== 学習の記録 ===== */}
      {view === 'logs' && (
        <Panel title={`学習の記録 ${shownLogs.length}件`} note="新しい順。CSV には、上で選んだ範囲のすべての記録が入ります" action={csvButton('記録', exportLogsCsv)}>
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-2 text-sm" role="radiogroup" aria-label="出す記録">
            {(
              [
                ['all', `すべて（${filtered.length}）`],
                ['long', `3時間以上（${longLogs.length}）`],
                ['trimmed', `止め忘れを直した（${trimmedLogs.length}）`]
              ] as [LogKind, string][]
            ).map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 py-1 cursor-pointer">
                <input type="radio" name="log-kind" checked={logKind === k} onChange={() => setLogKind(k)} className="w-4 h-4 accent-sky-500" /> {label}
              </label>
            ))}
          </div>
          {logTable(shownLogs, logLimit, true)}
          <More total={shownLogs.length} shown={logLimit} onMore={() => setLogLimit(logLimit + PAGE)} />
        </Panel>
      )}

      {/* ===== 行動 ===== */}
      {view === 'behavior' && (
        <div className="space-y-5">
          <Figures
            items={[
              ['起動', `1日 ${round1(avgLaunchesPerDay)}回`, `合計 ${behaviorTotal.launches}回`],
              ['BGM', shortTime(behaviorTotal.bgmSeconds), `${behaviorTotal.bgmPlays}回再生`],
              ['画面のタップ', `1分 ${round1(tapsPerMinute(behaviorTotal.taps, behaviorTotal.tapSeconds))}回`, `合計 ${behaviorTotal.taps}回`],
              ['クエスト達成', `${behaviorTotal.questCompletes}件`]
            ]}
          />
          <Panel title="BGM の利用" note="再生時間の長い順。管理者が差し替えた曲は［ ］に版を付けて分けています" action={csvButton('BGM集計', exportBgmCsv)}>
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>曲</th>
                  <th className={th}>モード</th>
                  <th className={thNum}>再生時間</th>
                  <th className={thNum}>割合</th>
                  <th className={thNum}>再生</th>
                  <th className={thNum}>選んだ回数</th>
                  <th className={thNum}>使った人</th>
                </tr>
              </thead>
              <tbody>
                {bgmRows.length === 0 && <EmptyRow span={7} text={empty} />}
                {bgmRows.map((r) => (
                  <tr key={r.key} className="border-t border-neutral-800">
                    <td className={`${td} text-white font-bold`}>{r.name}</td>
                    <td className={td}><ModeMark mode={r.mode} /></td>
                    <td className={tdNum}>{shortTime(r.seconds)}</td>
                    <td className={tdNum}>{bgmTotalSeconds > 0 ? Math.round((r.seconds / bgmTotalSeconds) * 100) : 0}%</td>
                    <td className={tdNum}>{r.plays}回</td>
                    <td className={tdNum}>{r.selects}回</td>
                    <td className={tdNum}>{r.participants}人</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          </Panel>
          <Panel title="参加者ごとの行動" note="起動/日は、最初に起動した日から最後に起動した日までの平均です" action={csvButton('行動集計', exportBehaviorCsv)}>
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>参加者</th>
                  <th className={thNum}>起動</th>
                  <th className={thNum}>起動/日</th>
                  <th className={thNum}>BGM</th>
                  <th className={th}>よく使った BGM</th>
                  <th className={thNum}>タップ/分</th>
                  <th className={thNum}>クエスト達成</th>
                  <th className={thNum}>タイマー開始</th>
                  <th className={thNum}>一時停止</th>
                  <th className={thNum}>リセット</th>
                </tr>
              </thead>
              <tbody>
                {behaviorRows.length === 0 && <EmptyRow span={10} text={empty} />}
                {behaviorRows.map((r) => (
                  <tr key={r.key} className="border-t border-neutral-800">
                    <td className={td}><PersonLink label={r.label} ok={r.hasParticipantId} onClick={() => openPerson(r.key)} /></td>
                    <td className={tdNum}>{r.launches}回</td>
                    <td className={tdNum}>{round1(r.launchesPerDay)}</td>
                    <td className={tdNum}>{r.bgmPlays ? shortTime(r.bgmSeconds) : '-'}</td>
                    <td className={td}>{r.topBgm || '-'}</td>
                    <td className={tdNum}>{round1(tapsPerMinute(r.taps, r.tapSeconds))}</td>
                    <td className={tdNum}>{r.questCompletes}</td>
                    <td className={tdNum}>{r.timerStarts}</td>
                    <td className={tdNum}>{r.timerPauses}</td>
                    <td className={tdNum}>{r.timerResets}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          </Panel>
          <Panel title={`行動の記録 ${shownEvents.length}件`} note="新しい順。CSV には、上で選んだ範囲のすべての種類が入ります" action={csvButton('行動記録', exportEventsCsv)}>
            <label className="mb-4 flex flex-wrap items-center gap-3 text-sm text-neutral-300">
              種類
              <select value={eventType} onChange={(e) => setEventType(e.target.value)} className={field}>
                <option value="">すべて</option>
                {eventTypes.map((t) => <option key={t} value={t}>{eventLabel(t)}</option>)}
              </select>
            </label>
            <TableBox>
              <thead>
                <tr>
                  <th className={th}>日時</th>
                  <th className={th}>参加者</th>
                  <th className={th}>したこと</th>
                  <th className={th}>内容</th>
                  <th className={th}>場所</th>
                </tr>
              </thead>
              <tbody>
                {shownEvents.length === 0 && <EmptyRow span={5} text={empty} />}
                {shownEvents.slice(0, eventLimit).map((e) => (
                  <tr key={e.id} className="border-t border-neutral-800">
                    <td className={td}>{e.at ? shortDateTime(e.at) : '直近'}</td>
                    <td className={td}><PersonLink label={e.participantLabel} ok={e.hasParticipantId} onClick={() => openPerson(e.participantKey)} /></td>
                    <td className={`${td} text-white font-bold`}>{eventLabel(e.type)}</td>
                    <td className="px-3 py-2.5 min-w-40 max-w-md break-words">{eventDetail(e)}</td>
                    <td className={td}>{[e.mode === 'start' ? 'スタート画面' : modeLabel(e.mode), SCREEN_NAMES[e.screen] ?? e.screen].filter(Boolean).join('・')}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
            <More total={shownEvents.length} shown={eventLimit} onMore={() => setEventLimit(eventLimit + PAGE)} />
          </Panel>
        </div>
      )}

      {/* ===== データの管理 ===== */}
      {view === 'manage' && (
        <div className="space-y-5">
          <Panel title="記録するデータ" note="予備実験と本実験のように、記録を分けて保存できます">
            <p className="text-sm">
              いま記録中：<strong className="text-lg text-white">{currentDataset === null ? '確認中…' : labelOf(currentDataset)}</strong>
            </p>
            <ul className="mt-4 text-sm">
              {datasetOptions.map((n) => (
                <li key={n} className="py-3 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-3">
                  {nameDraft !== null && selectedDataset === n ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveName();
                      }}
                      className="flex flex-wrap items-center gap-2 w-full"
                    >
                      <input
                        autoFocus
                        aria-label={`データ${n}の名前`}
                        value={nameDraft}
                        maxLength={DATASET_NAME_MAX}
                        onChange={(e) => setNameDraft(e.target.value)}
                        placeholder={`例: 予備実験（空にすると「データ${n}」）`}
                        className={`${field} flex-1 min-w-48`}
                      />
                      <button type="submit" disabled={isSavingName} className="h-10 px-4 text-sm font-bold rounded-lg bg-sky-700 hover:bg-sky-600 text-white disabled:opacity-50">
                        {isSavingName ? '保存中...' : '保存'}
                      </button>
                      <button type="button" onClick={() => setNameDraft(null)} className={plain}>やめる</button>
                    </form>
                  ) : (
                    <>
                      <span>
                        <strong className="text-white">{labelOf(n)}</strong>
                        <span className="ml-3 text-neutral-400">
                          学習記録 {logs.filter((l) => l.dataset === n && !isAdminRecord(l)).length}件{n === currentDataset && '・記録中'}
                        </span>
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <button
                          onClick={() => {
                            setDatasetFilter(String(n));
                            setNameDraft(datasetNames[String(n)] ?? '');
                          }}
                          className={plain}
                        >
                          名前を変える
                        </button>
                        {currentDataset !== null && n !== currentDataset && (
                          <button onClick={() => void handleSwitchTo(n)} disabled={isSwitching} className={plain}>
                            このデータの記録に戻す
                          </button>
                        )}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-2 pt-4 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-neutral-300 leading-relaxed max-w-xl">
                新しいデータを始めると、参加者のレベル・EXP・学習履歴は、次に開いたときに初期化されます。前のデータは消えず、あとで戻せます。
              </p>
              <button
                onClick={handleStartNext}
                disabled={isStartingNext || currentDataset === null}
                className="h-10 px-4 text-sm font-bold rounded-lg bg-sky-700 hover:bg-sky-600 text-white disabled:opacity-50"
              >
                {isStartingNext ? '切り替え中...' : `データ${(datasetOptions[datasetOptions.length - 1] ?? 1) + 1} を始める`}
              </button>
            </div>
          </Panel>

          <Panel title="ファイルに保存" note={`いま上で選んでいる範囲（${datasetText}）の内容を保存します`}>
            <div className="flex flex-wrap gap-3">
              <button onClick={exportXlsx} className="h-10 px-4 text-sm font-bold rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white flex items-center gap-2">
                <FileSpreadsheet size={16} /> 全部まとめて Excel
              </button>
              {csvButton('参加者別', exportParticipantsCsv)}
              {csvButton('学習記録', exportLogsCsv)}
              {csvButton('行動集計', exportBehaviorCsv)}
              {csvButton('BGM集計', exportBgmCsv)}
              {csvButton('行動記録', exportEventsCsv)}
            </div>
          </Panel>

          <Panel title="管理者の記録">
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={excludeAdmins} onChange={(e) => setExcludeAdmins(e.target.checked)} className="mt-1 w-4 h-4 accent-sky-500" />
              <span className="leading-relaxed">
                <strong className="text-white">管理者アカウントの記録を、集計とファイルから除く</strong>
                <span className="block text-neutral-400">
                  管理者 {adminUids.size}人：学習記録 {adminCounts.logs}件・行動 {adminCounts.events}件。ログインせずに試した記録は見分けられないので、除けません。
                </span>
              </span>
            </label>
          </Panel>
        </div>
      )}
    </div>
  );
};

export default ResearchDataPanel;
