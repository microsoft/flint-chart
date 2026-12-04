import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { POPULATION, PROJECTION, UNEMPLOYMENT } from '../../new-theme-test/probes';

/**
 * Emphasis and annotation, part b: the guide's chart for each candidate's first example, drawn by hand.
 */

const fmt = d3.format(',');

/* ------------------------------------------- dash-key-ignores-legend · Kraft Heinz forecast-dash */

const KH = {
  font: "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif",
  blue: '#295CAD',
  text: '#36383A',
  muted: '#595959',
  grid: '#CACECE',
};

function KraftForecast() {
  const width = 440;
  const height = 340;
  const m = { left: 50, right: 22, top: 124, bottom: 40 };
  const x = d3.scaleLinear([2015, 2030], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 6000], [height - m.bottom, m.top]);
  const line = d3.line<{ Year: number; 'Capacity (GW)': number }>((d) => x(d.Year), (d) => y(d['Capacity (GW)']));
  const observed = PROJECTION.filter((d) => d.Series === 'Observed');
  const projected = PROJECTION.filter((d) => d.Series === 'Projected');
  const dots = [...observed, ...projected.filter((d) => d.Year !== 2023)];
  const dash = '7 5';
  const keyY = 100;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: KH.font, background: '#fff' }}>
      <text x={0} y={24} fontSize={20} fontWeight={600} fill={KH.text}>Renewable capacity is set to more than</text>
      <text x={0} y={50} fontSize={20} fontWeight={600} fill={KH.text}>double by 2030</text>
      <text x={0} y={74} fontSize={14} fill={KH.muted}>Global renewable capacity, GW</text>
      {/* The key: top-left, untitled, each entry a line segment long enough to show its dash. */}
      <g transform={`translate(0,${keyY})`}>
        <line x1={0} x2={28} y1={0} y2={0} stroke={KH.blue} strokeWidth={3.5} />
        <text x={36} y={0} dy="0.35em" fontSize={12} fill={KH.muted}>Observed</text>
        <line x1={104} x2={136} y1={0} y2={0} stroke={KH.blue} strokeWidth={3.5} strokeDasharray={dash} />
        <text x={144} y={0} dy="0.35em" fontSize={12} fill={KH.muted}>Projected</text>
      </g>
      {[2000, 4000, 6000].map((v) => (
        <line key={v} x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={KH.grid} strokeWidth={1} />
      ))}
      {[0, 2000, 4000, 6000].map((v) => (
        <text key={v} x={m.left - 10} y={y(v)} dy="0.35em" textAnchor="end" fontSize={14} fill={KH.muted}>{fmt(v)}</text>
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={KH.muted} strokeWidth={1.5} />
      {[2015, 2020, 2025, 2030].map((v) => (
        <text key={v} x={x(v)} y={height - m.bottom + 22} textAnchor="middle" fontSize={14} fill={KH.muted}>{v}</text>
      ))}
      <path d={line(observed) ?? ''} fill="none" stroke={KH.blue} strokeWidth={3.5} strokeLinejoin="round" />
      <path d={line(projected) ?? ''} fill="none" stroke={KH.blue} strokeWidth={3.5} strokeDasharray={dash} />
      {dots.map((d) => (
        <circle key={d.Year} cx={x(d.Year)} cy={y(d['Capacity (GW)'])} r={4.4} fill={KH.blue} />
      ))}
    </svg>
  );
}

/* ------------------------------------------------------- series-role-inks · Opower you-colour */

const OP = {
  font: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  you: '#107CB2',
  success: '#8DC63F',
  context: '#C1C1C1',
  darkest: '#1D1D1D',
};

const NEIGHBOURS = [
  { Who: 'You', kWh: 640 },
  { Who: 'Efficient neighbors', kWh: 480 },
  { Who: 'All neighbors', kWh: 910 },
];
/** Ink by role, not by position: the user, the efficient benchmark, the neutral comparison. */
const ROLE_INK: Record<string, string> = { You: OP.you, 'Efficient neighbors': OP.success, 'All neighbors': OP.context };

function OpowerYou() {
  const width = 440;
  const height = 230;
  const m = { left: 148, right: 16, top: 82, bottom: 18 };
  const x = d3.scaleLinear([0, 1050], [m.left, width - m.right]);
  const y = d3.scaleBand(NEIGHBOURS.map((d) => d.Who), [m.top, height - m.bottom]).paddingInner(0.4).paddingOuter(0.2);
  const bar = 28;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: OP.font, background: '#fff' }}>
      <text x={0} y={26} fontSize={20} fontWeight={700} fill={OP.darkest}>You compared to your neighbors</text>
      <text x={0} y={56} fontSize={16} fill={OP.darkest}>You used 30% less than the average home near you.</text>
      {NEIGHBOURS.map((d) => {
        const mid = y(d.Who)! + y.bandwidth() / 2;
        return (
          <g key={d.Who}>
            <text x={m.left - 10} y={mid} dy="0.35em" textAnchor="end" fontSize={14} fill={OP.darkest}>{d.Who}</text>
            <rect x={m.left} y={mid - bar / 2} width={x(d.kWh) - m.left} height={bar} fill={ROLE_INK[d.Who]} />
            <text x={x(d.kWh) + 8} y={mid} dy="0.35em" fontSize={14} fill={OP.darkest}>{fmt(d.kWh)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* ------------------------------------------------------------- context-tint · NZZ highlight-tint */

const NZZ = {
  serif: "'NZZ Serif', Merriweather, Georgia, serif",
  sans: "'NZZ Sans', 'GT America', 'Libre Franklin', system-ui, sans-serif",
  nacht: '#374e8e',
  /** Nacht's predefined light shade, painted opaque. */
  nachtLight: '#a1aecc',
  grid: '#E6E6E6',
  axis: '#707070',
  dark: '#333333',
  muted: '#707070',
};

function NzzTint() {
  const width = 480;
  const height = 310;
  const m = { left: 104, right: 22, top: 70, bottom: 34 };
  const x = d3.scaleLinear([0, d3.max(POPULATION, (d) => d.Population)!], [m.left, width - m.right]).nice();
  const y = d3.scaleBand(POPULATION.map((d) => d.Country), [m.top, height - m.bottom]).padding(0.3);
  const ticks = x.ticks(4);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: NZZ.sans, background: '#fff' }}>
      <text x={0} y={26} fontFamily={NZZ.serif} fontSize={20} fontWeight={700} fill="#000">Nigeria is the most populous country in Africa</text>
      <text x={0} y={46} fontSize={14} fill={NZZ.dark}>Population in millions, 2023</text>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={m.top} y2={height - m.bottom} stroke={NZZ.grid} />
          <text x={x(v)} y={height - m.bottom + 20} textAnchor="middle" fontSize={14} fill={NZZ.muted}>{String(v)}</text>
        </g>
      ))}
      {POPULATION.map((d) => (
        <g key={d.Country}>
          <text x={m.left - 8} y={y(d.Country)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={14} fill={NZZ.muted}>
            {d.Country}
          </text>
          <rect x={m.left} y={y(d.Country)} width={x(d.Population) - m.left} height={y.bandwidth()}
            fill={d.Country === 'Nigeria' ? NZZ.nacht : NZZ.nachtLight} />
        </g>
      ))}
      <line x1={m.left} x2={m.left} y1={m.top} y2={height - m.bottom} stroke={NZZ.axis} />
    </svg>
  );
}

/* ----------------------------------------------------------------- callout-leaders · BBC annotation */

const BBC = {
  font: "'BBC Reith Sans', Helvetica, Arial, sans-serif",
  blue: '#1380A1',
  ink: '#222222',
  base: '#333333',
  note: '#555555',
  grid: '#cbcbcb',
};

/** A bbplot note: box-less #555555 text, a thin curved leader (curvature −0.2) ending in a small arrowhead. */
function CurvedNote({ lines, tx, ty, from, to, bend }: {
  lines: string[]; tx: number; ty: number; from: [number, number]; to: [number, number]; bend: number;
}) {
  const [x0, y0] = from;
  const [x1, y1] = to;
  // A quadratic curve: its control point pushed off the chord's midpoint, to the chord's right.
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const cx = mx - ((y1 - y0) / len) * bend * len;
  const cy = my + ((x1 - x0) / len) * bend * len;
  const angle = (Math.atan2(y1 - cy, x1 - cx) * 180) / Math.PI;
  return (
    <g>
      {lines.map((text, i) => (
        <text key={text} x={tx} y={ty + i * 18} dy="0.8em" fontSize={16} fill={BBC.note}>{text}</text>
      ))}
      <path d={`M${x0},${y0}Q${cx},${cy} ${x1},${y1}`} fill="none" stroke={BBC.note} strokeWidth={1} />
      <path d="M0,0L-7,-3.5L-7,3.5Z" transform={`translate(${x1},${y1}) rotate(${angle})`} fill={BBC.note} />
    </g>
  );
}

function BbcNotes() {
  const width = 520;
  const height = 400;
  const m = { left: 40, right: 16, top: 104, bottom: 40 };
  const x = d3.scaleLinear([2000, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 12], [height - m.bottom, m.top]);
  const line = d3.line<{ Year: number; 'Unemployment (%)': number }>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const at = (year: number) => UNEMPLOYMENT.find((d) => d.Year === year)!['Unemployment (%)'];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: BBC.font, background: '#fff' }}>
      <text x={0} y={30} fontSize={28} fontWeight={700} fill={BBC.ink}>Two shocks in 20 years</text>
      <text x={0} y={62} fontSize={22} fill={BBC.ink}>US unemployment rate, 2000-2023</text>
      {[4, 8, 12].map((v) => (
        <line key={v} x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={BBC.grid} />
      ))}
      {[0, 4, 8, 12].map((v) => (
        <text key={v} x={0} y={y(v)} dy="0.35em" fontSize={18} fill={BBC.ink}>{v === 12 ? '12%' : v}</text>
      ))}
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <text key={v} x={x(v)} y={height - m.bottom + 28} textAnchor="middle" fontSize={18} fill={BBC.ink}>{v}</text>
      ))}
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={BBC.blue} strokeWidth={2.2} strokeLinejoin="round" />
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={BBC.base} strokeWidth={2.2} />
      <CurvedNote lines={['Financial crisis']} tx={x(2001.2)} ty={y(12) + 4}
        from={[x(2001.2) + 124, y(12) + 14]} to={[x(2010) - 4, y(at(2010)) - 7]} bend={-0.2} />
      <CurvedNote lines={['Covid-19', 'lockdowns']} tx={x(2014.2)} ty={y(12) + 4}
        from={[x(2014.2) + 72, y(12) + 14]} to={[x(2020), y(at(2020)) - 8]} bend={-0.2} />
    </svg>
  );
}

/* ------------------------------------------------- boxed-callout · Dallas Morning News black-callout */

const DMN = {
  head: "'Gotham Condensed', 'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', sans-serif",
  body: "Gotham, Montserrat, 'Helvetica Neue', Arial, sans-serif",
  credit: "'Miller Text', Georgia, 'Times New Roman', serif",
  red: '#bf0000',
  grid: '#808080',
};

function DmnCallout() {
  const width = 392;
  const height = 340;
  const box = { x: 1, y: 1, w: 384, h: 318 };
  const rows = UNEMPLOYMENT.filter((d) => d.Year >= 2006);
  const m = { left: 14, right: 26, top: 112, bottom: 52 };
  const x = d3.scaleLinear([2005.3, 2023.7], [m.left + 24, box.w - m.right]);
  const y = d3.scaleLinear([0, 12], [box.h - m.bottom, m.top]);
  const peak = rows.find((d) => d.Year === 2010)!;
  const calloutY = y(11.2);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: DMN.body, background: '#fff' }}>
      {/* The graphic box: a 0.25pt black rule round head, chart and source; the credit hangs outside it. */}
      <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#000" strokeWidth={0.75} />
      <text x={14} y={36} fontFamily={DMN.head} fontSize={23} fontWeight={700} letterSpacing="0.03em" fill="#000">UNEMPLOYMENT</text>
      <text x={14} y={58} fontSize={11} fill="#000">The jobless rate peaked in 2010 after the financial crisis.</text>
      <text x={14} y={m.top - 20} fontSize={9.5} fontStyle="italic" fill="#000">(In percent)</text>
      {[0, 3, 6, 9, 12].map((v) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={box.w - m.right} y1={y(v)} y2={y(v)} stroke={DMN.grid} strokeWidth={0.5} />}
          <text x={m.left} y={y(v) - 3} fontSize={9.5} fill="#000">{v === 12 ? '12%' : v}</text>
        </g>
      ))}
      {rows.map((d) => (
        <rect key={d.Year} x={x(d.Year) - 4.5} y={y(d['Unemployment (%)'])} width={9}
          height={y(0) - y(d['Unemployment (%)'])} fill={DMN.red} />
      ))}
      <line x1={m.left} x2={box.w - m.right} y1={y(0)} y2={y(0)} stroke="#000" strokeWidth={1} />
      {rows.filter((d) => d.Year % 2 === 0).map((d) => (
        <text key={d.Year} x={x(d.Year)} y={y(0) + 14} textAnchor="middle" fontSize={9.5} fill="#000">
          {d.Year === 2006 ? '2006' : `\u2019${String(d.Year).slice(2)}`}
        </text>
      ))}
      {/* The black callout: white bold figure reversed out of a black box, on a 0.5pt pointer. */}
      <line x1={x(peak.Year)} x2={x(peak.Year)} y1={y(peak['Unemployment (%)'])} y2={calloutY} stroke="#000" strokeWidth={0.7} />
      <rect x={x(peak.Year) - 21} y={calloutY - 16} width={42} height={16} fill="#000" />
      <text x={x(peak.Year)} y={calloutY - 8} dy="0.35em" textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">9.6%</text>
      <text x={14} y={box.h - 12} fontSize={7.5} letterSpacing="0.02em" fill="#000">SOURCE: U.S. Department of Labor</text>
      <text x={box.w} y={box.h + 16} textAnchor="end" fontFamily={DMN.credit} fontSize={9.5} fill="#000">Associated Press</text>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'dash-key-ignores-legend': {
    caption: 'one blue line, dashed from 2023, keyed top-left without a title by a solid and a dashed line segment',
    render: () => <KraftForecast />,
  },
  'series-role-inks': {
    caption: '"You" in the you-blue, efficient neighbours in success green, all neighbours in neutral grey: ink by role, not row order',
    render: () => <OpowerYou />,
  },
  'context-tint': {
    caption: 'Nigeria in full Nacht, the other countries in Nacht\'s opaque light shade #a1aecc, not faded',
    render: () => <NzzTint />,
  },
  'callout-leaders': {
    caption: 'box-less #555555 notes joined to each peak by a thin curved leader with a small arrowhead',
    render: () => <BbcNotes />,
  },
  'boxed-callout': {
    caption: 'the key value, 9.6% in 2010, as a white bold figure in a black box on a thin pointer',
    render: () => <DmnCallout />,
  },
};
