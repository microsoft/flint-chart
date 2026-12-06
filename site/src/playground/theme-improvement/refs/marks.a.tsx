import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { BROWSERS } from '../../new-theme-test/probes';

const previewRows = <T,>(id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as T[];
const deg = (a: number) => (a * 180) / Math.PI;

/** Where a label sits beside an arc: the anchor follows the side of the ring the wedge points to. */
function sideAnchor(angle: number) {
  const s = Math.sin(angle);
  return s > 0.25 ? 'start' : s < -0.25 ? 'end' : 'middle';
}

// ------------------------------------------------------------------ pearson: donut with its values

const PEARSON_FONT = "'Open Sans', Arial, sans-serif";
const PEARSON_BRAND = ['#9e007e', '#11b0a6', '#84bd00', '#ff757a', '#ffba1a'];

/** Pearson's donut: largest first from 12 o'clock, names outside the ring, percentages inside it, no key. */
function PearsonDonut() {
  const W = 440;
  const H = 340;
  const cx = W / 2;
  const cy = 186;
  const outer = 110;
  const inner = Math.round(outer * 0.54);
  const rows = BROWSERS.slice().sort((a, b) => b.Share - a.Share);
  const color = d3.scaleOrdinal<string, string>(rows.map((r) => r.Browser), PEARSON_BRAND);
  const pie = d3.pie<{ Browser: string; Share: number }>().value((r) => r.Share).sort(null);
  const arc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(inner).outerRadius(outer);
  const total = d3.sum(rows, (r) => r.Share);
  const arcs = pie(rows);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: PEARSON_FONT, background: '#ffffff' }}>
      <text x={cx} y={30} textAnchor="middle" fontSize={18} fill="#000000">Desktop Browser Market Share, 2024</text>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a) => <path key={a.data.Browser} d={arc(a) ?? ''} fill={color(a.data.Browser)} />)}
        {arcs.map((a, i) => {
          const mid = (a.startAngle + a.endAngle) / 2;
          const rIn = (inner + outer) / 2;
          const rOut = outer + 10;
          const anchor = sideAnchor(mid);
          const ox = Math.sin(mid) * rOut;
          const oy = -Math.cos(mid) * rOut;
          return (
            <g key={a.data.Browser}>
              <text x={Math.sin(mid) * rIn} y={-Math.cos(mid) * rIn} dy="0.35em" textAnchor="middle" fontSize={13} fill={i === 0 ? '#ffffff' : '#000000'}>
                {`${Math.round((a.data.Share / total) * 100)}%`}
              </text>
              <text x={ox} y={oy} dy={Math.cos(mid) > 0.6 ? '0' : Math.cos(mid) < -0.6 ? '0.9em' : '0.35em'} textAnchor={anchor} fontSize={13} fill="#000000">
                {a.data.Browser}
              </text>
            </g>
          );
        })}
      </g>
    </svg>
  );
}

// ------------------------------------------------------------------ ibcs: the pie as sorted bars

const IBCS_FONT = 'Arimo, Arial, Helvetica, sans-serif';
const IBCS_AC = '#404040';

/** IBCS's substitute for a pie: the message over a rule, the three-line title, sorted actual bars with values, no value axis. */
function IbcsBars() {
  const W = 420;
  const H = 280;
  const rows = BROWSERS.slice().sort((a, b) => b.Share - a.Share);
  const left = 78;
  const top = 108;
  const plotW = 280;
  const y = d3.scaleBand(rows.map((r) => r.Browser), [top, top + 150]).paddingInner(0.38).paddingOuter(0.19);
  const x = d3.scaleLinear([0, d3.max(rows, (r) => r.Share) ?? 1], [left, left + plotW]);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: IBCS_FONT, background: '#ffffff' }}>
      <text x={14} y={26} fontSize={14} fontWeight={700} fill="#000000">Chrome holds two thirds of desktop browsing</text>
      <line x1={14} x2={W - 14} y1={37.5} y2={37.5} stroke="#000000" strokeWidth={1} />
      <text x={14} y={58} fontSize={11.5} fill="#000000">Worldwide desktop browsers</text>
      <text x={14} y={73} fontSize={11.5} fill="#000000"><tspan fontWeight={700}>Market share</tspan> in %</text>
      <text x={14} y={88} fontSize={11.5} fill="#000000">2024</text>
      {rows.map((r) => (
        <g key={r.Browser}>
          <text x={left - 8} y={(y(r.Browser) ?? 0) + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={11} fill="#000000">{r.Browser}</text>
          <rect x={x(0)} y={y(r.Browser)} width={x(r.Share) - x(0)} height={y.bandwidth()} fill={IBCS_AC} />
          <text x={x(r.Share) + 4} y={(y(r.Browser) ?? 0) + y.bandwidth() / 2} dy="0.35em" fontSize={11} fill="#000000">{d3.format('.0f')(r.Share)}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={top} y2={top + 150} stroke="#000000" strokeWidth={1.5} />
    </svg>
  );
}

// ------------------------------------------------------------------ cfpb: first series on the baseline

const CFPB_FONT = "'Source Sans 3', 'Source Sans 3 Variable', Arial, sans-serif";
const CFPB_HEAD = "'Avenir Next', 'Source Sans 3', Arial, sans-serif";
const CFPB_GREY = '#5a5d61';
const CFPB_BLACK = '#101820';
const CFPB_RULE = '#d2d3d5';
const CFPB_INKS = ['#20aa3f', '#254b87', '#7eb7e8'];

interface Mix { Country: string; Source: string; Share: number }

/** CFPB's stacked columns: green Nuclear (colour 1) on the baseline, dotted navy and hatched blue above, the key in stack order. */
function CfpbStack() {
  const W = 540;
  const H = 420;
  const rows = previewRows<Mix>('electricity-stacked');
  const countries = Array.from(new Set(rows.map((r) => r.Country)));
  const sources = Array.from(new Set(rows.map((r) => r.Source)));
  // Colour order is the order the sources are first met: Nuclear, Renewables, Fossil.
  const fills = sources.map((_, i) => (i === 0 ? CFPB_INKS[0] : `url(#marks-a-cfpb-${i === 1 ? 'dots' : 'hatch'})`));
  const swatch = sources.map((_, i) => fills[i]);
  const left = 64;
  const right = W - 16;
  const top = 132;
  const bottom = 352;
  const x = d3.scaleBand(countries, [left, right]).paddingInner(0.4).paddingOuter(0.2);
  const y = d3.scaleLinear([0, 100], [bottom, top]);
  const wide = Object.fromEntries(countries.map((c) => [c, Object.fromEntries(rows.filter((r) => r.Country === c).map((r) => [r.Source, r.Share]))]));
  // firstAtBase: the stack's first key is the first source, so it sits on the baseline.
  const stacked = d3.stack<Record<string, number>>().keys(sources).order(d3.stackOrderNone)(countries.map((c) => wide[c]));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: CFPB_FONT, background: '#ffffff' }}>
      <defs>
        <pattern id="marks-a-cfpb-dots" width="6" height="6" patternUnits="userSpaceOnUse">
          <rect width="6" height="6" fill={CFPB_INKS[1]} />
          <circle cx="3" cy="3" r="1" fill="#ffffff" />
        </pattern>
        <pattern id="marks-a-cfpb-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill={CFPB_INKS[2]} />
          <rect width="1.6" height="6" fill="#ffffff" />
        </pattern>
      </defs>
      <text x={16} y={34} fontFamily={CFPB_HEAD} fontSize={22} fontWeight={700} fill={CFPB_BLACK}>Electricity generation mix by country,</text>
      <text x={16} y={62} fontFamily={CFPB_HEAD} fontSize={22} fontWeight={700} fill={CFPB_BLACK}>2023 (%)</text>
      {(() => {
        let cursor = 16;
        return sources.map((s, i) => {
          const at = cursor;
          cursor += 30 + 8 + s.length * 8 + 22;
          return (
            <g key={s}>
              <rect x={at} y={88} width={30} height={14} fill={swatch[i]} />
              <text x={at + 38} y={95} dy="0.35em" fontSize={16} fill={CFPB_GREY}>{s}</text>
            </g>
          );
        });
      })()}
      {y.ticks(5).map((t) => (
        <g key={t}>
          {t > 0 && <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={CFPB_RULE} strokeWidth={1} />}
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" fontSize={16} fill={CFPB_GREY}>{t}</text>
        </g>
      ))}
      <line x1={left} x2={left} y1={top} y2={bottom} stroke={CFPB_RULE} strokeWidth={1} />
      <text transform={`translate(${18},${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={16} fill={CFPB_GREY}>Share</text>
      {stacked.map((layer, i) => layer.map((seg, j) => (
        <rect key={`${i}-${j}`} x={x(countries[j])} y={y(seg[1])} width={x.bandwidth()} height={y(seg[0]) - y(seg[1])} fill={fills[i]} />
      )))}
      <line x1={left} x2={right} y1={bottom + 0.5} y2={bottom + 0.5} stroke={CFPB_RULE} strokeWidth={1} />
      {countries.map((c) => {
        const words = c.split(' ');
        return (
          <text key={c} x={(x(c) ?? 0) + x.bandwidth() / 2} y={bottom + 22} textAnchor="middle" fontSize={16} fill={CFPB_GREY}>
            {words.map((w, k) => <tspan key={w} x={(x(c) ?? 0) + x.bandwidth() / 2} dy={k === 0 ? 0 : 18}>{w}</tspan>)}
          </text>
        );
      })}
      <text x={(left + right) / 2} y={bottom + 62} textAnchor="middle" fontSize={16} fill={CFPB_GREY}>Country</text>
    </svg>
  );
}

// ------------------------------------------------------------------ morningstar: the hole at 45%

const MS_FONT = "MorningstarIntrinsic, HelveticaNeue, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MS_INK = '#1A1918';
const MS_ASSET: Record<string, string> = {
  Equities: '#2364B9',
  'Fixed Income': '#F47206',
  'Real Estate': '#B2013C',
  Cash: '#039649',
  Commodities: '#F5C72C',
  'Private Equity': '#ECEBEA',
};
const MS_ALLOCATION = [
  { 'Asset class': 'Equities', 'Weight (%)': 35 },
  { 'Asset class': 'Fixed Income', 'Weight (%)': 21 },
  { 'Asset class': 'Real Estate', 'Weight (%)': 20 },
  { 'Asset class': 'Cash', 'Weight (%)': 12 },
  { 'Asset class': 'Commodities', 'Weight (%)': 8 },
  { 'Asset class': 'Private Equity', 'Weight (%)': 4 },
];

type Allocation = (typeof MS_ALLOCATION)[number];

/** Morningstar's thick ring: hole 45% of the radius, 3px white gaps, largest first from 12 o'clock, ring-marker key under a rule. */
function MorningstarDonut() {
  const W = 470;
  const H = 300;
  const outer = 134;
  const inner = outer * 0.45;
  const cx = 16 + outer;
  const cy = H / 2;
  const rows = MS_ALLOCATION.slice().sort((a, b) => b['Weight (%)'] - a['Weight (%)']);
  const pie = d3.pie<Allocation>().value((r) => r['Weight (%)']).sort(null);
  const arc = d3.arc<d3.PieArcDatum<Allocation>>().innerRadius(inner).outerRadius(outer);
  const arcs = pie(rows);
  const keyX = cx + outer + 28;
  const keyRight = W - 12;
  const keyTop = cy - outer;
  const keyBottom = cy + outer;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: MS_FONT, background: '#FFFFFF' }}>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a) => <path key={a.data['Asset class']} d={arc(a) ?? ''} fill={MS_ASSET[a.data['Asset class']]} />)}
        {arcs.map((a) => (
          <line
            key={`cut-${a.data['Asset class']}`}
            x1={0} y1={-inner + 0.5} x2={0} y2={-outer - 1}
            transform={`rotate(${deg(a.startAngle)})`}
            stroke="#FFFFFF" strokeWidth={3}
          />
        ))}
      </g>
      <line x1={keyX} x2={keyRight} y1={keyTop + 0.5} y2={keyTop + 0.5} stroke={MS_INK} strokeWidth={1} />
      <line x1={keyX} x2={keyRight} y1={keyBottom - 0.5} y2={keyBottom - 0.5} stroke={MS_INK} strokeWidth={1} />
      {rows.map((r, i) => {
        const yy = keyTop + 18 + i * 24;
        return (
          <g key={r['Asset class']}>
            <circle cx={keyX + 7} cy={yy} r={5} fill="none" stroke={MS_ASSET[r['Asset class']]} strokeWidth={2.6} />
            <text x={keyX + 20} y={yy} dy="0.35em" fontSize={14} fontWeight={300} fill={MS_INK}>{r['Asset class']}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ------------------------------------------------------------------ goldman sachs: every dot whole

const GS_FONT = "'Goldman Sans', Roboto, 'Helvetica Neue', Arial, sans-serif";
const GS_SEQUENCE = ['#0D4EA6', '#E86427', '#279C9C', '#D9A514', '#AC71F0'];
const GS_GRAY = { 20: '#DCE3E8', 30: '#C1CCD6', 50: '#7A909E', 60: '#5B7282', 90: '#1C2B36' };

interface Country { Country: string; 'GDP per capita': number; 'Life expectancy': number; 'Population (M)': number; Continent: string }

/** Goldman's bubble scatter with both scales padded by the dots at their extremes, so no dot is cut by the plot edge. */
function GoldmanBubbles() {
  const W = 480;
  const H = 360;
  const rows = previewRows<Country>('gapminder-bubble');
  const continents = Array.from(new Set(rows.map((d) => d.Continent)));
  const color = d3.scaleOrdinal<string, string>(continents, GS_SEQUENCE);
  const area = d3.scaleSqrt([0, d3.max(rows, (d) => d['Population (M)']) ?? 1], [0, 13]);
  // The drawn radius: the smallest populations still get a visible dot.
  const r = (v: number) => Math.max(area(v), 2);
  const left = 44;
  const right = W - 16;
  const top = 92;
  const bottom = H - 46;
  const gap = 4;
  // Log x: the range is inset by each end dot's radius, and the domain read back from the plot edges.
  const gdp = d3.extent(rows, (d) => d['GDP per capita']) as [number, number];
  const endRadius = (v: number) => d3.max(rows.filter((d) => d['GDP per capita'] === v), (d) => r(d['Population (M)'])) ?? 0;
  const x = d3.scaleLog(gdp, [left + endRadius(gdp[0]) + gap, right - endRadius(gdp[1]) - gap]);
  const xEdge = d3.scaleLog([x.invert(left), x.invert(right)], [left, right]);
  // Linear y: the nice domain, stepped out until every dot sits whole between the top and the baseline.
  let y = d3.scaleLinear(d3.extent(rows, (d) => d['Life expectancy']) as [number, number], [bottom, top]).nice(6);
  const crosses = () => rows.some((d) => y(d['Life expectancy']) - r(d['Population (M)']) < top + gap || y(d['Life expectancy']) + r(d['Population (M)']) > bottom - gap);
  for (let i = 0; i < 4 && crosses(); i++) {
    const [lo, hi] = y.domain();
    const step = d3.tickStep(lo, hi, 6);
    y = d3.scaleLinear([lo - step, hi + step], [bottom, top]);
  }
  const xTicks = [2000, 5000, 10000, 20000, 50000, 100000].filter((t) => xEdge(t) >= left && xEdge(t) <= right);
  const fmt = d3.format(',');
  const sorted = rows.slice().sort((a, b) => b['Population (M)'] - a['Population (M)']);
  // The keys sit top right, colour above size, as the theme aligns them.
  let cx = right;
  const colourKey = continents.slice().reverse().map((c) => {
    cx -= c.length * 5.4 + 12;
    const at = cx;
    cx -= 12;
    return { c, at };
  }).reverse();
  const sizes = [200, 500, 1500];
  let sx = right;
  const sizeKey = sizes.slice().reverse().map((v) => {
    sx -= fmt(v).length * 5.6 + 4 + 2 * r(v);
    const at = sx;
    sx -= 10;
    return { v, at };
  }).reverse();
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: GS_FONT, background: '#FFFFFF' }}>
      <text x={16} y={24} fontSize={16} fontWeight={500} fill={GS_GRAY[90]}>Gapminder — life expectancy vs income per capita (2018)</text>
      {colourKey.map(({ c, at }) => (
        <g key={c}>
          <rect x={at} y={41} width={8} height={8} fill={color(c)} />
          <text x={at + 12} y={45} dy="0.35em" fontSize={10} fill={GS_GRAY[60]}>{c}</text>
        </g>
      ))}
      <text x={sizeKey[0].at - 8} y={68} dy="0.35em" textAnchor="end" fontSize={10} fill={GS_GRAY[60]}>Population (M)</text>
      {sizeKey.map(({ v, at }) => (
        <g key={v}>
          <circle cx={at + r(v)} cy={68} r={r(v)} fill={GS_GRAY[50]} />
          <text x={at + 2 * r(v) + 4} y={68} dy="0.35em" fontSize={10} fill={GS_GRAY[60]}>{fmt(v)}</text>
        </g>
      ))}
      {y.ticks(6).map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t)} y2={y(t)} stroke={GS_GRAY[20]} strokeWidth={1} />
          <text x={left - 6} y={y(t)} dy="0.35em" textAnchor="end" fontSize={10} fill={GS_GRAY[60]}>{t}</text>
        </g>
      ))}
      <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" stroke={GS_GRAY[20]} strokeWidth={1} />
      <line x1={left} x2={right} y1={bottom + 0.5} y2={bottom + 0.5} stroke={GS_GRAY[30]} strokeWidth={1} />
      {xTicks.map((t) => (
        <text key={t} x={xEdge(t)} y={bottom + 14} dy="0.35em" textAnchor="middle" fontSize={10} fill={GS_GRAY[60]}>{fmt(t)}</text>
      ))}
      <text x={(left + right) / 2} y={H - 8} textAnchor="middle" fontSize={11} fill={GS_GRAY[60]}>GDP per capita</text>
      <text transform={`translate(${12},${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} fill={GS_GRAY[60]}>Life expectancy</text>
      {sorted.map((d) => (
        <circle key={d.Country} cx={x(d['GDP per capita'])} cy={y(d['Life expectancy'])} r={r(d['Population (M)'])} fill={color(d.Continent)} stroke="#FFFFFF" strokeWidth={0.75} />
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'pie-labels-dropped': {
    caption: 'every wedge carries its value: browser names just past the rim, percentages inside the ring, largest first from 12 o’clock, no key',
    render: () => <PearsonDonut />,
  },
  'chart-type-policy': {
    caption: 'the pie the standard forbids drawn as its substitute: five sorted actual bars with their values, no value axis, under the message and three-line title',
    render: () => <IbcsBars />,
  },
  'stack-order': {
    caption: 'colour 1 (green Nuclear) on the baseline, dotted navy and hatched blue stacked above it, the key in the same order',
    render: () => <CfpbStack />,
  },
  'donut-hole-unstated': {
    caption: 'a thick ring whose hole is 45% of the radius, 3px white cuts, largest first from 12 o’clock, ring markers in the key column',
    render: () => <MorningstarDonut />,
  },
  'scatter-edge-clipping': {
    caption: 'the scales padded by the largest radius at each extreme, so the lowest-GDP and 100,000+ dots sit whole inside the plot',
    render: () => <GoldmanBubbles />,
  },
};
