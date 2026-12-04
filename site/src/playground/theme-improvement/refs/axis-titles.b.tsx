import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { MEDALS } from '../../new-theme-test/probes';

const preview = (id: string) => PREVIEW_CASES.find((c) => c.id === id)!.data as Record<string, any>[];
// A rough advance width for laying out keys; the faces here are all ~0.55 em on average.
const textWidth = (text: string, size: number) => text.length * size * 0.55;

// ---------------------------------------------------------------- Mailchimp · ev-share, no axis titles

function MailchimpEvShare() {
  const FONT = "Graphik, 'Helvetica Neue', Helvetica, Arial, sans-serif";
  const PEPPERCORN = '#241C15';
  const WARM_GREY = '#716C69';
  const GRID = '#E9E8E8';
  const COMBO_ONE = ['#F97F50', '#4F135E', '#99C7EF', '#FAD173'];
  const rows = preview('ev-share') as { Year: number; Country: string; 'EV share (%)': number }[];
  const countries = Array.from(new Set(rows.map((r) => r.Country)));
  const W = 460;
  const H = 330;
  const m = { top: 104, right: 18, bottom: 32, left: 44 };
  const x = d3.scaleLinear([2018, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 100], [H - m.bottom, m.top]);
  const line = d3.line<{ Year: number; 'EV share (%)': number }>((r) => x(r.Year), (r) => y(r['EV share (%)']));
  const key = countries.map((name) => ({ name, width: 22 + textWidth(name, 12) }));
  let cursor = W - m.right;
  const keyAt = key.slice().reverse().map((k) => { cursor -= k.width; const at = cursor; cursor -= 18; return { ...k, at }; }).reverse();
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: FONT, background: '#fff' }}>
      <text x={m.left - 30} y={34} fontSize={19} fill={PEPPERCORN}>Electric-vehicle Share of New Car Sales (%)</text>
      {keyAt.map((k, i) => (
        <g key={k.name} transform={`translate(${k.at},72)`}>
          <line x1={0} x2={16} y1={0} y2={0} stroke={COMBO_ONE[i]} strokeWidth={2} />
          <text x={22} dy="0.35em" fontSize={12} fill={PEPPERCORN}>{k.name}</text>
        </g>
      ))}
      {[0, 50, 100].map((v) => (
        <g key={v}>
          {v > 0 && <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={GRID} />}
          <text x={m.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={11} fill={WARM_GREY}>{v}%</text>
        </g>
      ))}
      {countries.map((c, i) => (
        <path key={c} d={line(rows.filter((r) => r.Country === c))!} fill="none" stroke={COMBO_ONE[i]} strokeWidth={2} strokeLinejoin="round" />
      ))}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={PEPPERCORN} strokeWidth={1.5} />
      {d3.range(2018, 2024).map((year) => (
        <g key={year} transform={`translate(${x(year)},${y(0)})`}>
          <line y1={0} y2={5} stroke={PEPPERCORN} strokeWidth={1.5} />
          <text y={9} dy="0.71em" textAnchor="middle" fontSize={11} fill={PEPPERCORN}>{year}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- ONS · us-unemployment, flat y title under the title block

function OnsUnemployment() {
  const FONT = "'Open Sans', Helvetica, Arial, sans-serif";
  const OCEAN = '#206095';
  const BLACK = '#222222';
  const GREY75 = '#707071';
  const GREY40 = '#B3B3B3';
  const GREY20 = '#D9D9D9';
  const rows = preview('us-unemployment') as { Year: number; 'Unemployment (%)': number }[];
  const W = 440;
  const H = 340;
  const m = { top: 84, right: 18, bottom: 34, left: 34 };
  const x = d3.scaleLinear([2000, 2023], [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 10], [H - m.bottom, m.top]);
  const line = d3.line<(typeof rows)[number]>((r) => x(r.Year), (r) => y(r['Unemployment (%)']));
  const last = rows[rows.length - 1];
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: FONT, background: '#fff' }}>
      <text x={8} y={24} fontSize={20} fontWeight={700} fill={BLACK}>US unemployment rate, 2000–2023 (%)</text>
      {/* The flat y title sits in the gap between the title block and the plot, left-aligned above the axis. */}
      <text x={8} y={m.top - 20} fontSize={14} fill={GREY75}>Unemployment (%)</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? GREY40 : GREY20} strokeWidth={v === 0 ? 1.5 : 1} />
          <text x={m.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={14} fill={GREY75}>{v}</text>
        </g>
      ))}
      {[2000, 2005, 2010, 2015, 2020].map((year) => (
        <g key={year} transform={`translate(${x(year)},${y(0)})`}>
          <line y1={1} y2={7} stroke={GREY20} />
          <text y={10} dy="0.71em" textAnchor="middle" fontSize={14} fill={GREY75}>{year}</text>
        </g>
      ))}
      <path d={line(rows)!} fill="none" stroke={OCEAN} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last.Year)} cy={y(last['Unemployment (%)'])} r={3.5} fill={OCEAN} />
    </svg>
  );
}

// ---------------------------------------------------------------- Justice Innovation Lab · filings, no title on either axis

const FILINGS = [[2016, 3110], [2017, 2960], [2018, 4306], [2019, 5501], [2020, 3919], [2021, 2880], [2022, 1641]].map(([Year, Cases]) => ({ Year: String(Year), Cases }));

function JilFilings() {
  const FONT = "Matter, 'Work Sans', Arial, sans-serif";
  const INK = '#1a1a1a';
  const AXIS = '#5e667d';
  const DARK_BLUE = '#2b5e88';
  const W = 500;
  const H = 390;
  const m = { top: 138, right: 12, bottom: 34, left: 66 };
  const x = d3.scaleBand(FILINGS.map((r) => r.Year), [m.left, W - m.right]).paddingInner(0.14).paddingOuter(0.07);
  const y = d3.scaleLinear([0, 6000], [H - m.bottom, m.top]);
  const comma = d3.format(',');
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: FONT, background: '#fff' }}>
      {/* The title block starts where the x axis starts. */}
      <text x={m.left} fontSize={26.7} fontWeight={600} fill={INK}>
        <tspan x={m.left} y={30}>Filings peaked in 2019 and</tspan>
        <tspan x={m.left} y={63}>have fallen since</tspan>
      </text>
      <text x={m.left} y={100} fontSize={21.3} fill={INK}>Cases filed per year</text>
      {[0, 2000, 4000, 6000].map((v) => (
        <text key={v} x={m.left - 10} y={y(v)} dy="0.35em" textAnchor="end" fontSize={17.3} fill={INK}>{comma(v)}</text>
      ))}
      {FILINGS.map((r) => (
        <g key={r.Year}>
          <rect x={x(r.Year)} y={y(r.Cases)} width={x.bandwidth()} height={y(0) - y(r.Cases)} fill={DARK_BLUE} />
          <text x={x(r.Year)! + x.bandwidth() / 2} y={y(r.Cases) - 6} textAnchor="middle" fontSize={18.7} fontWeight={600} fill="#000">{comma(r.Cases)}</text>
          <text x={x(r.Year)! + x.bandwidth() / 2} y={y(0) + 8} dy="0.71em" textAnchor="middle" fontSize={17.3} fill={INK}>{r.Year}</text>
        </g>
      ))}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke={AXIS} strokeWidth={0.67} />
    </svg>
  );
}

// ---------------------------------------------------------------- RADx-UP · clustered bars, x title flush left, y title at the top

function RadxMedals() {
  const FONT = "'Trebuchet MS', 'Fira Sans', 'Lucida Grande', sans-serif";
  const INK = '#484D57';
  const GRID = '#E5EDF5';
  const countries = ['United States', 'China', 'Japan'];
  const medals = ['Gold', 'Silver', 'Bronze'];
  // Medals have a natural order, so they take the guide's Duke Blue tints, darkest first (its alternate scheme).
  const tints = ['#00539B', '#4C86BD', '#99BAD7'];
  const rows = MEDALS.filter((r) => countries.includes(r.Country));
  const W = 470;
  const H = 360;
  const m = { top: 92, right: 20, bottom: 50, left: 86 };
  const yOuter = d3.scaleBand(countries, [m.top, H - m.bottom]).paddingInner(0.3).paddingOuter(0.15);
  const yInner = d3.scaleBand(medals, [0, yOuter.bandwidth()]).paddingInner(0.08);
  const x = d3.scaleLinear([0, 50], [m.left, W - m.right]);
  const titleStyle = { fontSize: 10, fontWeight: 700, fontStyle: 'italic', fill: INK } as const;
  let cursor = 16 + textWidth('Medal:', 10) + 10;
  const key = medals.map((name) => { const at = cursor; cursor += 12 + textWidth(name, 10) + 14; return { name, at }; });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: FONT, background: '#fff' }}>
      <text x={16} y={30} fontSize={18} fill={INK}>The United States won the most medals</text>
      <text x={16} y={48} fontSize={12} fill={INK}>Medals won at the Paris 2024 Olympic Games, by type</text>
      <g transform="translate(0,72)">
        <text x={16} dy="0.35em" fontSize={10} fill={INK}>Medal:</text>
        {key.map((k, i) => (
          <g key={k.name} transform={`translate(${k.at},0)`}>
            <rect x={0} y={-4} width={8} height={8} fill={tints[i]} />
            <text x={12} dy="0.35em" fontSize={10} fill={INK}>{k.name}</text>
          </g>
        ))}
      </g>
      {x.ticks(5).map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={m.top} y2={H - m.bottom} stroke={GRID} />
          <text x={x(v)} y={H - m.bottom + 8} dy="0.71em" textAnchor="middle" fontSize={10} fill={INK}>{v}</text>
        </g>
      ))}
      {rows.map((r) => (
        <rect key={`${r.Country}-${r.Medal}`} x={x(0)} y={yOuter(r.Country)! + yInner(r.Medal)!} width={x(r.Count) - x(0)} height={yInner.bandwidth()} fill={tints[medals.indexOf(r.Medal)]} />
      ))}
      {countries.map((c) => {
        const lines = c === 'United States' ? ['United', 'States'] : [c];
        const mid = yOuter(c)! + yOuter.bandwidth() / 2;
        return (
          <text key={c} x={m.left - 8} textAnchor="end" fontSize={10} fill={INK}>
            {lines.map((l, i) => <tspan key={l} x={m.left - 8} y={mid + (i - (lines.length - 1) / 2) * 12} dy="0.35em">{l}</tspan>)}
          </text>
        );
      })}
      <line x1={m.left} x2={m.left} y1={m.top} y2={H - m.bottom} stroke={INK} />
      {/* The y title reads up and ends level with the plot's top; the x title starts at the axis's left end. */}
      <text transform={`translate(${22},${m.top}) rotate(-90)`} textAnchor="end" dy="0.35em" {...titleStyle}>COUNTRY</text>
      <text x={m.left} y={H - m.bottom + 34} {...titleStyle}>COUNT</text>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'axis-titles-never': {
    caption: 'no axis title and no deck: the headline names the measure and every y tick carries its % (0%, 50%, 100%).',
    render: () => <MailchimpEvShare />,
  },
  'flat-title-band-above-headline': {
    caption: 'the headline at the top of the canvas; the flat "Unemployment (%)" sits in the gap between it and the plot.',
    render: () => <OnsUnemployment />,
  },
  'axis-title-policy-per-axis': {
    caption: 'fig. 3: no title on either axis — the y axis is never titled, and years need no x title; the deck names the measure.',
    render: () => <JilFilings />,
  },
  'axis-title-anchor': {
    caption: '"COUNT" starts at the left end of the x axis; the rotated "COUNTRY" ends level with the top of the plot.',
    render: () => <RadxMedals />,
  },
};
