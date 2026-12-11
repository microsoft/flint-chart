import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { GAPMINDER, BROWSERS, ANOMALY } from '../../new-theme-test/probes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import gitlab from '../../new-theme-test/themes/gitlab';

/** A rough text width, for laying out labels without measuring the DOM. */
const textWidth = (text: string, size: number, factor = 0.56) => text.length * size * factor;

// ---------------------------------------------------------------- VTEX · legend-never

const VTEX_FONT = "Fabriga, -apple-system, BlinkMacSystemFont, 'Avenir Next', Avenir, 'Helvetica Neue', Helvetica, Roboto, 'Segoe UI', Arial, sans-serif";

/** Recharts' ScatterChart as VTEX wraps it: orange bubbles, #ccc horizontal rules, #666 labels, and no key of any kind. */
function VtexBubbles() {
  const W = 360;
  const H = 270;
  const m = { top: 10, right: 14, bottom: 24, left: 30 };
  const x = d3.scaleLog([1000, 150000], [m.left, W - m.right]);
  const y = d3.scaleLinear(d3.extent(GAPMINDER, (d) => d['Life expectancy']) as [number, number], [H - m.bottom, m.top]).nice(4);
  const area = d3.scaleLinear([0, d3.max(GAPMINDER, (d) => d['Population (M)'])!], [20, 900]);
  const rows = [...GAPMINDER].sort((a, b) => b['Population (M)'] - a['Population (M)']);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', fontFamily: VTEX_FONT, background: '#ffffff' }} role="img" aria-label="Life expectancy against GDP per capita, bubbles sized by population">
      {y.ticks(4).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke="#cccccc" />
          <text x={m.left - 5} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill="#666666">{v}</text>
        </g>
      ))}
      {[1000, 10000, 100000].map((v) => (
        <text key={v} x={x(v)} y={H - m.bottom + 17} textAnchor="middle" fontSize={12} fill="#666666">{d3.format('~s')(v)}</text>
      ))}
      {rows.map((d) => (
        <circle key={`${d['GDP per capita']}-${d['Life expectancy']}`} cx={x(d['GDP per capita'])} cy={y(d['Life expectancy'])} r={Math.sqrt(area(d['Population (M)']) / Math.PI)} fill="#EE7850" fillOpacity={0.85} />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Human Managed · browser-pie

const HM_FONT = "'Sofia Pro', Poppins, 'Nunito Sans', sans-serif";
const HM_NAVY = '#022334';
const HM_INK = ['#F9C80E', '#42B24F', '#81919A', '#00B0F0', '#711EFF'];

/** The browser pie on the White smoke card: values inside the wedges, names in Semibold beside them, no key box. */
function HumanManagedPie() {
  const W = 540;
  const H = 400;
  const pad = 24;
  const cx = 280;
  const cy = 245;
  const r = 130;
  const total = d3.sum(BROWSERS, (d) => d.Share);
  const arcs = d3.pie<{ Browser: string; Share: number }>().sort(null).value((d) => d.Share)(BROWSERS);
  const arc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(0).outerRadius(r);
  const inner = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(r * 0.62).outerRadius(r * 0.62);
  const pct = (d: { Share: number }) => `${Math.round((d.Share / total) * 100)}%`;
  // A value goes inside its wedge when the wedge is wide enough to hold it; otherwise it follows the name outside.
  const fitsInside = (a: d3.PieArcDatum<unknown>) => (a.endAngle - a.startAngle) * r * 0.62 > 34;
  // Names sit in two columns beside the pie, each joined to its wedge by a short leader; each column is spaced apart.
  const placed = arcs.map((a, i) => {
    const mid = (a.startAngle + a.endAngle) / 2;
    const ax = cx + Math.sin(mid) * r;
    const ay = cy - Math.cos(mid) * r;
    return { a, i, mid, ax, ay, right: Math.sin(mid) >= 0, ly: cy - Math.cos(mid) * (r + 22) };
  });
  for (const side of [true, false]) {
    const col = placed.filter((p) => p.right === side).sort((p, q) => p.ly - q.ly);
    for (let k = 1; k < col.length; k++) col[k].ly = Math.max(col[k].ly, col[k - 1].ly + 22);
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', fontFamily: HM_FONT }} role="img" aria-label="Desktop browser market share, 2024">
      <rect width={W} height={H} fill="#F5F5F5" />
      <text x={pad} y={pad + 22} fontSize={24} fontWeight={700} fill={HM_NAVY}>Desktop Browser Market Share, 2024</text>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a, i) => (
          <path key={a.data.Browser} d={arc(a)!} fill={HM_INK[i]} stroke="#F5F5F5" strokeWidth={1} />
        ))}
      </g>
      {arcs.map((a, i) => {
        if (!fitsInside(a)) return null;
        const [x, y] = inner.centroid(a);
        // Navy passes AA on the yellow, green, blue-grey and blue; the purple takes white.
        return <text key={a.data.Browser} x={cx + x} y={cy + y} dy="0.35em" textAnchor="middle" fontSize={14} fill={i === 4 ? '#ffffff' : HM_NAVY}>{pct(a.data)}</text>;
      })}
      {placed.map(({ a, mid, ax, ay, right, ly }) => {
        const elbow = [cx + Math.sin(mid) * (r + 10), cy - Math.cos(mid) * (r + 10)];
        const ex = right ? cx + r + 22 : cx - r - 22;
        const tx = right ? ex + 6 : ex - 6;
        return (
          <g key={a.data.Browser}>
            <polyline points={`${ax},${ay} ${elbow[0]},${elbow[1]} ${ex},${ly}`} fill="none" stroke="#706C61" strokeWidth={1} />
            <text x={tx} y={ly} dy="0.35em" textAnchor={right ? 'start' : 'end'} fontSize={14} fill={HM_NAVY}>
              <tspan fontWeight={600}>{a.data.Browser}</tspan>
              {!fitsInside(a) && <tspan fontWeight={400}>{` ${pct(a.data)}`}</tspan>}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- BBC · temp-anomaly

const REITH = "'BBC Reith Sans', Helvetica, Arial, sans-serif";

/** bbplot's bars: a top-left key with square swatches and no title, light horizontal rules, the heavy line at zero. */
function BbcAnomaly() {
  const W = 540;
  const H = 420;
  const left = 8;
  const m = { top: 150, right: 6, bottom: 36, left: 52 };
  const domain = ['Below average', 'Above average'];
  const ink = ['#1380A1', '#FAAB18'];
  const x = d3.scaleBand(ANOMALY.map((d) => d.Decade), [m.left, W - m.right]).paddingInner(0.1).paddingOuter(0.05);
  const y = d3.scaleLinear(d3.extent(ANOMALY, (d) => d['Anomaly (°C)']) as [number, number], [H - m.bottom, m.top]).nice(4);
  let kx = left;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', fontFamily: REITH, background: '#ffffff' }} role="img" aria-label="Global temperature anomaly by decade">
      <text x={left} y={34} fontSize={28} fontWeight={700} fill="#222222">
        <tspan x={left}>Global temperature anomaly by</tspan>
        <tspan x={left} dy={34}>decade (°C vs 1951–1980)</tspan>
      </text>
      {domain.map((name, i) => {
        const at = kx;
        kx += 18 + 8 + textWidth(name, 18, 0.5) + 22;
        return (
          <g key={name} transform={`translate(${at},${104})`}>
            <rect width={18} height={18} fill={ink[i]} />
            <text x={26} y={9} dy="0.35em" fontSize={18} fill="#222222">{name}</text>
          </g>
        );
      })}
      {y.ticks(4).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke="#cbcbcb" />
          <text x={left} y={y(v)} dy="0.32em" fontSize={18} fill="#222222">{d3.format('~g')(v).replace('-', '−')}</text>
        </g>
      ))}
      {ANOMALY.map((d) => {
        const v = d['Anomaly (°C)'];
        return <rect key={d.Decade} x={x(d.Decade)} width={x.bandwidth()} y={y(Math.max(0, v))} height={Math.abs(y(v) - y(0))} fill={ink[domain.indexOf(d.Direction)]} />;
      })}
      <line x1={m.left} x2={W - m.right} y1={y(0)} y2={y(0)} stroke="#333333" strokeWidth={2.2} />
      {ANOMALY.map((d) => (
        <text key={d.Decade} x={x(d.Decade)! + x.bandwidth() / 2} y={H - m.bottom + 26} textAnchor="middle" fontSize={16} fill="#222222">{d.Decade}</text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- GitLab · legend-stats

const GL_FONT = "'GitLab Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";
const GL_TEXT = '#3a383f';
const GL_SUBTLE = '#626168';
const GL_LINE = '#bfbfc3';
const GL_INK = ['#617ae2', '#b14f18', '#0090b1'];
type WeekRow = { Day: string; Series: string; Value: number };
const WEEK_ROWS = (gitlab.gaps.find((g) => g.id === 'legend-stats')!.flint!.data as { values: WeekRow[] }).values;

/** Pajamas' line chart: the legend left-aligned under the axis, each entry a line chip, its name, then Avg · Max in smaller type. */
function GitlabStats() {
  const W = 420;
  const H = 320;
  const m = { top: 12, right: 12, bottom: 114, left: 58 };
  const days = [...new Set(WEEK_ROWS.map((r) => r.Day))];
  const series = [...new Set(WEEK_ROWS.map((r) => r.Series))];
  const x = d3.scalePoint(days, [m.left, W - m.right]);
  const y = d3.scaleLinear([0, 1800], [H - m.bottom, m.top]);
  const k = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(2)}k` : `${Math.round(v)}`);
  const line = d3.line<WeekRow>().x((r) => x(r.Day)!).y((r) => y(r.Value));
  const base = H - m.bottom;
  const nameW = d3.max(series, (s) => textWidth(s, 13, 0.55))!;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', fontFamily: GL_FONT, background: '#ffffff' }} role="img" aria-label="Requested, actual and predicted values by day">
      {d3.range(0, 1801, 300).map((v) => (
        <g key={v}>
          <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} stroke={GL_LINE} />
          <text x={m.left - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={12} fill={GL_SUBTLE}>{k(v)}</text>
        </g>
      ))}
      <text transform={`translate(14,${(m.top + base) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={700} fill={GL_TEXT}>Value</text>
      {days.map((d) => (
        <g key={d}>
          <line x1={x(d)} x2={x(d)} y1={base} y2={base + 4} stroke={GL_LINE} />
          <text x={x(d)} y={base + 18} textAnchor="middle" fontSize={12} fill={GL_SUBTLE}>{d}</text>
        </g>
      ))}
      <text x={(m.left + W - m.right) / 2} y={base + 42} textAnchor="middle" fontSize={12} fontWeight={700} fill={GL_TEXT}>Day</text>
      {series.map((s, i) => (
        <path key={s} d={line(WEEK_ROWS.filter((r) => r.Series === s))!} fill="none" stroke={GL_INK[i]} strokeWidth={2} strokeLinejoin="round" />
      ))}
      {series.map((s, i) => {
        const values = WEEK_ROWS.filter((r) => r.Series === s).map((r) => r.Value);
        const rowY = base + 62 + i * 20;
        return (
          <g key={s} transform={`translate(${m.left},${rowY})`}>
            <rect x={0} y={-2} width={12} height={4} fill={GL_INK[i]} />
            <text x={18} dy="0.35em" fontSize={13} fill={GL_TEXT}>{s}</text>
            <text x={18 + nameW + 10} dy="0.35em" fontSize={11} fill={GL_TEXT}>{`Avg: ${k(d3.mean(values)!)} · Max: ${k(d3.max(values)!)}`}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- MinnPost · temp-heatmap

const OPEN = "'Open Sans', Helvetica, Arial, 'Lucida Grande', sans-serif";
const MONT = "Montserrat, 'Open Sans', Helvetica, Arial, sans-serif";
const HEAT = PREVIEW_CASES.find((c) => c.id === 'temp-heatmap')!;
type HeatRow = { City: string; Month: string; 'Temp (°C)': number };
const HEAT_ROWS = HEAT.data as HeatRow[];

/** The heatmap under a top-centred gradient key labelled at both ends and every round ten between. */
function MinnpostHeatmap() {
  const W = 480;
  const H = 340;
  const m = { top: 106, right: 12, bottom: 30, left: 74 };
  const months = [...new Set(HEAT_ROWS.map((r) => r.Month))];
  const cities = [...new Set(HEAT_ROWS.map((r) => r.City))];
  const x = d3.scaleBand(months, [m.left, W - m.right]);
  const y = d3.scaleBand(cities, [m.top, H - m.bottom]);
  const domain: [number, number] = [-10, 40];
  // MinnPost's diverging ramp turned for temperature, symmetric about zero: blue below, white at zero, red above.
  const color = d3.scaleLinear<string>([-domain[1], 0, domain[1]], ['#0D57A0', '#FFFFFF', '#C83D2D']).interpolate(d3.interpolateLab);
  const keyW = 220;
  const kx0 = (W - keyW) / 2;
  const key = d3.scaleLinear(domain, [kx0, kx0 + keyW]);
  const stops = d3.range(domain[0], domain[1] + 1, 2.5).map((v) => ({ t: (v - domain[0]) / (domain[1] - domain[0]), c: color(v) }));
  const base = H - m.bottom;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', fontFamily: OPEN, background: '#ffffff' }} role="img" aria-label="Average monthly temperature by city">
      <defs>
        <linearGradient id="keys-b-minnpost-ramp" x1="0" x2="1" y1="0" y2="0">
          {stops.map(({ t, c }) => <stop key={t} offset={t} stopColor={c} />)}
        </linearGradient>
      </defs>
      <text x={12} y={30} fontFamily={MONT} fontSize={20} fontWeight={700} fill="#282828">Average monthly temperature by city (°C)</text>
      <rect x={kx0} y={52} width={keyW} height={12} fill="url(#keys-b-minnpost-ramp)" />
      {d3.range(-10, 41, 10).map((v) => (
        <text key={v} x={key(v)} y={80} textAnchor="middle" fontSize={12} fill="#666666">{v < 0 ? `−${-v}` : v}</text>
      ))}
      {HEAT_ROWS.map((r) => (
        <rect key={`${r.City}-${r.Month}`} x={x(r.Month)} y={y(r.City)} width={x.bandwidth()} height={y.bandwidth()} fill={color(r['Temp (°C)'])} />
      ))}
      {cities.map((c) => (
        <text key={c} x={m.left - 8} y={y(c)! + y.bandwidth() / 2} dy="0.32em" textAnchor="end" fontSize={12} fill="#666666">{c}</text>
      ))}
      {months.map((mo) => (
        <text key={mo} x={x(mo)! + x.bandwidth() / 2} y={base + 18} textAnchor="middle" fontSize={12} fill="#666666">{mo}</text>
      ))}
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'show-wrong-keys': {
    caption: 'with the legend set to never, no key is drawn at all, the size key included; the bubbles take the full width',
    render: () => <VtexBubbles />,
  },
  'inline-names-bars-pies': {
    caption: 'each wedge named in Semibold beside it, its value inside where it fits, and no key box',
    render: () => <HumanManagedPie />,
  },
  'key-title-misjudged': {
    caption: 'the key keeps its self-describing entries but drops the "Direction" title, as bbplot does',
    render: () => <BbcAnomaly />,
  },
  'key-entry-content': {
    caption: 'each key entry carries its series\u2019 Avg · Max after the name, in smaller type',
    render: () => <GitlabStats />,
  },
  'gradient-key-labels': {
    caption: 'the ramp labelled at both ends and at every round ten between, evenly spaced',
    render: () => <MinnpostHeatmap />,
  },
};
