import React from 'react';
import { BellRing } from 'lucide-react';
import { playSe, setSeSettings, useSeSettings } from '../lib/sounds';

// 効果音のオン・オフと音量（端末ごと。両モード共通。BGM の画面に置く）
const SeSettings: React.FC<{ theme: 'game' | 'light' }> = ({ theme }) => {
  const v = useSeSettings();
  const game = theme === 'game';
  const box = game ? 'bg-[#1f140d] rounded-2xl border border-[#fdd69f]/15 p-3' : 'bg-gray-50 border border-gray-200 rounded-2xl px-3 py-2.5';
  const text = game ? 'text-white' : 'text-gray-800';
  const sub = game ? 'text-white/55' : 'text-gray-500';
  const accent = game ? 'accent-[#fdd69f]' : 'accent-gray-900';
  const button = game
    ? 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#fdd69f]/10 text-[#fdd69f] disabled:opacity-40'
    : 'px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white border border-gray-200 text-gray-700 disabled:opacity-40';
  return (
    <div className={`${box} space-y-2`}>
      <label className={`flex items-center justify-between gap-3 text-xs font-bold ${text}`}>
        <span className="flex items-center gap-2">
          <BellRing size={16} className={game ? 'text-[#fdd69f]' : 'text-gray-500'} /> 効果音
        </span>
        <input type="checkbox" className={`w-5 h-5 ${accent}`} checked={v.on} onChange={(e) => setSeSettings({ on: e.target.checked })} />
      </label>
      <div className="flex items-center gap-2.5">
        <input
          type="range"
          min={5}
          max={100}
          step={5}
          disabled={!v.on}
          value={Math.round(v.volume * 100)}
          onChange={(e) => setSeSettings({ volume: Number(e.target.value) / 100 })}
          className={`flex-1 min-w-0 ${accent}`}
          aria-label="効果音の音量"
        />
        <button type="button" className={button} disabled={!v.on} onClick={() => void playSe('se_record')}>
          試す
        </button>
      </div>
      <p className={`text-[10px] ${sub}`}>学習の開始・一時停止・記録などで鳴る音です（タイマー終了の音は別に設定できます）</p>
    </div>
  );
};

export default SeSettings;
