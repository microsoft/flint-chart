import { useState, type CSSProperties } from 'react';
import { siteTheme } from '../../shared/theme';
import {
  SHAPE_CLASSES, SHAPE_RULES, WARN_COMPRESSION, bandToPlot, followRoom, plotInRoom, plotToBand, shapeWindow,
  type ShapeClass, type ShapeRule, type Size,
} from './model';

// The top criterion of the layout (design-layout-plan §4.10, architecture §4): the base sets a window,
// and the plot follows its room fully inside it and slowly past it. Every value here is to be tuned.

const BASES: Array<{ label: string; size: Size }> = [
  { label: '400 × 300', size: { width: 400, height: 300 } },
  { label: '900 × 100 strip', size: { width: 900, height: 100 } },
  { label: '360 × 640 phone', size: { width: 360, height: 640 } },
  { label: '200 × 800 column', size: { width: 200, height: 800 } },
];
const PARAMS: Array<{ key: keyof ShapeRule; label: string; step: number }> = [
  { key: 'lo', label: 'range lo', step: 0.05 },
  { key: 'hi', label: 'range hi', step: 0.05 },
  { key: 'floor', label: 'floor', step: 0.05 },
  { key: 'gammaHi', label: 'γ wide', step: 0.05 },
  { key: 'gammaLo', label: 'γ tall', step: 0.05 },
  { key: 'betaHi', label: 'β wide', step: 0.05 },
  { key: 'betaLo', label: 'β tall', step: 0.05 },
];

/** The curve: plot ratio against room ratio, on log axes, with the range, the window and the floor. */
function Curve({ rule, window, roomRatio, baseRatio, unit }: { rule: ShapeRule; window: { min: number; max: number }; roomRatio: number; baseRatio: number; unit: string }) {
  const W = 520, H = 360, L = 52, R = 14, T = 14, B = 44;
  const lo = Math.min(0.2, rule.floor * 0.8), hi = Math.max(12, rule.hi * 2);
  const span = Math.log(hi / lo);
  const x = (r: number) => L + (Math.log(r / lo) / span) * (W - L - R);
  const y = (r: number) => H - B - (Math.log(r / lo) / span) * (H - T - B);
  const ticks = [0.25, 0.5, 1, 2, 4, 8].filter((t) => t >= lo && t <= hi);
  const points = (win: { min: number; max: number }) => Array.from({ length: 241 }, (_, i) => {
    const r = lo * Math.exp((span * i) / 240);
    return `${x(r).toFixed(1)},${y(followRoom(r, { ...win, ideal: win.min }, rule)).toFixed(1)}`;
  }).join(' ');
  const plot = followRoom(roomRatio, { ...window, ideal: window.min }, rule);
  return (
    <svg width={W} height={H} style={{ fontSize: 11, fontFamily: 'inherit' }} data-shape-curve>
      <rect x={L} y={y(rule.hi)} width={W - L - R} height={y(rule.lo) - y(rule.hi)} fill="#e8f0fe" />
      {(window.min < rule.lo - 1e-6 || window.max > rule.hi + 1e-6) && (
        <rect x={L} y={y(window.max)} width={W - L - R} height={y(window.min) - y(window.max)} fill="none" stroke="#8250df" strokeDasharray="4 3" />
      )}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={T} y2={H - B} stroke="#eceff3" />
          <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#eceff3" />
          <text x={x(t)} y={H - B + 15} textAnchor="middle" fill="#59606a">{t}</text>
          <text x={L - 6} y={y(t) + 4} textAnchor="end" fill="#59606a">{t}</text>
        </g>
      ))}
      <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="none" stroke="#c7ccd3" />
      <line x1={x(lo)} y1={y(lo)} x2={x(hi)} y2={y(hi)} stroke="#9aa1ab" strokeDasharray="2 4" />
      <line x1={L} x2={W - R} y1={y(rule.floor)} y2={y(rule.floor)} stroke="#cf222e" strokeDasharray="5 4" />
      <text x={W - R - 4} y={y(rule.floor) + 14} textAnchor="end" fill="#cf222e">floor {rule.floor}</text>
      <polyline points={points({ min: rule.lo, max: rule.hi })} fill="none" stroke="#9aa1ab" strokeWidth={1.5} />
      <polyline points={points(window)} fill="none" stroke="#2f6fdb" strokeWidth={2.6} />
      <path d={`M${x(baseRatio)},${H - B} l-5,9 h10 z`} fill="#8250df" />
      <text x={x(baseRatio)} y={H - B + 28} textAnchor="middle" fill="#8250df" fontWeight={700}>base</text>
      <line x1={x(roomRatio)} x2={x(roomRatio)} y1={H - B} y2={y(plot)} stroke="#1f2328" strokeDasharray="2 3" />
      <circle cx={x(roomRatio)} cy={y(plot)} r={5} fill="#ffffff" stroke="#1f2328" strokeWidth={1.8} />
      <text x={L + 6} y={T + 14} fill="#2f6fdb" fontWeight={700}>this base&apos;s window: the plot&apos;s ratio</text>
      <text x={L + 6} y={T + 28} fill="#59606a">grey: a base inside the range · dotted: plot = room</text>
      <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fill="#3a3f45">room ratio (the room the furniture leaves){unit}</text>
      <text transform={`translate(14,${(T + H - B) / 2}) rotate(-90)`} textAnchor="middle" fill="#3a3f45">plot ratio{unit}</text>
    </svg>
  );
}

/** The room as a box, the plot in it, and what is left over. */
function Room({ room, plot }: { room: Size; plot: Size }) {
  const scale = Math.min(240 / room.width, 200 / room.height);
  const w = room.width * scale, h = room.height * scale;
  return (
    <svg width={Math.max(w, 60) + 2} height={h + 2}>
      <rect x={1} y={1} width={w} height={h} fill="#fff4e5" stroke="#d4a14a" strokeDasharray="4 3" />
      <rect x={1} y={1} width={plot.width * scale} height={plot.height * scale} fill="#cfe0fb" stroke="#2f6fdb" />
    </svg>
  );
}

export function ShapeWindowSection() {
  const [shapeClass, setShapeClass] = useState<ShapeClass>('measures');
  const [overrides, setOverrides] = useState<Partial<Record<ShapeClass, Partial<ShapeRule>>>>({});
  const [base, setBase] = useState<Size>({ width: 400, height: 300 });
  const [room, setRoom] = useState<Size>({ width: 560, height: 300 });
  const [bands, setBands] = useState(6);
  const rule: ShapeRule = { ...SHAPE_RULES[shapeClass], ...overrides[shapeClass] };
  // A band's rule is per band: the base and the room are read per band through the band count
  // (columns here), and the plot's ratio back from it. Cells are taken on a square grid, so per cell is per plot.
  const perBand = (r: number, c: ShapeClass = shapeClass) => (c === 'band' ? plotToBand(r, bands, 'x') : r);
  const baseRatio = base.width / base.height;
  const window = shapeWindow(rule, perBand(baseRatio));
  const roomRatio = room.width / room.height;
  const bandRatio = followRoom(perBand(roomRatio), window, rule);
  const plotRatio = shapeClass === 'band' ? bandToPlot(bandRatio, bands, 'x') : bandRatio;
  const plot = plotInRoom(room, plotRatio);
  const held = Math.max(roomRatio / plotRatio, plotRatio / roomRatio);
  const spare = 1 - (plot.width * plot.height) / (room.width * room.height);
  const set = (key: keyof ShapeRule, value: number) => setOverrides((previous) => ({ ...previous, [shapeClass]: { ...previous[shapeClass], [key]: value } }));

  const label: CSSProperties = { display: 'grid', gap: 4, fontSize: 13 };
  const cell: CSSProperties = { padding: '3px 8px', borderBottom: `1px solid ${siteTheme.border}`, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
  const r2 = (value: number) => value.toFixed(2);

  return (
    <section style={{ marginBottom: 34 }} data-shape-window>
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>1 · The plot&apos;s shape: the first criterion</h2>
      <p style={{ maxWidth: 920, margin: '0 0 12px', lineHeight: 1.6, fontSize: 14, color: '#3a3f45' }}>
        The base size is a room (plot and furniture), not a shape: it sets the <strong>window</strong> the plot&apos;s ratio may move in.
        The window is the class&apos;s range (by what the axes are, never the chart type), its edge on the base&apos;s side widened toward the
        base at a discount γ — the tall side less, never past a floor. Four stages move the ratio inside it (intrinsic, data, canvas,
        furniture); past its edges the plot follows its room slowly (β). Design: <code>docs/design-layout-plan.md</code> §4.10 and
        architecture §4.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 22px', alignItems: 'end', marginBottom: 12 }}>
        <label style={label}>Class
          <select value={shapeClass} onChange={(e) => setShapeClass(e.target.value as ShapeClass)}>
            {SHAPE_CLASSES.map((c) => <option key={c} value={c}>{SHAPE_RULES[c].label} — {SHAPE_RULES[c].axes}</option>)}
          </select>
        </label>
        <label style={label}>Base (the author&apos;s room)
          <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BASES.map((b) => (
              <button key={b.label} type="button" onClick={() => setBase(b.size)}
                style={{ fontWeight: b.size.width === base.width && b.size.height === base.height ? 700 : 400 }}>{b.label}</button>
            ))}
          </span>
        </label>
        {shapeClass === 'band' && <label style={label}>Columns: {bands}<input type="range" min={2} max={16} value={bands} onChange={(e) => setBands(Number(e.target.value))} /></label>}
        <label style={label}>Room width: {room.width}<input type="range" min={60} max={1200} value={room.width} onChange={(e) => setRoom({ ...room, width: Number(e.target.value) })} /></label>
        <label style={label}>Room height: {room.height}<input type="range" min={40} max={900} value={room.height} onChange={(e) => setRoom({ ...room, height: Number(e.target.value) })} /></label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
        <Curve rule={rule} window={window} roomRatio={perBand(roomRatio)} baseRatio={perBand(baseRatio)} unit={shapeClass === 'band' ? ', per band' : shapeClass === 'cells' ? ', per cell' : ''} />
        <div style={{ display: 'grid', gap: 10, fontSize: 13, minWidth: 280 }}>
          <Room room={room} plot={plot} />
          <div style={{ lineHeight: 1.7 }}>
            <div>Base {base.width} × {base.height} · ratio {r2(baseRatio)}</div>
            <div>Window <strong>{r2(window.min)} – {r2(window.max)}</strong>{(window.min !== rule.lo || window.max !== rule.hi) ? <span style={{ color: '#8250df' }}> (range {rule.lo} – {rule.hi}, widened by the base)</span> : ' (the range)'}</div>
            <div>Room {room.width} × {room.height} · ratio {r2(roomRatio)}</div>
            {shapeClass === 'band' && <div>Per band (length ÷ thickness): room {r2(perBand(roomRatio))} → <strong>{r2(bandRatio)}</strong></div>}
            <div>Plot <strong>{r2(plotRatio)}</strong> · {plot.width} × {plot.height} · {Math.round(spare * 100)}% of the room left over</div>
            {held > WARN_COMPRESSION && (
              <div style={{ background: '#fff8c5', border: '1px solid #d4a72c', borderRadius: 6, padding: '6px 10px', maxWidth: 340 }}>
                <strong>plot-shape:</strong> the plot is held {r2(held)}× from its room&apos;s shape; the spare room goes to the furniture, else is trimmed.
              </div>
            )}
          </div>
          <table style={{ borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr><th style={{ ...cell, textAlign: 'left' }}>{SHAPE_RULES[shapeClass].label}</th><th style={cell}>value</th></tr></thead>
            <tbody>
              {PARAMS.map((p) => (
                <tr key={p.key}>
                  <td style={{ ...cell, textAlign: 'left' }}>{p.label}</td>
                  <td style={cell}><input type="number" step={p.step} min={0.05} value={rule[p.key] as number} onChange={(e) => Number(e.target.value) > 0 && set(p.key, Number(e.target.value))} style={{ width: 64 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {overrides[shapeClass] && <button type="button" onClick={() => setOverrides((previous) => ({ ...previous, [shapeClass]: undefined }))} style={{ justifySelf: 'start' }}>Reset {SHAPE_RULES[shapeClass].label}</button>}
        </div>
      </div>

      <h3 style={{ fontSize: 15, margin: '18px 0 6px' }}>Windows for each base, every class <span style={{ fontWeight: 400, fontSize: 12, color: siteTheme.textMuted }}>(bands per band, {bands} columns; cells per cell)</span></h3>
      <table style={{ borderCollapse: 'collapse', fontSize: 12 }} data-windows>
        <thead><tr><th style={{ ...cell, textAlign: 'left' }}>Base</th>{SHAPE_CLASSES.map((c) => <th key={c} style={cell}>{SHAPE_RULES[c].label}</th>)}</tr></thead>
        <tbody>
          {BASES.map((b) => (
            <tr key={b.label}>
              <td style={{ ...cell, textAlign: 'left' }}>{b.label} ({r2(b.size.width / b.size.height)})</td>
              {SHAPE_CLASSES.map((c) => {
                const win = shapeWindow({ ...SHAPE_RULES[c], ...overrides[c] }, perBand(b.size.width / b.size.height, c));
                return <td key={c} style={cell}>{r2(win.min)} – {r2(win.max)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
