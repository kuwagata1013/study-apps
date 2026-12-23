// はじめての人への案内（両モード共通）
// - useGuide：実際の画面を1か所ずつ明るくして説明する。記録がまだない人には自動で出す
// - HelpButton：いつでも読み返せる「使い方」。困ったときの答えもここ
// - StartGuide：ログイン前（スタート画面）の説明
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CircleHelp } from 'lucide-react';
import { getDialogState, subscribeDialogs } from '../lib/dialog';
import { trackEvent } from '../lib/researchEvents';
import type { StudyMode } from '../lib/researchLog';
import { CHECK_SECONDS } from '../lib/useTimerGuard';
import DialogFrame, { DIALOG_STYLES } from './DialogFrame';

type Theme = 'game' | 'light';

// ===== 画面の案内 =====
interface Step {
  target?: string; // 明るくする場所（data-guide の名前）。なければ真ん中に出す
  title: string;
  text: string;
  sample?: string; // まだ画面に出ていないボタンの見本
}

const stepsOf = (mode: StudyMode): Step[] => {
  const game = mode === 'gamified';
  const save = game ? '記録してEXP獲得' : '学習時間を保存する';
  return [
    {
      title: 'ようこそ！',
      text: 'このアプリは、勉強した時間をはかって記録するアプリです。使い方を順番に案内します（1分くらい）。'
    },
    { target: 'subject', title: '1. 教科を選ぶ', text: 'これから勉強する教科を押します。選ぶまでは始められません。' },
    {
      target: 'mode',
      title: '2. はかり方を選ぶ',
      text: '「加算」は、何分勉強したかをはかります。「減算」は、25分などの時間を決めて、0になったら音で知らせます。迷ったら「加算」のままで大丈夫です。'
    },
    { target: 'start', title: '3. 始める', text: 'このボタンを押すと時間が進みます。あとは勉強するだけ。アプリを閉じても、時間は進み続けます。' },
    {
      target: 'start',
      title: '4. 終わったら、止めて記録する',
      text: '同じボタンで「一時停止」すると、下のボタンが出ます。これを押すまでは記録されません。1分以上から記録できます。',
      sample: save
    },
    {
      title: '止め忘れても大丈夫',
      text: `「加算」で${CHECK_SECONDS / 60}分のあいだ何も操作しないと、「まだ勉強していますか？」と確かめます。返事がなければ自動で止まり、あとから時間を直せます。`
    },
    ...(game
      ? [
          {
            target: 'level',
            title: '記録するとレベルが上がる',
            text: '勉強1分ごとに EXP がもらえます。たまるとレベルが上がり、新しい称号や景色が手に入ります。'
          }
        ]
      : []),
    {
      target: 'tabs',
      title: 'ほかの画面',
      text: game
        ? 'クエストの報酬を受け取ったり、戦績でこれまでの記録を見たりできます。使い方は「プロフィール」からいつでも読めます。'
        : 'カレンダーや統計で、これまでの記録を見られます。勉強中に流す BGM もあります。使い方は「設定」からいつでも読めます。'
    }
  ];
};

// 画面に見えている目印を探す（PC用とスマホ用で2つあるものもある）
const findTarget = (name?: string) =>
  name ? [...document.querySelectorAll<HTMLElement>(`[data-guide="${name}"]`)].find((el) => el.offsetWidth > 0 && el.offsetHeight > 0) : undefined;

const Tour: React.FC<{ mode: StudyMode; theme: Theme; onClose: (count: number, finished: boolean) => void }> = ({ mode, theme, onClose }) => {
  const steps = stepsOf(mode);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [bubbleHeight, setBubbleHeight] = useState(240);
  const bubble = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const s = DIALOG_STYLES[theme];
  const step = steps[index];
  const last = index === steps.length - 1;

  useLayoutEffect(() => {
    findTarget(step.target)?.scrollIntoView({ block: 'center' });
    const measure = () => {
      setRect(findTarget(step.target)?.getBoundingClientRect() ?? null);
      if (bubble.current) setBubbleHeight(bubble.current.offsetHeight);
    };
    measure();
    next.current?.focus({ preventScroll: true });
    // 画面の切りかえや文字の読みこみで位置が動くことがあるので、少しのあいだ測り直す
    const t = setInterval(measure, 200);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      clearInterval(t);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [step.target, index]);

  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const width = Math.min(380, vw - 24);
  const pad = 8;
  const gap = 14;
  let top = (vh - bubbleHeight) / 2;
  let left = (vw - width) / 2;
  if (rect) {
    const below = rect.bottom + pad + gap;
    const above = rect.top - pad - gap - bubbleHeight;
    // 入るほうに出す。どちらにも入らなければ、広いほうの端に寄せる
    top = below + bubbleHeight <= vh - 8 ? below : above >= 8 ? above : vh - rect.bottom > rect.top ? vh - bubbleHeight - 8 : 8;
    left = Math.min(vw - width - 12, Math.max(12, rect.left + rect.width / 2 - width / 2));
  }

  return (
    <div
      className="fixed inset-0 z-[90]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(index + 1, false);
        // 後ろの画面のボタンに移らないように、案内の中だけを回る
        if (e.key === 'Tab') {
          const items = [...(bubble.current?.querySelectorAll('button') ?? [])];
          const at = items.indexOf(document.activeElement as HTMLButtonElement);
          e.preventDefault();
          items[(at + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
        }
      }}
    >
      {rect ? (
        <div
          className="absolute rounded-xl outline-[3px] outline outline-[#ffc94d] motion-safe:transition-all duration-200"
          style={{
            left: rect.left - pad,
            top: rect.top - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: '0 0 0 200vmax rgba(0,0,0,0.62)'
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/60" />
      )}
      <div ref={bubble} className={`absolute p-5 text-left shadow-2xl ${s.panel}`} style={{ top, left, width }}>
        <h2 id="guide-title" className="text-lg font-black">
          {step.title}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed [word-break:auto-phrase]" aria-live="polite">
          {step.text}
        </p>
        {step.sample && (
          <p
            className={`mt-3 py-3 text-center text-sm font-bold rounded-xl ${theme === 'game' ? 'bg-[#fdd69f] text-[#312117]' : 'bg-green-600 text-white'}`}
          >
            {step.sample}
          </p>
        )}
        <div className="mt-5 flex items-center gap-2">
          {index > 0 && (
            <button onClick={() => setIndex(index - 1)} className={`px-4 py-3 text-sm font-bold ${s.cancel}`}>
              戻る
            </button>
          )}
          <button ref={next} onClick={() => (last ? onClose(steps.length, true) : setIndex(index + 1))} className={`flex-1 py-3 text-sm font-black ${s.ok}`}>
            {last ? 'はじめる' : index === 0 ? '案内を見る' : '次へ'}
          </button>
        </div>
        <div className={`mt-3 flex justify-between text-xs ${s.sub}`}>
          <span>
            {steps.length}個のうち {index + 1}個目
          </span>
          {!last && (
            <button onClick={() => onClose(index + 1, false)} className="underline underline-offset-4 py-1">
              案内を閉じる
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const useGuide = ({ mode, theme, uid, isNew, onTab }: { mode: StudyMode; theme: Theme; uid: string | null; isNew: boolean; onTab: () => void }) => {
  const key = `guide_seen_${mode}_${uid ?? 'guest'}`;
  const [open, setOpen] = useState(false);
  // 自動で出すのは最初の1回だけ。ログインボーナスなどのポップアップが閉じてから出す
  const [waiting, setWaiting] = useState(() => isNew && !localStorage.getItem(key));
  const dialogs = useSyncExternalStore(subscribeDialogs, getDialogState);
  const busy = dialogs.queue.length > 0;
  useEffect(() => {
    if (!waiting || busy) return;
    const t = setTimeout(() => {
      setWaiting(false);
      setOpen(true);
    }, 500);
    return () => clearTimeout(t);
  }, [waiting, busy]);

  const start = useCallback(() => {
    onTab();
    setWaiting(false);
    setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const tour = open ? (
    <Tour
      mode={mode}
      theme={theme}
      onClose={(count, finished) => {
        setOpen(false);
        try {
          localStorage.setItem(key, '1');
        } catch {
          // 無視
        }
        trackEvent('guide', { label: mode, variant: finished ? 'finished' : 'skipped', count });
      }}
    />
  ) : null;
  return { tour, start };
};

// ===== 使い方・困ったとき =====
interface Answer {
  q: string;
  a: string;
}
const answersOf = (mode: StudyMode): Answer[] => {
  const game = mode === 'gamified';
  const settings = game ? 'プロフィール' : '設定';
  const save = game ? '「記録してEXP獲得」' : '「学習時間を保存する」';
  return [
    { q: '記録のしかた', a: `教科を選ぶ → 開始 → 終わったら「一時停止」→ ${save}を押す。最後のボタンを押すまでは記録されません。` },
    {
      q: 'タイマーを止め忘れた',
      a: `「一時停止」を押すと「止め忘れていた？ 時間を短くする」が出ます。そこで、ほんとうに勉強した時間に直してから記録してください。「加算」では、${CHECK_SECONDS / 60}分のあいだ操作がないと確かめて、返事がなければ自動で止まります。`
    },
    { q: 'アプリを閉じてしまった', a: '計測中の時間は消えません。もう一度開くと、続きから始まります。止めたまま記録していない時間も残っています。' },
    { q: '記録できない', a: '記録できるのは1分以上からです。1分になるまで続けてください。' },
    { q: '教科をまちがえて始めた', a: '計測中や一時停止中でも、正しい教科を押せば変えられます。記録したあとは変えられません。' },
    { q: '夜中に勉強した分はいつの記録？', a: '午前4時までは、前の日の勉強として数えます。' },
    { q: '別のスマホやパソコンでも使いたい', a: '同じ参加者IDとパスワードでログインすると、同じ記録が出ます。計測中のタイマーは、始めた端末にだけあります。' },
    { q: '終わりの音が鳴らない', a: 'タイマーの下の「音と通知の設定」で、音がオンになっているかと、大きさを確かめてください。スマホの画面を消すと鳴らないことがあります。' },
    ...(game
      ? [
          { q: 'EXP とレベル', a: '勉強1分ごとに20 EXP。続けた日数が長いほど多くもらえます。止めずに25分続けると、集中ボーナスの宝箱が開きます。' },
          { q: 'クエストの報酬', a: 'クエストは毎日変わります。達成したら、クエストの画面で「受け取る」を押してください。押すまで EXP は入りません。' },
          { q: 'ライフクリスタル', a: '勉強しなかった日があっても、1日につき1個使って連続の日数を守ります。7日続けるごとに1個もらえます。' },
          { q: '週のボスとカードバトル', a: '勉強を記録すると、その時間だけボスの体力がへります。カードバトルは休憩用の遊びです。25分勉強するごとに1回、「冒険」の画面から遊べます。1回は長くても5分で、倒した数に応じて少しだけ EXP がもらえます。' }
        ]
      : []),
    { q: 'それでも困ったとき', a: `「${settings}」の画面のお問い合わせから、管理者に送ってください。` }
  ];
};

const Answers: React.FC<{ theme: Theme; items: Answer[] }> = ({ theme, items }) => {
  const line = theme === 'game' ? 'border-[#fdd69f]/25' : 'border-gray-200';
  return (
    <div className={`mt-4 text-left border-t ${line}`}>
      {items.map((x) => (
        <details key={x.q} name="help" className={`border-b ${line}`}>
          <summary className="py-3.5 text-sm font-bold cursor-pointer">{x.q}</summary>
          <p className="pb-4 text-sm leading-relaxed">{x.a}</p>
        </details>
      ))}
    </div>
  );
};

export const HelpButton: React.FC<{ theme: Theme; mode: StudyMode; onTour: () => void; className?: string }> = ({ theme, mode, onTour, className }) => {
  const [open, setOpen] = useState(false);
  const s = DIALOG_STYLES[theme];
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={
          className ??
          `flex items-center gap-1 px-2 py-1.5 text-xs font-bold ${theme === 'game' ? 'text-[#fdd69f]/80 hover:text-[#fdd69f]' : 'text-gray-500 hover:text-gray-800'}`
        }
      >
        <CircleHelp size={className ? 16 : 13} /> {className ? '使い方・困ったとき' : '使い方'}
      </button>
      {open && (
        <DialogFrame theme={theme} labelledBy="help-title" wide onCancel={() => setOpen(false)}>
          <h2 id="help-title" className="text-lg font-black">
            使い方・困ったとき
          </h2>
          <button
            data-autofocus
            onClick={() => {
              setOpen(false);
              onTour();
            }}
            className={`mt-4 w-full py-3.5 text-sm font-black ${s.ok}`}
          >
            画面で順番に案内してもらう
          </button>
          <Answers theme={theme} items={answersOf(mode)} />
          <button onClick={() => setOpen(false)} className={`mt-5 w-full py-3 text-sm font-bold ${s.cancel}`}>
            閉じる
          </button>
        </DialogFrame>
      )}
    </>
  );
};

// ===== スタート画面 =====
export const StartGuide: React.FC = () => {
  const [open, setOpen] = useState(false);
  const s = DIALOG_STYLES.light;
  const steps: [string, string][] = [
    ['ログインする', '配られた参加者IDとパスワードを入れます。'],
    ['名前を決める', '本名ではなく、ニックネームにしてください。あとから変えられます。'],
    ['モードを選ぶ', 'どちらを使うか言われている人は、そのモードを選んでください。'],
    ['勉強する時間をはかる', '教科を選んで「開始」。終わったら「一時停止」して記録します。くわしい使い方は、モードを開くと画面で案内します。']
  ];
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="mx-auto flex items-center gap-2 px-5 py-3 rounded-full bg-white border-2 border-gray-900 text-sm font-bold text-gray-900 hover:bg-gray-50"
      >
        <CircleHelp size={18} /> はじめての方へ
      </button>
      {open && (
        <DialogFrame theme="light" labelledBy="start-guide-title" wide onCancel={() => setOpen(false)}>
          <h2 id="start-guide-title" className="text-lg font-black">
            はじめての方へ
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-left">勉強した時間をはかって、毎日の記録を残すアプリです。</p>
          <ol className="mt-4 space-y-4 text-left">
            {steps.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span className="shrink-0 w-7 h-7 rounded-full bg-gray-900 text-white text-sm font-black flex items-center justify-center">{i + 1}</span>
                <div>
                  <p className="text-sm font-black leading-7">{title}</p>
                  <p className="text-sm leading-relaxed text-gray-700">{text}</p>
                </div>
              </li>
            ))}
          </ol>
          <Answers
            theme="light"
            items={[
              {
                q: '2つのモードのちがい',
                a: '時間のはかり方と記録できる内容は同じです。シンプルモードは、記録と統計だけの落ち着いた画面。ゲーミフィケーションモードは、記録するとレベルが上がったり、クエストを達成したりする画面です。記録はモードごとに分かれます。'
              },
              { q: 'ログインできない', a: 'パスワードの大文字・小文字や、よぶんな空白がないかを確かめてください。わからなくなったときは、管理者に聞いてください。' },
              { q: 'タイマーの音や通知を変えたい', a: 'タイマーの下にある「音と通知の設定」で変えられます。' }
            ]}
          />
          <button data-autofocus onClick={() => setOpen(false)} className={`mt-5 w-full py-3.5 text-sm font-black ${s.ok}`}>
            わかりました
          </button>
        </DialogFrame>
      )}
    </>
  );
};
