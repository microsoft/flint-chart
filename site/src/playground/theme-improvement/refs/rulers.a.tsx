import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { STYLE_GUIDE_THEMES } from '../../new-theme-test/themes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

/** The rows an example's issue chart draws: its gap card's Flint input, or the gallery case. */
function gapRows<T>(house: string, gap: string): T[] {
  const input = STYLE_GUIDE_THEMES.find((t) => t.id === house)?.gaps.find((g) => g.id === gap)?.flint as { data?: { values?: unknown[] } } | undefined;
  return (input?.data?.values ?? []) as T[];
}
const caseRows = <T,>(id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as T[];

/** A rough text width, enough to place labels without measuring the DOM. */
const textWidth = (text: string, size: number, factor = 0.56) => text.length * size * factor;

const comma = d3.format(',');

// ---------------------------------------------------------------- Mailchimp: '$' and 'k' on every tick

const MC_FONT = "Graphik, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MC_INK = '#241C15';
const MC_GREY = '#716C69';
const MC_GRID = '#E9E8E8';
const MC_OCHRE = '#D99536';

function MailchimpRevenue() {
  const rows = gapRows<{ Date: string; Revenue: number }>('mailchimp', 'number-format');
  const W = 440;
  const H = 300;
  const m = { top: 72, right: 22, bottom: 34, left: 52 };
  const x = d3.scaleUtc([new Date('2015-01-01'), new Date('2015-10-01')], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 20000], [H - m.bottom, m.top]);
  const line = d3.line<{ Date: string; Revenue: number }>().x((d) => x(new Date(d.Date))).y((d) => y(d.Revenue));
  const quarters = x.ticks(d3.utcMonth.every(3)!);
  const tickLabel = (v: number) => `$${v === 0 ? '0' : `${v / 1000}k`}`;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: MC_FONT, background: '#fff' }}>
      <text x={16} y={36} fontSize={19} fill={MC_INK}>Revenue</text>
      {[10000, 20000].map((v) => <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={MC_GRID} />)}
      {[0, 10000, 20000].map((v) => (
        <text key={v} x={m.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill={MC_GREY}>{tickLabel(v)}</text>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={MC_OCHRE} strokeWidth={2} strokeLinejoin="round" />
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={MC_INK} strokeWidth={1.5} />
      {quarters.map((d) => (
        <g key={+d} transform={`translate(${x(d)},${y(0)})`}>
          <line y2={5} stroke={MC_INK} strokeWidth={1.5} />
          <text y={18} textAnchor="middle" fontSize={11} fill={MC_INK}>{d.getUTCMonth() === 0 ? d3.utcFormat('%Y')(d) : d3.utcFormat('%b')(d)}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- VTEX: no grid on a line chart

const VT_FONT = "Fabriga, -apple-system, BlinkMacSystemFont, 'Avenir Next', Avenir, 'Helvetica Neue', Helvetica, Roboto, 'Segoe UI', Arial, sans-serif";
const VT_TICK = '#666666';
const VT_TEXT = '#3f3f40';
const VT_ORANGE = '#EE7850';

function VtexUnemployment() {
  const rows = caseRows<{ Year: number; 'Unemployment (%)': number }>('us-unemployment');
  const W = 400;
  const H = 300;
  const m = { top: 52, right: 20, bottom: 30, left: 36 };
  // Inset so the first year clears the 0 at the corner (neither axis draws a line to separate them).
  const x = d3.scaleLinear([2000, 2023], [m.left + 18, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<{ Year: number; 'Unemployment (%)': number }>()
    .x((d) => x(d.Year))
    .y((d) => y(d['Unemployment (%)']))
    .curve(d3.curveMonotoneX);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: VT_FONT, background: '#fff' }}>
      <text x={12} y={26} fontSize={16} fontWeight={700} fill={VT_TEXT}>US unemployment rate, 2000–2023 (%)</text>
      {[0, 5, 10].map((v) => (
        <text key={v} x={m.left - 5} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill={VT_TICK}>{v}</text>
      ))}
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <text key={v} x={x(v)} y={H - m.bottom + 5} dy="0.71em" textAnchor="middle" fontSize={12} fill={VT_TICK}>{v}</text>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={VT_ORANGE} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- Sprout Social: grouped values at the bar ends

const SP_FONT = "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const SP_TEXT = '#364141';
const SP_HEAD = '#273333';
const SP_SUB = '#515E5F';
const SP_GRID = '#DEE1E1';
const SP_ZERO = '#6E797A';
const SP_TEAL = '#08C4B2';

type Pop = { Country: string; Population: number };

function SproutPopulation() {
  const rows = gapRows<Pop>('sprout-social', 'bar-values').slice().sort((a, b) => b.Population - a.Population);
  const W = 440;
  const H = 320;
  const m = { top: 74, right: 40, bottom: 26, left: 92 };
  const x = d3.scaleLinear([0, 1500], [m.left, W - m.right]);
  const y = d3.scaleBand(rows.map((d) => d.Country), [m.top, H - m.bottom]).paddingInner(0.2).paddingOuter(0.1);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: SP_FONT, background: '#fff' }}>
      <text x={14} y={28} fontSize={16} fontWeight={600} fill={SP_HEAD}>India and China hold over a third of humanity</text>
      <text x={14} y={48} fontSize={13} fill={SP_SUB}>Population, millions, 2023</text>
      {x.ticks(3).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={x(v)} x2={x(v)} y1={m.top} y2={H - m.bottom} stroke={SP_GRID} />}
          <text x={x(v)} y={H - m.bottom + 8} dy="0.71em" textAnchor="middle" fontSize={11} fill={SP_SUB}>{comma(v)}</text>
        </g>
      ))}
      {rows.map((d) => (
        <g key={d.Country}>
          <rect x={x(0)} y={y(d.Country)} width={x(d.Population) - x(0)} height={y.bandwidth()} fill={SP_TEAL} />
          <text x={m.left - 8} y={y(d.Country)! + y.bandwidth() / 2} dy="0.32em" textAnchor="end" fontSize={11} fill={SP_SUB}>{d.Country}</text>
          <text x={x(d.Population) + 4} y={y(d.Country)! + y.bandwidth() / 2} dy="0.32em" fontSize={11} fill={SP_TEXT}>{comma(Math.round(d.Population))}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={m.top} y2={H - m.bottom} stroke={SP_ZERO} strokeWidth={1.5} />
    </svg>
  );
}

// ---------------------------------------------------------------- GLA City Intelligence: millions kept as the field's unit

const GLA_FONT = "'Helvetica Neue', Arimo, Arial, sans-serif";
const GLA_HEAD = '#353d42';
const GLA_BODY = '#666666';
const GLA_GRID = '#d8d8d8';
const GLA_BLUE = '#6da7de';

function LondonPopulation() {
  const rows = gapRows<Pop>('london-city-intelligence', 'bar-labels').slice().sort((a, b) => b.Population - a.Population);
  const W = 460;
  const H = 330;
  const m = { top: 96, right: 26, bottom: 14, left: 112 };
  const x = d3.scaleLinear([0, 1500], [m.left, W - m.right]);
  const y = d3.scaleBand(rows.map((d) => d.Country), [m.top, H - m.bottom]).paddingInner(0.2).paddingOuter(0.1);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: GLA_FONT, background: '#fff' }}>
      <text x={14} y={30} fontSize={18} fontWeight={700} fill={GLA_HEAD}>India and China hold over a third of humanity</text>
      <text x={14} y={52} fontSize={14} fill={GLA_HEAD}>Population, millions, 2023</text>
      {[0, 500, 1000, 1500].map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={m.top} y2={H - m.bottom} stroke={GLA_GRID} />
          <text x={x(v)} y={m.top - 8} textAnchor="middle" fontSize={12} fill={GLA_BODY}>{comma(v)}</text>
        </g>
      ))}
      {rows.map((d) => {
        const label = comma(Math.round(d.Population));
        const end = x(d.Population);
        const inside = end - x(0) > textWidth(label, 12) + 10;
        const cy = y(d.Country)! + y.bandwidth() / 2;
        return (
          <g key={d.Country}>
            <text x={14} y={cy} dy="0.32em" fontSize={12} fill={GLA_BODY}>{d.Country}</text>
            <rect x={x(0)} y={y(d.Country)} width={end - x(0)} height={y.bandwidth()} fill={GLA_BLUE} />
            <text x={inside ? end - 5 : end + 5} y={cy} dy="0.32em" textAnchor={inside ? 'end' : 'start'} fontSize={12} fill={inside ? '#ffffff' : GLA_HEAD}>{label}</text>
          </g>
        );
      })}
      <line x1={x(0)} x2={x(0)} y1={m.top} y2={H - m.bottom} stroke={GLA_BODY} strokeWidth={2} />
    </svg>
  );
}

// ---------------------------------------------------------------- GitLab: every day name in full

const GL_FONT = "'GitLab Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";
const GL_TEXT = '#3a383f';
const GL_SUBTLE = '#626168';
const GL_LINE = '#bfbfc3';
const GL_CHEVRON = ['#617ae2', '#b14f18', '#0090b1'];

type WeekRow = { Day: string; Series: string; Value: number };

function GitlabWeek() {
  const rows = gapRows<WeekRow>('gitlab', 'label-truncation');
  const days = Array.from(new Set(rows.map((d) => d.Day)));
  const series = Array.from(new Set(rows.map((d) => d.Series)));
  const W = 440;
  const H = 300;
  const m = { top: 16, right: 18, bottom: 70, left: 64 };
  const x = d3.scalePoint(days, [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 1800], [H - m.bottom, m.top]);
  const k = (v: number) => (v >= 1000 ? `${d3.format('.2~f')(v / 1000)}k` : `${v}`);
  const line = d3.line<WeekRow>().x((d) => x(d.Day)!).y((d) => y(d.Value));
  const legendY = H - 12;
  let legendX = m.left;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: GL_FONT, background: '#fff' }}>
      {d3.range(0, 1801, 300).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={GL_LINE} />
          <text x={m.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill={GL_SUBTLE}>{k(v)}</text>
        </g>
      ))}
      <text transform={`translate(${16},${(m.top + H - m.bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={700} fill={GL_TEXT}>Value</text>
      {days.map((d) => (
        <g key={d} transform={`translate(${x(d)},${y(0)})`}>
          <line y2={4} stroke={GL_LINE} />
          <text y={8} dy="0.71em" textAnchor="middle" fontSize={12} fill={GL_SUBTLE}>{d}</text>
        </g>
      ))}
      <text x={(m.left + W - m.right) / 2} y={y(0) + 38} textAnchor="middle" fontSize={12} fontWeight={700} fill={GL_TEXT}>Day</text>
      {series.map((s, i) => (
        <path key={s} d={line(rows.filter((d) => d.Series === s)) ?? ''} fill="none" stroke={GL_CHEVRON[i]} strokeWidth={2} strokeLinejoin="round" />
      ))}
      {series.map((s, i) => {
        const at = legendX;
        legendX += 12 + 6 + textWidth(s, 12) + 18;
        return (
          <g key={s} transform={`translate(${at},${legendY})`}>
            <rect y={-2} width={12} height={4} fill={GL_CHEVRON[i]} />
            <text x={18} dy="0.32em" fontSize={12} fill={GL_TEXT}>{s}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- IBM Carbon: one decimal on every tick

const PLEX = "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif";
const COND = "'IBM Plex Sans Condensed', 'Arial Narrow', 'IBM Plex Sans', sans-serif";
const IBM_TEXT = '#161616';
const IBM_TEXT2 = '#525252';
const IBM_GRID = '#e0e0e0';
const IBM_AXIS = '#8d8d8d';
const IBM_PAIR: Record<string, string> = { 'Below average': '#6929c4', 'Above average': '#009d9a' };

type Anomaly = { Decade: string; 'Anomaly (°C)': number; Direction: string };

function CarbonAnomaly() {
  const rows = caseRows<Anomaly>('temp-anomaly');
  const W = 440;
  const H = 330;
  // The headline breaks before its parenthesis, as the issue chart's does, rather than inside it.
  const headline = 'Global temperature anomaly by decade (°C vs 1951–1980)';
  const title = textWidth(headline, 16, 0.55) > W - 28 ? headline.replace(' (', '\n(').split('\n') : [headline];
  const m = { top: 30 + title.length * 22, right: 14, bottom: 74, left: 62 };
  const extent = d3.extent(rows, (d) => d['Anomaly (°C)']) as [number, number];
  const y = d3.scaleLinear(extent, [H - m.bottom, m.top]).nice(5);
  const ticks = y.ticks(5);
  const step = d3.tickStep(y.domain()[0], y.domain()[1], 5);
  const fmt = d3.format(`.${d3.precisionFixed(step)}f`);
  const x = d3.scaleBand(rows.map((d) => d.Decade), [m.left, W - m.right]).paddingInner(0.25).paddingOuter(0.125);
  const bottom = H - m.bottom;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: COND, background: '#fff' }}>
      {title.map((line, i) => (
        <text key={line} x={14} y={30 + i * 21} fontFamily={PLEX} fontSize={16} fontWeight={600} fill={IBM_TEXT}>{line}</text>
      ))}
      {ticks.map((v) => <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={IBM_GRID} />)}
      {rows.map((d) => <line key={d.Decade} x1={x(d.Decade)! + x.bandwidth() / 2} x2={x(d.Decade)! + x.bandwidth() / 2} y1={m.top} y2={bottom} stroke={IBM_GRID} />)}
      {rows.map((d) => {
        const v = d['Anomaly (°C)'];
        return <rect key={d.Decade} x={x(d.Decade)} y={y(Math.max(0, v))} width={x.bandwidth()} height={Math.abs(y(v) - y(0))} fill={IBM_PAIR[d.Direction]} />;
      })}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={IBM_AXIS} />
      <line x1={m.left} x2={m.left} y1={m.top} y2={bottom} stroke={IBM_AXIS} />
      <line x1={m.left} x2={W - m.right} y1={bottom} y2={bottom} stroke={IBM_AXIS} />
      {ticks.map((v) => (
        <text key={v} x={m.left - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill={IBM_TEXT2}>{fmt(v)}</text>
      ))}
      {rows.map((d) => (
        <text key={d.Decade} x={x(d.Decade)! + x.bandwidth() / 2} y={bottom + 6} dy="0.71em" textAnchor="middle" fontSize={12} fill={IBM_TEXT2}>{d.Decade}</text>
      ))}
      <text transform={`translate(${20},${(m.top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontFamily={PLEX} fontSize={12} fill={IBM_TEXT}>Anomaly (°C)</text>
      <text x={(m.left + W - m.right) / 2} y={bottom + 38} textAnchor="middle" fontFamily={PLEX} fontSize={12} fill={IBM_TEXT}>Decade</text>
      {['Below average', 'Above average'].map((name, i) => (
        <g key={name} transform={`translate(${m.left + i * 112},${H - 16})`}>
          <rect y={-6.5} width={13} height={13} fill={IBM_PAIR[name]} />
          <text x={19} dy="0.32em" fontSize={12} fill={IBM_TEXT2}>{name}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'unit-on-ticks-ignored': {
    caption: 'under `unit: everyTick` every tick carries the currency and the k: $0 · $10k · $20k, and nothing is added to the title',
    render: () => <MailchimpRevenue />,
  },
  'omitted-grid-restored': {
    caption: '`grid.measure: omit` taken as final: the line chart has tick labels only, no gridlines, axis lines or ticks',
    render: () => <VtexUnemployment />,
  },
  'bar-values-gone': {
    caption: 'each bar carries its value just past its end, grouped below 10,000 (1,429), with the value axis kept',
    render: () => <SproutPopulation />,
  },
  'millions-recompacted': {
    caption: 'a field already in millions is not compacted again: 1,429 on the bar and 0 · 500 · 1,000 · 1,500 on the scale, the unit once in the deck',
    render: () => <LondonPopulation />,
  },
  'short-labels-cut-or-collide': {
    caption: 'short category names are never ellipsised: Mon … Sun printed in full under their ticks',
    render: () => <GitlabWeek />,
  },
  'mixed-tick-decimals': {
    caption: 'every tick takes the decimals of the ruler’s step: −0.5 · 0.0 · 0.5 · 1.0 · 1.5',
    render: () => <CarbonAnomaly />,
  },
};
