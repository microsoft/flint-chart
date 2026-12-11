import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import morningstar from '../../new-theme-test/themes/morningstar';

type Row = Record<string, unknown>;

const preview = (id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as Row[];
const gapData = (gap: string) =>
  ((morningstar.gaps.find((g) => g.id === gap)?.flint as { data?: { values?: Row[] } } | undefined)?.data?.values ?? []) as Row[];

const minus = (v: number, digits = 0) => (v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(digits);

// ------------------------------------------------------------ Morningstar · semantic-colors

const MS_FONT = "MorningstarIntrinsic, HelveticaNeue, 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MS_INK = '#1A1918';
const MS_GREY = '#7F7D7A';
const MS_DOTS = '#C9C7C4';
/** The guide's asset-allocation semantic palette, in its own legend order. */
const MS_ASSET: [string, string][] = [['Equities', '#2364B9'], ['Fixed Income', '#F47206'], ['Real Estate', '#B2013C'], ['Cash', '#039649']];

function MorningstarFunds() {
  const rows = gapData('semantic-colors');
  const funds = [...new Set(rows.map((r) => String(r.Fund)))];
  const ink = new Map(MS_ASSET);
  const W = 520;
  const H = 236;
  const col = { label: [0, 96], plot: [108, 360], legend: [380, W] } as const;
  const top = 64;
  const base = 186;
  const y = d3.scaleBand(funds, [top, base]).paddingInner(0.3).paddingOuter(0.2);
  const x = d3.scaleLinear([0, 1], col.plot);
  const text = { fontFamily: MS_FONT, fontSize: 14, fontWeight: 300, fill: MS_INK } as const;
  const segments = funds.flatMap((fund) => {
    const parts = rows.filter((r) => r.Fund === fund).sort((a, b) => Number(b['Weight (%)']) - Number(a['Weight (%)']));
    const total = d3.sum(parts, (r) => Number(r['Weight (%)']));
    let at = 0;
    return parts.map((r) => {
      const from = at / total;
      at += Number(r['Weight (%)']);
      return { fund, cls: String(r['Asset class']), from, to: at / total };
    });
  });
  const rule = (y0: number) => (
    <g stroke={MS_INK} strokeWidth={1}>
      {Object.values(col).map(([a, b]) => <line key={a} x1={a} x2={b} y1={y0} y2={y0} />)}
    </g>
  );
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: MS_FONT }}>
      <text x={0} y={20} fontFamily={MS_FONT} fontSize={18} fontWeight={500} fill={MS_INK}>Two funds, two mixes</text>
      <text x={0} y={42} {...text} fill={MS_GREY}>Asset allocation, % of portfolio</text>
      {[0, 0.5, 1].map((v) => (
        <line key={v} x1={x(v)} x2={x(v)} y1={top} y2={base} stroke={MS_DOTS} strokeDasharray="1 3" />
      ))}
      {segments.map((s) => (
        <rect key={`${s.fund}-${s.cls}`} x={x(s.from)} y={y(s.fund)} width={x(s.to) - x(s.from)} height={y.bandwidth()}
          fill={ink.get(s.cls)} stroke="#FFFFFF" strokeWidth={3} />
      ))}
      {funds.map((f) => (
        <text key={f} x={col.label[0]} y={y(f)! + y.bandwidth() / 2} dy="0.35em" {...text}>{f}</text>
      ))}
      {rule(top)}
      {rule(base)}
      {[0, 0.5, 1].map((v, i) => (
        <text key={v} x={x(v)} y={base + 18} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} {...text}>{`${v * 100}%`}</text>
      ))}
      {MS_ASSET.map(([name, color], i) => (
        <g key={name} transform={`translate(${col.legend[0]},${top + 14 + i * 24})`}>
          <rect x={0} y={-6} width={12} height={12} fill={color} />
          <text x={20} y={0} dy="0.35em" {...text}>{name}</text>
        </g>
      ))}
    </svg>
  );
}

// ------------------------------------------------------------ temp-heatmap (Michelin, Mayo)

interface HeatmapStyle {
  id: string;
  font: string;
  title: { size: number; weight: number; color: string };
  label: { size: number; color: string };
  stops: string[];
  width: number;
}

function TempHeatmap({ style }: { style: HeatmapStyle }) {
  const rows = preview('temp-heatmap');
  const months = [...new Set(rows.map((r) => String(r.Month)))];
  const cities = [...new Set(rows.map((r) => String(r.City)))];
  const temps = rows.map((r) => Number(r['Temp (°C)']));
  // Sequential: coldest to hottest, no pivot at 0. A round domain around the data.
  const domain: [number, number] = [Math.floor(d3.min(temps)! / 10) * 10, Math.ceil(d3.max(temps)! / 5) * 5];
  const color = d3.scaleLinear<string>()
    .domain(style.stops.map((_, i) => domain[0] + ((domain[1] - domain[0]) * i) / (style.stops.length - 1)))
    .range(style.stops)
    .interpolate(d3.interpolateLab);
  const W = style.width;
  const H = 304;
  const left = 74;
  const top = 96;
  const x = d3.scaleBand(months, [left, W - 6]).padding(0);
  const y = d3.scaleBand(cities, [top, top + 6 * 30]).padding(0);
  const key = d3.scaleLinear(domain, [8, 8 + 180]);
  const keyTicks = d3.range(domain[0], domain[1] + 1, 10);
  const label = { fontFamily: style.font, fontSize: style.label.size, fill: style.label.color } as const;
  const gradient = `${style.id}-ramp`;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: style.font }}>
      <defs>
        <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="0">
          {d3.range(0, 1.0001, 0.05).map((t) => (
            <stop key={t} offset={t} stopColor={color(domain[0] + t * (domain[1] - domain[0]))} />
          ))}
        </linearGradient>
      </defs>
      <text x={8} y={26} fontFamily={style.font} fontSize={style.title.size} fontWeight={style.title.weight} fill={style.title.color}>
        Average monthly temperature by city (°C)
      </text>
      <rect x={key(domain[0])} y={46} width={key(domain[1]) - key(domain[0])} height={10} fill={`url(#${gradient})`} />
      {keyTicks.map((v) => (
        <text key={v} x={key(v)} y={72} textAnchor={v === domain[0] ? 'start' : 'middle'} {...label}>{minus(v)}</text>
      ))}
      {rows.map((r) => (
        <rect key={`${r.City}-${r.Month}`} x={x(String(r.Month))} y={y(String(r.City))} width={x.bandwidth()} height={y.bandwidth()}
          fill={color(Number(r['Temp (°C)']))} stroke="#FFFFFF" strokeWidth={1} />
      ))}
      {cities.map((c) => (
        <text key={c} x={left - 8} y={y(c)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" {...label}>{c}</text>
      ))}
      {months.map((m) => (
        <text key={m} x={x(m)! + x.bandwidth() / 2} y={top + 6 * 30 + 18} textAnchor="middle" {...label}>{m}</text>
      ))}
    </svg>
  );
}

const MICHELIN: HeatmapStyle = {
  id: 'michelin-temp',
  font: "'Noto Sans', sans-serif",
  title: { size: 20, weight: 700, color: '#000000' },
  label: { size: 11, color: '#757575' },
  // The guide's sequential Oranges, its palest step (#FFF5EB) dropped so the coldest cells stay off the white card.
  stops: ['#FEE6CE', '#FDD0A2', '#FDAE6B', '#FD8D3C', '#F16913', '#D94801', '#A63603', '#7F2704'],
  width: 480,
};

const MAYO: HeatmapStyle = {
  id: 'mayo-temp',
  font: "Roboto, 'Helvetica Neue Light', 'Helvetica Neue', Helvetica, Arial, 'Lucida Grande', sans-serif",
  title: { size: 17.5, weight: 600, color: '#212121' },
  label: { size: 12.25, color: '#666666' },
  // Ultima blue 100–900: blue-50 (#F4FAFE, 1.05:1 on white) left out; blue-100 #CAE6FC holds 1.29:1.
  stops: ['#CAE6FC', '#A0D2FA', '#75BEF8', '#4BAAF5', '#2196F3', '#1C80CF', '#1769AA', '#125386', '#0D3C61'],
  width: 440,
};

// ------------------------------------------------------------ WHO · browser-pie

const WHO_FONT = "'Noto Sans', sans-serif";
const WHO_WEAKER = '#595959';
const WHO_WEAKEST = '#cccccc';
const WHO_CATEGORY = ['#f4a81d', '#f26829', '#bd53bd', '#6363c0', '#008dc9', '#40bf73'];
const WHO_OTHER = '#cccccc';

function WhoBrowserPie() {
  const rows = preview('browser-pie');
  const W = 440;
  const H = 366;
  const ink = (name: string, i: number) => (name === 'Other' ? WHO_OTHER : WHO_CATEGORY[i]);
  const arcs = d3.pie<Row>().value((r) => Number(r.Share)).sort(null)(rows);
  const r = 108;
  const cx = W / 2;
  const cy = 62 + 18 + r;
  const arc = d3.arc<d3.PieArcDatum<Row>>().innerRadius(0).outerRadius(r);
  const footer = cy + r + 18;
  // Approximate Noto Sans 12px advance widths, enough to centre the key row.
  const textW = (s: string) => d3.sum([...s], (c) => (/[ilfjrt]/.test(c) ? 3.6 : /[A-Z]/.test(c) ? 8 : /[mw]/.test(c) ? 10 : 7));
  const items = rows.map((row, i) => ({ name: String(row.Browser), color: ink(String(row.Browser), i), w: 18 + 6 + textW(String(row.Browser)) }));
  const gap = 22;
  const total = d3.sum(items, (d) => d.w) + gap * (items.length - 1);
  let at = (W - total) / 2;
  const placed = items.map((d) => { const x = at; at += d.w + gap; return { ...d, x }; });
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: WHO_FONT }}>
      <rect x={0.5} y={0.5} width={W - 1} height={H - 1} rx={6} fill="#ffffff" stroke={WHO_WEAKEST} />
      <text x={18} y={38} fontFamily={WHO_FONT} fontSize={18} fontWeight={700} fill="#000000">Desktop browser market share, 2024</text>
      <line x1={0.5} x2={W - 0.5} y1={62} y2={62} stroke={WHO_WEAKEST} />
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a) => <path key={String(a.data.Browser)} d={arc(a) ?? ''} fill={ink(String(a.data.Browser), a.index)} />)}
      </g>
      <line x1={0.5} x2={W - 0.5} y1={footer} y2={footer} stroke={WHO_WEAKEST} />
      {placed.map((d) => (
        <g key={d.name} transform={`translate(${d.x},${(footer + H) / 2})`}>
          <rect x={0} y={-6} width={18} height={12} fill={d.color} />
          <text x={24} y={0} dy="0.35em" fontFamily={WHO_FONT} fontSize={12} fill={WHO_WEAKER}>{d.name}</text>
        </g>
      ))}
    </svg>
  );
}

// ------------------------------------------------------------ Trafford · temp-anomaly

const TR_ROBOTO = 'Roboto, Arial, sans-serif';
const TR_OPEN = "'Open Sans', Arial, sans-serif";
const TR_GREY = '#757575';
const TR_STATUS: Record<string, string> = { 'Below average': '#DE2D26', 'Above average': '#31A354' };

function TraffordAnomaly() {
  const rows = preview('temp-anomaly');
  const W = 500;
  const H = 330;
  const m = { top: 52, right: 10, bottom: 92, left: 66 };
  const values = rows.map((r) => Number(r['Anomaly (°C)']));
  const y = d3.scaleLinear([Math.min(0, d3.min(values)!), d3.max(values)!], [H - m.bottom, m.top]).nice(4);
  const ticks = y.ticks(4);
  const x = d3.scaleBand(rows.map((r) => String(r.Decade)), [m.left, W - m.right]).paddingInner(0.1).paddingOuter(0.05);
  const label = { fontFamily: TR_OPEN, fontSize: 13, fill: TR_GREY } as const;
  const keys = ['Below average', 'Above average'];
  const keyW = (s: string) => 14 + 6 + s.length * 7.2;
  const keyTotal = d3.sum(keys, keyW) + 24;
  const keyX0 = m.left + (W - m.right - m.left - keyTotal) / 2;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ fontFamily: TR_OPEN }}>
      <text x={m.left} y={24} fontFamily={TR_ROBOTO} fontSize={16} fill={TR_GREY}>Global temperature anomaly by decade (°C vs 1951–1980)</text>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={m.left} x2={W - m.right} y1={y(t)} y2={y(t)} stroke={TR_GREY} strokeWidth={0.8} strokeDasharray="1 3" />
          <text x={m.left - 6} y={y(t)} dy="0.35em" textAnchor="end" {...label}>{minus(t, 1)}</text>
        </g>
      ))}
      <text transform={`translate(14,${m.top}) rotate(-90)`} textAnchor="end" fontFamily={TR_OPEN} fontSize={14} fill={TR_GREY}>Anomaly (°C)</text>
      {rows.map((r) => {
        const v = Number(r['Anomaly (°C)']);
        return (
          <rect key={String(r.Decade)} x={x(String(r.Decade))} width={x.bandwidth()} y={Math.min(y(v), y(0))} height={Math.abs(y(v) - y(0))}
            fill={TR_STATUS[String(r.Direction)]} fillOpacity={0.8} />
        );
      })}
      {rows.map((r) => (
        <text key={String(r.Decade)} x={x(String(r.Decade))! + x.bandwidth() / 2} y={H - m.bottom + 20} textAnchor="middle" {...label}>{String(r.Decade)}</text>
      ))}
      {keys.map((k, i) => {
        const kx = keyX0 + (i === 0 ? 0 : keyW(keys[0]) + 24);
        return (
          <g key={k} transform={`translate(${kx},${H - 46})`}>
            <rect x={0} y={-7} width={14} height={14} fill={TR_STATUS[k]} fillOpacity={0.8} />
            <text x={20} y={0} dy="0.35em" {...label}>{k}</text>
          </g>
        );
      })}
      <text x={W - m.right} y={H - 10} textAnchor="end" fontFamily={TR_ROBOTO} fontSize={13} fill="#212121" style={{ whiteSpace: 'pre' }}>
        Source: NASA GISTEMP  |  @traffordDataLab
      </text>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'field-colours-ignored-on-arcs': {
    caption: 'each asset class keeps its annotated ink in both funds (Equities blue, Fixed Income orange, Real Estate crimson, Cash green), the same binding a donut must honour',
    render: () => <MorningstarFunds />,
  },
  'temperature-takes-diverging-ramp': {
    caption: 'temperatures on the house’s sequential Oranges from coldest to hottest, no pivot at 0, so the hot months read hot and Moscow’s winter reads cold',
    render: () => <TempHeatmap style={MICHELIN} />,
  },
  'other-ignores-overflow-grey': {
    caption: '“Other” in the house’s quiet grey #cccccc; the named browsers keep the category order',
    render: () => <WhoBrowserPie />,
  },
  'sign-split-field-skips-status': {
    caption: 'the Below/Above split takes the stated status pair: below average red #DE2D26, above average green #31A354',
    render: () => <TraffordAnomaly />,
  },
  'ramp-light-end-on-canvas': {
    caption: 'the blue ramp starts at blue-100 #CAE6FC, which holds the 1.25:1 fill floor on white, so Moscow’s winter cells and the key’s cold end stay visible',
    render: () => <TempHeatmap style={MAYO} />,
  },
};
