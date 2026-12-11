import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { POPULATION } from '../../new-theme-test/probes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

const caseRows = <T,>(id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as T[];
/** A rough text width, for placing labels without measuring the DOM. */
const textWidth = (text: string, size: number, factor = 0.55) => text.length * size * factor;

/** Spread label centres apart by at least `gap`, keeping them inside [lo, hi]. */
function relax(ys: number[], gap: number, lo: number, hi: number) {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let pass = 0; pass < 20; pass++) {
    for (let k = 1; k < order.length; k++) {
      const overlap = gap - (order[k].y - order[k - 1].y);
      if (overlap > 0) { order[k - 1].y -= overlap / 2; order[k].y += overlap / 2; }
    }
    order[0].y = Math.max(lo, order[0].y);
    order[order.length - 1].y = Math.min(hi, order[order.length - 1].y);
  }
  const out = ys.slice();
  order.forEach(({ y, i }) => { out[i] = y; });
  return out;
}

// ------------------------------------------------------------------ Government of Canada: pie values beside every wedge

const GC_RUBIK = "Rubik, 'Nunito Sans', Calibri, sans-serif";
const GC_NUNITO = "'Nunito Sans', Calibri, sans-serif";
const GC_INK = '#252525';
const GC_SERIES = ['#477C8E', '#ADE18D', '#43BDBC', '#002D42', '#137991'];

function GovCanadaPieValues() {
  const rows = caseRows<{ Browser: string; Share: number }>('browser-pie');
  const width = 470;
  const height = 320;
  const cx = 175;
  const cy = 188;
  const r = 102;
  const arcs = d3.pie<{ Browser: string; Share: number }>().value((d) => d.Share).sort(null)(rows);
  const arc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(0).outerRadius(r);
  const card = { x: 336, y: 92, w: 118, h: 30 + rows.length * 26 };
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <defs>
        <filter id="gc-card-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx={0} dy={1} stdDeviation={2.5} floodColor="#000000" floodOpacity={0.15} />
        </filter>
      </defs>
      <text x={width / 2} y={42} textAnchor="middle" fontFamily={GC_RUBIK} fontSize={24} fill={GC_INK}>Desktop Browser Market Share, 2024</text>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a, i) => (
          <path key={a.data.Browser} d={arc(a) ?? ''} fill={GC_SERIES[i % GC_SERIES.length]} stroke="#ffffff" strokeWidth={1} />
        ))}
        {arcs.map((a) => {
          const mid = (a.startAngle + a.endAngle) / 2;
          const sx = Math.sin(mid);
          const sy = -Math.cos(mid);
          const at = r + 10;
          const anchor = sx > 0.3 ? 'start' : sx < -0.3 ? 'end' : 'middle';
          return (
            <text key={a.data.Browser} x={sx * at} y={sy * at} dy={sy > 0.3 ? '0.9em' : sy < -0.3 ? '-0.1em' : '0.35em'} textAnchor={anchor}
              fontFamily={GC_RUBIK} fontSize={13} fill={GC_INK}>{a.data.Share}%</text>
          );
        })}
      </g>
      <g transform={`translate(${card.x},${card.y})`}>
        <rect width={card.w} height={card.h} rx={4} fill="#ffffff" filter="url(#gc-card-shadow)" />
        <text x={12} y={24} fontFamily={GC_NUNITO} fontSize={14} fill={GC_INK}>Legend</text>
        {rows.map((row, i) => (
          <g key={row.Browser} transform={`translate(12,${44 + i * 26})`}>
            <rect width={12} height={12} y={-10} fill={GC_SERIES[i % GC_SERIES.length]} />
            <text x={20} fontFamily={GC_NUNITO} fontSize={14} fill={GC_INK}>{row.Browser}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ BBC: every value white inside its bar end

const BBC_FONT = "'BBC Reith Sans', Helvetica, Arial, sans-serif";
const BBC_BLUE = '#1380A1';
const BBC_INK = '#222222';
const BBC_BASE = '#333333';
const BBC_GRID = '#cbcbcb';

function BbcValuesInside() {
  const width = 480;
  const height = 320;
  const m = { top: 90, right: 22, bottom: 38, left: 134 };
  const x = d3.scaleLinear([0, 1500], [m.left, width - m.right]);
  const y = d3.scaleBand(POPULATION.map((d) => d.Country), [m.top, height - m.bottom]).paddingInner(0.1);
  const ticks = [0, 500, 1000, 1500];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: BBC_FONT, background: '#ffffff' }}>
      <text x={14} y={36} fontSize={28} fontWeight={700} fill={BBC_INK}>Two population giants</text>
      <text x={14} y={68} fontSize={22} fill={BBC_INK}>Population, millions, 2023</text>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={m.top} y2={height - m.bottom} stroke={BBC_GRID} strokeWidth={1} />
          <text x={x(v)} y={height - m.bottom + 24} textAnchor="middle" fontSize={18} fill={BBC_INK}>{d3.format(',')(v)}</text>
        </g>
      ))}
      {POPULATION.map((d) => (
        <g key={d.Country}>
          <rect x={x(0)} y={y(d.Country)!} width={x(d.Population) - x(0)} height={y.bandwidth()} fill={BBC_BLUE} />
          <text x={m.left - 8} y={y(d.Country)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={18} fill={BBC_INK}>{d.Country}</text>
          <text x={x(d.Population) - 6} y={y(d.Country)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={17} fill="#ffffff">{d3.format(',.0f')(d.Population)}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={m.top} y2={height - m.bottom} stroke={BBC_BASE} strokeWidth={2.2} />
    </svg>
  );
}

// ------------------------------------------------------------------ UNHCR: series-end names in regular type, clear of the stack

const UNHCR_FONT = "Lato, 'Proxima Nova', Arial, sans-serif";
const UNHCR_BLUE = '#0072BC';
const UNHCR_GREY = '#BFBFBF';
const UNHCR_SOURCES = ['Coal', 'Gas', 'Hydro', 'Nuclear', 'Wind & solar', 'Other'];
const UNHCR_FILL: Record<string, string> = { Coal: UNHCR_BLUE, Gas: '#FFC740', Hydro: '#32C189', Nuclear: '#6CD8FD', 'Wind & solar': '#D25A45', Other: '#A097E3' };
/** The guide's AAA text variant of each data colour (purple has none in the guide; a darker step of it stands in). */
const UNHCR_TEXT: Record<string, string> = {
  Coal: '#05568B', Gas: '#684D0B', Hydro: '#1F5741', Nuclear: '#0B5269', 'Wind & solar': '#683229',
  Other: d3.lab('#A097E3').darker(2.4).formatHex(),
};

function UnhcrSeriesEndLabels() {
  type Row = { Year: number; Source: string; 'Generation (TWh)': number };
  const rows = caseRows<Row>('electricity-mix-area');
  const years = Array.from(new Set(rows.map((r) => r.Year))).sort((a, b) => a - b);
  const wide = years.map((Year) => Object.fromEntries([['Year', Year], ...rows.filter((r) => r.Year === Year).map((r) => [r.Source, r['Generation (TWh)']])]) as Record<string, number>);
  const keys = UNHCR_SOURCES.slice().reverse();
  const series = d3.stack<Record<string, number>>().keys(keys).offset(d3.stackOffsetExpand)(wide);
  const width = 420;
  const height = 340;
  const m = { top: 92, right: 86, bottom: 58, left: 46 };
  const x = d3.scaleLinear([years[0], years[years.length - 1]], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 1], [height - m.bottom, m.top]);
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>().x((d) => x(d.data.Year)).y0((d) => y(d[0])).y1((d) => y(d[1]));
  const ends = series.map((s) => { const last = s[s.length - 1]; return y((last[0] + last[1]) / 2); });
  const placed = relax(ends, 14, m.top + 4, height - m.bottom - 4);
  const plotRight = width - m.right;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: UNHCR_FONT, background: '#ffffff' }}>
      <line x1={0} x2={width} y1={0.5} y2={0.5} stroke={UNHCR_BLUE} strokeWidth={0.67} />
      <text x={14} y={30} fontSize={16} fontWeight={700} fill="#000000">
        <tspan x={14}>World electricity generation by source,</tspan>
        <tspan x={14} dy={20}>1990–2020 (share)</tspan>
      </text>
      <text x={14} y={78} fontSize={11} fill="#737373">Share of generation (%)</text>
      {[0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => (
        <g key={v}>
          <line x1={m.left} x2={plotRight} y1={y(v)} y2={y(v)} stroke={UNHCR_GREY} strokeWidth={0.67} />
          <text x={m.left - 6} y={y(v)} dy="0.35em" textAnchor="end" fontSize={11} fill="#262626">{d3.format('.0%')(v)}</text>
        </g>
      ))}
      {series.map((s) => <path key={s.key} d={area(s) ?? ''} fill={UNHCR_FILL[s.key]} />)}
      <line x1={m.left} x2={plotRight} y1={y(0) + 0.5} y2={y(0) + 0.5} stroke="#000000" strokeWidth={1} />
      {d3.range(years[0], years[years.length - 1] + 1, 5).map((year) => (
        <text key={year} x={x(year)} y={y(0) + 18} textAnchor="middle" fontSize={11} fill="#262626">{year}</text>
      ))}
      {series.map((s, i) => (
        <text key={s.key} x={plotRight + 8} y={placed[i]} dy="0.35em" fontSize={11} fontWeight={400} fill={UNHCR_TEXT[s.key]}>{s.key}</text>
      ))}
      <text x={14} y={height - 22} fontSize={9.5} fill="#737373">Source: IEA / Ember global electricity review (approx. shares)</text>
      <text x={14} y={height - 9} fontSize={9.5} fill="#737373">© UNHCR, The UN Refugee Agency</text>
    </svg>
  );
}

// ------------------------------------------------------------------ Datadog: the Top List, names inside and a leading value column

const DD_FONT = "'Noto Sans', NotoSans, 'Lucida Grande', 'Lucida Sans Unicode', sans-serif";
const DD_TEXT = '#1f2137';
const DD_TOP_LIST = '#c1ddfd';

function DatadogTopList() {
  const width = 400;
  const height = 240;
  const format = d3.format(',.0f');
  const column = d3.max(POPULATION, (d) => textWidth(format(d.Population), 13, 0.62)) ?? 0;
  const x0 = 10 + column + 8;
  const x = d3.scaleLinear([0, d3.max(POPULATION, (d) => d.Population) ?? 1], [x0, width - 10]);
  const y = d3.scaleBand(POPULATION.map((d) => d.Country), [8, height - 8]).paddingInner(0.06);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: DD_FONT, background: '#ffffff' }}>
      {POPULATION.map((d) => {
        const mid = y(d.Country)! + y.bandwidth() / 2;
        return (
          <g key={d.Country}>
            <rect x={x0} y={y(d.Country)!} width={x(d.Population) - x0} height={y.bandwidth()} fill={DD_TOP_LIST} />
            <text x={x0 - 8} y={mid} dy="0.35em" textAnchor="end" fontSize={13} fontWeight={700} fill={DD_TEXT}>{format(d.Population)}</text>
            <text x={x0 + 8} y={mid} dy="0.35em" fontSize={13} fill={DD_TEXT}>{d.Country}</text>
          </g>
        );
      })}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'pie-heatmap-values-dropped': {
    caption: 'Gov Canada’s “always” printed: each wedge’s share in Rubik 13px beside it, the side key kept as the guide’s “Legend” card',
    render: () => <GovCanadaPieValues />,
  },
  'short-bars-push-labels-out': {
    caption: 'every value bare (no “M”) in white 17px inside its bar end, Bangladesh’s 173 included, over vertical gridlines and the heavy zero rule',
    render: () => <BbcValuesInside />,
  },
  'series-end-label-style': {
    caption: 'series-end names in the same Regular 11px as line ends, in each colour’s AAA text ink, 8px clear of the stack',
    render: () => <UnhcrSeriesEndLabels />,
  },
  'bar-list-layouts': {
    caption: 'the Top List: pale blue bars, each name inside its bar, bold values right-aligned in a column before the bars, no axes',
    render: () => <DatadogTopList />,
  },
};
