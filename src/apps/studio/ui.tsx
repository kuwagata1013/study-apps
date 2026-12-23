// ゲーム工房の共通の部品
import React from 'react';

export const cls = { panel: 'gs-panel', input: 'gs-input' };
export const B: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { k?: 'main' | 'sub' | 'danger' | 'quiet' }> = ({ k = 'sub', className = '', ...p }) => <button type="button" className={`gs-btn gs-btn--${k} ${className}`} {...p} />;

export const Field: React.FC<{ label: string; value?: string; children: React.ReactNode; className?: string }> = ({ label, value, children, className = '' }) => (
  <label className={`block ${className}`}>
    {label && <span className="gs-label">{label}{value && <span className="gs-value">{value}</span>}</span>}
    {children}
  </label>
);
export const Text: React.FC<{ label: string; value: string; max?: number; onChange: (v: string) => void }> = ({ label, value, max = 40, onChange }) => (
  <Field label={label}>
    <input className={cls.input} value={value} maxLength={max} onChange={(e) => onChange(e.target.value)} />
  </Field>
);
// つまみ＋数字
export const Slide: React.FC<{ label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <Field label={label} value={`${Number.isInteger(value) ? value : value.toFixed(2)}${unit}`}>
    <input type="range" className="gs-range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </Field>
);
// 数字（−／＋ で増やす）
export const Num: React.FC<{ label: string; value: number; min?: number; max?: number; onChange: (v: number) => void }> = ({ label, value, min = 0, max = 99, onChange }) => {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))));
  return (
    <div>
      {label && <span className="gs-label">{label}</span>}
      <div className="gs-num">
        <button type="button" onClick={() => set(value - 1)} aria-label={`${label || '数'}を減らす`}>−</button>
        <input inputMode="numeric" value={value} aria-label={label || '数'} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)} />
        <button type="button" onClick={() => set(value + 1)} aria-label={`${label || '数'}を増やす`}>＋</button>
      </div>
    </div>
  );
};
export const Select = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; name: string }[]; onChange: (v: T) => void }) => (
  <Field label={label}>
    <select className={cls.input} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.id} value={o.id}>{o.name}</option>
      ))}
    </select>
  </Field>
);
export const Check: React.FC<{ label: string; value: boolean; onChange: (v: boolean) => void }> = ({ label, value, onChange }) => (
  <label className="gs-check">
    <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);
// 透明なところが分かる市松模様
export const checker: React.CSSProperties = { backgroundImage: 'repeating-conic-gradient(#3a2a20 0% 25%, #271a13 0% 50%)', backgroundSize: '16px 16px' };
