import * as d3 from 'd3';
import type { ReactNode } from 'react';
import type { D3Reference } from '../topics';
import { POPULATION, UNEMPLOYMENT } from '../../new-theme-test/probes';

/** Greedy word wrap by an average glyph width (a fraction of the font size). */
function wrap(text: string, width: number, size: number, glyph = 0.5): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && next.length * size * glyph > width) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- Cato: asterisked note above the source

const FRANKLIN = "'ITC Franklin Gothic Std', 'Libre Franklin', 'Franklin Gothic Book', Arial, sans-serif";
const CATO_INK = '#222222';
const CATO_PURPLE = '#28223C';
const CATO_GREY = '#C7C7C7';

function CatoNotes() {
  const width = 750;
  const left = 14;
  const plot = { x: 76, y: 108, w: 646, h: 220 };
  const x = d3.scaleLinear([2000, 2023], [plot.x, plot.x + plot.w]);
  const y = d3.scaleLinear([0, 12], [plot.y + plot.h, plot.y]);
  const line = d3.line<(typeof UNEMPLOYMENT)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const note = '*Annual averages of monthly, seasonally adjusted rates.';
  const citation = ': Bureau of Labor Statistics, “Labor Force Statistics from the Current Population Survey” (Washington: BLS, 2024).';
  const sourceLines = wrap(`Source${citation}`, width - 2 * left, 15, 0.47);
  const footTop = plot.y + plot.h + 74;
  const height = footTop + 22 + sourceLines.length * 20 + 8;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: FRANKLIN, background: '#ffffff' }}>
      <text x={left} y={22} fontSize={17} fill={CATO_INK} letterSpacing={0.3}>FIGURE 3</text>
      <text x={left} y={47} fontSize={19} fontWeight={700} fill={CATO_INK}>Unemployment spiked twice since 2000</text>
      <text x={left} y={72} fontSize={19} fill={CATO_INK}>US unemployment rate, annual average</text>
      {[0, 3, 6, 9, 12].map((v) => (
        <text key={v} x={plot.x - 10} y={y(v)} dy="0.35em" textAnchor="end" fontSize={16} fill={CATO_INK}>{v}</text>
      ))}
      <text transform={`translate(${left + 12},${plot.y + plot.h / 2}) rotate(-90)`} textAnchor="middle" fontSize={17} fill={CATO_INK}>Percent</text>
      <line x1={plot.x} x2={plot.x + plot.w} y1={y(0)} y2={y(0)} stroke={CATO_GREY} strokeWidth={1} />
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={CATO_PURPLE} strokeWidth={2.5} strokeLinejoin="round" />
      {[2000, 2005, 2010, 2015, 2020].map((v) => (
        <text key={v} x={x(v)} y={y(0) + 22} textAnchor="middle" fontSize={16} fill={CATO_INK}>{v}</text>
      ))}
      <text x={plot.x + plot.w / 2} y={y(0) + 50} textAnchor="middle" fontSize={17} fill={CATO_INK}>Year</text>
      <text x={left} y={footTop} fontSize={13} fill={CATO_INK}>{note}</text>
      {sourceLines.map((text, i) => (
        <text key={i} x={left} y={footTop + 24 + i * 20} fontSize={15} fill={CATO_INK}>
          {i === 0
            ? <><tspan fontWeight={700} textDecoration="underline">Source</tspan>{text.slice('Source'.length)}</>
            : text}
        </text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- DHL: the yellow band carrying the mark

const DELIVERY = "Delivery, Frutiger, 'Helvetica Neue', Arial, sans-serif";
const DHL_YELLOW = '#FFCC00';
const DHL_RED = '#D40511';
const DHL_BLACK = '#191919';
const DHL_GREY = '#4D4D4D';

function DhlBand() {
  const width = 420;
  const band = { x: 14, y: 6, w: width - 28, h: 26 };
  const plot = { x: 112, y: 100, w: width - 112 - 24, h: 210 };
  const x = d3.scaleLinear([0, 1500], [plot.x, plot.x + plot.w]);
  const y = d3.scaleBand(POPULATION.map((d) => d.Country), [plot.y, plot.y + plot.h]).paddingInner(0.2).paddingOuter(0.1);
  const height = plot.y + plot.h + 30;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: DELIVERY, background: '#ffffff' }}>
      <rect x={band.x} y={band.y} width={band.w} height={band.h} fill={DHL_YELLOW} />
      <text x={band.x + band.w - 10} y={band.y + band.h / 2} dy="0.36em" textAnchor="end" fontSize={19} fontWeight={800} fontStyle="italic" letterSpacing={-0.5} fill={DHL_RED}>DHL</text>
      <text x={14} y={band.y + band.h + 26} fontSize={18} fontWeight={700} fill={DHL_BLACK}>India and China hold over a third of humanity</text>
      <text x={14} y={band.y + band.h + 46} fontSize={13} fill={DHL_BLACK}>Population, millions, 2023</text>
      {[0, 500, 1000, 1500].map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={plot.y} y2={plot.y + plot.h} stroke="#D9D9D9" strokeWidth={1} />
          <text x={x(v)} y={plot.y + plot.h + 16} textAnchor="middle" fontSize={11} fill={DHL_GREY}>{d3.format(',d')(v)}</text>
        </g>
      ))}
      {POPULATION.map((d) => (
        <g key={d.Country}>
          <rect x={x(0)} y={y(d.Country)} width={x(d.Population) - x(0)} height={y.bandwidth()} fill={DHL_RED} />
          <text x={plot.x - 6} y={(y(d.Country) ?? 0) + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={11} fill={DHL_GREY}>{d.Country}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Sunlight: the dashed rule and darker source strip

const GEORGIA = "Georgia, 'Times New Roman', serif";
const SUN_LIGHT = '#F5F3F2';
const SUN_DARK = '#EFECEA';
const SUN_ACCENT = '#E5E2E0';
const SUN_DASH = '#CDCDC9';
const SUN_TEXT = '#635F5D';
const SUN_TEXT_LIGHT = '#8E8883';
const SUN_YELLOW = '#E3BA22';

function SunlightLogo({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x},${y})`}>
      <circle cx={10.5} cy={17.5} r={10.5} fill={SUN_YELLOW} opacity={0.85} />
      <circle cx={18.5} cy={9.5} r={9.5} fill="#F2DA57" opacity={0.85} />
      <text x={36} y={14} fontFamily={FRANKLIN} fontSize={15} fontWeight={700} letterSpacing={0.3} fill="#7A7470">SUNLIGHT</text>
      <text x={36} y={29} fontFamily={FRANKLIN} fontSize={14} letterSpacing={0.3} fill={SUN_TEXT_LIGHT}>FOUNDATION</text>
    </g>
  );
}

function SunlightStrip() {
  const rows = POPULATION.slice(0, 5);
  const width = 520;
  const bandH = 80;
  const plot = { x: 106, y: bandH + 24, w: width - 106 - 22, h: 200 };
  const x = d3.scaleBand(rows.map((d) => d.Country), [plot.x, plot.x + plot.w]).paddingInner(0.45).paddingOuter(0.225);
  const y = d3.scaleLinear([0, 1500], [plot.y + plot.h, plot.y]);
  const stripTop = plot.y + plot.h + 70;
  const stripH = 24;
  const height = stripTop + stripH;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: FRANKLIN }}>
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} fill={SUN_DARK} stroke={SUN_ACCENT} />
      <rect x={1} y={1} width={width - 2} height={bandH - 1} fill={SUN_LIGHT} />
      <line x1={1} x2={width - 1} y1={bandH + 0.5} y2={bandH + 0.5} stroke="#FFFFFF" />
      <text x={22} y={36} fontSize={20} fill={SUN_TEXT}>Two countries <tspan fontWeight={700}>dwarf the rest</tspan></text>
      <text x={22} y={60} fontFamily={GEORGIA} fontStyle="italic" fontSize={12} fill={SUN_TEXT_LIGHT}>Population of the five most populous countries, 2023, in millions.</text>
      <SunlightLogo x={width - 22 - 140} y={18} />
      {[0, 500, 1000, 1500].map((v) => (
        <g key={v}>
          <line x1={plot.x} x2={plot.x + plot.w} y1={y(v)} y2={y(v)} stroke="#FFFFFF" />
          <text x={plot.x - 5} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fontWeight={600} fill={SUN_TEXT}>{v === 0 ? '0' : `${d3.format(',d')(v)} m`}</text>
        </g>
      ))}
      {rows.map((d) => (
        <line key={d.Country} x1={(x(d.Country) ?? 0) + x.bandwidth() / 2} x2={(x(d.Country) ?? 0) + x.bandwidth() / 2} y1={plot.y} y2={plot.y + plot.h} stroke="#FFFFFF" />
      ))}
      {rows.map((d) => (
        <g key={d.Country}>
          <rect x={x(d.Country)} y={y(d.Population)} width={x.bandwidth()} height={y(0) - y(d.Population)} fill={SUN_YELLOW} />
          <text x={(x(d.Country) ?? 0) + x.bandwidth() / 2} y={plot.y + plot.h + 18} textAnchor="middle" fontSize={12} fontWeight={600} fill={SUN_TEXT}>{d.Country}</text>
        </g>
      ))}
      <text transform={`translate(${32},${plot.y + plot.h / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fill={SUN_TEXT}>Millions of people</text>
      <text x={plot.x + plot.w / 2} y={plot.y + plot.h + 50} textAnchor="middle" fontSize={12} fill={SUN_TEXT}>Country</text>
      <rect x={1} y={stripTop} width={width - 2} height={stripH - 1} fill={SUN_ACCENT} />
      <line x1={1} x2={width - 1} y1={stripTop + 0.5} y2={stripTop + 0.5} stroke={SUN_DASH} strokeDasharray="4 4" />
      <text x={22} y={stripTop + stripH / 2} dy="0.35em" fontFamily={GEORGIA} fontSize={8} fill={SUN_TEXT_LIGHT}>
        <tspan fontWeight={700}>Source:</tspan> <tspan fontStyle="italic">population.un.org/wpp</tspan>
      </text>
    </svg>
  );
}

// ---------------------------------------------------------------- UNHCR: the © line as a house footer mark

const LATO = "Lato, 'Proxima Nova', Arial, sans-serif";
const UNHCR_BLUE = '#0072BC';
const UNHCR_GREY = '#737373';
const ORIGIN = [
  ['Syria', 6.69], ['Venezuela', 4.03], ['Afghanistan', 2.6], ['South Sudan', 2.19], ['Myanmar', 1.1],
  ['DRC', 0.84], ['Somalia', 0.81], ['Sudan', 0.79], ['Central African Rep.', 0.64], ['Eritrea', 0.52],
].map(([Country, v]) => ({ Country: Country as string, People: v as number }));

function UnhcrFooter() {
  const width = 480;
  const plot = { x: 120, y: 40, w: width - 120 - 20, h: 240 };
  const x = d3.scaleLinear([0, 7], [plot.x, plot.x + plot.w]);
  const y = d3.scaleBand(ORIGIN.map((d) => d.Country), [plot.y, plot.y + plot.h]).paddingInner(0.28).paddingOuter(0.14);
  const footTop = plot.y + plot.h + 58;
  const height = footTop + 22;
  const label = (country: string): ReactNode => {
    const lines = wrap(country, 100, 11, 0.5);
    const cy = (y(country) ?? 0) + y.bandwidth() / 2;
    return lines.map((text, i) => (
      <text key={i} x={plot.x - 8} y={cy + (i - (lines.length - 1) / 2) * 12} dy="0.35em" textAnchor="end" fontSize={11} fill="#262626">{text}</text>
    ));
  };
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: LATO, background: '#ffffff' }}>
      <line x1={0} x2={width} y1={0.5} y2={0.5} stroke={UNHCR_BLUE} strokeWidth={0.67} />
      <text x={10} y={22} fontSize={16} fontWeight={700} fill="#000000">People displaced across borders by country of origin | 2020</text>
      {d3.range(0, 8).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={x(v)} x2={x(v)} y1={plot.y} y2={plot.y + plot.h} stroke="#BFBFBF" strokeWidth={0.67} />}
          <text x={x(v)} y={plot.y + plot.h + 15} textAnchor="middle" fontSize={11} fill="#262626">{v}</text>
        </g>
      ))}
      {ORIGIN.map((d) => (
        <g key={d.Country}>
          <rect x={x(0)} y={y(d.Country)} width={x(d.People) - x(0)} height={y.bandwidth()} fill={UNHCR_BLUE} />
          {label(d.Country)}
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={plot.y} y2={plot.y + plot.h} stroke="#000000" strokeWidth={1} />
      <text x={plot.x + plot.w / 2} y={plot.y + plot.h + 34} textAnchor="middle" fontSize={11} fill={UNHCR_GREY}>Number of people (million)</text>
      <text x={10} y={footTop} fontSize={9.5} fill={UNHCR_GREY}>Source: UNHCR Refugee Data Finder</text>
      <text x={10} y={footTop + 13} fontSize={9.5} fill={UNHCR_GREY}>© UNHCR, The UN Refugee Agency</text>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'notes-and-caption-lines': {
    caption: 'the asterisked note line set above the source, with “Source” bold and underlined, both flush left under the chart',
    render: () => <CatoNotes />,
  },
  'furniture-left-unstated': {
    caption: 'the yellow DHL band across the top carrying the red-on-yellow mark (placeholder letters), the axis title dropped for the deck',
    render: () => <DhlBand />,
  },
  'source-line-dressing': {
    caption: 'a 4/4 dashed #CDCDC9 rule across the panel over a darker #E5E2E0 strip, “Source:” in Georgia bold and the source in italic',
    render: () => <SunlightStrip />,
  },
  'footer-marks-need-a-source': {
    caption: 'the “© UNHCR, The UN Refugee Agency” house line closing the chart bottom-left, on the line after the source',
    render: () => <UnhcrFooter />,
  },
};
