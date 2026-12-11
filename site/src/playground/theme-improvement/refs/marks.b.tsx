import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { BROWSERS, UNEMPLOYMENT } from '../../new-theme-test/probes';
import aviva from '../../new-theme-test/themes/aviva';
import govCanada from '../../new-theme-test/themes/gov-canada';

/** The rows a house's gap card hands Flint, so the reference draws exactly what the issue chart draws. */
const gapRows = <T,>(house: { gaps: { id: string; flint?: unknown }[] }, gap: string) =>
  (((house.gaps.find((g) => g.id === gap)?.flint as { data?: { values?: unknown[] } } | undefined)?.data?.values ?? []) as T[]);

// ------------------------------------------------------------------ Trafford: a dot on every reading

const TR_ROBOTO = 'Roboto, Arial, sans-serif';
const TR_OPEN = "'Open Sans', Arial, sans-serif";
const TR_GREY = '#757575';
const TR_ORANGE = '#FC6721';

function TraffordDottedLine() {
  const rows = UNEMPLOYMENT;
  const width = 460;
  const height = 300;
  const m = { top: 56, right: 18, bottom: 40, left: 64 };
  const x = d3.scaleLinear([1999.4, 2023.6], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 10], [height - m.bottom, m.top]);
  const line = d3.line<(typeof rows)[number]>().x((d) => x(d.Year)).y((d) => y(d['Unemployment (%)']));
  const years = [2000, 2005, 2010, 2015, 2020];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <text x={m.left - 44} y={26} fontFamily={TR_ROBOTO} fontSize={16} fill={TR_GREY}>US unemployment rate, 2000–2023 (%)</text>
      {[0, 5, 10].map((v) => (
        <g key={v}>
          <line x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={TR_GREY} strokeWidth={0.8} strokeDasharray="1 3" />
          <text x={m.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontFamily={TR_OPEN} fontSize={13} fill={TR_GREY}>{v}</text>
        </g>
      ))}
      <text transform={`translate(${m.left - 34},${m.top}) rotate(-90)`} textAnchor="end" fontFamily={TR_OPEN} fontSize={14} fill={TR_GREY}>Unemployment (%)</text>
      {years.map((v) => (
        <text key={v} x={x(v)} y={height - m.bottom + 22} textAnchor="middle" fontFamily={TR_OPEN} fontSize={13} fill={TR_GREY}>{v}</text>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={TR_ORANGE} strokeWidth={2} strokeLinejoin="round" />
      {rows.map((d) => <circle key={d.Year} cx={x(d.Year)} cy={y(d['Unemployment (%)'])} r={3.2} fill={TR_ORANGE} />)}
    </svg>
  );
}

// ------------------------------------------------------------------ UNHCR: names and shares outside the rim, no key

const UN_FONT = "Lato, 'Proxima Nova', Arial, sans-serif";
const UN_BLUE = '#0072BC';
const UN_PALETTE = [UN_BLUE, '#FFC740', '#32C189', '#6CD8FD', '#D25A45', '#A097E3'];

function UnhcrPieOutside() {
  type Row = { Browser: string; Share: number };
  const rows = BROWSERS.slice().sort((a, b) => b.Share - a.Share);
  const width = 400;
  const height = 316;
  const r = 100;
  const cx = width / 2;
  const cy = 64 + 14 + r;
  const arcs = d3.pie<Row>().value((d) => d.Share).sort(null)(rows);
  const arc = d3.arc<d3.PieArcDatum<Row>>().innerRadius(0).outerRadius(r);
  const labels = arcs.map((a) => {
    const mid = (a.startAngle + a.endAngle) / 2;
    const right = Math.sin(mid) >= 0;
    return { a, right, x: (r + 8) * Math.sin(mid), y: -(r + 8) * Math.cos(mid), text: `${a.data.Browser} ${a.data.Share}%` };
  });
  // Keep labels on each side at least one line apart, moving the upper one up.
  for (const side of [true, false]) {
    const group = labels.filter((l) => l.right === side).sort((p, q) => q.y - p.y);
    for (let k = 1; k < group.length; k++) group[k].y = Math.min(group[k].y, group[k - 1].y - 13);
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <line x1={12} x2={width - 12} y1={8} y2={8} stroke={UN_BLUE} strokeWidth={0.67} />
      <text x={12} y={32} fontFamily={UN_FONT} fontSize={16} fontWeight={700} fill="#000000">Chrome dominates desktop browsing</text>
      <text x={12} y={50} fontFamily={UN_FONT} fontSize={12} fill="#262626">Desktop browser market share, %, 2024</text>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a, i) => <path key={a.data.Browser} d={arc(a) ?? ''} fill={UN_PALETTE[i % UN_PALETTE.length]} stroke="#FFFFFF" strokeWidth={1} />)}
        {labels.map((l) => (
          <text key={l.text} x={l.x} y={l.y} dy="0.35em" textAnchor={l.right ? 'start' : 'end'} fontFamily={UN_FONT} fontSize={11} fill="#262626">{l.text}</text>
        ))}
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ Aviva (ION): shared pieces

const AV_FONT = "'Source Sans 3', 'Source Sans Pro', Arial, sans-serif";
const AV_BLUE = '#1a61bd';
const AV_SEGMENTS = [AV_BLUE, '#a9b2c6', '#5a8ccc', '#c2c8d5', '#7988a9'];
const AV_BLANK = '#cccccc';
const AV_BODY = '#444444';
const AV_HEADING = '#5c596d';
const AV_INK = '#191919';

/** Wedges clockwise from 12 o'clock in the data's order, split by 3px rules in the white of the page. */
function ionRing(values: number[], inks: string[], outer: number, inner: number) {
  const arcs = d3.pie<number>().sort(null)(values);
  const arc = d3.arc<d3.PieArcDatum<number>>().innerRadius(inner).outerRadius(outer);
  return arcs.map((a, i) => <path key={i} d={arc(a) ?? ''} fill={inks[i]} stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" />);
}

// ------------------------------------------------------------------ Aviva: never more than five segments

function AvivaMaxFive() {
  type Row = { Browser: string; Share: number };
  const rows = gapRows<Row>(aviva, 'max-five');
  // The four largest keep their own segment; everything past the fourth is summed into "All others".
  const kept = rows.slice().sort((a, b) => b.Share - a.Share).slice(0, 4);
  const folded = [...kept, { Browser: 'All others', Share: d3.sum(rows, (d) => d.Share) - d3.sum(kept, (d) => d.Share) }];
  const width = 460;
  const height = 290;
  const r = 100;
  const cx = 12 + r;
  const cy = 70 + r;
  const keyX = cx + r + 40;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <text x={12} y={34} fontFamily={AV_FONT} fontSize={24} fontWeight={600} fill={AV_INK}>Desktop browser share, 2024</text>
      <g transform={`translate(${cx},${cy})`}>{ionRing(folded.map((d) => d.Share), AV_SEGMENTS, r, 0)}</g>
      {folded.map((d, i) => {
        const y = 92 + i * 34;
        return (
          <g key={d.Browser}>
            <circle cx={keyX + 10} cy={y} r={10} fill={AV_SEGMENTS[i]} />
            <text x={keyX + 30} y={y} dy="0.35em" fontFamily={AV_FONT} fontSize={16} fontWeight={600} fill={AV_INK}>{d.Share}%</text>
            <text x={keyX + 72} y={y} dy="0.35em" fontFamily={AV_FONT} fontSize={16} fill={AV_INK}>{d.Browser}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ Aviva: single-value ring, #ccc remainder, figure in the hole

function AvivaSingleValue() {
  type Row = { Answer: string; Share: number };
  const rows = gapRows<Row>(aviva, 'single-value');
  const [answer, rest] = rows;
  const width = 320;
  const height = 250;
  const cx = width / 2;
  const cy = height / 2;
  const words = answer.Answer.split(' ');
  const lines = [words.slice(0, -1).join(' '), words[words.length - 1]];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <g transform={`translate(${cx},${cy})`}>
        {ionRing([answer.Share, rest.Share], [AV_BLUE, AV_BLANK], 108, 78)}
        <text y={-6} textAnchor="middle" fontFamily={AV_FONT} fontSize={42} fontWeight={600} fill={AV_HEADING}>{answer.Share}%</text>
        {lines.map((line, i) => (
          <text key={line} y={20 + i * 22} textAnchor="middle" fontFamily={AV_FONT} fontSize={16} fill={AV_BODY}>{line}</text>
        ))}
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ Government of Canada: the house's own marker order

const GC_RUBIK = "Rubik, 'Nunito Sans', Calibri, sans-serif";
const GC_NUNITO = "'Nunito Sans', Calibri, sans-serif";
const GC_INK = '#252525';
const GC_GRID = '#E0E0E0';
const GC_AXIS = '#96A8B2';
const GC_SERIES = ['#477C8E', '#ADE18D', '#43BDBC'];
/** Series 1 triangles, series 2 squares, series 3 circles: the guide's order, not Flint's. */
const GC_SHAPES = ['triangle', 'square', 'circle'] as const;
const GC_DAYS = ['Mon', 'Tues', 'Wed', 'Thurs', 'Fri', 'Sat', 'Sun'];
const GC_CHANNELS = ['Online', 'Phone', 'In person'];

function marker(shape: (typeof GC_SHAPES)[number], x: number, y: number, ink: string, key?: string) {
  const common = { fill: '#FFFFFF', stroke: ink, strokeWidth: 2 };
  if (shape === 'triangle') return <path key={key} d={`M${x},${y - 7} L${x + 7},${y + 5} L${x - 7},${y + 5} Z`} {...common} strokeLinejoin="round" />;
  if (shape === 'square') return <rect key={key} x={x - 5.5} y={y - 5.5} width={11} height={11} {...common} />;
  return <circle key={key} cx={x} cy={y} r={5.5} {...common} />;
}

function GovCanadaMarkerShapes() {
  type Row = { Day: string; Channel: string; 'Requests (thousands)': number };
  const rows = gapRows<Row>(govCanada, 'marker-shapes');
  const width = 560;
  const height = 340;
  const m = { top: 66, right: 168, bottom: 64, left: 72 };
  const x = d3.scalePoint(GC_DAYS, [m.left, width - m.right]).padding(0.5);
  const y = d3.scaleLinear([0, 50], [height - m.bottom, m.top]);
  const series = GC_CHANNELS.map((channel, i) => ({
    channel,
    ink: GC_SERIES[i],
    shape: GC_SHAPES[i],
    points: GC_DAYS.map((day) => rows.find((r) => r.Day === day && r.Channel === channel)!).filter(Boolean),
  }));
  const line = d3.line<Row>().x((d) => x(d.Day)!).y((d) => y(d['Requests (thousands)']));
  const card = { x: width - m.right + 22, y: m.top, w: 142, h: 136 };
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ background: '#ffffff' }}>
      <defs>
        <filter id="marks-b-gc-legend-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx={0} dy={0} stdDeviation={2.5} floodColor="#000000" floodOpacity={0.15} />
        </filter>
      </defs>
      <text x={(m.left + width - m.right) / 2} y={36} textAnchor="middle" fontFamily={GC_RUBIK} fontSize={24} fill={GC_INK}>Service Requests by Channel</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={GC_GRID} strokeDasharray="5 5" />}
          <text x={m.left - 10} y={y(v)} dy="0.35em" textAnchor="end" fontFamily={GC_RUBIK} fontSize={13} fill={GC_INK}>{v}</text>
        </g>
      ))}
      {GC_DAYS.map((day) => (
        <g key={day}>
          <line x1={x(day)} x2={x(day)} y1={m.top} y2={height - m.bottom} stroke={GC_GRID} strokeDasharray="5 5" />
          <text x={x(day)} y={height - m.bottom + 22} textAnchor="middle" fontFamily={GC_RUBIK} fontSize={13} fill={GC_INK}>{day}</text>
        </g>
      ))}
      <line x1={m.left} x2={m.left} y1={m.top - 4} y2={height - m.bottom} stroke={GC_AXIS} strokeWidth={2.5} />
      <line x1={m.left} x2={width - m.right} y1={height - m.bottom} y2={height - m.bottom} stroke={GC_AXIS} strokeWidth={2.5} />
      <text transform={`translate(${m.left - 42},${(m.top + height - m.bottom) / 2}) rotate(-90)`} textAnchor="middle" fontFamily={GC_RUBIK} fontSize={14} fill={GC_INK}>Requests (thousands)</text>
      <text x={(m.left + width - m.right) / 2} y={height - 14} textAnchor="middle" fontFamily={GC_RUBIK} fontSize={14} fill={GC_INK}>Day</text>
      {series.map((s) => <path key={s.channel} d={line(s.points) ?? ''} fill="none" stroke={s.ink} strokeWidth={2} />)}
      {series.map((s) => s.points.map((d) => marker(s.shape, x(d.Day)!, y(d['Requests (thousands)']), s.ink, `${s.channel}-${d.Day}`)))}
      <rect x={card.x} y={card.y} width={card.w} height={card.h} rx={4} fill="#FFFFFF" filter="url(#marks-b-gc-legend-shadow)" />
      <text x={card.x + 16} y={card.y + 30} fontFamily={GC_NUNITO} fontSize={18} fill={GC_INK}>Legend</text>
      {series.map((s, i) => {
        const ly = card.y + 58 + i * 26;
        return (
          <g key={s.channel}>
            <line x1={card.x + 16} x2={card.x + 46} y1={ly} y2={ly} stroke={s.ink} strokeWidth={2} />
            {marker(s.shape, card.x + 31, ly, s.ink)}
            <text x={card.x + 56} y={ly} dy="0.35em" fontFamily={GC_NUNITO} fontSize={16} fill={GC_INK}>{s.channel}</text>
          </g>
        );
      })}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'line-dots-dropped': {
    caption: 'a solid orange dot on every one of the 24 readings, as the house dots every line, with the dotted grid and no axis lines',
    render: () => <TraffordDottedLine />,
  },
  'wedge-labels-outside': {
    caption: 'each wedge named with its share outside the rim, largest first from 12 o’clock, and no key',
    render: () => <UnhcrPieOutside />,
  },
  'slice-ceiling-fold': {
    caption: 'five segments at most: the four largest browsers in the first four inks, the tail summed into one “All others” in the fifth',
    render: () => <AvivaMaxFive />,
  },
  'ring-centre-remainder': {
    caption: 'the remainder as a #ccc track kept out of any key, and the figure set large in the hole with its label beneath',
    render: () => <AvivaSingleValue />,
  },
  'house-shape-dash-sequences': {
    caption: 'the house’s own marker order: series 1 hollow triangles, series 2 squares, series 3 circles, on lines and in the key',
    render: () => <GovCanadaMarkerShapes />,
  },
};
