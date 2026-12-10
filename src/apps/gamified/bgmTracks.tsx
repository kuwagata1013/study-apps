// ゲーム版の BGM の曲一覧
import React from 'react';
import { CloudRain, Headphones, Zap } from 'lucide-react';
import { getOverride, soundName } from '../../lib/sounds';

// 研究条件として、ゲーム版で使う曲はこの3曲のまま
export type BgmTrack = 'cyber' | 'lofi' | 'rain';

export const BGM_TRACKS: { id: BgmTrack; name: string; desc: string; icon: React.ReactNode }[] = [
  { id: 'cyber', name: 'サイバー', desc: '電子音のビートで集中モードへ', icon: <Zap size={20} /> },
  { id: 'lofi', name: 'Lo-Fi', desc: 'ゆったりしたビートで落ち着いて', icon: <Headphones size={20} /> },
  { id: 'rain', name: 'ディープ雨', desc: '雨音でまわりの音をかき消す', icon: <CloudRain size={20} /> }
];

// 曲ごとの差し替えの枠（管理画面で差し替えられる）
export const BGM_SLOT: Record<BgmTrack, string> = { cyber: 'bgm_cyber', lofi: 'bgm_lofi', rain: 'bgm_deep_rain' };
// 画面に出す名前（管理者が名前を付けていればその名前）
export const bgmName = (id: BgmTrack) => soundName(BGM_SLOT[id]);
// 説明（差し替えた曲には初期の説明を出さない）
export const bgmDesc = (id: BgmTrack) =>
  getOverride(BGM_SLOT[id]) && !getOverride(BGM_SLOT[id])?.off ? '管理者が用意した曲' : (BGM_TRACKS.find((t) => t.id === id)?.desc ?? '');
