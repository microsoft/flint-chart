import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { UNEMPLOYMENT } from '../../new-theme-test/probes';
import material from '../../new-theme-test/themes/material';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

type Unemployment = (typeof UNEMPLOYMENT)[number];
const unemployment = (d: Unemployment) => d['Unemployment (%)'];

// ---------------------------------------------------------------- shared data

/** The gallery's electricity-mix-area rows, as shares of each year's total. */
interface MixRow { Year: number; Source: string; 'Generation (TWh)': number }
const MIX = (PREVIEW_CASES.find((c) => c.id === 'electricity-mix-area')!.data as unknown as MixRow[]);
const MIX_YEARS = [...new Set(MIX.map((d) => d.Year))];
const MIX_SOURCES = ['Coal', 'Gas', 'Hydro', 'Nuclear', 'Wind & solar', 'Other'];
const MIX_WIDE = MIX_YEARS.map((Year) => Object.fromEntries([
  ['Year', Year],
  ...MIX.filter((d) => d.Year === Year).map((d) => [d.Source, d['Generation (TWh)']]),
]) as Record<string, number>);
// Coal on top, Other at the base, as the issue chart stacks them.
const mixStack = d3.stack<Record<string, number>>().keys([...MIX_SOURCES].reverse()).offset(d3.stackOffsetExpand)(MIX_WIDE);
const MIX_TITLE = 'World electricity generation by source, 1990–2020 (share)';

// ---------------------------------------------------------------- The Economist

const ECON_FONT = "'Econ Sans Cnd', 'Helvetica Neue', Arial, sans-serif";
const ECON_TITLE_FONT = "'Econ Sans', 'Helvetica Neue', Arial, sans-serif";
const ECON_RED = '#E3120B';
const ECON_INK = '#0C0C0C';
const ECON_GRID = '#B7C6CF';
const ECON_SOURCE = '#758D99';
const ECON_PALETTE = ['#006BA2', '#3EBCD2', '#EBB434', '#379A8B', '#DB444B', '#9A607F'];
/** Years abbreviated after the first full one ('2000 05 10'), a new century spelled out. */
const econYear = (v: number, first: number) => (v === first || v % 100 === 0 ? String(v) : String(v).slice(2));

/** Tab, bold headline and regular deck, flush left. */
function EconHead({ lines, deck, left }: { lines: string[]; deck: string; left: number }) {
  return (
    <g>
      <rect x={left} y={0} width={26} height={9} fill={ECON_RED} />
      {lines.map((line, i) => (
        <text key={line} x={left} y={34 + i * 21} fontFamily={ECON_TITLE_FONT} fontSize={17} fontWeight={700} fill={ECON_INK}>{line}</text>
      ))}
      <text x={left} y={34 + lines.length * 21 - 1} fontSize={14} fill={ECON_INK}>{deck}</text>
    </g>
  );
}

/** Horizontal gridlines across the full width, the bare value sitting on each line at the right edge. */
function EconValueAxis({ y, ticks, left, right, zero = true }: { y: d3.ScaleLinear<number, number>; ticks: number[]; left: number; right: number; zero?: boolean }) {
  return (
    <g>
      {ticks.map((v) => (
        <g key={v}>
          {(v !== 0 || !zero) && <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={ECON_GRID} strokeWidth={1} />}
          <text x={right} y={y(v) - 3} textAnchor="end" fontSize={12} fill={ECON_INK}>{v}</text>
        </g>
      ))}
    </g>
  );
}

/** Twice bitten: the deck names the measure, so neither axis carries a title. */
function EconomistUnemployment() {
  const width = 420;
  const left = 14;
  const right = width - 14;
  const plot = { x: left, y: 84, w: right - 30 - left, h: 190 };
  const x = d3.scaleLinear([2000, 2023], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([0, 10], [plot.y + plot.h, plot.y]);
  const line = d3.line<Unemployment>((d) => x(d.Year), (d) => y(unemployment(d)));
  const base = y(0);
  const height = base + 54;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: ECON_FONT, background: '#ffffff' }}>
      <EconHead lines={['Twice bitten']} deck="United States, unemployment rate, %" left={left} />
      <EconValueAxis y={y} ticks={[0, 2, 4, 6, 8, 10]} left={left} right={right} />
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={ECON_PALETTE[0]} strokeWidth={2} strokeLinejoin="round" />
      <line x1={left} x2={x(2023)} y1={base} y2={base} stroke={ECON_INK} strokeWidth={1} />
      {d3.range(2000, 2024).map((v) => {
        const major = v % 5 === 0 || v === 2023;
        return <line key={v} x1={x(v)} x2={x(v)} y1={base} y2={base + (major ? 5 : 3)} stroke={ECON_INK} strokeWidth={0.8} />;
      })}
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <text key={v} x={x(v)} y={base + 20} textAnchor="middle" fontSize={12} fill={ECON_INK}>{econYear(v, 2000)}</text>
      ))}
      <text x={left} y={base + 44} fontSize={11} fill={ECON_SOURCE}>Source: Bureau of Labor Statistics</text>
    </svg>
  );
}

/** The 100% stack: the deck names a share in %, the key sits on top, the ruler is bare 0–100 on the right. */
function EconomistMix() {
  const width = 440;
  const left = 14;
  const right = width - 14;
  const keyTop = 102;
  const keyColW = 132;
  const plot = { x: left, y: keyTop + 52, w: right - 32 - left, h: 190 };
  const x = d3.scaleLinear([1990, 2020], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([0, 100], [plot.y + plot.h, plot.y]);
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>((d) => x(d.data.Year), (d) => y(d[0] * 100), (d) => y(d[1] * 100));
  const color = (source: string) => ECON_PALETTE[MIX_SOURCES.indexOf(source)];
  const base = y(0);
  const height = base + 30;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: ECON_FONT, background: '#ffffff' }}>
      <EconHead lines={['World electricity generation by source,', '1990–2020 (share)']} deck="Share of generation, %" left={left} />
      {MIX_SOURCES.map((source, i) => {
        const kx = left + (i % 3) * keyColW;
        const ky = keyTop + Math.floor(i / 3) * 20;
        return (
          <g key={source}>
            <rect x={kx} y={ky - 9} width={14} height={9} fill={color(source)} />
            <text x={kx + 19} y={ky} fontSize={13} fill={ECON_INK}>{source}</text>
          </g>
        );
      })}
      {mixStack.map((series) => <path key={series.key} d={area(series) ?? ''} fill={color(series.key)} />)}
      <EconValueAxis y={y} ticks={[0, 20, 40, 60, 80, 100]} left={plot.x + plot.w} right={right} />
      <line x1={left} x2={plot.x + plot.w} y1={base} y2={base} stroke={ECON_INK} strokeWidth={1} />
      {d3.range(1990, 2021, 5).map((v) => (
        <line key={v} x1={x(v)} x2={x(v)} y1={base} y2={base + (v % 10 === 0 ? 5 : 3)} stroke={ECON_INK} strokeWidth={0.8} />
      ))}
      {[1990, 2000, 2010, 2020].map((v) => (
        <text key={v} x={x(v)} y={base + 20} textAnchor={v === 1990 ? 'start' : v === 2020 ? 'end' : 'middle'} fontSize={12} fill={ECON_INK}>{econYear(v, 1990)}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- BBC News (bbplot)

const REITH = "'BBC Reith Sans', Helvetica, Arial, sans-serif";
const BBC_BLUE = '#1380A1';
const BBC_INK = '#222222';
const BBC_BASE = '#333333';
const BBC_GRID = '#cbcbcb';

/** The unit rides on the top tick ('10%'); no axis title and no deck, since the headline names the measure. */
function BbcUnemployment() {
  const width = 480;
  const left = 14;
  const plot = { x: 62, y: 104, w: width - 62 - 30, h: 220 };
  const x = d3.scaleLinear([2000, 2023], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([0, 10], [plot.y + plot.h, plot.y]);
  const line = d3.line<Unemployment>((d) => x(d.Year), (d) => y(unemployment(d)));
  const height = plot.y + plot.h + 40;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: REITH, background: '#ffffff' }}>
      {['US unemployment rate,', '2000–2023 (%)'].map((text, i) => (
        <text key={text} x={left} y={32 + i * 33} fontSize={28} fontWeight={700} fill={BBC_INK}>{text}</text>
      ))}
      {[0, 2, 4, 6, 8, 10].map((v) => (
        <g key={v}>
          {v !== 0 && <line x1={plot.x} x2={plot.x + plot.w} y1={y(v)} y2={y(v)} stroke={BBC_GRID} strokeWidth={1} />}
          <text x={plot.x - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={18} fill={BBC_INK}>{v === 10 ? '10%' : v}</text>
        </g>
      ))}
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={BBC_BLUE} strokeWidth={2.2} strokeLinejoin="round" />
      <line x1={plot.x} x2={plot.x + plot.w} y1={y(0)} y2={y(0)} stroke={BBC_BASE} strokeWidth={2.2} />
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <text key={v} x={x(v)} y={y(0) + 28} textAnchor="middle" fontSize={18} fill={BBC_INK}>{v}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Material Design (M2)

const ROBOTO = 'Roboto, Arial, sans-serif';
const MAT_TITLE = '#414549';
const MAT_SUB = '#757575';
const MAT_TICK = '#616164';
const MAT_GRID = '#e8eaed';
const MAT_BASE = '#dadce0';
const MAT_DARK = '#212121';
const MAT_SERIES: [string, string][] = [['High', '#ff5722'], ['Low', '#6200ee']];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

interface TempRow { Month: string; Series: string; 'Temperature (°F)': number }
const TEMPS = material.gaps.find((g) => g.id === 'units-in-subtitle')!.flint!.data.values as unknown as TempRow[];

/** “in Fahrenheit” is the only statement of the measure: no axis title, the degree sign on the top tick. */
function MaterialTemperature() {
  const width = 404;
  const left = 14;
  const plot = { x: left, y: 84, w: 330, h: 200 };
  const x = d3.scaleLinear([0, 11], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([20, 100], [plot.y + plot.h, plot.y]);
  const line = d3.line<TempRow>((d) => x(MONTHS.indexOf(d.Month)), (d) => y(d['Temperature (°F)']));
  const base = y(20);
  const keyY = base + 52;
  const height = keyY + 14;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: ROBOTO, background: '#ffffff' }}>
      <text x={left} y={26} fontSize={18} fill={MAT_TITLE}>Average temperature</text>
      <text x={left} y={52} fontSize={14} fill={MAT_SUB}>in Fahrenheit</text>
      {[20, 40, 60, 80, 100].map((v) => (
        <g key={v}>
          {v !== 20 && <line x1={plot.x} x2={plot.x + plot.w} y1={y(v)} y2={y(v)} stroke={MAT_GRID} strokeWidth={1} />}
          <text x={plot.x + plot.w + 12} y={y(v)} dy="0.35em" fontSize={13} fill={MAT_TICK}>{v === 100 ? '100°' : v}</text>
        </g>
      ))}
      {MAT_SERIES.map(([name, color]) => (
        <path key={name} d={line(TEMPS.filter((d) => d.Series === name)) ?? ''} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      ))}
      <line x1={plot.x} x2={plot.x + plot.w} y1={base} y2={base} stroke={MAT_BASE} strokeWidth={2} />
      {[0, 2, 4, 6, 8, 10].map((i) => (
        <g key={i}>
          <line x1={x(i)} x2={x(i)} y1={base} y2={base + 6} stroke={MAT_BASE} strokeWidth={1} />
          <text x={x(i)} y={base + 22} textAnchor={i === 0 ? 'start' : 'middle'} fontSize={13} fill={MAT_TICK}>{MONTHS[i]}</text>
        </g>
      ))}
      {MAT_SERIES.map(([name, color], i) => (
        <g key={name} transform={`translate(${left + i * 82},${keyY})`}>
          <rect x={0} y={-6} width={16} height={3} fill={color} />
          <text x={26} y={0} fontSize={13} fill={MAT_DARK}>{name}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Morningstar Chart Elements

const MS_FONT = "MorningstarIntrinsic, HelveticaNeue, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MS_INK = '#1A1918';
const MS_GREY = '#7F7D7A';
const MS_DOTS = '#C9C7C4';
// The categorical order, with Other on its reserved yellow.
const MS_COLOR: Record<string, string> = { Coal: '#2364B9', Gas: '#B2013C', Hydro: '#125B2F', Nuclear: '#72A1E0', 'Wind & solar': '#6B4EA1', Other: '#F5C72C' };

/** `unit: 'never'` holds on the normalised ruler: bare 0–100 hanging under the column's rules, the % in the rotated title. */
function MorningstarMix() {
  const width = 560;
  const col = 66;
  const plot = { x: 12 + col, y: 56, w: 310, h: 220 };
  const legend = { x: plot.x + plot.w + 14, w: 148 };
  const x = d3.scaleLinear([1990, 2020], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([0, 100], [plot.y + plot.h, plot.y]);
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>((d) => x(d.data.Year), (d) => y(d[0] * 100), (d) => y(d[1] * 100));
  const base = y(0);
  const height = base + 56;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: MS_FONT, background: '#ffffff' }}>
      <text x={12} y={28} fontSize={18} fontWeight={500} fill={MS_INK}>{MIX_TITLE}</text>
      {mixStack.map((series) => <path key={series.key} d={area(series) ?? ''} fill={MS_COLOR[series.key]} stroke="#ffffff" strokeWidth={2} strokeLinejoin="round" />)}
      {[0, 20, 40, 60, 80, 100].map((v) => (
        <g key={v}>
          <line x1={plot.x - col + 18} x2={plot.x - 8} y1={y(v)} y2={y(v)} stroke={MS_INK} strokeWidth={1} />
          <text x={plot.x - 8} y={v === 0 ? y(v) - 4 : y(v) + 16} textAnchor="end" fontSize={14} fontWeight={300} fill={MS_INK}>{v}</text>
          {v !== 0 && v !== 100 && <line x1={plot.x} x2={plot.x + plot.w} y1={y(v)} y2={y(v)} stroke={MS_DOTS} strokeWidth={1} strokeDasharray="1 3" />}
        </g>
      ))}
      <text transform={`translate(${plot.x - col + 13},${base}) rotate(-90)`} fontSize={13} fontWeight={300} fill={MS_GREY}>Share %</text>
      <line x1={plot.x} x2={plot.x + plot.w} y1={plot.y} y2={plot.y} stroke={MS_INK} strokeWidth={1} />
      <line x1={plot.x} x2={plot.x + plot.w} y1={base} y2={base} stroke={MS_INK} strokeWidth={1} />
      {[1990, 2000, 2010, 2020].map((v) => (
        <text key={v} x={x(v)} y={base + 20} textAnchor={v === 2020 ? 'end' : 'start'} fontSize={14} fontWeight={300} fill={MS_INK}>{v}</text>
      ))}
      <text x={plot.x + 1} y={base + 40} fontSize={14} fontWeight={300} fill={MS_GREY}>Year</text>
      <line x1={legend.x} x2={legend.x + legend.w} y1={plot.y} y2={plot.y} stroke={MS_INK} strokeWidth={1} />
      <line x1={legend.x} x2={legend.x + legend.w} y1={base} y2={base} stroke={MS_INK} strokeWidth={1} />
      {MIX_SOURCES.map((source, i) => (
        <g key={source} transform={`translate(${legend.x},${plot.y + 22 + i * 24})`}>
          <rect x={0} y={-11} width={12} height={12} fill={MS_COLOR[source]} />
          <text x={18} y={0} fontSize={14} fontWeight={300} fill={MS_INK}>{source}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'omit-falls-back-to-axis': {
    caption: 'the deck “United States, unemployment rate, %” is the only statement of the measure: no axis title on either axis, bare values on the right',
    render: () => <EconomistUnemployment />,
  },
  'normalised-area-raw-unit': {
    caption: 'the 100% stack is named as a share: the deck reads “Share of generation, %” over a bare 0–100 ruler, never TWh',
    render: () => <EconomistMix />,
  },
  'unit-tick-rule-inert': {
    caption: '`unit: lastTick` drawn: the top tick reads “10%”, no axis title and no unit-only deck',
    render: () => <BbcUnemployment />,
  },
  'measure-restates-headline': {
    caption: 'the subtitle “in Fahrenheit” names the measure once: no axis title, the degree sign on the top tick only',
    render: () => <MaterialTemperature />,
  },
  'normalised-percent-ignores-unit': {
    caption: '`unit: never` holds on the normalised ruler: bare 0–100 ticks, the % stated once in the rotated “Share %” title',
    render: () => <MorningstarMix />,
  },
};
