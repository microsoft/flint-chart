import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { EV_SHARE, UNEMPLOYMENT } from '../../new-theme-test/probes';
import canada from '../../new-theme-test/themes/gov-canada';

/** Rough advance width of a run of text, for laying out keys and boxes without measuring the DOM. */
const textWidth = (text: string, size: number, factor = 0.52) => text.length * size * factor;

// ---------------------------------------------------------------- focus-fade · Adobe Spectrum, Norway hovered

const SPECTRUM_FONT = "'Adobe Clean', 'Source Sans 3', 'Source Sans Pro', -apple-system, 'Segoe UI', Roboto, sans-serif";
const SPECTRUM_SERIES = ['#0FB5AE', '#4046CA', '#F68511', '#DE3D82'];
const GRAY_800 = '#222222';
const GRAY_700 = '#464646';
const GRAY_300 = '#D5D5D5';
const EV4 = ['Norway', 'China', 'Germany', 'United States'];
const FOCUS = 'Norway';
/** React Spectrum Charts' FADE_FACTOR, and the 0.5px a hovered line gains over its 2.5px. */
const FADE = 0.2;

function SpectrumFocus() {
  const width = 450;
  const height = 352;
  const m = { top: 50, left: 66, plotW: 360, plotH: 210 };
  const rows = EV_SHARE.filter((r) => EV4.includes(r.Country));
  const years = Array.from(new Set(rows.map((r) => r.Year))).sort((a, b) => a - b);
  const allYears = d3.range(years[0], years[years.length - 1] + 1);
  const x = d3.scalePoint<number>().domain(allYears).range([m.left, m.left + m.plotW]);
  const y = d3.scaleLinear().domain([0, 100]).range([m.top + m.plotH, m.top]);
  const color = d3.scaleOrdinal<string, string>().domain(EV4).range(SPECTRUM_SERIES);
  const line = d3.line<{ Year: number; 'EV share (%)': number }>().x((d) => x(d.Year)!).y((d) => y(d['EV share (%)']));
  const series = EV4.map((name) => ({ name, values: rows.filter((r) => r.Country === name).sort((a, b) => a.Year - b.Year) }));
  // Faded series first, the hovered one on top.
  const order = [...series.filter((s) => s.name !== FOCUS), ...series.filter((s) => s.name === FOCUS)];
  const bottom = m.top + m.plotH;

  // The key: rounded-square swatches, one row, centred under the plot.
  const swatch = 13;
  const items = EV4.map((name) => ({ name, w: swatch + 6 + textWidth(name, 14, 0.5) }));
  const keyW = d3.sum(items, (d) => d.w) + 20 * (items.length - 1);
  let kx = m.left + m.plotW / 2 - keyW / 2;
  const keyY = 334;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: SPECTRUM_FONT, background: '#FFFFFF' }}>
      <text x={m.left - 50} y={28} fontSize={22} fontWeight={700} fill={GRAY_800}>Norway leads electric-car sales</text>
      {y.ticks(5).map((t) => (
        <g key={t}>
          <line x1={m.left} x2={m.left + m.plotW} y1={y(t)} y2={y(t)} stroke={t === 0 ? GRAY_800 : GRAY_300} strokeWidth={1} />
          <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={14} fill={GRAY_700}>{t}</text>
        </g>
      ))}
      {allYears.map((yr) => (
        <text key={yr} x={x(yr)} y={bottom + 8} dy="0.8em" textAnchor="middle" fontSize={14} fill={GRAY_700}>{yr}</text>
      ))}
      <text transform={`translate(${m.left - 44},${m.top + m.plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={GRAY_700}>EV share (%)</text>
      <text x={m.left + m.plotW / 2} y={bottom + 46} textAnchor="middle" fontSize={14} fill={GRAY_700}>Year</text>
      {order.map((s) => {
        const focused = s.name === FOCUS;
        return (
          <path key={s.name} d={line(s.values) ?? ''} fill="none" stroke={color(s.name)} strokeWidth={focused ? 3 : 2.5}
            strokeOpacity={focused ? 1 : FADE} strokeLinejoin="round" strokeLinecap="round" />
        );
      })}
      {items.map((it) => {
        const at = kx;
        kx += it.w + 20;
        const opacity = it.name === FOCUS ? 1 : 0.3;
        return (
          <g key={it.name} transform={`translate(${at},${keyY})`} opacity={opacity}>
            <rect x={0} y={-swatch / 2} width={swatch} height={swatch} rx={3.5} fill={color(it.name)} />
            <text x={swatch + 6} y={0} dy="0.34em" fontSize={14} fill={GRAY_800}>{it.name}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- accessibility-furniture · Canada.ca, the table beneath

const RUBIK = "Rubik, 'Nunito Sans', Calibri, sans-serif";
const NUNITO = "'Nunito Sans', Calibri, sans-serif";
const CA_INK = '#252525';
const CA_GRID = '#E0E0E0';
const CA_AXIS = '#96A8B2';
const CA_MINT = '#55C0A3';
const CA_STRIPE = '#F2F5F6';

type Province = { Province: string; 'Population (millions)': number };
const PROVINCES = (canada.gaps.find((g) => g.id === 'data-table')?.flint?.data as { values: Province[] }).values;

function CanadaWithTable() {
  const width = 460;
  const m = { top: 56, left: 66, plotW: 360, plotH: 160 };
  const bottom = m.top + m.plotH;
  const title = 'Population of the Largest Provinces';
  const x = d3.scaleBand<string>().domain(PROVINCES.map((d) => d.Province)).range([m.left, m.left + m.plotW]).paddingInner(0.33).paddingOuter(0.3);
  const y = d3.scaleLinear().domain([0, 18]).range([bottom, m.top]);
  const ticks = d3.range(0, 19, 3);

  // The data table: Heading 3 caption, 2px header rule, 1px row rules, striped rows.
  const tableTop = bottom + 96;
  const tx0 = 14;
  const tx1 = width - 14;
  const headH = 26;
  const rowH = 21;
  const height = tableTop + headH + rowH * PROVINCES.length + 14;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: RUBIK, background: '#FFFFFF' }}>
      <text x={m.left + m.plotW / 2} y={32} textAnchor="middle" fontSize={24} fill={CA_INK}>{title}</text>
      {ticks.map((t) => (
        <g key={t}>
          {t > 0 && <line x1={m.left} x2={m.left + m.plotW} y1={y(t)} y2={y(t)} stroke={CA_GRID} strokeDasharray="5,5" />}
          <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={13} fill={CA_INK}>{t}</text>
        </g>
      ))}
      {PROVINCES.map((d) => (
        <g key={d.Province}>
          <rect x={x(d.Province)} y={y(d['Population (millions)'])} width={x.bandwidth()} height={bottom - y(d['Population (millions)'])} fill={CA_MINT} />
          <text x={x(d.Province)! + x.bandwidth() / 2} y={y(d['Population (millions)']) - 4} textAnchor="middle" fontSize={13} fill={CA_INK}>
            {d['Population (millions)'].toFixed(1)}
          </text>
          <text x={x(d.Province)! + x.bandwidth() / 2} y={bottom + 10} dy="0.8em" textAnchor="middle" fontSize={13} fill={CA_INK}>{d.Province}</text>
        </g>
      ))}
      <line x1={m.left} x2={m.left} y1={m.top - 4} y2={bottom + 1.25} stroke={CA_AXIS} strokeWidth={2.5} />
      <line x1={m.left - 1.25} x2={m.left + m.plotW} y1={bottom} y2={bottom} stroke={CA_AXIS} strokeWidth={2.5} />
      <text transform={`translate(${m.left - 36},${m.top + m.plotH / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={CA_INK}>Population (millions)</text>
      <text x={m.left + m.plotW / 2} y={bottom + 50} textAnchor="middle" fontSize={14} fill={CA_INK}>Province</text>

      <g style={{ fontFamily: NUNITO }} fill={CA_INK}>
        <text x={tx0} y={tableTop - 14} fontFamily={RUBIK} fontSize={18} fontWeight={500} letterSpacing={0.5}>{title}</text>
        <text x={tx0 + 10} y={tableTop + headH / 2} dy="0.34em" fontSize={13} fontWeight={700}>Province</text>
        <text x={tx1 - 10} y={tableTop + headH / 2} dy="0.34em" textAnchor="end" fontSize={13} fontWeight={700}>Population (millions)</text>
        <line x1={tx0} x2={tx1} y1={tableTop + headH - 1} y2={tableTop + headH - 1} stroke={CA_AXIS} strokeWidth={2} />
        {PROVINCES.map((d, i) => {
          const ry = tableTop + headH + i * rowH;
          return (
            <g key={d.Province}>
              <rect x={tx0} y={ry} width={tx1 - tx0} height={rowH} fill={i % 2 ? CA_STRIPE : '#FFFFFF'} />
              <text x={tx0 + 10} y={ry + rowH / 2} dy="0.34em" fontSize={13}>{d.Province}</text>
              <text x={tx1 - 10} y={ry + rowH / 2} dy="0.34em" textAnchor="end" fontSize={13}>{d['Population (millions)'].toFixed(1)}</text>
              <line x1={tx0} x2={tx1} y1={ry + rowH - 0.5} y2={ry + rowH - 0.5} stroke={CA_AXIS} strokeWidth={1} />
            </g>
          );
        })}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- hover-cursor · Apple HIG, scrubbed to 2020

const APPLE_FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif";
const APPLE_DISPLAY = "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Helvetica Neue', Arial, sans-serif";
const BLUE = '#007AFF';
const TICK_LABEL = '#C5C5C7';
const APPLE_GRID = '#E5E5EA';
const VGRID = '#D1D1D6';
const SECONDARY = '#8A8A8E';
const READOUT_FILL = '#F2F2F7';
const SCRUB_YEAR = 2020;

function AppleScrub() {
  const width = 420;
  const height = 336;
  const m = { top: 100, left: 14, plotW: 366, plotH: 206 };
  const bottom = m.top + m.plotH;
  const right = m.left + m.plotW;
  const rows = UNEMPLOYMENT;
  const x = d3.scaleLinear().domain([2000, 2023]).range([m.left, right]);
  const y = d3.scaleLinear().domain([0, 12]).range([bottom, m.top]);
  const line = d3.line<(typeof rows)[number]>().x((d) => x(d.Year)).y((d) => y(d['Unemployment (%)']));
  const area = d3.area<(typeof rows)[number]>().x((d) => x(d.Year)).y0(bottom).y1((d) => y(d['Unemployment (%)']));
  const picked = rows.find((r) => r.Year === SCRUB_YEAR)!;
  const px = x(picked.Year);
  const py = y(picked['Unemployment (%)']);

  // The read-out sits above the plot on the indicator, kept inside the chart's width.
  const boxW = 84;
  const boxH = 36;
  const boxX = Math.max(m.left, Math.min(px - boxW / 2, width - 6 - boxW));
  const boxY = m.top - boxH - 8;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: APPLE_FONT, background: '#FFFFFF' }}>
      <defs>
        <linearGradient id="pub-apple-wash" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={BLUE} stopOpacity={0.3} />
          <stop offset="100%" stopColor={BLUE} stopOpacity={0} />
        </linearGradient>
      </defs>
      <text x={m.left} y={20} fontFamily={APPLE_DISPLAY} fontSize={17} fontWeight={600} fill="#000000">Unemployment Spiked Twice</text>
      <text x={m.left} y={40} fontSize={15} fill="#000000">US unemployment rate, %.</text>
      {[0, 5, 10].map((t) => (
        <g key={t}>
          <line x1={m.left} x2={right} y1={y(t)} y2={y(t)} stroke={APPLE_GRID} />
          <text x={right + 8} y={y(t)} dy="0.32em" fontSize={12} fill={TICK_LABEL}>{t}</text>
        </g>
      ))}
      {[2000, 2005, 2010, 2015, 2020].map((yr) => (
        <g key={yr}>
          <line x1={x(yr)} x2={x(yr)} y1={m.top} y2={bottom + 6} stroke={VGRID} strokeDasharray="2,2" />
          <text x={x(yr) + 3} y={bottom + 4} dy="0.8em" fontSize={12} fill={TICK_LABEL}>{yr}</text>
        </g>
      ))}
      <path d={area(rows) ?? ''} fill="url(#pub-apple-wash)" />
      <path d={line(rows) ?? ''} fill="none" stroke={BLUE} strokeWidth={2} strokeLinejoin="round" />
      <line x1={px} x2={px} y1={boxY + boxH} y2={bottom} stroke={SECONDARY} strokeWidth={1} />
      <rect x={boxX} y={boxY} width={boxW} height={boxH} rx={6} fill={READOUT_FILL} />
      <text x={boxX + boxW / 2} y={boxY + 13} textAnchor="middle" fontSize={10} fontWeight={600} fill={SECONDARY}>{SCRUB_YEAR} AVERAGE</text>
      <text x={boxX + boxW / 2} y={boxY + 30} textAnchor="middle" fontSize={15} fontWeight={600} fill="#000000">{picked['Unemployment (%)'].toFixed(1)}%</text>
      <circle cx={px} cy={py} r={4.7} fill={BLUE} stroke="#FFFFFF" strokeWidth={2} />
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'focus-fade': {
    caption: 'Spectrum with Norway hovered: its line at full ink and 3px, the other three and their key entries faded to 20–30%',
    render: () => <SpectrumFocus />,
  },
  'accessibility-furniture': {
    caption: 'Canada.ca column graph with its raw data table printed beneath: 2px header rule, 1px row rules, striped rows',
    render: () => <CanadaWithTable />,
  },
  'hover-cursor': {
    caption: 'Apple scrub at 2020: a grey vertical indicator, a ringed point and the value read out in a rounded header above the plot',
    render: () => <AppleScrub />,
  },
};
