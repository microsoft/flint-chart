import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { UNEMPLOYMENT } from '../../new-theme-test/probes';

/**
 * Rulers (part c): tick presence, number text, category grids on bands, the last year, faint gridlines.
 * Each chart redraws its candidate's first example the way the house's guide asks.
 */

const rows = <T,>(id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as T[];
const MEDALS = rows<{ Country: string; Medal: string; Count: number }>('medals-grouped');
const POPULATION = rows<{ Country: string; Population: number }>('population');
const JOBLESS = rows<{ Year: number; 'Unemployment (%)': number }>('us-unemployment');

/** A 1px rule on the half pixel, so every gridline renders at one weight. */
const crisp = (v: number) => Math.round(v) + 0.5;

// ---------------------------------------------------------------- tick-presence · Trafford Data Lab

const TRAFFORD = { roboto: 'Roboto, Arial, sans-serif', open: "'Open Sans', Arial, sans-serif", grey: '#757575' };
const SET2 = ['#66C2A5', '#FC8D62', '#8DA0CB'];

function TraffordMedals() {
  const W = 400, H = 330;
  const m = { top: 46, right: 12, bottom: 80, left: 58 };
  const countries = [...new Set(MEDALS.map((r) => r.Country))];
  const medals = ['Gold', 'Silver', 'Bronze'];
  const x = d3.scaleBand(countries, [m.left, W - m.right]).paddingInner(0.1).paddingOuter(0.05);
  const sub = d3.scaleBand(medals, [0, x.bandwidth()]).paddingInner(0.06);
  const y = d3.scaleLinear([0, 50], [H - m.bottom, m.top]);
  const color = d3.scaleOrdinal(medals, SET2);
  const text = { fontFamily: TRAFFORD.open, fill: TRAFFORD.grey };
  const textWidth = (label: string) => d3.sum([...label], (ch) => ('iljtfrI'.includes(ch) ? 4 : 7.6));
  const legend = medals.map((medal, i) => ({ medal, w: 16 + textWidth(medal) + (i < medals.length - 1 ? 16 : 0) }));
  const legendWidth = d3.sum(legend, (d) => d.w);
  let lx = (m.left + W - m.right) / 2 - legendWidth / 2;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#fff' }}>
      <text x={m.left} y={22} fontFamily={TRAFFORD.roboto} fontSize={16} fill={TRAFFORD.grey}>Paris 2024 Olympic medals — top nations</text>
      {/* Dotted gridlines start at the plot edge: ticks are omitted, so no solid stub leads into them. */}
      {y.ticks(5).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={crisp(y(v))} y2={crisp(y(v))} stroke={TRAFFORD.grey} strokeWidth={0.8} strokeDasharray="1 3" />
          <text {...text} x={m.left - 8} y={y(v)} dy="0.35em" fontSize={13} textAnchor="end">{v}</text>
        </g>
      ))}
      <text {...text} fontSize={14} transform={`translate(18,${m.top}) rotate(-90)`} textAnchor="end">Count</text>
      {MEDALS.map((r) => (
        <rect key={`${r.Country}-${r.Medal}`} x={x(r.Country)! + sub(r.Medal)!} y={y(r.Count)} width={sub.bandwidth()} height={y(0) - y(r.Count)} fill={color(r.Medal)} fillOpacity={0.8} />
      ))}
      {countries.map((c) => {
        const words = c.length > 10 ? c.split(' ') : [c];
        return (
          <text key={c} {...text} x={x(c)! + x.bandwidth() / 2} y={y(0) + 22} fontSize={13} textAnchor="middle">
            {words.map((w, i) => <tspan key={w} x={x(c)! + x.bandwidth() / 2} dy={i ? 15 : 0}>{w}</tspan>)}
          </text>
        );
      })}
      {legend.map(({ medal, w }) => {
        const at = lx;
        lx += w;
        return (
          <g key={medal} transform={`translate(${at},${H - 18})`}>
            <rect x={0} y={-10} width={11} height={11} fill={color(medal)} fillOpacity={0.8} />
            <text {...text} x={16} y={0} fontSize={13}>{medal}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- number-text-vocabulary · NZZ

const NZZ = {
  serif: "'NZZ Serif', Merriweather, Georgia, serif",
  sans: "'NZZ Sans', 'GT America', 'Libre Franklin', system-ui, sans-serif",
  nacht: '#374e8e',
  grid: '#E6E6E6',
  baseline: '#707070',
  muted: '#707070',
  dark: '#333333',
};
/** Swiss German number text: decimal comma, thin-space grouping from five digits, no unit on the ticks. */
const deCH = d3.formatLocale({ decimal: ',', thousands: '\u2009', grouping: [3], currency: ['', '\u00a0CHF'] });
const deNumber = (v: number) => (Math.abs(v) >= 10000 ? deCH.format(',.1~f')(v) : deCH.format('.1~f')(v));

function NzzUnemployment() {
  const W = 400, H = 320;
  const m = { top: 100, right: 16, bottom: 34, left: 34 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<(typeof UNEMPLOYMENT)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const first = UNEMPLOYMENT[0];
  const last = UNEMPLOYMENT[UNEMPLOYMENT.length - 1];
  const years = [2000, 2005, 2010, 2015, 2023];
  const yearText = (v: number) => (v === 2000 || v === 2023 ? String(v) : String(v).slice(2));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#fff' }}>
      <text x={8} y={26} fontFamily={NZZ.serif} fontSize={20} fontWeight={700} fill="#000">
        <tspan x={8}>Arbeitslosigkeit in den USA</tspan>
        <tspan x={8} dy={25}>wieder tief</tspan>
      </text>
      <text x={8} y={76} fontFamily={NZZ.sans} fontSize={14} fill={NZZ.dark}>Arbeitslosenquote, in Prozent</text>
      {/* Gridlines centred on their right-aligned labels and stopping short of them. */}
      {y.ticks(5).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={W - m.right} y1={crisp(y(v))} y2={crisp(y(v))} stroke={NZZ.grid} strokeWidth={1} />}
          <text x={m.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontFamily={NZZ.sans} fontSize={14} fill={NZZ.muted} style={{ fontVariantNumeric: 'tabular-nums lining-nums' }}>{deNumber(v)}</text>
        </g>
      ))}
      <line x1={m.left} x2={W - m.right} y1={crisp(y(0))} y2={crisp(y(0))} stroke={NZZ.baseline} strokeWidth={1} />
      {years.map((v, i) => (
        <text key={v} x={x(v)} y={y(0) + 22} textAnchor={i === 0 ? 'start' : i === years.length - 1 ? 'end' : 'middle'} fontFamily={NZZ.sans} fontSize={14} fill={NZZ.muted}>{yearText(v)}</text>
      ))}
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={NZZ.nacht} strokeWidth={2} strokeLinejoin="round" />
      {[first, last].map((d, i) => (
        <g key={d.Year}>
          <circle cx={x(d.Year)} cy={y(d['Unemployment (%)'])} r={3.4} fill={NZZ.nacht} />
          <text x={x(d.Year) + (i ? 2 : -2)} y={y(d['Unemployment (%)']) + 19} textAnchor={i ? 'end' : 'start'} fontFamily={NZZ.sans} fontSize={14} fill={NZZ.nacht} style={{ fontVariantNumeric: 'tabular-nums lining-nums' }}>
            {deNumber(d['Unemployment (%)'])}
          </text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- category-grid-at-band-centres · Sonos

const SONOS = { font: "'Neue Haas Grotesk Display', 'Helvetica Neue', Helvetica, Arial, sans-serif", red: '#FD4F57', grid: '#BDBDBD' };

function SonosPopulation() {
  const W = 400, H = 340;
  const m = { top: 132, right: 22, bottom: 30, left: 88 };
  const y = d3.scaleBand(POPULATION.map((d) => d.Country), [m.top, H - m.bottom]).paddingInner(0.18).paddingOuter(0.05);
  const x = d3.scaleLinear([0, 1500], [m.left, W - m.right]);
  const text = { fontFamily: SONOS.font, fill: '#000' };
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#fff' }}>
      <text {...text} x={8} y={20} fontSize={14} fontWeight={900} letterSpacing={0.5}>SONOS</text>
      <text {...text} x={8} y={54} fontSize={26} fontWeight={700}>
        <tspan x={8}>Most populous countries,</tspan>
        <tspan x={8} dy={30}>2023 (millions)</tspan>
      </text>
      <text {...text} x={8} y={108} fontSize={13}>Population</text>
      {/* Dotted value rules behind the bars; no category rule runs along any bar. */}
      {x.ticks(3).map((v) => (
        <g key={v}>
          <line x1={crisp(x(v))} x2={crisp(x(v))} y1={m.top} y2={H - m.bottom} stroke={SONOS.grid} strokeWidth={1} strokeDasharray="1 3" />
          <text {...text} x={x(v)} y={H - 10} fontSize={11} textAnchor="middle">{d3.format(',')(v)}</text>
        </g>
      ))}
      {POPULATION.map((d) => (
        <g key={d.Country}>
          <rect x={x(0)} y={y(d.Country)} width={x(d.Population) - x(0)} height={y.bandwidth()} fill={SONOS.red} />
          <text {...text} x={m.left - 8} y={y(d.Country)! + y.bandwidth() / 2} dy="0.35em" fontSize={11} textAnchor="end">{d.Country}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- last-year-unlabelled · Urban Institute

const URBAN = { font: 'Lato, Arial, sans-serif', cyan: '#1696D2', grid: '#DEDDDD' };

/** Round year steps, plus the first and last observation; a round step too close to the last is dropped. */
function yearTicks(first: number, last: number, step: number, minGap: number) {
  const round = d3.range(Math.ceil(first / step) * step, last + 1, step).filter((v) => v !== first && v !== last);
  return [first, ...round.filter((v) => v - first >= minGap && last - v >= minGap), last];
}

function UrbanUnemployment() {
  const W = 400, H = 330;
  const m = { top: 74, right: 14, bottom: 56, left: 28 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<(typeof JOBLESS)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const years = yearTicks(2000, 2023, 5, 3);
  const text = { fontFamily: URBAN.font, fill: '#000' };
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#fff' }}>
      <text {...text} x={8} y={24} fontSize={20} fontWeight={900}>US Unemployment Rate, 2000–2023 (%)</text>
      <text {...text} x={8} y={m.top - 16} fontSize={12} fontStyle="italic">Unemployment (%)</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={W - m.right} y1={crisp(y(v))} y2={crisp(y(v))} stroke={URBAN.grid} strokeWidth={1} />}
          <text {...text} x={8} y={y(v)} dy="0.35em" fontSize={12}>{v}</text>
        </g>
      ))}
      <path d={line(JOBLESS) ?? ''} fill="none" stroke={URBAN.cyan} strokeWidth={2} strokeLinejoin="round" />
      <line x1={m.left} x2={W - m.right} y1={crisp(y(0))} y2={crisp(y(0))} stroke="#000" strokeWidth={1} />
      {/* The last observation, 2023, is labelled with an outside tick like every other year. */}
      {years.map((v) => (
        <g key={v}>
          <line x1={crisp(x(v))} x2={crisp(x(v))} y1={y(0)} y2={y(0) + 5} stroke="#000" strokeWidth={1} />
          <text {...text} x={x(v)} y={y(0) + 19} fontSize={12} textAnchor="middle">{v}</text>
        </g>
      ))}
      <text {...text} x={(m.left + W - m.right) / 2} y={H - 14} fontSize={12} fontStyle="italic" textAnchor="middle">Year</text>
    </svg>
  );
}

// ---------------------------------------------------------------- faint-gridlines · Microsoft (Fluent)

const FLUENT = {
  font: "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif",
  primary: '#323130',
  secondary: '#605E5C',
  tertiary: '#A19F9D',
  grid: '#EDEBE9',
  blue: '#637CEF',
};

/** A rule a whole number of device pixels wide, snapped to the pixel grid whatever the chart's scale. */
const hairline = (devicePixels: number) => ({
  strokeWidth: devicePixels / (typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1),
  vectorEffect: 'non-scaling-stroke' as const,
  shapeRendering: 'crispEdges' as const,
});

function FluentUnemployment() {
  const W = 400, H = 320;
  const m = { top: 70, right: 14, bottom: 34, left: 40 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<(typeof JOBLESS)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const majors = y.ticks(5);
  const step = majors[1] - majors[0];
  const minors = majors.slice(0, -1).map((v) => v + step / 2);
  const text = { fontFamily: FLUENT.font };
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#fff' }}>
      <text {...text} x={8} y={26} fontSize={20} fontWeight={600} fill={FLUENT.primary}>US unemployment rate, 2000–2023 (%)</text>
      <text {...text} x={8} y={46} fontSize={11} fill={FLUENT.primary}>UNEMPLOYMENT (%)</text>
      {/* Minor lines in the major grid's ink at a lighter weight; every rule snapped to the half pixel. */}
      {minors.map((v) => (
        <line key={`minor-${v}`} x1={m.left} x2={W - m.right} y1={crisp(y(v))} y2={crisp(y(v))} stroke={FLUENT.grid} {...hairline(1)} />
      ))}
      {majors.map((v, i) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={W - m.right} y1={crisp(y(v))} y2={crisp(y(v))} stroke={FLUENT.grid} {...hairline(2)} />}
          <text {...text} x={m.left - 8} y={y(v)} dy="0.35em" fontSize={12} textAnchor="end" fill={FLUENT.secondary}>{i === majors.length - 1 ? `${v}%` : v}</text>
        </g>
      ))}
      <path d={line(JOBLESS) ?? ''} fill="none" stroke={FLUENT.blue} strokeWidth={1.5} strokeLinejoin="round" />
      <line x1={m.left} x2={W - m.right} y1={crisp(y(0))} y2={crisp(y(0))} stroke={FLUENT.secondary} {...hairline(2)} />
      {x.ticks(5).map((v) => (
        <g key={v}>
          <line x1={crisp(x(v))} x2={crisp(x(v))} y1={y(0)} y2={y(0) + 4} stroke={FLUENT.tertiary} {...hairline(2)} />
          <text {...text} x={x(v)} y={y(0) + 19} fontSize={12} textAnchor="middle" fill={FLUENT.secondary}>{v}</text>
        </g>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'tick-presence': {
    caption: 'dotted gridlines that begin at the plot edge, with no tick stub between label and rule, as the guide omits ticks',
    render: () => <TraffordMedals />,
  },
  'number-text-vocabulary': {
    caption: 'Swiss German number text: “3,6” with a decimal comma, plain tick numbers with the unit in the deck',
    render: () => <NzzUnemployment />,
  },
  'category-grid-at-band-centres': {
    caption: 'dotted value rules behind the bars and no category rule through the middle of any bar',
    render: () => <SonosPopulation />,
  },
  'last-year-unlabelled': {
    caption: 'the year axis labels the first and the last observation, 2023, as well as the round years',
    render: () => <UrbanUnemployment />,
  },
  'faint-gridlines': {
    caption: 'minor lines in the major grid’s ink at half its weight, every rule snapped to whole pixels so all render alike',
    render: () => <FluentUnemployment />,
  },
};
