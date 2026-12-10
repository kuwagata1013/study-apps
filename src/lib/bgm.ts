// BGM の再生（アプリに同梱した MP3 をループ再生する）
// 曲は scripts/make_bgm.cjs で合成したオリジナル音源（著作権の心配なし）
import rain from '../assets/bgm/rain.mp3';
import deepRain from '../assets/bgm/deep_rain.mp3';
import waves from '../assets/bgm/waves.mp3';
import cafe from '../assets/bgm/cafe.mp3';
import lofi from '../assets/bgm/lofi.mp3';
import cyber from '../assets/bgm/cyber.mp3';
import { getOverride, waitForSoundUrl } from './sounds';

// 音のない短い WAV（差し替えた曲の読み込みを待つ間、先に再生の許可だけもらうのに使う）
let silent = '';
const silentUrl = () => {
  if (silent) return silent;
  const n = 800;
  const buf = new ArrayBuffer(44 + n);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n, true);
  str(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  str(36, 'data');
  v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  silent = URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
  return silent;
};

export const BGM_SOURCES = {
  rain,
  deep_rain: deepRain,
  waves,
  cafe,
  lofi,
  cyber
} as const;

export type BgmId = keyof typeof BGM_SOURCES;

// 音量（0〜1）。端末に覚えておく
const VOLUME_KEY = 'bgm_volume';
const DEFAULT_VOLUME = 0.6;
let ducked = false; // タイマーの音が鳴っている間は BGM を小さくする
let audio: HTMLAudioElement | null = null;

export const getBgmVolume = (): number => {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
};

export const setBgmVolume = (v: number) => {
  const vol = Math.min(1, Math.max(0, v));
  if (audio) audio.volume = ducked ? vol * 0.2 : vol;
  try {
    localStorage.setItem(VOLUME_KEY, String(vol));
  } catch {
    // 無視
  }
};

export const duckBgm = (on: boolean) => {
  ducked = on;
  if (audio) audio.volume = getBgmVolume() * (on ? 0.2 : 1);
};

const getAudio = () => {
  if (!audio) {
    audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.volume = getBgmVolume() * (ducked ? 0.2 : 1);
  }
  return audio;
};

// ボタンを押した処理の中で直接呼ぶこと（スマホは操作の直後でないと再生できない）
// 再生できたら true
let request = 0;
export const playBgm = async (id: BgmId): Promise<boolean> => {
  const a = getAudio();
  const mine = ++request;
  // 管理者が差し替えた曲があればそれを流す（読み込み中なら、先に無音で再生を始めて許可をもらい、届いたら切り替える）
  const slot = `bgm_${id}`;
  const override = getOverride(slot);
  const replaced = !!override && !override.off && override.chunks > 0;
  const key = replaced ? `${id}:${override.version}` : id;
  try {
    if (a.dataset.track !== key) {
      if (replaced) {
        let url = override.url;
        if (!url) {
          a.src = silentUrl();
          a.dataset.track = '';
          await a.play().catch(() => {});
          url = (await waitForSoundUrl(slot)) ?? BGM_SOURCES[id];
          if (mine !== request) return true;
        }
        a.src = url;
      } else {
        a.src = BGM_SOURCES[id];
      }
      a.dataset.track = key;
    }
    await a.play();
    return true;
  } catch (e) {
    console.error('BGMの再生に失敗しました:', e);
    return false;
  }
};

export const stopBgm = () => {
  audio?.pause();
};
