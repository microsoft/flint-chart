import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { STYLE_GUIDE_THEMES } from '../../new-theme-test/themes';
import { realLogo } from '../../new-theme-test/house-logos';

type Row = Record<string, unknown>;
const rowsOf = <T,>(id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as T[];
const titleOf = (id: string) => PREVIEW_CASES.find((c) => c.id === id)?.title ?? '';

// A rough advance per character, as a fraction of the font size, so lines can be broken without measuring.
const NARROW = new Set('iIjl.,:;!|\'()[] '.split(''));
const WIDE = new Set('MWmw%'.split(''));
function textWidth(text: string, size: number, em = 0.55) {
  let width = 0;
  for (const ch of text) width += (NARROW.has(ch) ? 0.55 : WIDE.has(ch) ? 1.45 : /[A-Z0-9]/.test(ch) ? 1.15 : 1) * em;
  return width * size;
}
// Break words into lines no wider than `max`.
function wrap(text: string, size: number, max: number, em?: number) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, em) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// ---------------------------------------------------------------- Microsoft · electricity-mix-area
// The author's words and the promoted axis title keep their case: the deck reads “Generation (TWh)”, unit as written.

interface Mix { Year: number; Source: string; 'Generation (TWh)': number }

function MicrosoftMix() {
  const FONT = "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif";
  const PRIMARY = '#323130';
  const SECONDARY = '#605E5C';
  const GRID = '#EDEBE9';
  const SOURCES = ['Coal', 'Gas', 'Hydro', 'Nuclear', 'Wind & solar', 'Other'];
  const INKS = ['#637CEF', '#E3008C', '#2AA0A4', '#9373C0', '#13A10E', '#3A96DD'];
  const rows = rowsOf<Mix>('electricity-mix-area');
  const width = 440;
  const height = 320;
  const left = 16;
  const right = width - 16;
  const title = wrap(titleOf('electricity-mix-area'), 20, right - left, 0.52);
  const deckY = 26 + title.length * 25 + 2;
  // The key: flush left under the deck, a square per source (the area's own mark), wrapping at the content edge.
  const keyItems: { name: string; ink: string; x: number; row: number }[] = [];
  let kx = left;
  let row = 0;
  SOURCES.forEach((name, i) => {
    const w = 10 + 6 + textWidth(name, 12, 0.5) + 16;
    if (kx + w > right + 16 && kx > left) { kx = left; row += 1; }
    keyItems.push({ name, ink: INKS[i], x: kx, row });
    kx += w;
  });
  const keyY = deckY + 24;
  const m = { top: keyY + (row + 1) * 20 + 10, right: 14, bottom: 30, left: left + 32 };
  const years = [...new Set(rows.map((r) => r.Year))];
  const wide = years.map((Year) => Object.fromEntries([['Year', Year], ...rows.filter((r) => r.Year === Year).map((r) => [r.Source, r['Generation (TWh)']])]) as Record<string, number>);
  // Coal on top, Other at the bottom, as the issue chart stacks them.
  const stack = d3.stack<Record<string, number>>().keys([...SOURCES].reverse()).offset(d3.stackOffsetExpand)(wide);
  const x = d3.scaleLinear([1990, 2020], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 1], [height - m.bottom, m.top]);
  const area = d3.area<d3.SeriesPoint<Record<string, number>>>().x((d) => x(d.data.Year)).y0((d) => y(d[0])).y1((d) => y(d[1]));
  const ticks = y.ticks(5);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      {title.map((line, i) => (
        <text key={line} x={left} y={30 + i * 25} fontSize={20} fontWeight={600} fill={PRIMARY}>{line}</text>
      ))}
      <text x={left} y={deckY} fontSize={11} fill={PRIMARY}>Generation (TWh)</text>
      {keyItems.map((k) => (
        <g key={k.name} transform={`translate(${k.x},${keyY + k.row * 20})`}>
          <rect y={-5} width={10} height={10} fill={k.ink} />
          <text x={16} dy="0.35em" fontSize={12} fill={PRIMARY}>{k.name}</text>
        </g>
      ))}
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={SECONDARY}>
            {tick === 1 ? '100%' : Math.round(tick * 100)}
          </text>
        </g>
      ))}
      {stack.map((series) => (
        <path key={series.key} d={area(series) ?? ''} fill={INKS[SOURCES.indexOf(series.key)]} />
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={SECONDARY} />
      {d3.range(1990, 2021, 5).map((year) => (
        <g key={year} transform={`translate(${x(year)},${y(0)})`}>
          <line y2={4} stroke={SECONDARY} />
          <text y={17} textAnchor="middle" fontSize={12} fill={SECONDARY}>{year}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- MetLife · key-number
// The specimen's key-value block: an upper-case label, the exact dollars in Circular bold, an “as of” line.

function MetlifeKeyNumber() {
  const HEAD = "'MetLife Circular', 'Circular Std', Poppins, 'Noto Sans', Arial, sans-serif";
  const BODY = "'Noto Sans', Arial, sans-serif";
  const BLACK = '#000000';
  const gap = STYLE_GUIDE_THEMES.find((t) => t.id === 'metlife')?.gaps.find((g) => g.id === 'key-number');
  const row = ((gap?.flint as { data?: { values?: Row[] } } | undefined)?.data?.values?.[0] ?? { Metric: 'Total account value', Value: 38752.11 }) as { Metric: string; Value: number };
  const width = 360;
  const height = 130;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={16} y={30} fontFamily={BODY} fontSize={13} letterSpacing={0.3} fill={BLACK}>{`${row.Metric.toUpperCase()}:`}</text>
      <text x={14} y={78} fontFamily={HEAD} fontSize={40} fontWeight={700} fill={BLACK}>{d3.format('$,.2f')(row.Value)}</text>
      <text x={17} y={104} fontFamily={BODY} fontSize={12} fill={BLACK}>as of 28/02/2020</text>
    </svg>
  );
}

// ---------------------------------------------------------------- WWF · us-unemployment
// The headline keeps its stated 24px in the condensed face and wraps onto a second line instead of shrinking.

interface Rate { Year: number; 'Unemployment (%)': number }

function WwfUnemployment() {
  const HEAD = "'WWF', 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif";
  const BODY = "'Open Sans', Arial, sans-serif";
  const AQUA = '#009191';
  const BLACK = '#000000';
  const rows = rowsOf<Rate>('us-unemployment');
  const width = 390;
  const height = 320;
  const left = 16;
  const logo = realLogo('wwf');
  const title = wrap(titleOf('us-unemployment').toUpperCase(), 24, width - 2 * left, 0.46);
  const titleTop = 16 + 44 + 10;
  const deckY = titleTop + 20 + (title.length - 1) * 26 + 22;
  const m = { top: deckY + 30, right: 16, bottom: 28, left: left + 26 };
  const x = d3.scaleLinear([2000, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 10], [height - m.bottom, m.top]);
  const line = d3.line<Rate>().x((d) => x(d.Year)).y((d) => y(d['Unemployment (%)']));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block' }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      {logo
        ? <image href={logo} x={left} y={16} width={30} height={44} />
        : <rect x={left + 0.5} y={16.5} width={29} height={43} fill="none" stroke={BLACK} strokeDasharray="3 2" />}
      {title.map((text, i) => (
        <text key={text} x={left} y={titleTop + 20 + i * 26} fontFamily={HEAD} fontSize={24} fontWeight={700} fill={BLACK}>{text}</text>
      ))}
      <text x={left} y={deckY} fontFamily={BODY} fontSize={13} fill={BLACK}>Unemployment (%)</text>
      <line x1={m.left} x2={m.left} y1={y(10)} y2={y(0)} stroke={BLACK} />
      {y.ticks(5).map((tick) => (
        <g key={tick} transform={`translate(${m.left},${y(tick)})`}>
          <line x2={-4} stroke={BLACK} />
          <text x={-7} dy="0.35em" textAnchor="end" fontFamily={HEAD} fontSize={13} fill={BLACK}>{tick}</text>
        </g>
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={BLACK} />
      {d3.range(2000, 2021, 5).map((year) => (
        <text key={year} x={x(year)} y={y(0) + 18} textAnchor="middle" fontFamily={HEAD} fontSize={13} fill={BLACK}>{year}</text>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={AQUA} strokeWidth={2.5} strokeLinejoin="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- RSS · ev-share
// plot.title.position = "plot": the headline runs on one line from the plot's outer edge (the y title's) across
// the whole content width, end-label column included, not broken at the panel's width.

interface Ev { Year: number; Country: string; 'EV share (%)': number }

function RssEvShare() {
  const FONT = "'Source Sans 3', 'Source Sans Pro', sans-serif";
  const BLACK = '#000000';
  const TICK = '#4D4D4D';
  const GRID = '#EBEBEB';
  const MINOR = '#F0F0F0';
  const COUNTRIES = ['Norway', 'China', 'Germany', 'United States'];
  const INKS = ['#3FA535', '#F4C100', '#009CC4', '#F07D00'];
  const rows = rowsOf<Ev>('ev-share');
  const width = 470;
  const height = 320;
  const left = 14;
  const m = { top: 52, right: 84, bottom: 46, left: left + 20 + 28 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<Ev>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const ends = COUNTRIES.map((name, i) => ({ name, ink: INKS[i], y: y(rows.find((r) => r.Country === name && r.Year === 2023)!['EV share (%)']) }))
    .sort((a, b) => a.y - b.y);
  ends.forEach((end, i) => { if (i) end.y = Math.max(end.y, ends[i - 1].y + 14); });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={left} y={30} fontSize={18} fontWeight={700} fill={BLACK}>{titleOf('ev-share')}</text>
      {d3.range(10, 100, 20).map((v) => <line key={`my${v}`} x1={m.left} x2={width - m.right} y1={y(v)} y2={y(v)} stroke={MINOR} />)}
      {d3.range(2018.5, 2023, 1).map((v) => <line key={`mx${v}`} x1={x(v)} x2={x(v)} y1={y(0)} y2={y(100)} stroke={MINOR} />)}
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />
          <text x={m.left - 6} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={TICK}>{tick}</text>
        </g>
      ))}
      {d3.range(2018, 2024).map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={y(0)} y2={y(100)} stroke={GRID} />
          <text x={x(year)} y={y(0) + 16} textAnchor="middle" fontSize={12} fill={TICK}>{year}</text>
        </g>
      ))}
      <text transform={`translate(${left + 12},${(y(0) + y(100)) / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={BLACK}>EV share (%)</text>
      <text x={(m.left + width - m.right) / 2} y={height - 10} textAnchor="middle" fontSize={14} fill={BLACK}>Year</text>
      {COUNTRIES.map((name, i) => (
        <path key={name} d={line(rows.filter((r) => r.Country === name)) ?? ''} fill="none" stroke={INKS[i]} strokeWidth={1.5} />
      ))}
      {ends.map((end) => (
        <text key={end.name} x={width - m.right + 6} y={end.y} dy="0.35em" fontSize={12} fill={end.ink}>{end.name}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- CMU · population
// titleBlock.anchor: 'start' on a horizontal bar: the headline starts at the content edge, left of the row names.

interface Pop { Country: string; Population: number }

function CmuPopulation() {
  const FONT = "Helvetica, 'Helvetica Neue', Arimo, Arial, sans-serif";
  const SKY = '#007bc0';
  const MUTED = '#3c3c3c';
  const GRID = '#e1e1e1';
  const rows = rowsOf<Pop>('population');
  const width = 480;
  const height = 320;
  const left = 16;
  const labelWidth = d3.max(rows, (r) => textWidth(r.Country, 16, 0.47)) ?? 100;
  const m = { top: 54, right: 22, bottom: 56, left: left + labelWidth + 10 };
  const x = d3.scaleLinear([0, 1500], [m.left, width - m.right]);
  const y = d3.scaleBand(rows.map((r) => r.Country), [m.top, height - m.bottom]).padding(0.25);
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={left} y={32} fontSize={20} fontWeight={700} fill="#000000">{titleOf('population')}</text>
      {[0, 500, 1000, 1500].map((tick) => (
        <g key={tick}>
          <line x1={x(tick)} x2={x(tick)} y1={m.top} y2={height - m.bottom} stroke={GRID} />
          <text x={x(tick)} y={height - m.bottom + 20} textAnchor="middle" fontSize={16} fill={MUTED}>{d3.format(',')(tick)}</text>
        </g>
      ))}
      {rows.map((r) => (
        <g key={r.Country}>
          <rect x={x(0)} y={y(r.Country)} width={x(r.Population) - x(0)} height={y.bandwidth()} fill={SKY} />
          <text x={m.left - 8} y={y(r.Country)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={16} fill={MUTED}>{r.Country}</text>
        </g>
      ))}
      <text x={(m.left + width - m.right) / 2} y={height - 10} textAnchor="middle" fontSize={16} fill={MUTED}>Population</text>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'case-mangles-units': {
    caption: 'the case rule applies to the author’s words only: the promoted axis title stays “Generation (TWh)”, unit as written',
    render: () => <MicrosoftMix />,
  },
  'kpi-figure-compacted': {
    caption: 'the exact figure “$38,752.11” under an upper-case label, with an “as of” line, flush left',
    render: () => <MetlifeKeyNumber />,
  },
  'headline-shrinks-to-fit': {
    caption: 'the headline keeps its stated 24px and wraps to a second line rather than shrinking toward the 13px deck',
    render: () => <WwfUnemployment />,
  },
  'headline-wraps-at-plot-width': {
    caption: 'the headline set on one line from the plot’s outer edge across the full content width, end-label column included',
    render: () => <RssEvShare />,
  },
  'title-anchor-ignored': {
    caption: 'the headline starts at the content’s left edge, left of the row names, as on every other CMU chart',
    render: () => <CmuPopulation />,
  },
};
