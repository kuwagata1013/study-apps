// BGM の選択・再生・停止をまとめたフック（行動データの記録も行う）
import { useEffect, useState } from 'react';
import { getBgmVolume, playBgm, setBgmVolume, stopBgm, type BgmId } from './bgm';
import { trackEvent } from './researchEvents';
import { useBgmTracking } from './useResearchTracking';
import { showAlert } from './dialog';
import { getOverride, soundVariant, useSoundOverrides } from './sounds';

export const useBgm = <T extends string>(initial: T, sources: Record<T, BgmId>) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [track, setTrack] = useState<T>(initial);

  // 管理者が差し替えた曲なら、その版も記録する
  useSoundOverrides();
  const variantOf = (id: T) => soundVariant(`bgm_${sources[id]}`);
  // 管理者が一覧から削除した曲は出さない
  const visibleTracks = (Object.keys(sources) as T[]).filter((id) => !getOverride(`bgm_${sources[id]}`)?.off);
  const hidden = !visibleTracks.includes(track);
  useEffect(() => {
    if (!hidden) return;
    // 選んでいた曲が削除されたら止めて、残っている最初の曲にする（1曲もなければ選ばないまま）
    stopBgm();
    setIsPlaying(false);
    if (visibleTracks.length > 0) setTrack(visibleTracks[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden]);
  useBgmTracking(isPlaying, track, variantOf(track));

  // 画面を離れたら止める
  useEffect(() => () => stopBgm(), []);

  const start = (id: T) => {
    setIsPlaying(true);
    playBgm(sources[id]).then((ok) => {
      if (!ok) {
        setIsPlaying(false);
        showAlert('BGMを再生できませんでした。端末の音量やマナーモードを確認して、もう一度お試しください。');
      }
    });
  };

  const toggle = () => {
    if (!isPlaying && hidden) return; // 流せる曲がない
    if (isPlaying) {
      stopBgm();
      setIsPlaying(false);
    } else {
      start(track);
    }
  };

  const select = (id: T) => {
    if (id === track) return;
    trackEvent('bgm_select', { label: id, variant: variantOf(id) });
    setTrack(id);
    if (isPlaying) start(id);
  };

  // 曲を選んですぐ再生（再生中の曲をもう一度押したら停止）
  const playTrack = (id: T) => {
    if (id === track && isPlaying) {
      stopBgm();
      setIsPlaying(false);
      return;
    }
    if (id !== track) {
      trackEvent('bgm_select', { label: id, variant: variantOf(id) });
      setTrack(id);
    }
    start(id);
  };

  // 音量（0〜1）
  const [volume, setVolumeState] = useState(getBgmVolume);
  const setVolume = (v: number) => {
    setBgmVolume(v);
    setVolumeState(v);
  };

  return { isPlaying, track, toggle, select, playTrack, volume, setVolume, visibleTracks };
};
