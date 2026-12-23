// ゲーム工房の共通の部品
import React from 'react';

export const cls = {
  panel: 'rounded-2xl border border-neutral-800 bg-black p-4',
  btn: 'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition disabled:opacity-40',
  main: 'bg-sky-600 text-white enabled:hover:bg-sky-500',
  sub: 'bg-neutral-800 text-neutral-200 border border-neutral-700 enabled:hover:bg-neutral-700',
  danger: 'bg-neutral-800 text-red-300 border border-neutral-700 enabled:hover:bg-red-950',
  input: 'w-full rounded-lg border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-sm text-white'
};
export const B: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { k?: 'main' | 'sub' | 'danger' }> = ({ k = 'sub', className = '', ...p }) => <button type="button" className={`${cls.btn} ${cls[k]} ${className}`} {...p} />;

export const Field: React.FC<{ label: string; children: React.ReactNode; className?: string }> = ({ label, children, className = '' }) => (
  <label className={`block space-y-1 ${className}`}>
    <span className="block text-[11px] font-bold text-neutral-400">{label}</span>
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
  <Field
    label={`${label}　${Number.isInteger(value) ? value : value.toFixed(2)}${unit}`}
  >
    <input type="range" className="w-full accent-sky-500" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
  </Field>
);
// 数字（−／＋ で増やす）
export const Num: React.FC<{ label: string; value: number; min?: number; max?: number; onChange: (v: number) => void }> = ({ label, value, min = 0, max = 99, onChange }) => {
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))));
  return (
    <div className="space-y-1">
      {label && <span className="block text-[11px] font-bold text-neutral-400">{label}</span>}
      <div className="flex w-[104px] items-stretch overflow-hidden rounded-lg border border-neutral-700">
        <button type="button" className="w-8 bg-neutral-800 text-white hover:bg-neutral-700" onClick={() => set(value - 1)} aria-label={`${label || '数'}を減らす`}>−</button>
        <input className="w-10 bg-neutral-900 text-center text-sm text-white" inputMode="numeric" value={value} aria-label={label || '数'} onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)} />
        <button type="button" className="w-8 bg-neutral-800 text-white hover:bg-neutral-700" onClick={() => set(value + 1)} aria-label={`${label || '数'}を増やす`}>＋</button>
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
  <label className="flex items-center gap-1.5 py-1 text-xs font-bold text-neutral-200">
    <input type="checkbox" className="h-4 w-4 accent-sky-500" checked={value} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);
// 透明なところが分かる市松模様
export const checker: React.CSSProperties = { backgroundImage: 'repeating-conic-gradient(#3f3f46 0% 25%, #27272a 0% 50%)', backgroundSize: '16px 16px' };
