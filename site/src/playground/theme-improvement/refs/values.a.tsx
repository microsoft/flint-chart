import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { POPULATION } from '../../new-theme-test/probes';
import metlife from '../../new-theme-test/themes/metlife';

// ---------------------------------------------------------------- data, from where the issue charts take it

const caseRows = <T,>(id: string) => PREVIEW_CASES.find((c) => c.id === id)!.data as T[];
const MEDALS = caseRows<{ Country: string; Medal: string; Count: number }>('medals-grouped');
const UNEMPLOYMENT = caseRows<{ Year: number; 'Unemployment (%)': number }>('us-unemployment');
const BENEFITS = ((metlife.gaps.find((g) => g.id === 'bar-list')!.flint!.data as { values: unknown[] }).values) as { Age: string; Programme: string; Share: number }[];
const POPULATION6 = POPULATION.slice(0, 6);

/** A rough text width: enough to wrap labels and keep them clear of each other. */
const textWidth = (text: string, size: number) => text.length * size * 0.55;

function wrap(text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size) > width) { lines.push(line); line = word; } else line = next;
  }
  return line ? [...lines, line] : lines;
}

// ---------------------------------------------------------------- Government of Canada: values above the columns, axes kept

function GovCanadaMedals() {
  const RUBIK = "Rubik, 'Nunito Sans', Calibri, sans-serif";
  const NUNITO = "'Nunito Sans', Calibri, sans-serif";
  const INK = '#252525';
  const GRID = '#E0E0E0';
  const AXIS = '#96A8B2';
  const kinds = ['Gold', 'Silver', 'Bronze'];
  const colour = d3.scaleOrdinal<string, string>(kinds, ['#477C8E', '#ADE18D', '#43BDBC']);
  const countries = Array.from(new Set(MEDALS.map((r) => r.Country)));

  const width = 560;
  const height = 360;
  const m = { top: 62, right: 132, bottom: 78, left: 62 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  // “Always include an additional increment greater than the dataset”: 44 medals → a 50 top.
  const y = d3.scaleLinear([0, 50], [ih, 0]);
  const x = d3.scaleBand(countries, [0, iw]).paddingInner(0.33).paddingOuter(0.2);
  const xi = d3.scaleBand(kinds, [0, x.bandwidth()]).paddingInner(0.06);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: RUBIK, background: '#FFFFFF' }}>
      <defs>
        <filter id="ti-values-a-gc-card" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="1" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.15" />
        </filter>
      </defs>
      <text x={m.left + iw / 2 + 40} y={32} textAnchor="middle" fontSize={24} fill={INK}>Paris 2024 Olympic Medals — Top Nations</text>
      <g transform={`translate(${m.left},${m.top})`}>
        {y.ticks(5).map((t) => (
          <g key={t} transform={`translate(0,${y(t)})`}>
            {t > 0 && <line x2={iw} stroke={GRID} strokeDasharray="5 5" />}
            <text x={-10} dy="0.35em" textAnchor="end" fontSize={13} fill={INK}>{t}</text>
          </g>
        ))}
        {MEDALS.map((r) => {
          const bx = x(r.Country)! + xi(r.Medal)!;
          return (
            <g key={`${r.Country}-${r.Medal}`}>
              <rect x={bx} y={y(r.Count)} width={xi.bandwidth()} height={ih - y(r.Count)} fill={colour(r.Medal)} />
              <text x={bx + xi.bandwidth() / 2} y={y(r.Count) - 4} textAnchor="middle" fontSize={13} fill={INK}>{r.Count}</text>
            </g>
          );
        })}
        <line x1={0} x2={0} y1={0} y2={ih + 1.25} stroke={AXIS} strokeWidth={2.5} />
        <line x1={-1.25} x2={iw} y1={ih} y2={ih} stroke={AXIS} strokeWidth={2.5} />
        {countries.map((c) => (
          <text key={c} x={x(c)! + x.bandwidth() / 2} y={ih + 22} textAnchor="middle" fontSize={13} fill={INK}>
            {wrap(c, 13, x.bandwidth() + 8).map((line, i) => <tspan key={line} x={x(c)! + x.bandwidth() / 2} dy={i ? 16 : 0}>{line}</tspan>)}
          </text>
        ))}
        <text x={iw / 2} y={ih + 66} textAnchor="middle" fontSize={14} fill={INK}>Country</text>
        <text transform={`translate(${-44},${ih / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={INK}>Count</text>
      </g>
      {/* The guide's legend: a white card with a soft shadow, titled “Legend”, at the side. */}
      <g transform={`translate(${width - m.right + 22},${m.top})`} fontFamily={NUNITO}>
        <rect width={104} height={112} rx={4} fill="#FFFFFF" filter="url(#ti-values-a-gc-card)" />
        <text x={14} y={24} fontSize={14} fill={INK}>Legend</text>
        {kinds.map((k, i) => (
          <g key={k} transform={`translate(14,${44 + i * 24})`}>
            <rect y={-6} width={12} height={12} fill={colour(k)} />
            <text x={20} dy="0.35em" fontSize={13} fill={INK}>{k}</text>
          </g>
        ))}
      </g>
    </svg>
  );
}

// ---------------------------------------------------------------- MetLife: the bar list with a big value at each track's end

function MetLifeBarList() {
  const HEAD = "'MetLife Circular', 'Circular Std', Poppins, 'Noto Sans', Arial, sans-serif";
  const BODY = "'Noto Sans', Arial, sans-serif";
  const ages = ['Aged 18–30', 'Aged 31–50', 'Over 50'];
  const colour = d3.scaleOrdinal<string, string>(ages, ['#0090DA', '#5F259F', '#77787B']);
  // Listed by age group, as the specimen lists them: every programme for the youngest, then the next group.
  const rows = d3.sort(BENEFITS, (r) => ages.indexOf(r.Age));

  const width = 440;
  const rowStep = 34;
  const top = 40;
  const height = top + rows.length * rowStep + 8;
  const left = 14;
  const track = 330;
  const x = d3.scaleLinear([0, 100], [0, track]);

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: BODY, background: '#FFFFFF' }}>
      {/* Square swatches, top left. */}
      {ages.map((a, i) => (
        <g key={a} transform={`translate(${left + i * 100},16)`}>
          <rect y={-5} width={10} height={10} fill={colour(a)} />
          <text x={15} dy="0.35em" fontSize={11} fill="#333333">{a}</text>
        </g>
      ))}
      {rows.map((r, i) => {
        const y0 = top + i * rowStep;
        return (
          <g key={`${r.Age}-${r.Programme}`} transform={`translate(${left},${y0})`}>
            <text y={11} fontSize={11} fill="#000000">{r.Programme}</text>
            <line x1={0} x2={track} y1={28} y2={28} stroke="#C8C8C8" strokeWidth={1} />
            <rect y={18} width={x(r.Share)} height={10} fill={colour(r.Age)} />
            <text x={track + 10} y={23} dy="0.35em" fontFamily={HEAD} fontSize={17} fill="#000000">{r.Share}%</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- Shopify Polaris: white values inside the bar ends

function PolarisLabelledBars() {
  const FONT = "Inter, -apple-system, 'San Francisco', 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
  const TEXT = '#1F1F25';
  const SECONDARY = '#70707B';
  const BLUE = '#13ACF0';
  const width = 420;
  const top = 64;
  const rowStep = 38;
  const height = top + POPULATION6.length * rowStep + 6;
  const left = 4;
  const x = d3.scaleLinear([0, 1450], [0, width - left - 12]);
  const barH = 16;
  const r = 3;
  const format = d3.format(',.0f');
  // A bar with only its end rounded, as polaris-viz draws horizontal bars.
  const bar = (w: number) => `M0,0H${w - r}A${r},${r} 0 0 1 ${w},${r}V${barH - r}A${r},${r} 0 0 1 ${w - r},${barH}H0Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: FONT, background: '#FFFFFF' }}>
      <text x={left} y={20} fontSize={14} fontWeight={600} fill={TEXT}>India and China hold over a third of humanity</text>
      <text x={left} y={40} fontSize={13} fill={SECONDARY}>Population, millions, 2023</text>
      {POPULATION6.map((row, i) => {
        const w = x(row.Population);
        const fits = textWidth(format(row.Population), 11) + 12 < w;
        return (
          <g key={row.Country} transform={`translate(${left},${top + i * rowStep})`}>
            <text y={9} fontSize={11} fill={SECONDARY}>{row.Country}</text>
            <path transform="translate(0,14)" d={bar(w)} fill={BLUE} />
            <text
              x={fits ? w - 6 : w + 5}
              y={14 + barH / 2}
              dy="0.35em"
              textAnchor={fits ? 'end' : 'start'}
              fontSize={11}
              fontWeight={500}
              fill={fits ? '#FFFFFF' : TEXT}
            >
              {format(row.Population)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- WHO: the endpoints dotted and labelled in the series' text colour

function WhoUnemployment() {
  const FONT = "'Noto Sans', sans-serif";
  const BRAND = '#008dc9';
  const BRAND_TEXT = '#245993';
  const WEAKER = '#595959';
  const WEAKEST = '#cccccc';
  const key = 'Unemployment (%)';

  const width = 460;
  const height = 360;
  const header = 66;
  const m = { top: header + 20, right: 50, bottom: 34, left: 48 };
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const x = d3.scaleLinear([2000, 2023], [0, iw]);
  const y = d3.scaleLinear([0, 10], [ih, 0]);
  const years = [2000, 2005, 2010, 2015, 2020, 2023];
  // First and last years in full, the ones between as ’05.
  const yearLabel = (yr: number) => (yr === 2000 || yr === 2023 ? String(yr) : `’${String(yr).slice(2)}`);
  const line = d3.line<(typeof UNEMPLOYMENT)[number]>((d) => x(d.Year), (d) => y(d[key]));
  const first = UNEMPLOYMENT[0];
  const last = UNEMPLOYMENT[UNEMPLOYMENT.length - 1];
  const pct = (v: number) => `${d3.format('.1f')(v)}%`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: FONT, background: '#ffffff' }}>
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={6} fill="#ffffff" stroke={WEAKEST} />
      <text x={18} y={30} fontSize={18} fontWeight={700} fill="#000000">US unemployment rate, 2000–2023 (%)</text>
      <text x={18} y={52} fontSize={16} fill={WEAKER}>United States, 2000–2023</text>
      <line x1={0.5} x2={width - 0.5} y1={header} y2={header} stroke={WEAKEST} />
      <g transform={`translate(${m.left},${m.top})`}>
        {y.ticks(3).map((t) => (
          <g key={t} transform={`translate(0,${y(t)})`}>
            {t > 0 && <line x2={iw} stroke={WEAKEST} strokeDasharray="2 2" />}
            <text x={-8} dy="0.35em" textAnchor="end" fontSize={12} fill={WEAKER}>{`${t}%`}</text>
          </g>
        ))}
        {years.map((yr) => (
          <g key={yr} transform={`translate(${x(yr)},0)`}>
            <line y2={ih} stroke={WEAKEST} strokeDasharray="2 2" />
            <text y={ih + 20} textAnchor="middle" fontSize={12} fill={WEAKER}>{yearLabel(yr)}</text>
          </g>
        ))}
        <line x2={iw} y1={ih} y2={ih} stroke="#b2b2b2" strokeWidth={2} />
        <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={BRAND} strokeWidth={2} strokeLinejoin="round" />
        {[first, last].map((d) => <circle key={d.Year} cx={x(d.Year)} cy={y(d[key])} r={3.5} fill={BRAND} stroke="#ffffff" strokeWidth={1} />)}
        <text x={x(first.Year) + 2} y={y(first[key]) + 20} fontSize={12} fill={BRAND_TEXT} stroke="#ffffff" strokeWidth={3} paintOrder="stroke">{pct(first[key])}</text>
        <text x={x(last.Year) + 7} y={y(last[key])} dy="0.35em" fontSize={12} fill={BRAND_TEXT} stroke="#ffffff" strokeWidth={3} paintOrder="stroke">{pct(last[key])}</text>
      </g>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'values-beside-kept-axis': {
    caption: 'a count above every column while both titled axes, the dashed grid and the 0–50 ruler stay, as Gov Canada asks',
    render: () => <GovCanadaMedals />,
  },
  'dodged-stacked-time-bars-refused': {
    caption: 'MetLife’s bar list: each programme above its bar on a grey track, a large value at the track’s end, no ruler or rules',
    render: () => <MetLifeBarList />,
  },
  'label-ink-on-marks': {
    caption: 'every value inside its bar end in white, one ink for the whole set, names above the bars',
    render: () => <PolarisLabelledBars />,
  },
  'line-values-not-drawn': {
    caption: 'dots at both ends of the line, each labelled (4.0%, 3.6%) in the series’ text colour',
    render: () => <WhoUnemployment />,
  },
};
