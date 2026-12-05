import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

type Row = Record<string, unknown>;
let measureCtx: CanvasRenderingContext2D | null | undefined;
// Text width in the font the browser resolves (an offscreen canvas; nothing is attached to the page).
function textWidth(text: string, size: number, family: string, weight = 400) {
  if (measureCtx === undefined) measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * size * 0.55;
  measureCtx.font = `${weight} ${size}px ${family}`;
  return measureCtx.measureText(text).width;
}

const rowsOf = (id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as Row[];

// ---------------------------------------------------------------- Michelin · ev-share
// The colour-blind-safe set with #FE5BDA (the twin of #FE6DB6) skipped, so the four lines take
// dark teal, teal, pink and purple.

function MichelinEvShare() {
  const FONT = "'Noto Sans', sans-serif";
  const BLACK = '#000000';
  const GREY = '#757575';
  const GRID = '#E6E6E6';
  const COUNTRIES = ['Norway', 'China', 'Germany', 'United States'];
  const INKS = ['#074650', '#009292', '#FE6DB6', '#480091'];
  const rows = rowsOf('ev-share') as { Year: number; Country: string; 'EV share (%)': number }[];
  const width = 500;
  const height = 330;
  const m = { top: 112, right: 20, bottom: 30, left: 44 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<{ Year: number; 'EV share (%)': number }>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  let keyX = 20;
  const key = COUNTRIES.map((name, i) => {
    const at = keyX;
    keyX += 12 + textWidth(name, 11, FONT) + 18;
    return { name, ink: INKS[i], at };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={20} y={34} fontSize={20} fontWeight={700} fill={BLACK}>Electric-vehicle share of new car sales (%)</text>
      <text x={20} y={58} fontSize={13} fill={GREY}>EV share (%)</text>
      {key.map((k) => (
        <g key={k.name} transform={`translate(${k.at},84)`}>
          <circle cx={3} cy={0} r={3} fill={k.ink} />
          <text x={12} y={0} dy="0.35em" fontSize={11} fill={GREY}>{k.name}</text>
        </g>
      ))}
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={m.left - 10} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={11} fill={GREY}>{tick}</text>
        </g>
      ))}
      {d3.range(2018, 2024).map((year) => (
        <text key={year} x={x(year)} y={height - m.bottom + 18} textAnchor="middle" fontSize={11} fill={GREY}>{year}</text>
      ))}
      {COUNTRIES.map((name, i) => (
        <path key={name} d={line(rows.filter((r) => r.Country === name)) ?? ''} fill="none" stroke={INKS[i]} strokeWidth={2} />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Opower · status-polarity
// Energy is lower-is-better: the months that used more are alert red-orange, the savings success green.

const OPOWER_CHANGE: [string, number][] = [
  ['Aug', 18], ['Sep', -12], ['Oct', -24], ['Nov', -9], ['Dec', 31], ['Jan', -15],
  ['Feb', -20], ['Mar', 6], ['Apr', -11], ['May', -17], ['Jun', 9], ['Jul', -6],
];

function OpowerPolarity() {
  const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
  const DARKEST = '#1D1D1D';
  const QUIET = '#666666';
  const GRID = '#E1E1E1';
  const SUCCESS = '#8DC63F';
  const ALERT = '#D8400F';
  const width = 520;
  const height = 340;
  const m = { top: 106, right: 10, bottom: 34, left: 44 };
  const x = d3.scaleBand(OPOWER_CHANGE.map(([month]) => month), [m.left, width - m.right]).paddingInner(0.4).paddingOuter(0.1);
  const y = d3.scaleLinear([-30, 30], [height - m.bottom, m.top]);
  const ticks = [-30, -15, 0, 15, 30];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={14} y={32} fontSize={20} fontWeight={700} fill={DARKEST}>Your use compared to last year</text>
      <text x={14} y={58} fontSize={16} fill={DARKEST}>You used less than last year in 8 of 12 months.</text>
      <text x={14} y={78} fontSize={16} fill={DARKEST}>Change in electricity use, kWh.</text>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={m.left - 12} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={14} fill={QUIET}>{tick > 0 ? `+${tick}` : tick}</text>
        </g>
      ))}
      {OPOWER_CHANGE.map(([month, change]) => (
        <rect key={month} x={x(month)} width={x.bandwidth()} y={y(Math.max(0, change))} height={Math.abs(y(change) - y(0))}
          fill={change > 0 ? ALERT : SUCCESS} />
      ))}
      {OPOWER_CHANGE.map(([month]) => (
        <text key={month} x={x(month)! + x.bandwidth() / 2} y={height - m.bottom + 24} textAnchor="middle" fontSize={14} fill={QUIET}>{month}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- DHL · electricity-mix-area
// Red, black and yellow for the first three sources; the tail steps down a grey ramp, one grey each.

function DhlElectricityMix() {
  const FONT = "Delivery, Frutiger, 'Helvetica Neue', Arial, sans-serif";
  const BLACK = '#191919';
  const MUTED = '#4D4D4D';
  const SOURCES = ['Coal', 'Gas', 'Hydro', 'Nuclear', 'Wind & solar', 'Other'];
  const INKS = ['#D40511', BLACK, '#FFCC00', '#666666', '#999999', '#CCCCCC'];
  const rows = rowsOf('electricity-mix-area') as { Year: number; Source: string; 'Generation (TWh)': number }[];
  const years = [...new Set(rows.map((r) => r.Year))];
  const table = years.map((Year) => {
    const entry: Record<string, number> = { Year };
    const these = rows.filter((r) => r.Year === Year);
    const total = d3.sum(these, (r) => r['Generation (TWh)']);
    these.forEach((r) => { entry[r.Source] = r['Generation (TWh)'] / total; });
    return entry;
  });
  const series = d3.stack<Record<string, number>>().keys(SOURCES)(table);
  const width = 520;
  const height = 330;
  const m = { top: 82, right: 118, bottom: 30, left: 44 };
  const x = d3.scaleLinear([1990, 2020], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 1], [height - m.bottom, m.top]);
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>().x((d) => x(d.data.Year)).y0((d) => y(d[0])).y1((d) => y(d[1]));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={14} y={30} fontSize={18} fontWeight={700} fill={BLACK}>World electricity generation by source,</text>
      <text x={14} y={52} fontSize={18} fontWeight={700} fill={BLACK}>1990–2020 (share)</text>
      {series.map((s, i) => (
        <path key={s.key} d={area(s) ?? ''} fill={INKS[i]} stroke="#FFFFFF" strokeWidth={0.75} strokeLinejoin="round" />
      ))}
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
        <g key={tick}>
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={11} fill={MUTED}>{`${tick * 100}%`}</text>
        </g>
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={BLACK} />
      {years.map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={y(0)} y2={y(0) + 4} stroke={BLACK} />
          <text x={x(year)} y={height - m.bottom + 18} textAnchor="middle" fontSize={11} fill={MUTED}>{year}</text>
        </g>
      ))}
      {[...SOURCES].reverse().map((source, i) => (
        <g key={source} transform={`translate(${width - m.right + 18},${m.top + 6 + i * 20})`}>
          <rect x={0} y={-5} width={10} height={10} fill={INKS[SOURCES.indexOf(source)]} />
          <text x={16} y={0} dy="0.35em" fontSize={11} fill={BLACK}>{source}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- eBay · hatched-tertiary
// The pale tertiary is never a flat block on white: a blue outline and blue hatching hold even a 2% segment.

const EBAY_ELECTRICITY: [string, [number, number, number]][] = [
  ['France', [8, 27, 65]], ['Germany', [45, 52, 3]], ['United States', [60, 22, 18]], ['China', [62, 33, 5]], ['Brazil', [9, 89, 2]],
];

function EbayGenerationMix() {
  const FONT = "'Market Sans', Inter, Arial, sans-serif";
  const INK = '#191919';
  const BLUE = '#0968f6';
  const NAVY = '#002a69';
  const LIGHT = '#d3effe';
  const GRID = '#e5e5e5';
  const HATCH = 'colour-a-ebay-hatch';
  const width = 480;
  const height = 330;
  const m = { top: 52, right: 48, bottom: 72, left: 6 };
  const x = d3.scaleBand(EBAY_ELECTRICITY.map(([c]) => c), [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const barW = 22;
  const inks = [NAVY, BLUE];
  const keys = [{ label: 'Fossil', ink: NAVY }, { label: 'Renewables', ink: BLUE }, { label: 'Nuclear', ink: 'hatch' }];
  let keyX = m.left;
  const key = keys.map((k) => {
    const at = keyX;
    keyX += 17 + textWidth(k.label, 14, FONT) + 20;
    return { ...k, at };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <defs>
        <pattern id={HATCH} patternUnits="userSpaceOnUse" width={5} height={5} patternTransform="rotate(-45)">
          <rect width={5} height={5} fill={LIGHT} />
          <line x1={0.5} y1={0} x2={0.5} y2={5} stroke={BLUE} strokeWidth={1} />
        </pattern>
      </defs>
      <rect width={width} height={height} fill="#ffffff" />
      <text x={m.left} y={26} fontSize={18} fontWeight={700} fill={INK}>Generation mix</text>
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={width - m.right + 10} y={y(tick)} dy="0.35em" fontSize={12} fill={INK}>{`${tick}%`}</text>
        </g>
      ))}
      {EBAY_ELECTRICITY.map(([country, shares]) => {
        const cx = x(country)! + x.bandwidth() / 2;
        let base = 0;
        return (
          <g key={country}>
            {shares.map((share, j) => {
              const lo = base;
              base += share;
              const top = y(base);
              const bottom = y(lo) - (j > 0 ? 2 : 0);
              const h = Math.max(0, bottom - top);
              return j < 2
                ? <rect key={j} x={cx - barW / 2} y={top} width={barW} height={h} rx={2} fill={inks[j]} />
                : <rect key={j} x={cx - barW / 2 + 0.6} y={top + 0.6} width={barW - 1.2} height={Math.max(1, h - 1.2)} rx={2}
                  fill={`url(#${HATCH})`} stroke={BLUE} strokeWidth={1.2} />;
            })}
            <text x={cx} y={height - m.bottom + 20} textAnchor="middle" fontSize={12} fill={INK}>{country}</text>
          </g>
        );
      })}
      {key.map((k) => (
        <g key={k.label} transform={`translate(${k.at},${height - 22})`}>
          {k.ink === 'hatch'
            ? <rect x={0.5} y={-5} width={10} height={10} rx={2} fill={`url(#${HATCH})`} stroke={BLUE} strokeWidth={1} />
            : <rect x={0} y={-5.5} width={11} height={11} rx={2} fill={k.ink} />}
          <text x={17} y={0} dy="0.35em" fontSize={14} fill={INK}>{k.label}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- AWS Cloudscape · severity-palette
// Severity takes the severity palette in rank order, dark red to mustard, with undefined in neutral grey.

const FINDINGS: [string, number, string][] = [
  ['Critical', 32, '#7d2105'], ['High', 24, '#ba2e0f'], ['Medium', 22, '#cc5f21'], ['Low', 14, '#b2911c'], ['Undefined', 8, '#8c8c94'],
];

function CloudscapeSeverity() {
  const FONT = "'Open Sans', 'Helvetica Neue', Roboto, Arial, sans-serif";
  const TEXT = '#0f141a';
  const SECONDARY = '#424650';
  const width = 440;
  const height = 340;
  const cx = width / 2;
  const cy = 162;
  const outer = 98;
  const pie = d3.pie<[string, number, string]>().value((d) => d[1]).sort(null);
  const arc = d3.arc<d3.PieArcDatum<[string, number, string]>>().innerRadius(outer * 0.78).outerRadius(outer).cornerRadius(2).padAngle(0);
  const total = d3.sum(FINDINGS, (d) => d[1]);
  let keyX = 24;
  const key = FINDINGS.map(([label, , ink]) => {
    const at = keyX;
    keyX += 20 + textWidth(label, 14, FONT) + 18;
    return { label, ink, at };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect x={1} y={1} width={width - 2} height={height - 2} rx={16} fill="#ffffff" stroke="#c6c6cd" />
      <text x={24} y={40} fontSize={18} fontWeight={700} fill={TEXT}>Findings severity</text>
      <g transform={`translate(${cx},${cy})`}>
        {pie(FINDINGS).map((slice) => (
          <path key={slice.data[0]} d={arc(slice) ?? ''} fill={slice.data[2]} stroke="#ffffff" strokeWidth={2} />
        ))}
        <text y={-6} textAnchor="middle" fontSize={22} fontWeight={700} fill={TEXT}>{total}</text>
        <text y={20} textAnchor="middle" fontSize={16} fontWeight={700} fill={SECONDARY}>total units</text>
      </g>
      {key.map((k) => (
        <g key={k.label} transform={`translate(${k.at},${height - 30})`}>
          <rect x={0} y={-7} width={14} height={14} fill={k.ink} />
          <text x={20} y={0} dy="0.35em" fontSize={14} fill={TEXT}>{k.label}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'adjacent-inks-too-close': {
    caption: 'the four lines take inks that stay apart (dark teal, teal, pink, purple): the near-twin pink #FE5BDA is skipped',
    render: () => <MichelinEvShare />,
  },
  'signed-meaning-and-one-ink': {
    caption: 'energy is lower-is-better: months that used more are alert red-orange, months that saved are success green',
    render: () => <OpowerPolarity />,
  },
  'overflow-tail-shares-one-ink': {
    caption: 'past red, black and yellow the tail steps down a grey ramp, so Nuclear, Wind & solar and Other each keep their own ink',
    render: () => <DhlElectricityMix />,
  },
  'pale-inks-vanish': {
    caption: 'the pale #d3effe Nuclear segment is outlined and hatched in blue, so even 2–5% slivers and France’s 65% read on white',
    render: () => <EbayGenerationMix />,
  },
  'named-status-sets': {
    caption: 'severity takes the severity palette in rank order (critical dark red → low mustard, undefined grey), total in the centre',
    render: () => <CloudscapeSeverity />,
  },
};
