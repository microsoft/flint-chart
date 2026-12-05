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

/** Break a headline into lines no wider than `width`. */
function wrap(text: string, size: number, width: number, factor = 0.56): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, factor) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- Orange: decades flat at 14px, a 2px zero rule

const OR_FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";
const OR_GRID = '#cccccc';
const OR_BELOW = '#5b2f98';
const OR_ABOVE = '#3ba06e';

interface Decade { Decade: string; 'Anomaly (°C)': number; Direction: string }

/** French decimals, as the guide writes them: “0,5”, “−0,5”. */
const frDecimal = (v: number) => (v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',');

/**
 * The temp-anomaly bars as Orange draws them: y labels right-aligned on their #cccccc gridlines, one round
 * increment past the data, a 2px #cccccc rule at zero (the category line deferring to it), every other decade
 * labelled flat at 14px, and an untitled key of outlined squares at 14px below the plot from its left edge.
 */
function OrangeDecades({ rows, title, subtitle }: { rows: Decade[]; title: string; subtitle: string }) {
  const W = 420;
  const titleLines = wrap(title, 18, W - 32, 0.58);
  const top = 20 + titleLines.length * 22 + 18;
  const H = top + 248;
  const m = { top: top + 16, right: 18, bottom: 70, left: 52 };
  const x = d3.scaleBand(rows.map((r) => r.Decade), [m.left, W - m.right]).paddingInner(0.42).paddingOuter(0.21);
  const y = d3.scaleLinear([-0.5, 1.5], [H - m.bottom, m.top]);
  const ticks = [-0.5, 0, 0.5, 1, 1.5];
  // “Skip labels in regular intervals”: every other decade, at the stated size.
  const shown = rows.map((r) => r.Decade).filter((_, i) => i % 2 === 0);
  const keys = [{ label: 'Below average', color: OR_BELOW }, { label: 'Above average', color: OR_ABOVE }];
  let keyX = m.left;
  const keyItems = keys.map((k) => {
    const item = { ...k, x: keyX };
    keyX += 12 + 8 + textWidth(k.label, 14, 0.55) + 24;
    return item;
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: OR_FONT, background: '#fff' }}>
      {titleLines.map((line, i) => (
        <text key={line} x={16} y={30 + i * 22} fontSize={18} fontWeight={700} fill="#000">{line}</text>
      ))}
      <text x={16} y={30 + titleLines.length * 22} fontSize={14} fill="#000">{subtitle}</text>
      {ticks.filter((v) => v !== 0).map((v) => (
        <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={OR_GRID} />
      ))}
      {ticks.map((v) => (
        <text key={v} x={m.left - 10} y={y(v)} dy="0.35em" textAnchor="end" fontSize={14} fill="#000">{frDecimal(v)}</text>
      ))}
      {rows.map((r) => {
        const v = r['Anomaly (°C)'];
        return (
          <rect key={r.Decade} x={x(r.Decade)} width={x.bandwidth()} y={y(Math.max(0, v))} height={Math.abs(y(v) - y(0))}
            fill={r.Direction === 'Below average' ? OR_BELOW : OR_ABOVE} />
        );
      })}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={OR_GRID} strokeWidth={2} />
      {shown.map((d) => (
        <text key={d} x={x(d)! + x.bandwidth() / 2} y={H - m.bottom + 24} textAnchor="middle" fontSize={14} fill="#000">{d}</text>
      ))}
      {keyItems.map((k) => (
        <g key={k.label} transform={`translate(${k.x},${H - 22})`}>
          <rect x={0.5} y={-6.5} width={12} height={12} fill={k.color} stroke="#000" />
          <text x={20} y={0} dy="0.35em" fontSize={14} fill="#000">{k.label}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Semrush: “Jan 1, Jan 5 … Jan 29”

const SR_FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const SR_TEXT = '#191D21';
const SR_LABEL = '#7E8088';
const SR_PALETTE = ['#191D21', '#666BDB', '#38E3B5', '#C18DFF'];

function SemrushTraffic() {
  const rows = gapRows<{ Date: string; Source: string; Visits: number }>('semrush', 'date-ticks');
  const W = 440;
  const H = 300;
  const m = { top: 78, right: 18, bottom: 36, left: 58 };
  const day = (s: string) => new Date(`${s.slice(0, 10)}T00:00Z`);
  const x = d3.scaleUtc([new Date('2024-01-01T00:00Z'), new Date('2024-01-30T00:00Z')], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 100e6], [H - m.bottom, m.top]);
  const sources = Array.from(new Set(rows.map((r) => r.Source)));
  const series = d3.group(rows, (r) => r.Source);
  const line = d3.line<{ Date: string; Visits: number }>().x((d) => x(day(d.Date))).y((d) => y(d.Visits));
  // An even four-day step, every label carrying its month.
  const ticks = d3.range(0, 29, 4).map((i) => new Date(Date.UTC(2024, 0, 1 + i)));
  const label = d3.utcFormat('%b %-d');
  let keyX = 16;
  const keyItems = sources.map((s, i) => {
    const item = { s, color: SR_PALETTE[i], x: keyX };
    keyX += 10 + 6 + textWidth(s, 14, 0.52) + 16;
    return item;
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: SR_FONT, background: '#fff' }}>
      <text x={16} y={28} fontSize={16} fontWeight={700} fill={SR_TEXT}>Traffic by source</text>
      {keyItems.map((k) => (
        <g key={k.s} transform={`translate(${k.x},52)`}>
          <circle cx={5} cy={0} r={5} fill={k.color} />
          <text x={16} y={0} dy="0.35em" fontSize={14} fill={SR_TEXT}>{k.s}</text>
        </g>
      ))}
      {[25e6, 50e6, 75e6, 100e6].map((v) => (
        <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke="#E6EAED" />
      ))}
      {[0, 25e6, 50e6, 75e6, 100e6].map((v) => (
        <text key={v} x={m.left - 16} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={SR_LABEL}>{v === 0 ? '0' : `${v / 1e6}M`}</text>
      ))}
      {sources.map((s, i) => (
        <path key={s} d={line(series.get(s) ?? []) ?? ''} fill="none" stroke={SR_PALETTE[i]} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke="#D1D9DE" />
      {ticks.map((d) => (
        <text key={+d} x={x(d)} y={H - m.bottom + 12} dy="0.71em" textAnchor="middle" fontSize={12} fill={SR_LABEL}>{label(d)}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- London: labels flush left, on their gridlines

const GLA_FONT = "'Helvetica Neue', Arimo, Arial, sans-serif";
const GLA_HEAD = '#353d42';
const GLA_BODY = '#666666';
const GLA_BLUE = '#6da7de';

interface Rate { Year: number; 'Unemployment (%)': number }

function LondonUnemployment() {
  const rows = caseRows<Rate>('us-unemployment');
  const W = 440;
  const H = 300;
  const left = 16;
  const m = { top: 84, right: 22, bottom: 34, left: left + 34 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<Rate>().x((d) => x(d.Year)).y((d) => y(d['Unemployment (%)']));
  const ends = [rows[0], rows[rows.length - 1]];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: GLA_FONT, background: '#fff' }}>
      <text x={left} y={30} fontSize={18} fontWeight={700} fill={GLA_HEAD}>Unemployment spiked twice in two decades</text>
      <text x={left} y={52} fontSize={14} fill={GLA_HEAD}>US unemployment rate, 2000–2023</text>
      {/* Each gridline runs from the block edge, under its label, to the right edge. */}
      {[2, 4, 6, 8, 10].map((v) => (
        <line key={v} x1={left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke="#d8d8d8" />
      ))}
      <line x1={left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={GLA_BODY} strokeWidth={2} />
      {[0, 2, 4, 6, 8, 10].map((v) => (
        <text key={v} x={left} y={y(v) - 4} fontSize={12} fill={GLA_BODY}>{`${v}%`}</text>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={GLA_BLUE} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
      {ends.map((d) => (
        <circle key={d.Year} cx={x(d.Year)} cy={y(d['Unemployment (%)'])} r={4} fill="#fff" stroke={GLA_BLUE} strokeWidth={2} />
      ))}
      {[2000, 2009, 2020].map((v) => (
        <text key={v} x={x(v)} y={H - m.bottom + 18} textAnchor="middle" fontSize={12} fill={GLA_BODY}>{v}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- MinnPost: every line read from a zero floor

const MP_OPEN = "'Open Sans', Helvetica, Arial, 'Lucida Grande', sans-serif";
const MP_MONT = "Montserrat, 'Open Sans', Helvetica, Arial, sans-serif";
const MP_LIGHT = '#BCBCBC';

function MinnPostUnemployment() {
  const rows = caseRows<Rate>('us-unemployment');
  const W = 520;
  const H = 330;
  const m = { top: 84, right: 20, bottom: 40, left: 66 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<Rate>().x((d) => x(d.Year)).y((d) => y(d['Unemployment (%)']));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: MP_OPEN, background: '#fff' }}>
      <text x={16} y={32} fontFamily={MP_MONT} fontSize={20} fontWeight={700} fill="#282828">Unemployment spiked twice in two decades</text>
      <text x={16} y={56} fontSize={14} fill="#404040">U.S. unemployment rate, annual average, 2000–2023.</text>
      {[2, 4, 6, 8, 10].map((v) => (
        <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={MP_LIGHT} strokeDasharray="1 3" />
      ))}
      {d3.range(0, 11, 2).map((v) => (
        <text key={v} x={m.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill="#666666">{v}</text>
      ))}
      <text transform={`translate(${m.left - 40},${(m.top + H - m.bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={700} fill="#676767">
        Unemployment (%)
      </text>
      <path d={line(rows) ?? ''} fill="none" stroke="#0D57A0" strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={MP_LIGHT} />
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <g key={v} transform={`translate(${x(v)},${y(0)})`}>
          <line y2={8} stroke={MP_LIGHT} />
          <text y={22} textAnchor="middle" fontSize={12} fill="#666666">{v}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- IBM Carbon: five rules, 0–100 by 25

const IBM_PLEX = "'IBM Plex Sans', 'Helvetica Neue', Arial, sans-serif";
const IBM_COND = "'IBM Plex Sans Condensed', 'Arial Narrow', 'IBM Plex Sans', sans-serif";
const IBM_TEXT2 = '#525252';
const IBM_FOUR = ['#9f1853', '#fa4d56', '#570408', '#a56eff'];

interface Share { Year: number; Country: string; 'EV share (%)': number }

function CarbonEvShare() {
  const rows = caseRows<Share>('ev-share');
  const W = 400;
  const H = 320;
  const m = { top: 48, right: 18, bottom: 78, left: 62 };
  const x = d3.scaleLinear([2018, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 100], [H - m.bottom, m.top]);
  const countries = Array.from(new Set(rows.map((r) => r.Country)));
  const series = d3.group(rows, (r) => r.Country);
  const line = d3.line<Share>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const yTicks = [0, 25, 50, 75, 100];
  const xTicks = d3.range(2018, 2024);
  let keyX = m.left;
  const keyItems = countries.map((c, i) => {
    const item = { c, color: IBM_FOUR[i], x: keyX };
    keyX += 12 + 6 + textWidth(c, 12, 0.5) + 16;
    return item;
  });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: IBM_COND, background: '#fff' }}>
      <text x={16} y={26} fontFamily={IBM_PLEX} fontSize={16} fontWeight={600} fill="#161616">Electric-vehicle share of new car sales (%)</text>
      {yTicks.filter((v) => v > 0).map((v) => (
        <line key={v} x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke="#e0e0e0" />
      ))}
      {xTicks.filter((v) => v > 2018).map((v) => (
        <line key={v} x1={x(v)} x2={x(v)} y1={m.top} y2={H - m.bottom} stroke="#e0e0e0" />
      ))}
      <line x1={m.left} x2={m.left} y1={m.top} y2={H - m.bottom} stroke="#8d8d8d" />
      <line x1={m.left} x2={W - m.right} y1={H - m.bottom} y2={H - m.bottom} stroke="#8d8d8d" />
      {yTicks.map((v) => (
        <text key={v} x={m.left - 6} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={IBM_TEXT2}>{v}</text>
      ))}
      {xTicks.map((v) => (
        <text key={v} x={x(v)} y={H - m.bottom + 6} dy="0.71em" textAnchor="middle" fontSize={12} fill={IBM_TEXT2}>{v}</text>
      ))}
      <text transform={`translate(${m.left - 36},${(m.top + H - m.bottom) / 2}) rotate(-90)`} textAnchor="middle" fontFamily={IBM_PLEX} fontSize={12} fill="#161616">EV share (%)</text>
      <text x={(m.left + W - m.right) / 2} y={H - m.bottom + 38} textAnchor="middle" fontFamily={IBM_PLEX} fontSize={12} fill="#161616">Year</text>
      {countries.map((c, i) => (
        <g key={c}>
          <path d={line(series.get(c) ?? []) ?? ''} fill="none" stroke={IBM_FOUR[i]} strokeWidth={1.5} />
          {(series.get(c) ?? []).map((d) => (
            <circle key={d.Year} cx={x(d.Year)} cy={y(d['EV share (%)'])} r={3} fill="#fff" stroke={IBM_FOUR[i]} strokeWidth={1.5} />
          ))}
        </g>
      ))}
      {keyItems.map((k) => (
        <g key={k.c} transform={`translate(${k.x},${H - 16})`}>
          <rect x={0} y={-6} width={12} height={12} rx={2} fill={k.color} />
          <text x={18} y={0} dy="0.35em" fontSize={12} fill={IBM_TEXT2}>{k.c}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'band-labels-shrink': {
    caption: 'every other decade labelled flat at the stated 14px, and the key kept at 14px, rather than all nine shrunk',
    render: () => (
      <OrangeDecades rows={gapRows<Decade>('orange', 'label-angle')} title="Has the world warmed?" subtitle="Every decade since the 1960s" />
    ),
  },
  'date-label-vocabulary': {
    caption: 'short “Jan 1, Jan 5 … Jan 29” ticks at an even four-day step, each with its month',
    render: () => <SemrushTraffic />,
  },
  'label-on-gridline-vocabulary': {
    caption: 'y labels flush left at the block edge, each sitting on its gridline, which runs on under it',
    render: () => <LondonUnemployment />,
  },
  'zero-floor-vocabulary': {
    caption: 'the line read from a 0 floor, the dotted grid every 2 points, as the house asks of every chart',
    render: () => <MinnPostUnemployment />,
  },
  'sparse-rulers-two-intervals': {
    caption: 'five horizontal rules, 0/25/50/75/100, rather than two intervals at 0/50/100',
    render: () => <CarbonEvShare />,
  },
  'baseline-placement-and-ink': {
    caption: 'the 2px #cccccc baseline drawn at zero, where the bars cross, not at the floor or as another gridline',
    render: () => (
      <OrangeDecades rows={caseRows<Decade>('temp-anomaly')} title="Global temperature anomaly by decade (°C vs 1951–1980)" subtitle="Anomaly (°C)" />
    ),
  },
};
