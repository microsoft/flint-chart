import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { POPULATION } from '../../new-theme-test/probes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';

// ---------------------------------------------------------------- London City Intelligence: source-wordmark

const LDN_FONT = "'Helvetica Neue', Arimo, Arial, sans-serif";
const LDN_HEAD = '#353d42';
const LDN_BODY = '#666666';
const LDN_GRID = '#d8d8d8';
const LDN_BLUE = '#6da7de';

/** The guide's bar specimen (p31): values in white at the bar ends, the scale on top, the source and the CITY INTELLIGENCE wordmark closing the chart. */
function LondonWordmark() {
  const rows = POPULATION.slice(0, 6);
  const width = 470;
  const height = 300;
  const left = 132;
  const right = 408;
  const top = 92;
  const bottom = 254;
  const x = d3.scaleLinear([0, 1500], [left, right]);
  const y = d3.scaleBand(rows.map((r) => r.Country), [top, bottom]).paddingInner(0.2).paddingOuter(0.1);
  const ticks = [0, 500, 1000, 1500];
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: LDN_FONT, background: '#ffffff' }}>
      <text x={14} y={28} fontSize={18} fontWeight={700} fill={LDN_HEAD}>India and China hold over a third of humanity</text>
      <text x={14} y={50} fontSize={14} fill={LDN_HEAD}>Population, 2023</text>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={top - 6} y2={bottom} stroke={LDN_GRID} strokeWidth={1} />
          {t === 1500
            ? <text x={x(t) - 15} y={top - 12} fontSize={12} fill={LDN_BODY}>1,500 (m)</text>
            : <text x={x(t)} y={top - 12} fontSize={12} fill={LDN_BODY} textAnchor="middle">{d3.format(',')(t)}</text>}
        </g>
      ))}
      {rows.map((r) => (
        <g key={r.Country}>
          <text x={14} y={y(r.Country)! + y.bandwidth() / 2} dy="0.35em" fontSize={12} fill={LDN_BODY}>{r.Country}</text>
          <rect x={left} y={y(r.Country)} width={x(r.Population) - left} height={y.bandwidth()} fill={LDN_BLUE} />
          <text x={x(r.Population) - 5} y={y(r.Country)! + y.bandwidth() / 2} dy="0.35em" fontSize={12} fill="#ffffff" textAnchor="end">
            {d3.format(',.0f')(r.Population)}
          </text>
        </g>
      ))}
      <line x1={left} x2={left} y1={top - 6} y2={bottom} stroke={LDN_BODY} strokeWidth={1} />
      <text x={14} y={height - 16} fontSize={12} fill={LDN_BODY}>Source: London Measured Report (Sep 2018)</text>
      {/* The wordmark as two runs: CITY bold, INTELLIGENCE regular, both in the headline ink. */}
      <text x={width - 14} y={height - 16} fontSize={13} fill={LDN_HEAD} textAnchor="end" letterSpacing={0.2}>
        <tspan fontWeight={700}>CITY</tspan>
        <tspan fontWeight={400}> INTELLIGENCE</tspan>
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------- UNHCR: top bar on us-unemployment

const UN_FONT = "Lato, 'Proxima Nova', Arial, sans-serif";
const UN_BLUE = '#0072BC';
const UN_GRID = '#BFBFBF';

function UnhcrUnemployment() {
  const rows = PREVIEW_CASES.find((c) => c.id === 'us-unemployment')!.data as { Year: number; 'Unemployment (%)': number }[];
  const width = 400;
  const height = 312;
  const left = 34;
  const right = 386;
  const top = 74;
  const bottom = 256;
  const x = d3.scaleLinear([2000, 2023], [left, right]);
  const y = d3.scaleLinear([0, 10], [bottom, top]);
  const line = d3.line<(typeof rows)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: UN_FONT, background: '#FFFFFF' }}>
      {/* The 0.5pt top bar, with the headline set straight under it as one block (p16). */}
      <rect x={0} y={0} width={width} height={0.67} fill={UN_BLUE} />
      <text x={12} y={24} fontSize={16} fontWeight={700} fill="#000000">US unemployment rate, 2000–2023 (%)</text>
      <text x={12} y={50} fontSize={11} fill="#737373">Unemployment (%)</text>
      {y.ticks(5).map((t) => (
        <g key={t}>
          {t > 0 && <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={UN_GRID} strokeWidth={0.67} />}
          <text x={left - 8} y={y(t)} dy="0.35em" fontSize={11} fill="#262626" textAnchor="end">{t}</text>
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="#000000" strokeWidth={0.75} />
      {[2000, 2005, 2010, 2015, 2020].map((t) => (
        <text key={t} x={x(t)} y={bottom + 18} fontSize={11} fill="#262626" textAnchor="middle">{t}</text>
      ))}
      <path d={line(rows)!} fill="none" stroke={UN_BLUE} strokeWidth={2} strokeLinejoin="round" />
      <text x={12} y={height - 12} fontSize={9.5} fill="#737373">© UNHCR, The UN Refugee Agency</text>
    </svg>
  );
}

// ---------------------------------------------------------------- Sunlight: logo beside the headline

const FRANKLIN = "'ITC Franklin Gothic Std', 'Libre Franklin', 'Franklin Gothic Medium', Arial, sans-serif";
const GEORGIA = "Georgia, 'Times New Roman', serif";
const SUN_TEXT = '#635F5D';
const SUN_LIGHT_TEXT = '#8E8883';

function SunlightBrandMark() {
  const rows = POPULATION.slice(0, 5);
  const width = 560;
  const height = 392;
  const band = 86;
  const left = 112;
  const right = width - 22;
  const top = band + 30;
  const bottom = 300;
  const x = d3.scaleBand(rows.map((r) => r.Country), [left, right]).paddingInner(0.45).paddingOuter(0.225);
  const y = d3.scaleLinear([0, 1500], [bottom, top]);
  const ticks = [0, 500, 1000, 1500];
  const logo = { w: 100, h: 24, x: width - 22 - 100, y: 22 };
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: FRANKLIN }}>
      <rect width={width} height={height} fill="#EFECEA" />
      <rect width={width} height={band} fill="#F5F3F2" />
      {/* Headline fitted to the width the logo leaves; the logo level with it, 22px from the right edge. */}
      <text x={22} y={42} fontSize={20} fill={SUN_TEXT}>Two countries <tspan fontWeight={700}>dwarf the rest</tspan></text>
      <text x={22} y={66} fontSize={12} fontFamily={GEORGIA} fontStyle="italic" fill={SUN_LIGHT_TEXT}>
        Population of the five most populous countries, 2023, in millions.
      </text>
      <rect x={logo.x + 0.5} y={logo.y + 0.5} width={logo.w - 1} height={logo.h - 1} rx={3} fill="none" stroke={SUN_LIGHT_TEXT} strokeDasharray="3 2" />
      <text x={logo.x + logo.w / 2} y={logo.y + logo.h / 2} dy="0.35em" fontSize={10} fontFamily="Arial, sans-serif" fill={SUN_LIGHT_TEXT} textAnchor="middle">Sunlight logo</text>
      <line x1={0} x2={width} y1={band} y2={band} stroke="#FFFFFF" strokeWidth={1} />
      {ticks.map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke="#FFFFFF" strokeWidth={1} />
          <text x={left - 5} y={y(t)} dy="0.35em" fontSize={12} fill={SUN_TEXT} textAnchor="end">
            <tspan fontWeight={600}>{d3.format(',')(t)}</tspan>{t > 0 ? ' m' : ''}
          </text>
        </g>
      ))}
      {rows.map((r) => (
        <line key={`g-${r.Country}`} x1={x(r.Country)! + x.bandwidth() / 2} x2={x(r.Country)! + x.bandwidth() / 2} y1={top} y2={bottom} stroke="#FFFFFF" strokeWidth={1} />
      ))}
      <line x1={left} x2={left} y1={top} y2={bottom} stroke="#FFFFFF" strokeWidth={1} />
      {rows.map((r) => (
        <g key={r.Country}>
          <rect x={x(r.Country)} y={y(r.Population)} width={x.bandwidth()} height={bottom - y(r.Population)} fill="#E3BA22" />
          <text x={x(r.Country)! + x.bandwidth() / 2} y={bottom + 18} fontSize={12} fontWeight={600} fill={SUN_TEXT} textAnchor="middle">{r.Country}</text>
        </g>
      ))}
      <text transform={`translate(34 ${(top + bottom) / 2}) rotate(-90)`} fontSize={12} fill={SUN_TEXT} textAnchor="middle">Millions of people</text>
      <text x={(left + right) / 2} y={bottom + 50} fontSize={12} fill={SUN_TEXT} textAnchor="middle">Country</text>
      <line x1={0} x2={width} y1={height - 14} y2={height - 14} stroke="#CDCDC9" strokeWidth={1} strokeDasharray="4 4" />
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'wordmark-runs-and-tracking': {
    caption: 'the CITY INTELLIGENCE wordmark as two runs in the headline ink — CITY bold, INTELLIGENCE regular — level with the source line',
    render: () => <LondonWordmark />,
  },
  'top-furniture-floats': {
    caption: 'the 0.5pt blue top bar and the headline set as one tight block, the flat y-axis title reserved below the headline',
    render: () => <UnhcrUnemployment />,
  },
  'beside-title-logo-jumps': {
    caption: 'the logo box level with the headline, 22px from the right edge, the headline in the width left (placeholder for the logo artwork)',
    render: () => <SunlightBrandMark />,
  },
};
