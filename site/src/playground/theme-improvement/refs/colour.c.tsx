import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { EV_SHARE } from '../../new-theme-test/probes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

type EvRow = { Year: number; Country: string; 'EV share (%)': number };
const EV_COUNTRIES = ['Norway', 'China', 'Germany', 'United States'];
const evSeries = (rows: EvRow[]) =>
  EV_COUNTRIES.map((country) => ({ country, rows: rows.filter((r) => r.Country === country).sort((a, b) => a.Year - b.Year) }));

// ------------------------------------------------------------------ WHO: series labels in the AAA text inks

const WHO_FONT = "'Noto Sans', sans-serif";
const WHO_CATEGORY = ['#f4a81d', '#f26829', '#bd53bd', '#6363c0'];
const WHO_CATEGORY_TEXT = ['#754d06', '#9a3709', '#8e2f8e', '#4b4baf'];
const WHO_WEAKER = '#595959';
const WHO_WEAKEST = '#cccccc';

function WhoSeriesTextInk() {
  const width = 400;
  const height = 340;
  const header = 74;
  const m = { top: header + 20, right: 104, bottom: 36, left: 56 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<EvRow>((d) => x(d.Year), (d) => y(d['EV share (%)']));
  const series = evSeries(EV_SHARE);
  const yearLabel = (year: number) => (year === 2018 || year === 2023 ? String(year) : `’${String(year).slice(2)}`);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: WHO_FONT, background: '#ffffff' }}>
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={6} fill="#ffffff" stroke={WHO_WEAKEST} />
      <text x={18} y={34} fontSize={18} fontWeight={700} fill="#000000">Electric-car share of new sales (%)</text>
      <text x={18} y={56} fontSize={16} fill={WHO_WEAKER}>Selected countries, 2018-2023</text>
      <line x1={0.5} x2={width - 0.5} y1={header} y2={header} stroke={WHO_WEAKEST} />
      {[50, 100].map((v) => (
        <line key={v} x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={WHO_WEAKEST} strokeDasharray="2 2" />
      ))}
      {[2018, 2020, 2022, 2023].map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={m.top} y2={y(0)} stroke={WHO_WEAKEST} strokeDasharray="2 2" />
          <text x={x(year)} y={y(0) + 20} fontSize={12} fill={WHO_WEAKER} textAnchor="middle">{yearLabel(year)}</text>
        </g>
      ))}
      {[0, 50, 100].map((v) => (
        <text key={v} x={m.left - 8} y={y(v)} dy="0.35em" fontSize={12} fill={WHO_WEAKER} textAnchor="end">{v === 0 ? '0' : `${v}%`}</text>
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke="#b2b2b2" strokeWidth={2} />
      {series.map((s, i) => (
        <g key={s.country}>
          <path d={line(s.rows) ?? ''} fill="none" stroke={WHO_CATEGORY[i]} strokeWidth={2} />
          {s.rows.map((r) => <circle key={r.Year} cx={x(r.Year)} cy={y(r['EV share (%)'])} r={2.5} fill={WHO_CATEGORY[i]} />)}
        </g>
      ))}
      {series.map((s, i) => {
        const last = s.rows[s.rows.length - 1];
        return (
          <text key={s.country} x={x(last.Year) + 7} y={y(last['EV share (%)'])} dy="0.35em" fontSize={12} fill={WHO_CATEGORY_TEXT[i]}>
            {s.country}
          </text>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ Elastic: filled bubbles, not hollow rings

const EL_FONT = 'Inter, BlinkMacSystemFont, Helvetica, Arial, sans-serif';
const EL_PALETTE = ['#16C5C0', '#A6EDEA', '#61A2FF', '#BFDBFF'];
const EL_GRID = '#E3E8F2';
const EL_SUBDUED = '#516381';
const EL_PARAGRAPH = '#1D2A3E';
const EL_HEADING = '#111C2C';

type Bubble = { Country: string; 'GDP per capita': number; 'Life expectancy': number; 'Population (M)': number; Continent: string };

function ElasticFilledBubbles() {
  const rows = (PREVIEW_CASES.find((c) => c.id === 'gapminder-bubble')?.data ?? []) as Bubble[];
  const continents = Array.from(new Set(rows.map((r) => r.Continent)));
  const color = d3.scaleOrdinal(continents, EL_PALETTE);
  const width = 500;
  const height = 320;
  const legendW = 100;
  const m = { top: 44, right: legendW + 16, bottom: 50, left: 56 };
  const x = d3.scaleLog([1800, 125000], [m.left, width - m.right]);
  const y = d3.scaleLinear([50, 85], [height - m.bottom, m.top]);
  const r = d3.scaleSqrt([0, d3.max(rows, (d) => d['Population (M)']) ?? 1], [0, 14]);
  const xTicks = [2000, 5000, 10000, 20000, 50000, 100000];
  const yTicks = d3.range(50, 86, 5);
  const ordered = [...rows].sort((a, b) => b['Population (M)'] - a['Population (M)']);
  const plotBottom = height - m.bottom;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: EL_FONT, background: '#FFFFFF' }}>
      <text x={m.left - 44} y={20} fontSize={14} fontWeight={600} fill={EL_HEADING}>Gapminder — life expectancy vs income per capita (2018)</text>
      {xTicks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={m.top} y2={plotBottom} stroke={EL_GRID} />
          <text x={x(v)} y={plotBottom + 18} fontSize={10} fill={EL_SUBDUED} textAnchor="middle">{d3.format(',')(v)}</text>
        </g>
      ))}
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={EL_GRID} />
          <text x={m.left - 10} y={y(v)} dy="0.35em" fontSize={10} fill={EL_SUBDUED} textAnchor="end">{v}</text>
        </g>
      ))}
      <line x1={m.left} x2={m.left} y1={m.top} y2={plotBottom} stroke={EL_GRID} />
      <line x1={m.left} x2={width - m.right} y1={plotBottom} y2={plotBottom} stroke={EL_GRID} />
      <text x={(m.left + width - m.right) / 2} y={height - 10} fontSize={12} fontWeight={700} fill={EL_PARAGRAPH} textAnchor="middle">GDP per capita</text>
      <text transform={`translate(${m.left - 38},${(m.top + plotBottom) / 2}) rotate(-90)`} fontSize={12} fontWeight={700} fill={EL_PARAGRAPH} textAnchor="middle">Life expectancy</text>
      {ordered.map((d) => (
        <circle
          key={d.Country}
          cx={x(d['GDP per capita'])}
          cy={y(d['Life expectancy'])}
          r={Math.max(3, r(d['Population (M)']))}
          fill={color(d.Continent)}
          fillOpacity={0.8}
          stroke="#FFFFFF"
          strokeWidth={1}
        />
      ))}
      <g transform={`translate(${width - legendW},${m.top})`}>
        <text x={0} y={0} fontSize={12} fontWeight={700} fill={EL_PARAGRAPH}>Continent</text>
        {continents.map((c, i) => (
          <g key={c} transform={`translate(0,${18 + i * 20})`}>
            <circle cx={5} cy={0} r={5} fill={color(c)} />
            <text x={16} y={0} dy="0.35em" fontSize={12} fill={EL_PARAGRAPH}>{c}</text>
          </g>
        ))}
        <text x={0} y={112} fontSize={12} fontWeight={700} fill={EL_PARAGRAPH}>Population (M)</text>
        {[200, 500, 1500].reduce<{ v: number; cy: number }[]>((acc, v) => {
          const prev = acc[acc.length - 1];
          const cy = prev ? prev.cy + r(prev.v) + r(v) + 6 : 126 + r(v);
          return [...acc, { v, cy }];
        }, []).map(({ v, cy }) => (
          <g key={v}>
            <circle cx={14} cy={cy} r={r(v)} fill={EL_SUBDUED} fillOpacity={0.8} />
            <text x={34} y={cy} dy="0.35em" fontSize={12} fill={EL_PARAGRAPH}>{d3.format(',')(v)}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ Apple: plain lines, a symbol per series, no washes

const AP_FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";
const AP_DISPLAY = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif";
const AP_SYSTEM = ['#007AFF', '#34C759', '#FF9500', '#AF52DE'];
const AP_TICK_LABEL = '#C5C5C7';
const AP_GRID = '#E5E5EA';
const AP_VGRID = '#D1D1D6';
const AP_KEY = '#8A8A8E';
const AP_SYMBOLS = [d3.symbolCircle, d3.symbolSquare, d3.symbolTriangle, d3.symbolDiamond];

function AppleNoWashes() {
  const width = 420;
  const height = 320;
  const m = { top: 52, right: 40, bottom: 66, left: 16 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<EvRow>((d) => x(d.Year), (d) => y(d['EV share (%)']));
  const series = evSeries(EV_SHARE);
  const symbol = (i: number) => d3.symbol(AP_SYMBOLS[i], 36)() ?? '';
  const plotBottom = height - m.bottom;
  const legendY = height - 18;
  let legendX = m.left;
  const legend = series.map((s, i) => {
    const at = legendX;
    legendX += 16 + s.country.length * 6.6 + 16;
    return { ...s, i, at };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: AP_FONT, background: '#FFFFFF' }}>
      <text x={m.left} y={26} fontFamily={AP_DISPLAY} fontSize={17} fontWeight={600} fill="#000000">Electric-vehicle share of new car sales (%)</text>
      {[0, 50, 100].map((v) => (
        <g key={v}>
          <line x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={AP_GRID} />
          <text x={width - m.right + 8} y={y(v)} dy="0.35em" fontSize={12} fill={AP_TICK_LABEL}>{v}</text>
        </g>
      ))}
      {[2018, 2020, 2022].map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={m.top} y2={plotBottom + 5} stroke={AP_VGRID} strokeDasharray="2 2" />
          <text x={x(year) + 4} y={plotBottom + 17} fontSize={12} fill={AP_TICK_LABEL}>{year}</text>
        </g>
      ))}
      {series.map((s, i) => (
        <g key={s.country}>
          <path d={line(s.rows) ?? ''} fill="none" stroke={AP_SYSTEM[i]} strokeWidth={2} strokeLinejoin="round" />
          {s.rows.map((r) => (
            <path key={r.Year} d={symbol(i)} transform={`translate(${x(r.Year)},${y(r['EV share (%)'])})`} fill={AP_SYSTEM[i]} />
          ))}
        </g>
      ))}
      {legend.map((s) => (
        <g key={s.country} transform={`translate(${s.at},${legendY})`}>
          <path d={symbol(s.i)} transform="translate(5,0)" fill={AP_SYSTEM[s.i]} />
          <text x={14} y={0} dy="0.35em" fontSize={12} fill={AP_KEY}>{s.country}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'series-text-ink-unstated': {
    caption: 'lines in the WHO category colours, each end label in its paired AAA text ink (#754d06, #9a3709, #8e2f8e, #4b4baf)',
    render: () => <WhoSeriesTextInk />,
  },
  'hollow-vertex-reaches-scatter': {
    caption: 'bubbles filled in their series colours at 80%, white-edged; the hollow ring stays a line-vertex style',
    render: () => <ElasticFilledBubbles />,
  },
  'washes-pile-up': {
    caption: 'four series drawn as plain lines with a symbol each — no wash once more than two series overlap',
    render: () => <AppleNoWashes />,
  },
};
