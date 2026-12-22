import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { siteTheme } from '../../shared/theme';

export const muted: CSSProperties = { color: siteTheme.textMuted, fontSize: 12, lineHeight: 1.5 };
export const mono: CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11 };
const frame: CSSProperties = { border: `1px solid ${siteTheme.border}`, borderRadius: 6, background: '#fff', overflow: 'auto', position: 'relative' };

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ margin: '0 0 44px' }}>
      <h2 style={{ margin: '0 0 14px', fontSize: 19 }}>{title}</h2>
      {children}
    </section>
  );
}

export function Block({ title, note, controls, children }: { title: string; note?: string; controls?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ borderTop: `1px solid ${siteTheme.border}`, padding: '12px 0 20px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 14 }}>{title}</h3>
        {controls}
      </div>
      {note && <p style={{ ...muted, margin: '0 0 8px', maxWidth: 720 }}>{note}</p>}
      {children}
    </div>
  );
}

export function Row({ children, wrap = false }: { children: ReactNode; wrap?: boolean }) {
  return <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: wrap ? 'wrap' : 'nowrap', overflowX: 'auto', paddingBottom: 4 }}>{children}</div>;
}

export function Pane({ label, children, minWidth = 200 }: { label: string; children: ReactNode; minWidth?: number }) {
  return (
    <div style={{ flex: 'none' }}>
      <div style={{ ...muted, fontSize: 11, marginBottom: 3 }}>{label}</div>
      <div style={{ ...frame, minWidth, minHeight: 120 }}>{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
      {label}
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <span style={{ ...mono, minWidth: 28 }}>{value}</span>
    </label>
  );
}

export function Choice<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (value: T) => void }) {
  return (
    <div style={{ display: 'flex', gap: 4 }}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          style={{
            padding: '3px 10px', border: `1px solid ${siteTheme.border}`, borderRadius: 6, font: 'inherit', fontSize: 12, cursor: 'pointer',
            background: option === value ? siteTheme.text : '#fff', color: option === value ? '#fff' : siteTheme.text,
          }}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/** The value, once it has stopped changing: a slider drag mounts one chart, not one per step. */
export function useSettled<T>(value: T, ms = 200): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

const TYPES = {
  product: 'Category', region: 'Category', series: 'Category', month: 'Date',
  share: 'Percentage', units: 'Count', revenue: 'Revenue', price: 'Price',
};

export function chart(
  chartType: string,
  encodings: Record<string, unknown>,
  values: Record<string, unknown>[],
  extra: Record<string, unknown> = {},
  size = { width: 380, height: 260 },
): ChartAssemblyInput {
  return { data: { values }, semantic_types: TYPES, chart_spec: { chartType, encodings, baseSize: size, ...extra } } as unknown as ChartAssemblyInput;
}
