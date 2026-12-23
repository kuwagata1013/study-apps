import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Flame, 
  Zap, 
  Clock, 
  CheckSquare, 
  BarChart2, 
  Music, 
  User, 
  Users,
  Play, 
  Pause, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  Sparkles,
  Gift,
  Check,
  Timer,
  Gem,
  RefreshCw,
  LogOut
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../../firebase';
import confetti from 'canvas-confetti';
import ForestBackground from './ForestBackground';
import CampScene from './CampScene';
import WeatherOverlay from './WeatherOverlay';
import { sceneColors, setSceneOverride, useScene, useSceneOverride } from './sceneTime';
import SceneryPicker from './SceneryPicker';
import { loadSceneryId, newlyUnlocked, saveSceneryId, sceneIn, sceneryFor, type SceneryId } from './scenery';
import { AccountIdCopy, FriendsPanel, PlayerNameEditor } from './FriendsPanel';
import { countIncomingRequests, savePlayerStats } from '../../lib/players';
import './GameStage.css';
import GameStats from './GameStats';
import AchievementsPanel from './AchievementsPanel';
import BossPanel from './BossPanel';
import BattleScene, { type BattleInfo } from './BattleScene';
import { CardBattle } from './cards/CardBattle';
import { expFor, LIMIT_MS, loadPlays, loadRun, savePlays, studyMinutesLeft } from './cards/playLimit';
import type { Run } from './cards/engine';
import { GAME } from './cards/gameData';
import { preloadBattleSprites } from './battleSprites';
import { achievementStats, ACHIEVEMENTS, loadSeenAchievements, saveSeenAchievements, unlockedIds } from './achievements';
import { BOSS_REWARD_EXP, bossNotified, bossWeeks, loadBossWins, saveBossWins, setBossNotified, type BossWeek } from './weeklyBoss';
import {
  CHEST_CRYSTAL_CHANCE,
  CRYSTAL_STREAK_STEP,
  EXP_PER_MINUTE,
  FOCUS_BONUS_EXP,
  FOCUS_BONUS_SECONDS,
  dayKey,
  logDay,
  studyNow,
  thisWeekDays,
  missedDays,
  streakBonusRate,
  streakUntilYesterday,
  studyStreak,
  LEGEND_LEVEL,
  applyExp,
  expToNext,
  levelTitle
} from './gameStatsUtils';
import { trackEvent } from '../../lib/researchEvents';
import { useScreenTracking } from '../../lib/useResearchTracking';
import { useBgm } from '../../lib/useBgm';
import walkSheetUrl from '../../assets/character/walk_sheet.png';
import sitUrl from '../../assets/character/sit.png';
import { BGM_TRACKS, bgmDesc, bgmName, type BgmTrack } from './bgmTracks';
import { playSe, useSoundOverrides } from '../../lib/sounds';
import SeSettings from '../../components/SeSettings';
import Equalizer from '../../components/Equalizer';
import TimerFinishDialog from '../../components/TimerFinishDialog';
import ContactForm from '../../components/ContactForm';
import AlarmSettings from '../../components/AlarmSettings';
import { startTicker } from '../../lib/ticker';
import { fireAlarm, prepareAlarm, useKeepAwake } from '../../lib/timerAlarm';
import { restoreTimer, saveTimer } from '../../lib/timerStore';
import { useTimerGuard } from '../../lib/useTimerGuard';
import { useTimerTitle } from '../../lib/useTimerTitle';
import { minutesText, RunningBar, TimerGuardDialogs, TrimTimeDialog } from '../../components/TimerGuardDialogs';
import { HelpButton, useGuide } from '../../components/Guide';

// 歩行アニメーション：1枚の画像（src/assets/character/walk_sheet.png、624 × 864 px、4列 × 3段）に
// 並んだ12コマで1周（左右1歩ずつ）。表示するコマの部分だけを映す
const WALK_SHEET = { src: walkSheetUrl, width: 624, height: 864 };
// 1コマを切り出す枠の大きさ（px）。頭の中心と足の裏をそろえて、コマごとの位置のずれをなくしている
const WALK_BOX = { width: 154, height: 283 };
// 各コマの枠の左上の位置（シート上の px）
const WALK_FRAMES: [number, number][] = [
  [2, 3], [157, 3], [312, 2], [467, 2],
  [0, 288], [158, 288], [313, 288], [468, 288],
  [0, 576], [155, 576], [311, 579], [469, 579]
];
const WALK_FRAME_COUNT = WALK_FRAMES.length;
const WALK_FRAME_MS = 140; // 1コマの表示時間（ミリ秒）

import { saveResearchLog } from '../../lib/researchLog';
import {
  allClearExp,
  isQuestDone,
  loadAllClearDays,
  loadQuestClears,
  questProgress,
  questTarget,
  questsFor,
  saveAllClearDays,
  saveQuestClears,
  type QuestClear,
  type QuestLog
} from './dailyQuests';
import { getParticipantId } from '../../lib/participant';
import { setDialogsPaused, showAlert, showConfirm } from '../../lib/dialog';

interface GamifiedAppProps {
  user?: any;
  playerName?: string; // ログイン後に決めたプレイヤー名
  onRenamePlayer?: (name: string) => Promise<string | null>;
  onResetMode?: () => void;
}

// クエストの1行：左に報酬、真ん中にクエスト名、右上に進み具合のバー、右下にボタン
const QuestRow: React.FC<{
  title: string;
  exp: number;
  progress: number;
  target: number;
  progressText: string;
  done: boolean;
  claimed: boolean;
  bonus?: boolean;
  onClaim: (el: HTMLElement) => void;
}> = ({ title, exp, progress, target, progressText, done, claimed, bonus, onClaim }) => {
  const ready = done && !claimed;
  return (
    <div
      className={`flex items-stretch gap-3 px-3.5 py-2.5 rounded-lg border transition ${
        claimed
          ? 'bg-black/25 border-white/10 opacity-70'
          : ready
            ? 'bg-gradient-to-r from-[#5a4029] to-[#3a281b] border-[#fdd69f]/70'
            : bonus
              ? 'bg-black/20 border-dashed border-[#fdd69f]/30'
              : 'bg-gradient-to-r from-[#4a3424]/80 to-[#312117]/80 border-[#fdd69f]/25'
      }`}
    >
      {/* クエスト名 */}
      <div className="flex-1 min-w-0 self-center">
        <p className={`text-[13px] font-black leading-snug ${claimed ? 'text-white/60' : 'text-white'}`}>{title}</p>
        <p className="text-[10px] font-bold text-[#fdd69f]/70 mt-0.5">報酬 {exp} EXP</p>
      </div>

      {/* 右上：バー／右下：ボタン */}
      <div className="w-[88px] sm:w-[104px] shrink-0 flex flex-col justify-between gap-2">
        <div className="relative h-4 rounded-sm bg-black/50 border border-[#fdd69f]/25 overflow-hidden">
          <div
            className={`h-full transition-all ${claimed ? 'bg-white/25' : done ? 'bg-emerald-500' : 'bg-[#c98a3e]'}`}
            style={{ width: `${target > 0 ? (progress / target) * 100 : 0}%` }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[10px] font-black text-white [text-shadow:0_1px_0_rgba(0,0,0,0.8)]">
            {progressText}
          </span>
        </div>
        {claimed ? (
          <span className="h-9 rounded-md bg-black/30 border border-white/10 text-white/50 text-[11px] font-black flex items-center justify-center gap-1">
            <Check size={12} strokeWidth={3} /> 受取済み
          </span>
        ) : ready ? (
          <button
            onClick={(e) => onClaim(e.currentTarget)}
            className="quest-claim-btn h-9 rounded-md bg-[#fdd69f] hover:bg-[#ffe3b8] border border-[#fff3dc] text-[#312117] text-xs font-black flex items-center justify-center gap-1 active:scale-95 transition"
          >
            <Gift size={13} /> 受け取る
          </button>
        ) : (
          <span className="h-9 rounded-md bg-black/30 border border-[#fdd69f]/15 text-[#fdd69f]/45 text-[11px] font-black flex items-center justify-center">
            未達成
          </span>
        )}
      </div>
    </div>
  );
};

// 学習記録（クエストの判定に使う項目も持つ）
type StudyLog = QuestLog;

// 以前の版の、自分で作るクエスト（クリアしたものだけカレンダーの記録に引き継ぐ）
interface OldTask {
  id: string;
  title: string;
  completed: boolean;
  completedDateKey?: string;
}

export const GamifiedApp: React.FC<GamifiedAppProps> = ({
  user,
  playerName = '',
  onRenamePlayer,
  onResetMode
}) => {
  // 1. タブ管理
  const [activeTab, setActiveTab] = useState<'timer' | 'todo' | 'stats' | 'bgm' | 'friends' | 'profile'>('timer');
  // 届いているフレンド申請の数（フレンドタブに印を付ける）
  const [friendRequestCount, setFriendRequestCount] = useState(0);

  // 2. ゲーミフィケーション・ステート
  const [level, setLevel] = useState(1);
  const [exp, setExp] = useState(0);
  // ライフクリスタル：連続7日ごとに1個。学習しなかった日を1日1個で埋めて連続記録を守る
  const [lifeTokens, setLifeTokens] = useState(1);
  // ライフクリスタルで守った日（'YYYY-MM-DD'）
  const [protectedDays, setProtectedDays] = useState<string[]>([]);
  const [lastStudyTime, setLastStudyTime] = useState<number>(Date.now());
  // 次のレベルに必要な EXP
  const maxExp = expToNext(level);
  // 最新のレベルと EXP（読み込み直後にも正しく足せるよう state とは別に持つ）
  const progressRef = useRef({ level: 1, exp: 0 });

  // 3. タイマー関連ステート（読み直す前に計測していたら、その続きから）
  const [restored] = useState(() => restoreTimer('gamified', user?.uid ?? null));
  const [seconds, setSeconds] = useState(restored?.seconds ?? 0);
  const [isActive, setIsActive] = useState(restored?.active ?? false);
  const [subject, setSubject] = useState(restored?.subject ?? ''); // 教科は毎回自分で選ぶ（選ぶまで開始できない）
  const [memo, setMemo] = useState('');
  // 加算（経過時間）と減算（目標時間のカウントダウン）。seconds はどちらでも経過した秒数
  const [timerMode, setTimerMode] = useState<'countup' | 'countdown'>(restored?.mode ?? 'countup');
  const [targetMinutes, setTargetMinutes] = useState(restored?.target ?? 25);
  const baseScene = useScene(); // 背景の時間帯と天気
  const sceneOverride = useSceneOverride(); // オフライン版で確認用に選んだ背景
  useSoundOverrides(); // 管理者が差し替えた BGM の名前を出すため
  const [sceneryId, setSceneryId] = useState<string>(loadSceneryId); // 選んでいる景色
  const [timerFinished, setTimerFinished] = useState(restored?.finished ?? false); // 減算が終わったときのポップアップ
  // 集中ボーナス用：今回止めずに続けている秒数と、この計測での最長
  const [runSeconds, setRunSeconds] = useState(restored?.runSeconds ?? 0);
  const [bestRun, setBestRun] = useState(restored?.bestRun ?? 0);
  const [trimmed, setTrimmed] = useState(restored?.trimmed ?? 0); // 止め忘れとして引いた秒数
  const [trimOpen, setTrimOpen] = useState(false);

  // 4. アニメーション用フレームステート（1〜8）
  const [currentFrame, setCurrentFrame] = useState(1);

  // 4. データステート
  const [logs, setLogs] = useState<StudyLog[]>([]);
  // デイリークエストの受け取りの記録と、クリアボーナスを受け取った日
  const [questClears, setQuestClears] = useState<QuestClear[]>([]);
  const [allClearDays, setAllClearDays] = useState<string[]>([]);
  // 週のボス：倒して報酬を受け取った週
  const [bossWins, setBossWins] = useState<string[]>(() => loadBossWins());
  // 端末の記録を読み込み終えたか（実績・ボスの知らせを、読み込み前の空の記録で判定しないため）
  const [dataReady, setDataReady] = useState(false);
  // 記録したときのボスとの戦闘の演出
  const [battle, setBattle] = useState<BattleInfo | null>(null);
  const [breakOpen, setBreakOpen] = useState(false); // カードバトル（休憩に遊ぶ）

  // 5. BGM関連ステート
  const {
    isPlaying: isPlayingBgm,
    track: bgmType,
    toggle: toggleBgm,
    playTrack: playBgmTrack,
    volume: bgmVolume,
    setVolume: setBgmVolume,
    visibleTracks: visibleBgm
  } = useBgm<BgmTrack>(
    'cyber',
    { cyber: 'cyber', lofi: 'lofi', rain: 'deep_rain' }
  );
  // 再生する曲の名前（曲が1つもなければ「なし」）
  const bgmNow = visibleBgm.length > 0 ? bgmName(bgmType) : 'なし';

  // 行動データ：表示中のタブと BGM の再生状態
  useScreenTracking(activeTab);

  // 戦闘の演出の絵を先に読んでおく（記録したときに一瞬消えないように）
  useEffect(() => {
    preloadBattleSprites();
  }, []);

  // 初回マウントの二重実行を防ぐためのRef
  const hasInitializedRef = useRef(false);

  // ローカルストレージからの読み込み ＆ デイリーログイン・タスク初期化
  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;

    // 保存済みのレベルと EXP（今のレベル表に合わせて整える）
    const savedLevel = Number(localStorage.getItem('gamified_level')) || 1;
    const savedExp = Number(localStorage.getItem('gamified_exp')) || 0;
    const loaded = applyExp(savedLevel, savedExp, 0);
    progressRef.current = loaded;
    setLevel(loaded.level);
    setExp(loaded.exp);


    const savedTokens = localStorage.getItem('gamified_life_tokens');
    let crystals = savedTokens ? Number(savedTokens) : 1;
    if (!Number.isFinite(crystals) || crystals < 0) crystals = 0;
    setLifeTokens(crystals);

    let loadedProtected: string[] = [];
    try {
      loadedProtected = JSON.parse(localStorage.getItem('gamified_protected_days') || '[]');
    } catch {
      loadedProtected = [];
    }
    setProtectedDays(loadedProtected);

    const savedLastTime = localStorage.getItem('gamified_last_study_time');
    const now = Date.now();
    if (savedLastTime) {
      setLastStudyTime(Number(savedLastTime));
    } else {
      localStorage.setItem('gamified_last_study_time', now.toString());
    }

    const savedLogs = localStorage.getItem('gamified_study_logs');
    let loadedLogs: StudyLog[] = [];
    if (savedLogs) {
      try { 
        loadedLogs = JSON.parse(savedLogs);
        setLogs(loadedLogs); 
      } catch (e) {}
    }

    // --- デイリーログインチェック ---
    const todayStr = studyNow().toLocaleDateString('ja-JP');
    const lastLoginDate = localStorage.getItem('gamified_last_login_date');

    // デイリークエストのクリア記録。以前の版で自分で作ってクリアしたクエストは、記録として引き継ぐ
    let clears = loadQuestClears();
    const oldTasksRaw = localStorage.getItem('gamified_tasks');
    if (oldTasksRaw) {
      try {
        const old = (JSON.parse(oldTasksRaw) as OldTask[]).filter((t) => t.completed && t.completedDateKey);
        clears = [
          ...clears,
          ...old.map((t) => ({ id: `old:${t.id}`, title: t.title, dateKey: t.completedDateKey as string, exp: 0 }))
        ];
        saveQuestClears(clears);
      } catch {
        // 読めなければ引き継がない
      }
      localStorage.removeItem('gamified_tasks');
    }
    setQuestClears(clears);
    setAllClearDays(loadAllClearDays());
    setDataReady(true);

    if (lastLoginDate !== todayStr) {
      localStorage.setItem('gamified_last_login_date', todayStr);
      addExp(50);
      showAlert({
        icon: 'gift',
        title: 'デイリーログインボーナス！',
        message: '本日最初のログインで\n+50 EXP を獲得しました！',
        onShow: () => void playSe('se_login')
      });
    }


    // --- ライフクリスタルで連続記録を守る（1日1回だけ確認） ---
    const todayKey = dayKey(studyNow());
    if (localStorage.getItem('gamified_streak_check_day') !== todayKey) {
      localStorage.setItem('gamified_streak_check_day', todayKey);
      const missed = missedDays(loadedLogs, loadedProtected);
      if (missed.length > 0) {
        if (crystals >= missed.length) {
          crystals -= missed.length;
          const nextProtected = [...loadedProtected, ...missed];
          setLifeTokens(crystals);
          setProtectedDays(nextProtected);
          localStorage.setItem('gamified_life_tokens', String(crystals));
          localStorage.setItem('gamified_protected_days', JSON.stringify(nextProtected));
          trackEvent('crystal_use', { count: missed.length });
          showAlert({
            icon: 'gem',
            title: '連続記録を守りました！',
            message: `ライフクリスタルを ${missed.length} 個使って、連続記録 ${studyStreak(loadedLogs, nextProtected)} 日を守りました。（残り ${crystals} 個）\n今日も学習して記録をのばしましょう。`,
            onShow: () => void playSe('se_crystal')
          });
        } else {
          showAlert({
            icon: 'flame',
            title: '連続記録が途切れました',
            message: `学習しなかった日が ${missed.length} 日あり、ライフクリスタル（${crystals} 個）が足りませんでした。\n今日からまた積み上げましょう！`
          });
        }
      }
    }
  }, []);

  // 最新の経過秒数・目標時間・教科（タイマーの処理の中で使う）
  const secondsRef = useRef(seconds);
  const targetRef = useRef(targetMinutes);
  const subjectRef = useRef(subject);
  useEffect(() => {
    secondsRef.current = seconds;
    targetRef.current = targetMinutes;
    subjectRef.current = subject;
  }, [seconds, targetMinutes, subject]);

  // タイマー作動中（isActive === true）の秒数カウント
  useEffect(() => {
    if (!isActive) return;
    // 実時間との差分で進めるため、タブが裏に回って処理が間引かれても時間がずれない
    let lastTick = Date.now();
    let done = false;
    const stop = startTicker(() => {
      if (done) return;
      const delta = Math.floor((Date.now() - lastTick) / 1000);
      if (delta <= 0) return;
      lastTick += delta * 1000;
      // 減算のときは目標時間で止める
      const limit = timerMode === 'countdown' ? targetRef.current * 60 : Infinity;
      const step = Math.min(delta, Math.max(0, limit - secondsRef.current));
      const next = secondsRef.current + step;
      secondsRef.current = next;
      setSeconds(next);
      setRunSeconds((sec) => sec + step);
      if (next >= limit) {
        done = true;
        stop();
        fireAlarm(subjectRef.current, targetRef.current);
        trackEvent('timer_finish', { label: subjectRef.current, count: targetRef.current });
        setIsActive(false);
        setTimerFinished(true);
      }
    });

    return stop;
  }, [isActive, timerMode]);

  useKeepAwake(isActive && timerMode === 'countdown');

  const handleSwitchTimerMode = (next: 'countup' | 'countdown') => {
    if (isActive) {
      showAlert('計測中はモードを変更できません。一度一時停止してください。');
      return;
    }
    if (seconds > 0 && next === 'countdown' && seconds >= targetMinutes * 60) {
      showAlert('目標時間をこえているので減算にできません。記録するかリセットしてください。');
      return;
    }
    setTimerMode(next);
  };

  // 計測セッションの開始時刻（最初に開始を押した時刻。保存・リセットで解除）
  const sessionStartRef = useRef<number | null>(restored?.sessionStart ?? null);

  // ===== 止め忘れ対策（シンプル版と同じ） =====
  const guard = useTimerGuard({
    active: isActive,
    countup: timerMode === 'countup',
    seconds,
    subject,
    initial: restored ?? undefined,
    onStop: () => setIsActive(false)
  });
  // 計測した秒数を直す（full = 直す前の秒数）。続けた時間（集中ボーナス）も同じだけ直す
  const fixTime = (next: number, full: number, resume: boolean) => {
    if (full > next) {
      trackEvent('timer_trim', { label: subject, seconds: full - next });
      setTrimmed((v) => v + (full - next));
    }
    const run = Math.max(0, runSeconds + (next - seconds));
    setBestRun(Math.min(next, resume ? bestRun : Math.max(bestRun, run)));
    setRunSeconds(resume ? run : 0);
    setSeconds(next);
    guard.clear(next);
    if (resume) trackEvent('timer_start', { label: subject, seconds: next });
    setIsActive(resume);
  };
  const clearTimer = () => {
    setIsActive(false);
    setSeconds(0);
    setRunSeconds(0);
    setBestRun(0);
    setSubject('');
    setTrimmed(0);
    guard.clear();
    sessionStartRef.current = null;
  };
  // 前に止めたまま記録していない時間があれば知らせる
  useEffect(() => {
    if (restored && !restored.active && !restored.finished && !restored.away && restored.seconds >= 60) {
      showAlert({ title: '記録していない時間があります', message: `${restored.subject}　${minutesText(restored.seconds)}\n「記録してEXP獲得」を押すと記録できます。` });
    }
  }, [restored]);

  // 計測の状態を端末に残す（何もしていないときは消す）
  useEffect(() => {
    saveTimer(
      'gamified',
      seconds === 0 && !isActive && !guard.away
        ? null
        : {
            uid: user?.uid ?? null,
            seconds,
            active: isActive,
            mode: timerMode,
            target: targetMinutes,
            subject,
            runSeconds,
            bestRun,
            sessionStart: sessionStartRef.current,
            confirmed: guard.confirmed,
            away: guard.away,
            trimmed
          }
    );
  }, [seconds, isActive, timerMode, targetMinutes, subject, runSeconds, bestRun, guard.confirmed, guard.away, trimmed, user]);
  useEffect(() => {
    if (isActive && sessionStartRef.current === null) {
      sessionStartRef.current = Date.now();
    }
  }, [isActive]);

// 歩行アニメーション：新しい8枚の画像を順番に切り替え
  useEffect(() => {
    let animInterval: any = null;

    if (isActive) {
      animInterval = setInterval(() => {
        setCurrentFrame((prev) => (prev % WALK_FRAME_COUNT) + 1);
      }, WALK_FRAME_MS);
    } else {
      setCurrentFrame(1); // 停止時は1番の画像に戻す
    }

    return () => {
      clearInterval(animInterval);
    };
  }, [isActive]);

  // 経験値加算とレベルアップ判定
  const addExp = (gainedExp: number) => {
    const before = progressRef.current;
    const after = applyExp(before.level, before.exp, gainedExp);
    progressRef.current = after;
    setLevel(after.level);
    setExp(after.exp);
    localStorage.setItem('gamified_level', after.level.toString());
    localStorage.setItem('gamified_exp', after.exp.toString());

    if (after.level > before.level) {
      const sceneries = newlyUnlocked(before.level, after.level);
      const sceneryText =
        sceneries.length > 0 ? `\n新しい景色${sceneries.map((s) => `「${s.name}」`).join('')}が開放されました！\nプロフィールタブで選べます。` : '';
      const newTitle = levelTitle(after.level) !== levelTitle(before.level) ? levelTitle(after.level) : null;
      if (before.level < LEGEND_LEVEL && after.level >= LEGEND_LEVEL) {
        // Lv100（伝説の冒険者）到達は特別な演出
        const fire = (x: number) => confetti({ particleCount: 160, spread: 100, startVelocity: 55, origin: { x, y: 0.7 } });
        showAlert({
          icon: 'trophy',
          title: `Lv.${LEGEND_LEVEL} 到達！`,
          message: `称号「${levelTitle(LEGEND_LEVEL)}」を手に入れました！\nここまで続けたあなたは本物の伝説です。この先にもさらに上の称号が待っています。${sceneryText}`,
          onShow: () => {
            void playSe('se_level_up');
            fire(0.2);
            fire(0.8);
            setTimeout(() => fire(0.5), 400);
          }
        });
      } else {
        showAlert({
          icon: newTitle ? 'trophy' : 'level',
          title: 'レベルアップ！',
          message: `Lv.${after.level} になりました！` + (newTitle ? `\n新しい称号「${newTitle}」を手に入れました！` : '') + sceneryText,
          onShow: () => {
            void playSe('se_level_up');
            confetti({ particleCount: newTitle ? 200 : 120, spread: newTitle ? 100 : 80, origin: { y: 0.6 } });
          }
        });
      }
    }
  };
  // デイリークエストの達成判定（記録したときに呼ぶ）。この記録で新しく達成したクエストを返す
  // EXP はクエストタブの「受け取る」で渡す
  const judgeDailyQuests = (beforeLogs: StudyLog[], afterLogs: StudyLog[]) => {
    const now = studyNow();
    const newly = questsFor(now).filter((q) => !isQuestDone(q, beforeLogs, now) && isQuestDone(q, afterLogs, now));
    newly.forEach((q) => trackEvent('quest_complete', { label: q.title, count: q.exp }));
    return newly;
  };

  // 受け取ったときに浮かび上がる「+○○ EXP」
  const [rewardPop, setRewardPop] = useState<{ exp: number; key: number } | null>(null);

  // 報酬を受け取る。questIds のクエストと、bonus が true ならクリアボーナスも（まとめて受け取るにも使う）
  const claimRewards = (questIds: string[], bonus: boolean, from?: HTMLElement | null) => {
    const now = studyNow();
    const key = dayKey(now);
    const quests = questsFor(now);
    const claimable = quests.filter(
      (q) => questIds.includes(q.id) && !questClears.some((c) => c.id === q.id) && isQuestDone(q, logs, now)
    );
    let total = claimable.reduce((sum, q) => sum + q.exp, 0);
    if (claimable.length > 0) {
      const nextClears = [...questClears, ...claimable.map((q) => ({ id: q.id, title: q.title, dateKey: key, exp: q.exp }))];
      setQuestClears(nextClears);
      saveQuestClears(nextClears);
      claimable.forEach((q) => trackEvent('quest_claim', { label: q.title, count: q.exp }));
    }
    if (bonus && !allClearDays.includes(key) && quests.every((q) => isQuestDone(q, logs, now))) {
      const nextDays = [...allClearDays, key];
      setAllClearDays(nextDays);
      saveAllClearDays(nextDays);
      trackEvent('quest_claim', { label: 'all_clear', count: allClearExp() });
      total += allClearExp();
    }
    if (total === 0) return;
    void playSe('se_reward');

    // 押したボタンのところから紙吹雪
    const rect = from?.getBoundingClientRect();
    const origin = rect
      ? { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight }
      : { x: 0.5, y: 0.5 };
    confetti({ particleCount: 45, spread: 65, startVelocity: 28, scalar: 0.8, origin, colors: ['#fdd69f', '#facc15', '#34d399', '#ffffff'] });
    const popKey = Date.now();
    setRewardPop({ exp: total, key: popKey });
    setTimeout(() => setRewardPop((p) => (p && p.key === popKey ? null : p)), 1500);
    addExp(total);
  };

  // ===== カードバトル（25分勉強するごとに1回） =====
  const cardKey = `card_battle_run_${user?.uid ?? 'guest'}`;
  const startCards = (startedAt: number) =>
    savePlays([...loadPlays(), { id: String(startedAt), dateKey: dayKey(studyNow()) }]);
  // 終わったら EXP を渡す。同じ回で二度は渡さない
  const finishCards = (run: Run) => {
    const plays = loadPlays();
    const id = String(run.startedAt);
    const done = plays.find((p) => p.id === id);
    if (done?.exp !== undefined) return done.exp;
    const gained = expFor(run, plays);
    savePlays([...plays.filter((p) => p.id !== id), { id, dateKey: done?.dateKey ?? dayKey(studyNow()), exp: gained }]);
    trackEvent('card_battle', {
      label: run.phase === 'won' ? 'won' : run.timeUp ? 'timeup' : 'lost',
      count: gained,
      seconds: Math.min(LIMIT_MS, Date.now() - (run.startedAt ?? 0)) / 1000
    });
    if (gained > 0) addExp(gained);
    return gained;
  };

  // ===== 週のボス =====
  const boss = bossWeeks(logs, bossWins, studyNow());
  const claimBoss = (week: BossWeek, from?: HTMLElement | null) => {
    if (!week.defeated || bossWins.includes(week.weekKey)) return;
    const next = [...bossWins, week.weekKey];
    setBossWins(next);
    saveBossWins(next);
    trackEvent('boss_claim', { label: `${week.weekKey} ${week.boss.name}`, count: BOSS_REWARD_EXP });
    void playSe('se_reward');
    const rect = from?.getBoundingClientRect();
    const origin = rect
      ? { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight }
      : { x: 0.5, y: 0.5 };
    confetti({ particleCount: 80, spread: 80, startVelocity: 32, origin, colors: ['#fdd69f', '#facc15', '#f43f5e', '#ffffff'] });
    addExp(BOSS_REWARD_EXP);
  };
  // 今週のボスを倒したら1回だけ知らせる
  const currentBoss = boss.current;
  useEffect(() => {
    if (!dataReady || !currentBoss.defeated || currentBoss.claimed || bossNotified(currentBoss.weekKey)) return;
    setBossNotified(currentBoss.weekKey);
    trackEvent('boss_defeat', { label: `${currentBoss.weekKey} ${currentBoss.boss.name}`, count: currentBoss.hp });
    showAlert({
      icon: 'trophy',
      title: '週のボスを倒した！',
      message: `${currentBoss.boss.icon} ${currentBoss.boss.name} を倒しました！\nクエストタブで報酬 +${BOSS_REWARD_EXP} EXP を受け取りましょう。`,
      onShow: () => {
        void playSe('se_level_up');
        confetti({ particleCount: 120, spread: 90, startVelocity: 45, origin: { x: 0.5, y: 0.6 } });
      }
    });
  }, [dataReady, currentBoss.defeated, currentBoss.claimed, currentBoss.weekKey, currentBoss.boss, currentBoss.hp]);

  // ===== 実績 =====
  const achStats = useMemo(
    () => achievementStats({ logs, allClearDays, bossWins: bossWins.length }),
    [logs, allClearDays, bossWins.length]
  );
  const unlockedKey = unlockedIds(achStats).join(',');
  useEffect(() => {
    if (!dataReady) return;
    const unlocked = unlockedKey ? unlockedKey.split(',') : [];
    const seen = loadSeenAchievements();
    if (seen === null) {
      // この機能が入って初めて開いたとき：これまでの記録で取れている分を、まとめて1回だけ知らせる
      saveSeenAchievements(unlocked);
      unlocked.forEach((id) => trackEvent('achievement_unlock', { label: id, variant: 'initial' }));
      if (unlocked.length > 0) {
        showAlert({
          icon: 'trophy',
          title: '実績が追加されました！',
          message: `これまでの冒険の記録から、実績を ${unlocked.length} 個手に入れました。\n戦績タブで一覧を見られます。`,
          onShow: () => void playSe('se_reward')
        });
      }
      return;
    }
    const fresh = unlocked.filter((id) => !seen.includes(id));
    if (fresh.length === 0) return;
    saveSeenAchievements([...seen, ...fresh]);
    fresh.forEach((id) => trackEvent('achievement_unlock', { label: id }));
    const items = fresh.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter((a) => !!a);
    showAlert({
      icon: 'trophy',
      title: '実績を手に入れた！',
      message: items.map((a) => `${a.icon} ${a.name}\n　${a.description}`).join('\n'),
      onShow: () => {
        void playSe('se_reward');
        confetti({ particleCount: 70, spread: 70, startVelocity: 30, origin: { x: 0.5, y: 0.6 } });
      }
    });
  }, [dataReady, unlockedKey]);

  const handleSaveLog = async () => {
    // 1分未満は記録しない（短い記録をくり返して EXP を稼げないように）
    if (seconds < 60) {
      showAlert('1分以上学習すると記録できます。もう少し続けてみましょう！');
      return;
    }

    const durationMinutes = Math.round(seconds / 60);
    // 学習時間の EXP は秒単位（1分 = 20 EXP）
    const baseTimeExp = Math.floor((seconds * EXP_PER_MINUTE) / 60);
    // 連続ボーナス：昨日までの連続日数に応じて学習時間の EXP を増やす
    const bonusRate = streakBonusRate(streakUntilYesterday(logs, protectedDays));
    const streakExp = Math.round(baseTimeExp * bonusRate);
    // 集中ボーナス：止めずに25分続けたら宝箱
    const focused = Math.max(bestRun, runSeconds) >= FOCUS_BONUS_SECONDS;
    const chestCrystal = focused && Math.random() < CHEST_CRYSTAL_CHANCE;
    const focusExp = focused ? FOCUS_BONUS_EXP : 0;

    const newLog: StudyLog = {
      id: Date.now().toString(),
      subject,
      durationMinutes,
      durationSeconds: seconds,
      expGained: baseTimeExp + streakExp + focusExp,
      createdAt: new Date().toLocaleString('ja-JP'),
      memo,
      // クエストの判定用：止めずに続けた最長と、減算を最後まで走りきったか
      bestRunSeconds: Math.max(bestRun, runSeconds),
      countdownMinutes: timerMode === 'countdown' && seconds >= targetMinutes * 60 ? targetMinutes : undefined
    };

    const updatedLogs = [newLog, ...logs];
    setLogs(updatedLogs);
    localStorage.setItem('gamified_study_logs', JSON.stringify(updatedLogs));

    const now = Date.now();
    setLastStudyTime(now);
    localStorage.setItem('gamified_last_study_time', now.toString());

    const newlyDone = judgeDailyQuests(logs, updatedLogs);
    const totalExpGained = baseTimeExp + streakExp + focusExp;

    // ライフクリスタル：宝箱と、連続7日ごとのごほうび
    let crystalsGained = chestCrystal ? 1 : 0;
    const streakNow = studyStreak(updatedLogs, protectedDays);
    const todayKey = dayKey(studyNow());
    const streakReward =
      streakNow > 0 &&
      streakNow % CRYSTAL_STREAK_STEP === 0 &&
      localStorage.getItem('gamified_crystal_award_day') !== todayKey;
    if (streakReward) {
      crystalsGained += 1;
      localStorage.setItem('gamified_crystal_award_day', todayKey);
    }
    if (crystalsGained > 0) {
      const next = lifeTokens + crystalsGained;
      setLifeTokens(next);
      localStorage.setItem('gamified_life_tokens', String(next));
      trackEvent('crystal_gain', { label: streakReward ? `streak_${streakNow}` : 'chest', count: crystalsGained });
    }
    if (focused) trackEvent('focus_bonus', { label: subject, seconds: Math.max(bestRun, runSeconds) });

    // 週のボスに攻撃（今週の分が増えたら戦闘の演出。終わるまでほかのポップアップは待たせる）
    const bossBefore = bossWeeks(logs, bossWins, studyNow()).current;
    const bossAfter = bossWeeks(updatedLogs, bossWins, studyNow()).current;
    if (bossAfter.weekKey === bossBefore.weekKey && bossAfter.damage > bossBefore.damage && bossBefore.damage < bossBefore.hp) {
      setDialogsPaused(true);
      setBattle({ key: Date.now(), boss: bossAfter.boss, hp: bossAfter.hp, before: bossBefore.damage, after: bossAfter.damage });
    }

    const rows = [{ label: '学習時間', value: `+${baseTimeExp} EXP` }];
    if (streakExp > 0) rows.push({ label: `連続ボーナス（+${Math.round(bonusRate * 100)}%）`, value: `+${streakExp} EXP` });
    if (focused) {
      rows.push({ label: '集中ボーナス（25分続けた宝箱）', value: `+${focusExp} EXP` });
      if (chestCrystal) rows.push({ label: '宝箱のライフクリスタル', value: '+1 個' });
    }
    newlyDone.forEach((q) => rows.push({ label: `クエスト「${q.title}」`, value: '達成！' }));
    if (streakReward) rows.push({ label: `連続 ${streakNow} 日達成のライフクリスタル`, value: '+1 個' });
    showAlert({
      icon: 'record',
      title: '学習を記録しました！',
      message: newlyDone.length > 0 ? 'クエストの報酬はクエストタブで受け取れます' : undefined,
      rows,
      total: { label: '合計', value: `+${totalExpGained} EXP` },
      // 記録の音 → 宝箱・クエスト達成 → ライフクリスタルの順に鳴らす
      onShow: () => {
        void playSe('se_record');
        if (focused) void playSe('se_chest', { delayMs: 550 });
        else if (newlyDone.length > 0) void playSe('se_quest', { delayMs: 550 });
        if (crystalsGained > 0) void playSe('se_crystal', { delayMs: focused || newlyDone.length > 0 ? 1300 : 650 });
      }
    });

    const levelAtSave = level;
    addExp(totalExpGained);

    // 通信を待つ間にもう一度押して二重に記録しないよう、先に計測を片づける
    const startedAtMs = sessionStartRef.current;
    clearTimer();
    setMemo('');

    await saveResearchLog({
      mode: 'gamified',
      uid: user?.uid,
      subject,
      durationSeconds: seconds,
      startedAtMs,
      memo,
      timerType: timerMode,
      trimmedSeconds: trimmed,
      level: levelAtSave,
      expGained: totalExpGained
    });
  };

  // 今日のデイリークエストと、クリアの状況
  const todayQuests = questsFor(studyNow());
  const claimedToday = new Set(questClears.filter((c) => todayQuests.some((q) => q.id === c.id)).map((c) => c.id));
  const doneToday = new Set(todayQuests.filter((q) => isQuestDone(q, logs, studyNow())).map((q) => q.id));
  const bonusClaimed = allClearDays.includes(dayKey(studyNow()));
  const bonusReady = doneToday.size === todayQuests.length && !bonusClaimed;
  const claimableIds = todayQuests.filter((q) => doneToday.has(q.id) && !claimedToday.has(q.id)).map((q) => q.id);
  const claimableExp =
    todayQuests.filter((q) => claimableIds.includes(q.id)).reduce((sum, q) => sum + q.exp, 0) + (bonusReady ? allClearExp() : 0);
  const claimableCount = claimableIds.length + (bonusReady ? 1 : 0);
  // 受け取っていない報酬があればクエストタブに印を付ける
  const hasUnclaimedQuest = todayQuests.some((q) => doneToday.has(q.id) && !claimedToday.has(q.id)) || bonusReady;
  // 戦績のカレンダーに出すクリアしたクエスト
  const calendarQuests = questClears.map((c) => ({ id: c.id, title: c.title, completed: true, completedDateKey: c.dateKey }));

  const formatTime = (totalSeconds: number) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const shownTime = formatTime(timerMode === 'countdown' ? Math.max(0, targetMinutes * 60 - seconds) : seconds);
  useTimerTitle(isActive, shownTime);

  // はじめての人への案内（記録がまだない人には自動で出す）
  const { tour: guideTour, start: startGuide } = useGuide({
    mode: 'gamified',
    theme: 'game',
    uid: user?.uid ?? null,
    isNew: !restored && !localStorage.getItem('gamified_study_logs'),
    onTab: () => setActiveTab('timer')
  });

  // 状態の見出し（画面上部のタイマーの上に出す）
  const stageStatus = isActive
    ? `冒険中… ${subject}`
    : seconds >= 60
      ? '一時停止中（成果を記録できます）'
      : seconds > 0
        ? '一時停止中（1分から記録できます）'
        : 'キャンプで休憩中… 「学習開始」で冒険に出発！';

  // 今日の連続ボーナスと、集中ボーナスまでの残り
  const streakDays = studyStreak(logs, protectedDays);

  // 今日の勉強時間（分）。フレンドに見せる
  const todayStudyKey = dayKey(studyNow());
  const todayMinutes = logs
    .filter((l) => dayKey(logDay(l)) === todayStudyKey)
    .reduce((sum, l) => sum + l.durationMinutes, 0);

  // プレイヤー名（ログイン後に決めた名前。Google アカウントの名前は使わない）
  const shownName = playerName || (user ? '冒険者' : 'ゲスト冒険者');

  // フレンドに見せるプロフィール（レベル・称号・連続日数）を保存する。
  // 起動直後の読み込み中の値を書かないよう、少し待ってから保存する
  const uid: string | null = user?.uid ?? null;
  useEffect(() => {
    if (!uid || !playerName) return;
    const t = setTimeout(() => {
      const week = thisWeekDays(logs);
      savePlayerStats(uid, {
        level,
        title: levelTitle(level),
        streakDays,
        todayMinutes,
        todayKey: dayKey(studyNow()),
        weekDays: week.days,
        weekKey: week.weekKey
      }).catch((e) =>
        console.error('プロフィールの保存に失敗:', e)
      );
    }, 1500);
    return () => clearTimeout(t);
    // logs は記録したときに変わる（今日の分が変わらない昔の記録の追加でも、今週の分を書き直す）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, playerName, level, streakDays, todayMinutes, logs.length]);

  const hasFriendRequests = !!uid && friendRequestCount > 0;
  // 届いているフレンド申請の数（開いたときに一度だけ確かめる。フレンドタブを開くと最新になる）
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    countIncomingRequests(uid)
      .then((n) => !cancelled && setFriendRequestCount(n))
      .catch((e) => console.error('フレンド申請の確認に失敗:', e));
    return () => {
      cancelled = true;
    };
  }, [uid]);
  const bonusPercent = Math.round(streakBonusRate(streakUntilYesterday(logs, protectedDays)) * 100);
  // 選んでいる景色（まだ開放されていなければ最初の森）。似合わない天気は置きかえる
  const scenery = sceneryFor(sceneryId, level);
  const scene = sceneIn(scenery, baseScene);
  const pickScenery = (id: SceneryId) => {
    if (id === scenery.id) return;
    if (sceneOverride.scenery) setSceneOverride({ ...sceneOverride, scenery: undefined });
    setSceneryId(id);
    saveSceneryId(id);
    trackEvent('scenery_change', { label: id });
  };
  // カードバトル：途中のものがあれば続き、なければあと何分の勉強で遊べるか
  const cardRun = isActive || breakOpen ? null : loadRun(cardKey);
  const cardEnd = cardRun?.startedAt ? cardRun.startedAt + LIMIT_MS : 0;
  const cardWait = isActive || breakOpen || cardEnd ? 0 : studyMinutesLeft(logs, loadPlays());
  const focusAchieved = Math.max(bestRun, runSeconds) >= FOCUS_BONUS_SECONDS;

  return (
    <div
      data-phase={scene.phase}
      style={
        {
          '--ground-tint': sceneColors(scene).ground,
          '--ground-base': scenery.ground[0],
          '--ground-light': scenery.ground[1],
          '--ground-dark': scenery.ground[2]
        } as React.CSSProperties
      }
      className="game-stage relative h-[100dvh] overflow-hidden bg-slate-950 text-slate-100 antialiased selection:bg-purple-600 selection:text-white"
    >

      {/* ===== 画面いっぱいのステージ（ほかのタブを開いている間も後ろで動き続ける） ===== */}
      {breakOpen && (
        <CardBattle
          game={GAME}
          saveKey={cardKey}
          scenery={scenery}
          onStart={startCards}
          onFinish={finishCards}
          bossName={boss.current.boss.name}
          onClose={() => setBreakOpen(false)}
        />
      )}
      {battle && (
        <BattleScene
          battle={battle}
          onDone={() => setBattle(null)}
          background={<ForestBackground moving={false} scene={scene} scenery={scenery} />}
        />
      )}
      <div className="fixed inset-0 z-0 overflow-hidden" aria-hidden={activeTab !== 'timer'}>
        <div className="game-world">
          <div className="game-world-inner">
            {/* 動く森の背景（学習中は景色が流れる。時間帯と天気で変わる） */}
            <ForestBackground moving={isActive} scene={scene} scenery={scenery} />

            {/* アバター描画：歩行の12コマ（walk_sheet.png）。足元を小道に合わせる。
                --s は表示の倍率（スマホ 0.33、PC 0.39） */}
            {isActive && (
              <div className="scene-lit absolute left-1/2 -translate-x-1/2 bottom-[52px] z-10 [--s:0.33] md:[--s:0.39]">
                <div
                  role="img"
                  aria-label="冒険者アバター歩行中"
                  style={{
                    width: `calc(${WALK_BOX.width}px * var(--s))`,
                    height: `calc(${WALK_BOX.height}px * var(--s))`,
                    backgroundImage: `url(${WALK_SHEET.src})`,
                    backgroundRepeat: 'no-repeat',
                    backgroundSize: `calc(${WALK_SHEET.width}px * var(--s)) calc(${WALK_SHEET.height}px * var(--s))`,
                    backgroundPosition: `calc(${-WALK_FRAMES[(currentFrame - 1) % WALK_FRAME_COUNT][0]}px * var(--s)) calc(${-WALK_FRAMES[(currentFrame - 1) % WALK_FRAME_COUNT][1]}px * var(--s))`
                  }}
                />
              </div>
            )}

            {/* 休憩中はたき火でキャンプ */}
            {!isActive && <CampScene characterSrc={sitUrl} showCaption={false} rainy={scene.weather === 'rain'} />}
          </div>
        </div>
        <div className="game-ground" />
        <WeatherOverlay weather={scene.weather} />
      </div>

      {/* ===== 上部の HUD（レベル・EXP・ライフ・連続日数） ===== */}
      <header className="fixed top-0 inset-x-0 z-30 px-3 pt-3 pb-6 bg-gradient-to-b from-[#312117]/85 via-[#312117]/40 to-transparent">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3 md:grid md:grid-cols-[1fr_auto_1fr]">
          <div data-guide="level" className="game-glass rounded-2xl pl-1.5 pr-3 py-1.5 flex items-center gap-2 min-w-0 md:justify-self-start">
            <div className="w-9 h-9 shrink-0 rounded-xl bg-[#fdd69f] flex flex-col items-center justify-center shadow-lg shadow-black/30">
              <span className="text-[7px] font-bold text-[#312117] leading-none">Lv.</span>
              <span className="text-sm font-black text-[#312117] leading-none">{level}</span>
            </div>
            <div className="w-32 lg:w-44">
              {/* プレイヤー名と称号 */}
              <p className="text-[12px] font-black text-white leading-tight truncate" title={shownName}>
                {shownName}
              </p>
              <div className="flex justify-between gap-1.5 text-[9px] font-bold text-[#fdd69f] mt-0.5">
                <span className="truncate" title={levelTitle(level)}>{levelTitle(level)}</span>
                <span className="shrink-0 flex items-center gap-0.5"><Zap size={9} className="text-[#fdd69f]" />{`${exp}/${maxExp}`}</span>
              </div>
              <div className="h-2 mt-0.5 w-full bg-[#312117] rounded-full overflow-hidden border border-[#fdd69f]/30">
                <div
                  className="h-full bg-[#fdd69f] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, (exp / maxExp) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* PC用ナビゲーションタブ */}
          <nav data-guide="tabs" className="hidden md:flex shrink-0 game-glass rounded-full p-1 items-center gap-0.5 lg:gap-1 text-xs font-bold">
            <button onClick={() => setActiveTab('timer')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'timer' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>冒険</button>
            <button onClick={() => setActiveTab('todo')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'todo' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>
              クエスト
              {hasUnclaimedQuest && <span className="ml-1 inline-block w-2 h-2 rounded-full bg-red-500 align-middle" aria-label="受け取れる報酬あり" />}
            </button>
            <button onClick={() => setActiveTab('stats')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'stats' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>戦績</button>
            <button onClick={() => setActiveTab('bgm')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'bgm' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>BGM</button>
            <button onClick={() => setActiveTab('friends')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'friends' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>
              フレンド
              {hasFriendRequests && <span className="ml-1 inline-block w-2 h-2 rounded-full bg-red-500 align-middle" aria-label="フレンド申請あり" />}
            </button>
            <button onClick={() => setActiveTab('profile')} className={`px-2 lg:px-3 py-1.5 rounded-full whitespace-nowrap transition ${activeTab === 'profile' ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f] hover:bg-[#fdd69f]/10'}`}>プロフィール</button>
          </nav>

          <div className="flex items-center gap-1.5 shrink-0 md:justify-self-end">
            <div className="game-glass flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold text-[#fdd69f] whitespace-nowrap">
              <Gem size={14} className="text-[#fdd69f]" aria-label="ライフクリスタル" />
              <span>× {lifeTokens}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('stats');
                setTimeout(() => document.getElementById('streak-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
              }}
              title="連続学習の日数（押すと詳しく見られます）"
              className="game-glass flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold text-[#fdd69f] whitespace-nowrap"
            >
              <Flame size={14} className="fill-[#fdd69f] text-[#fdd69f] animate-pulse" />
              <span>{streakDays} 日</span>
            </button>
          </div>
        </div>
      </header>

      {activeTab === 'timer' ? (
        <>
          {/* ===== タイマー（空の部分に重ねる） ===== */}
          <div className="fixed inset-x-0 top-[68px] md:top-[76px] z-20 px-4 flex flex-col items-center gap-2 pointer-events-none">
            <div className="game-glass pointer-events-auto w-full max-w-sm rounded-3xl px-4 py-3 text-center shadow-2xl">
              <p className="text-[10px] font-bold text-white flex items-center justify-center gap-1">
                <Sparkles size={11} className="text-[#fdd69f]" /> {stageStatus}
              </p>
              {/* 加算 / 減算（シンプル版と同じ） */}
              <div className="flex justify-center mt-2">
                <div data-guide="mode" className="bg-[#312117]/70 p-0.5 rounded-xl flex gap-0.5 border border-[#fdd69f]/25">
                  {([['countup', '加算', <Clock size={12} key="i" />], ['countdown', '減算', <Timer size={12} key="i" />]] as const).map(([m, label, icon]) => (
                    <button
                      key={m}
                      onClick={() => handleSwitchTimerMode(m)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 ${
                        timerMode === m ? 'bg-[#fdd69f] text-[#312117]' : 'text-[#fdd69f]/70 hover:text-[#fdd69f]'
                      }`}
                    >
                      {icon} {label}
                    </button>
                  ))}
                </div>
              </div>
              {timerMode === 'countdown' && !isActive && seconds === 0 && (
                <div className="flex justify-center gap-1 mt-1.5">
                  {[10, 15, 25, 30, 60].map((mins) => (
                    <button
                      key={mins}
                      onClick={() => setTargetMinutes(mins)}
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition ${
                        targetMinutes === mins
                          ? 'bg-[#fdd69f]/20 text-[#fdd69f] border-[#fdd69f]/70'
                          : 'text-white/70 border-[#fdd69f]/20 hover:bg-[#fdd69f]/10'
                      }`}
                    >
                      {mins}分
                    </button>
                  ))}
                </div>
              )}
              <p className="game-digits font-mono font-black tracking-tight text-5xl md:text-6xl text-white mt-1">
                {shownTime}
              </p>
              {timerMode === 'countdown' && (
                <p className="text-[10px] font-bold text-white/70">
                  {seconds > 0 ? `経過 ${formatTime(seconds)}` : `目標: ${targetMinutes}分 カウントダウン`}
                </p>
              )}
              <div className="flex justify-center gap-2">
                <AlarmSettings theme="game" />
                <HelpButton theme="game" mode="gamified" onTour={startGuide} />
              </div>
              {bonusPercent > 0 && (
                <p className="text-[10px] font-bold text-[#fdd69f] mt-1 flex items-center justify-center gap-1">
                  <Flame size={10} className="text-[#fdd69f]" />
                  <span>連続ボーナス +{bonusPercent}%</span>
                </p>
              )}
              {focusAchieved && (
                <p className="text-[10px] font-bold text-[#fdd69f] mt-0.5 flex items-center justify-center gap-1">
                  <Sparkles size={10} className="text-[#fdd69f]" />
                  <span>集中ボーナス達成！ 記録すると宝箱が開きます</span>
                </p>
              )}
              {/* 教科選択 */}
              {!subject && <p className="text-[10px] font-bold text-[#fdd69f] mt-2">教科を選ぶと学習を開始できます</p>}
              <div data-guide="subject" className={`flex justify-center flex-wrap gap-1.5 ${subject ? 'mt-2.5' : 'mt-1.5'}`}>
                {['国語', '数学', '英語', '理科', '社会', 'その他'].map((sub) => (
                  <button
                    key={sub}
                    onClick={() => setSubject(sub)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition ${
                      subject === sub
                        ? 'bg-[#fdd69f] text-[#312117] border border-[#fdd69f]'
                        : 'bg-[#312117]/70 text-white border border-[#fdd69f]/25 hover:bg-[#fdd69f]/10'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            </div>

            {/* 一時停止中は成果メモと記録ボタン */}
            {seconds > 0 && !isActive && (
              <div className="game-glass pointer-events-auto w-full max-w-sm rounded-2xl p-2.5 flex gap-2 shadow-xl">
                <input
                  type="text"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                  placeholder="成果メモ（例: 漢字の復習）"
                  className="flex-1 min-w-0 px-3 py-2 bg-[#312117] border border-[#fdd69f]/25 rounded-xl text-xs text-[#fdd69f] placeholder:text-[#fdd69f]/45 focus:outline-none focus:border-[#fdd69f]"
                />
                <button
                  onClick={handleSaveLog}
                  className="shrink-0 px-3 py-2 bg-[#fdd69f] hover:brightness-110 text-[#312117] font-bold rounded-xl text-xs transition shadow-lg shadow-black/30"
                >
                  記録してEXP獲得
                </button>
              </div>
            )}
            {seconds >= 60 && !isActive && (
              <button onClick={() => setTrimOpen(true)} className="game-glass pointer-events-auto px-4 py-2 rounded-xl text-xs font-bold text-[#fdd69f] underline underline-offset-4">
                止め忘れていた？ 時間を短くする
              </button>
            )}
            {/* 休憩に遊ぶカードバトル。勉強の計測中は出さない（背の低い画面では、記録するボタンを優先する） */}
            {!isActive && cardWait > 0 && (
              <p className={`game-glass px-4 py-2.5 rounded-xl text-xs font-bold text-[#fdd69f]/80 ${seconds > 0 ? '[@media(max-height:640px)]:hidden' : ''}`}>
                カードバトル：あと{cardWait}分勉強すると遊べます
              </p>
            )}
            {!isActive && cardWait === 0 && (
              <button
                onClick={() => setBreakOpen(true)}
                className={`game-glass pointer-events-auto px-4 py-2.5 rounded-xl text-xs font-bold text-[#fdd69f] hover:brightness-125 ${seconds > 0 ? '[@media(max-height:640px)]:hidden' : ''}`}
              >
                {!cardEnd ? '休憩する：カードバトルで遊ぶ（5分まで）' : Date.now() < cardEnd ? 'カードバトルの続きを遊ぶ' : 'カードバトルの結果を見る'}
              </button>
            )}
          </div>

          {/* ===== 下部の操作ボタン（地面の上に乗せる） ===== */}
          <div className="fixed inset-x-0 bottom-[76px] md:bottom-6 z-20 px-4 flex justify-center">
            <div data-guide="start" className="w-full max-w-sm flex gap-3">
              <button
                onClick={() => {
                  if (!isActive) prepareAlarm(); // 終わったときに音を出せるようにしておく
                  void playSe(isActive ? 'se_pause' : 'se_start');
                  trackEvent(isActive ? 'timer_pause' : 'timer_start', { label: subject, seconds });
                  if (isActive) {
                    // 止めたら連続の区切り。それまでの最長だけ覚えておく
                    setBestRun(Math.max(bestRun, runSeconds));
                    setRunSeconds(0);
                  }
                  setIsActive(!isActive);
                }}
                disabled={!isActive && !subject}
                className={`flex-1 h-14 rounded-2xl font-black text-base transition flex items-center justify-center gap-2 shadow-xl shadow-black/40 border-2 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:brightness-100 ${
                  isActive
                    ? 'bg-[#312117] text-[#fdd69f] border-[#fdd69f]/70 hover:bg-[#3f2b1e]'
                    : 'bg-[#fdd69f] text-[#312117] border-[#fdd69f] hover:brightness-110'
                }`}
              >
                {isActive ? <Pause size={20} /> : <Play size={20} />}
                {isActive ? '一時停止' : !subject ? '教科を選んでください' : seconds > 0 ? '冒険を再開' : '学習開始'}
              </button>
              <button
                onClick={toggleBgm}
                disabled={visibleBgm.length === 0}
                className={`w-14 h-14 shrink-0 rounded-2xl transition disabled:opacity-40 flex flex-col items-center justify-center gap-1 ${
                  isPlayingBgm ? 'bg-[#fdd69f]/20 border-2 border-[#fdd69f]/70 text-[#fdd69f]' : 'game-glass text-[#fdd69f] hover:bg-[#fdd69f]/10'
                }`}
                title={isPlayingBgm ? `BGMを停止（${bgmNow}）` : `BGMを再生（${bgmNow}）`}
                aria-label={isPlayingBgm ? 'BGMを停止' : 'BGMを再生'}
                aria-pressed={isPlayingBgm}
              >
                {isPlayingBgm ? <Equalizer playing /> : <Music size={18} />}
                <span className="text-[8px] font-bold leading-none text-white/85">{isPlayingBgm ? bgmNow : 'BGM'}</span>
              </button>
              <button
                onClick={async () => {
                  // 1分以上計測していたら、まちがえて消さないように確かめる
                  if (seconds >= 60 && !(await showConfirm(`記録しないで、計測した ${minutesText(seconds)} を消しますか？`, { okLabel: '消す', danger: true }))) return;
                  if (seconds > 0) trackEvent('timer_reset', { label: subject, seconds });
                  clearTimer();
                }}
                className="game-glass w-14 h-14 shrink-0 rounded-2xl text-[#fdd69f] hover:bg-[#fdd69f]/10 transition flex items-center justify-center"
                title="リセット"
                aria-label="リセット"
              >
                <RotateCcw size={18} />
              </button>
            </div>
          </div>
        </>
      ) : (
        /* ===== ほかのタブはステージの上に開くメニュー ===== */
        <div className="fixed inset-0 z-20 overflow-y-auto bg-[#312117]/75 backdrop-blur-[3px]">
          <main className="max-w-md md:max-w-4xl mx-auto px-4 pt-20 md:pt-24 pb-28 md:pb-10">
                {(isActive || seconds >= 60) && <RunningBar theme="game" subject={subject} time={shownTime} active={isActive} onOpen={() => setActiveTab('timer')} />}
                {/* クエストタブ */}
                {activeTab === 'todo' && (
                  <div className="space-y-4">
                  <div className="relative bg-[#312117]/90 rounded-xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20 space-y-3">
                    <div className="flex items-center justify-between gap-2 min-h-[32px]">
                      <h2 className="text-base font-bold text-white flex items-center gap-2 whitespace-nowrap shrink-0">
                        <CheckSquare size={18} className="text-[#fdd69f]" /> クエストボード
                      </h2>
                      {claimableCount >= 2 && (
                        <button
                          onClick={(e) => claimRewards(claimableIds, true, e.currentTarget)}
                          className="quest-claim-btn shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#fdd69f] hover:bg-[#ffe3b8] text-[#312117] text-[11px] font-black"
                        >
                          <Gift size={13} /> まとめて受け取る +{claimableExp}
                        </button>
                      )}
                    </div>

                    {/* 受け取ったときの「+○○ EXP」 */}
                    {rewardPop && (
                      <div
                        key={rewardPop.key}
                        className="quest-reward-pop pointer-events-none absolute left-1/2 top-12 z-10 px-4 py-1.5 rounded-md bg-[#fdd69f] text-[#312117] text-sm font-black shadow-xl shadow-black/40 whitespace-nowrap"
                      >
                        +{rewardPop.exp} EXP
                      </div>
                    )}

                    <div className="space-y-2">
                      {todayQuests.map((q) => {
                        const done = doneToday.has(q.id);
                        const claimed = claimedToday.has(q.id);
                        const target = questTarget(q);
                        const progress = Math.min(target, questProgress(q, logs, studyNow()));
                        return (
                          <QuestRow
                            key={q.id}
                            title={q.title}
                            exp={q.exp}
                            progress={progress}
                            target={target}
                            progressText={q.kind === 'countdown' ? (done ? '達成' : 'まだ') : `${progress} / ${target}`}
                            done={done}
                            claimed={claimed}
                            onClaim={(el) => claimRewards([q.id], false, el)}
                          />
                        );
                      })}

                      {/* クリアボーナス */}
                      <QuestRow
                        title="クリアボーナス"
                        exp={allClearExp()}
                        progress={doneToday.size}
                        target={todayQuests.length}
                        progressText={`${doneToday.size} / ${todayQuests.length}`}
                        done={bonusReady || bonusClaimed}
                        claimed={bonusClaimed}
                        bonus
                        onClaim={(el) => claimRewards([], true, el)}
                      />
                    </div>
                  </div>

                  <BossPanel current={boss.current} previous={boss.previous} onClaim={(w, el) => claimBoss(w, el)} />
                  </div>
                )}

                {/* 戦績タブ */}
                {activeTab === 'stats' && (
                  <div className="space-y-4">
                    <GameStats level={level} exp={exp} maxExp={maxExp} lifeTokens={lifeTokens} protectedDays={protectedDays} logs={logs} tasks={calendarQuests} />
                    <AchievementsPanel stats={achStats} />
                  </div>
                )}

                {/* BGMタブ */}
                {activeTab === 'bgm' && (
                  <div className="bg-[#312117]/90 rounded-3xl p-5 md:p-6 shadow-xl border border-[#fdd69f]/20 space-y-4 md:max-w-lg md:mx-auto">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-white flex items-center gap-2">
                          <Music size={18} className="text-[#fdd69f]" /> ゾーン突入 BGM
                        </h2>
                        <p className="text-xs text-white/65 mt-0.5">曲を押すとすぐ流れます</p>
                      </div>
                      <Equalizer playing={isPlayingBgm} className="scale-125" />
                    </div>

                    {/* 曲の一覧 */}
                    {visibleBgm.length === 0 && <p className="text-xs text-white/60 text-center py-4">今は流せる BGM がありません</p>}
                    <div className="space-y-2">
                      {BGM_TRACKS.filter((t) => visibleBgm.includes(t.id)).map((t) => {
                        const selected = bgmType === t.id;
                        const playing = selected && isPlayingBgm;
                        return (
                          <button
                            key={t.id}
                            onClick={() => playBgmTrack(t.id)}
                            aria-pressed={playing}
                            className={`w-full flex items-center gap-3 p-3 rounded-2xl border text-left transition ${
                              playing
                                ? 'bg-[#fdd69f] border-[#fdd69f] shadow-lg shadow-black/30'
                                : selected
                                  ? 'bg-[#4a3424] border-[#fdd69f]/50'
                                  : 'bg-[#1f140d] border-[#fdd69f]/15 hover:bg-[#4a3424]'
                            }`}
                          >
                            <span
                              className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center ${
                                playing ? 'bg-[#312117] text-[#fdd69f]' : 'bg-[#312117] text-[#fdd69f]/80'
                              }`}
                            >
                              {t.icon}
                            </span>
                            <span className="flex-1 min-w-0">
                              <span className={`block text-sm font-black truncate ${playing ? 'text-[#312117]' : 'text-white'}`}>{bgmName(t.id)}</span>
                              <span className={`block text-[11px] truncate ${playing ? 'text-[#312117]/75' : 'text-white/60'}`}>{bgmDesc(t.id)}</span>
                            </span>
                            <span
                              className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${
                                playing ? 'bg-[#312117] text-[#fdd69f]' : 'bg-[#fdd69f]/10 text-[#fdd69f]'
                              }`}
                            >
                              {playing ? <Pause size={16} /> : <Play size={16} className="ml-0.5" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 再生・停止と音量 */}
                    <div className="bg-[#1f140d] rounded-2xl border border-[#fdd69f]/15 p-3 space-y-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={toggleBgm}
                          disabled={visibleBgm.length === 0}
                          className={`w-12 h-12 shrink-0 rounded-full disabled:opacity-40 flex items-center justify-center transition shadow-lg ${
                            isPlayingBgm ? 'bg-[#4a3424] text-[#fdd69f] border border-[#fdd69f]/60' : 'bg-[#fdd69f] text-[#312117] hover:bg-[#ffe3b8]'
                          }`}
                          aria-label={isPlayingBgm ? 'BGMを停止' : 'BGMを再生'}
                        >
                          {isPlayingBgm ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
                        </button>
                        <div className="min-w-0">
                          <p className="text-[10px] text-white/55">{isPlayingBgm ? '再生中' : '停止中'}</p>
                          <p className="text-sm font-black text-white truncate">{bgmNow}</p>
                        </div>
                      </div>
                      <label className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => setBgmVolume(bgmVolume > 0 ? 0 : 0.6)}
                          className="text-[#fdd69f] shrink-0"
                          aria-label={bgmVolume > 0 ? 'ミュート' : 'ミュート解除'}
                        >
                          {bgmVolume > 0 ? <Volume2 size={18} /> : <VolumeX size={18} />}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(bgmVolume * 100)}
                          onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
                          className="bgm-volume flex-1"
                          aria-label="音量"
                        />
                        <span className="w-9 text-right text-[11px] font-bold text-white/80">{Math.round(bgmVolume * 100)}%</span>
                      </label>
                    </div>

                    <SeSettings theme="game" />

                    <p className="text-[10px] text-white/45 text-center">
                      冒険画面の下にある <Music size={10} className="inline -mt-0.5 text-[#fdd69f]" /> ボタンでも再生・停止できます
                    </p>
                  </div>
                )}

                {/* フレンドタブ */}
                {activeTab === 'friends' && <FriendsPanel uid={uid} onIncomingCount={setFriendRequestCount} />}

                {/* プロフィールタブ */}
                {activeTab === 'profile' && (
                  <div className="bg-[#312117]/90 rounded-3xl p-6 shadow-xl border border-[#fdd69f]/20 space-y-4">
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <User size={18} className="text-[#fdd69f]" /> プロフィール
                    </h2>

                    <div className="p-4 bg-[#1f140d] rounded-2xl border border-[#fdd69f]/15 space-y-3 text-xs">
                      <div className="space-y-1.5">
                        <span className="text-white/50">プレイヤー名</span>
                        {uid && onRenamePlayer ? (
                          <PlayerNameEditor name={shownName} onSave={onRenamePlayer} />
                        ) : (
                          <div>
                            <p className="font-bold text-white text-sm">{shownName}</p>
                            <p className="text-[11px] text-white/45">ログインすると名前を決められます</p>
                          </div>
                        )}
                      </div>
                      <div className="flex justify-between">
                        <span className="text-white/50">参加者ID:</span>
                        <span className="font-mono font-bold text-white">{getParticipantId() || '未入力'}</span>
                      </div>
                      <div className="space-y-1.5">
                        <span className="text-white/50">アカウントID（フレンド追加に使います）</span>
                        {uid ? <AccountIdCopy uid={uid} /> : <p className="text-white/45">ログインすると表示されます</p>}
                      </div>
                    </div>

                    <SceneryPicker level={level} current={scenery.id} onPick={pickScenery} />

                    <div className="space-y-2 pt-2">
                      <HelpButton
                        theme="game"
                        mode="gamified"
                        onTour={startGuide}
                        className="w-full py-3 bg-[#1f140d] hover:bg-[#4a3424] text-white font-bold rounded-2xl transition text-xs flex items-center justify-center gap-2 border border-[#fdd69f]/20"
                      />
                      <button
                        onClick={() => {
                          if (isActive) {
                            showAlert('計測中はモードを変更できません。一度一時停止してください。');
                            return;
                          }
                          onResetMode?.();
                        }}
                        className="w-full py-3 bg-[#1f140d] hover:bg-[#4a3424] text-white font-bold rounded-2xl transition text-xs flex items-center justify-center gap-2 border border-[#fdd69f]/15"
                      >
                        <RefreshCw size={16} />
                        モードを再選択する（スタート画面へ）
                      </button>

                      <ContactForm
                        theme="game"
                        uid={uid}
                        buttonClassName="w-full py-3 bg-[#1f140d] hover:bg-[#4a3424] text-white font-bold rounded-2xl transition text-xs flex items-center justify-center gap-2 border border-[#fdd69f]/15"
                      />

                      {user && (
                        <button
                          onClick={async () => {
                            if (isActive) {
                              showAlert('計測中はログアウトできません。一度一時停止してください。');
                              return;
                            }
                            if (!(await showConfirm('ログアウトしますか？', { okLabel: 'ログアウト' }))) return;
                            try {
                              await signOut(auth);
                            } catch (error) {
                              console.error('ログアウトエラー:', error);
                              showAlert('ログアウトできませんでした。通信状態を確認してください');
                            }
                          }}
                          className="w-full py-3 bg-red-900/30 hover:bg-red-900/50 text-red-200 font-bold rounded-2xl transition text-xs flex items-center justify-center gap-2 border border-red-400/30"
                        >
                          <LogOut size={16} />
                          ログアウト
                        </button>
                      )}
                    </div>
                  </div>
                )}

          </main>
        </div>
      )}

      {/* モバイル用ボトムナビゲーション */}
      <nav data-guide="tabs" className="md:hidden fixed bottom-0 left-0 right-0 bg-[#312117]/90 backdrop-blur-md border-t border-[#fdd69f]/20 px-1 py-2 flex items-stretch z-30 [&>button+button]:border-l [&>button+button]:border-[#fdd69f]/20">
        <button onClick={() => setActiveTab('timer')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'timer' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <Sparkles size={16} /> <span>冒険</span>
        </button>
        <button onClick={() => setActiveTab('todo')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'todo' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <span className="relative">
            <CheckSquare size={16} />
            {hasUnclaimedQuest && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-red-500" aria-label="受け取れる報酬あり" />}
          </span>
          <span>クエスト</span>
        </button>
        <button onClick={() => setActiveTab('stats')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'stats' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <BarChart2 size={16} /> <span>戦績</span>
        </button>
        <button onClick={() => setActiveTab('bgm')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'bgm' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <Music size={16} /> <span>BGM</span>
        </button>
        <button onClick={() => setActiveTab('friends')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'friends' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <span className="relative">
            <Users size={16} />
            {hasFriendRequests && <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-red-500" aria-label="フレンド申請あり" />}
          </span>
          <span>フレンド</span>
        </button>
        <button onClick={() => setActiveTab('profile')} className={`flex-1 min-w-0 flex flex-col items-center gap-1 py-2 text-[10px] max-[359px]:text-[9px] max-[359px]:tracking-tighter font-bold whitespace-nowrap ${activeTab === 'profile' ? 'text-[#fdd69f]' : 'text-[#fdd69f]/45'}`}>
          <User size={16} /> <span>プロフィール</span>
        </button>
      </nav>

      {timerFinished && (
        <TimerFinishDialog theme="game" subject={subject} minutes={targetMinutes} onClose={() => setTimerFinished(false)} />
      )}
      <TimerGuardDialogs
        theme="game"
        guard={guard}
        seconds={seconds}
        subject={subject}
        onPause={() => {
          trackEvent('timer_pause', { label: subject, seconds });
          setBestRun(Math.max(bestRun, runSeconds));
          setRunSeconds(0);
          setIsActive(false);
          setActiveTab('timer');
          setTrimOpen(true);
        }}
        onFix={(next, full, resume) => {
          fixTime(next, full, resume);
          setActiveTab('timer');
        }}
      />
      {trimOpen && (
        <TrimTimeDialog
          theme="game"
          seconds={seconds}
          onClose={() => setTrimOpen(false)}
          onFix={(next) => {
            fixTime(next, seconds, false);
            setTrimOpen(false);
          }}
        />
      )}
      {guideTour}
    </div>
  );
};

export default GamifiedApp;