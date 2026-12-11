import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { ANOMALY, MEDALS, UNEMPLOYMENT } from '../../new-theme-test/probes';
import catalyst from '../../new-theme-test/themes/catalyst-california';

// One house chart per candidate, drawn the way the house's guide asks, from the issue chart's own rows.

function Frame({ width, height, background = '#ffffff', label, children }: {
  width: number; height: number; background?: string; label: string; children: ReactNode;
}) {
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', background }} role="img" aria-label={label}>
      <rect width={width} height={height} fill={background} />
      {children}
    </svg>
  );
}

const minus = (value: string) => value.replace('-', '−');

// ---------------------------------------------------------------- Opower: stated 14px body type

const OPOWER = {
  font: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  text: '#1D1D1D',
  quiet: '#666666',
  grid: '#E1E1E1',
  success: '#8DC63F',
  alert: '#D8400F',
};

/** temp-anomaly at Opower's stated sizes: 20px headline, 14px ticks and 14px key, the key moved above the plot so nothing has to shrink. */
function OpowerAnomaly() {
  const width = 504;
  const height = 358;
  const o = OPOWER;
  const margin = { top: 112, right: 16, bottom: 36, left: 62 };
  const decades = ANOMALY.map((r) => r.Decade);
  const x = d3.scaleBand(decades, [margin.left, width - margin.right]).paddingInner(0.4).paddingOuter(0.2);
  const y = d3.scaleLinear([-0.5, 1.5], [height - margin.bottom, margin.top]);
  const ticks = [-0.5, 0, 0.5, 1, 1.5];
  const tickText = (v: number) => (v === 0 ? '0' : `${minus(v.toFixed(1))}${v === 1.5 ? '°C' : ''}`);
  const key = [
    { label: 'Below average', color: o.alert },
    { label: 'Above average', color: o.success },
  ];
  return (
    <Frame width={width} height={height} label="Global temperature anomaly by decade" >
      <g fontFamily={o.font}>
        <text x={16} y={32} fontSize={20} fontWeight="bold" fill={o.text}>
          <tspan x={16}>Global temperature anomaly by decade</tspan>
          <tspan x={16} dy={25}>(°C vs 1951–1980)</tspan>
        </text>
        {key.map((item, i) => {
          const left = 16 + i * 142;
          return (
            <g key={item.label} transform={`translate(${left},84)`}>
              <rect y={-11} width={13} height={13} fill={item.color} />
              <text x={21} fontSize={14} fill={o.text}>{item.label}</text>
            </g>
          );
        })}
        {ticks.map((v) => (
          <g key={v}>
            <line x1={margin.left} x2={width - margin.right} y1={y(v)} y2={y(v)} stroke={o.grid} />
            <text x={16} y={y(v)} dy="0.35em" fontSize={14} fill={o.quiet}>{tickText(v)}</text>
          </g>
        ))}
        {ANOMALY.map((r) => {
          const v = r['Anomaly (°C)'];
          return (
            <rect key={r.Decade} x={x(r.Decade)} width={x.bandwidth()} y={y(Math.max(0, v))} height={Math.abs(y(v) - y(0))}
              fill={r.Direction === 'Below average' ? o.alert : o.success} />
          );
        })}
        {decades.map((d) => (
          <text key={d} x={x(d)! + x.bandwidth() / 2} y={height - margin.bottom + 24} textAnchor="middle" fontSize={14} fill={o.quiet}>{d}</text>
        ))}
      </g>
    </Frame>
  );
}

// ---------------------------------------------------------------- Red Hat: the faces loaded

// The latin Red Hat files from Google Fonts, under their own names so loading them here leaves the Flint panel's fallback as it is.
const RED_HAT_FACES = `
@font-face { font-family: 'RedHatDisplayLoaded'; font-weight: 400 700; font-display: block;
  src: url(https://fonts.gstatic.com/s/redhatdisplay/v21/8vIf7wUr0m80wwYf0QCXZzYzUoTK8RZQvRd-D1NYbl6WQk8z-FWZk33BGg.woff2) format('woff2'); }
@font-face { font-family: 'RedHatTextLoaded'; font-weight: 400 700; font-display: block;
  src: url(https://fonts.gstatic.com/s/redhattext/v19/RrQCbohi_ic6B3yVSzGBrMx6ZI_cy1A6Ok2ML7hwZrHQcKdApIcn_g.woff2) format('woff2'); }
`;

const REDHAT = {
  display: "RedHatDisplayLoaded, 'Red Hat Display', sans-serif",
  text: "RedHatTextLoaded, 'Red Hat Text', sans-serif",
  ink: '#1F1F1F',
  tick: '#383838',
  line: '#E0E0E0',
  blue: '#0066CC',
};

/** us-unemployment in Red Hat Display (18px medium headline) and Red Hat Text (ticks and axis titles), the faces loaded rather than named. */
function RedHatUnemployment() {
  const width = 411;
  const height = 361;
  const r = REDHAT;
  const margin = { top: 60, right: 22, bottom: 66, left: 72 };
  const x = d3.scaleLinear([2000, 2023], [margin.left, width - margin.right]);
  const y = d3.scaleLinear([0, 10], [height - margin.bottom, margin.top]);
  const line = d3.line<(typeof UNEMPLOYMENT)[number]>((d) => x(d.Year), (d) => y(d['Unemployment (%)']));
  const bottom = height - margin.bottom;
  return (
    <Frame width={width} height={height} label="US unemployment rate, 2000–2023">
      <defs><style>{RED_HAT_FACES}</style></defs>
      <text x={16} y={30} fontFamily={r.display} fontSize={18} fontWeight={500} fill={r.ink}>US unemployment rate, 2000–2023 (%)</text>
      <g fontFamily={r.text}>
        <line x1={margin.left} x2={margin.left} y1={margin.top} y2={bottom} stroke={r.line} />
        <line x1={margin.left} x2={width - margin.right} y1={bottom} y2={bottom} stroke={r.line} />
        {y.ticks(5).map((v) => (
          <g key={v}>
            <line x1={margin.left - 5} x2={margin.left} y1={y(v)} y2={y(v)} stroke={r.line} />
            <text x={margin.left - 9} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={r.tick}>{v}</text>
          </g>
        ))}
        {[2000, 2005, 2010, 2015, 2020].map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={bottom} y2={bottom + 5} stroke={r.line} />
            <text x={x(v)} y={bottom + 20} textAnchor="middle" fontSize={12} fill={r.tick}>{v}</text>
          </g>
        ))}
        <text x={(margin.left + width - margin.right) / 2} y={bottom + 48} textAnchor="middle" fontSize={14} fill={r.ink}>Year</text>
        <text transform={`translate(24,${(margin.top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={r.ink}>Unemployment (%)</text>
      </g>
      <path d={line(UNEMPLOYMENT) ?? ''} fill="none" stroke={r.blue} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

// ---------------------------------------------------------------- MinnPost: bold 14px key labels

const MINN = {
  open: "'Open Sans', Helvetica, Arial, 'Lucida Grande', sans-serif",
  mont: "Montserrat, 'Open Sans', Helvetica, Arial, sans-serif",
  head: '#282828',
  dark: '#676767',
  tick: '#666666',
  light: '#BCBCBC',
  medals: { Gold: '#0D57A0', Silver: '#0793AB' } as Record<string, string>,
};

/** key-label-weight: gold and silver medals with MinnPost's key: rounded swatches, bold 14px dark-grey labels, centred 30px above the bars. */
function MinnPostKey() {
  const width = 578;
  const height = 418;
  const m = MINN;
  const rows = MEDALS.filter((r) => ['United States', 'China', 'Japan', 'Australia'].includes(r.Country) && r.Medal !== 'Bronze');
  const countries = [...new Set(rows.map((r) => r.Country))];
  const medals = ['Gold', 'Silver'];
  const margin = { top: 112, right: 28, bottom: 66, left: 112 };
  const y = d3.scaleBand(countries, [margin.top, height - margin.bottom]).paddingInner(0.3).paddingOuter(0.15);
  const inner = d3.scaleBand(medals, [0, y.bandwidth()]).paddingInner(0.06);
  const x = d3.scaleLinear([0, 50], [margin.left, width - margin.right]);
  const bottom = height - margin.bottom;
  const step = y.step();
  // The key, centred over the plot: swatch, 6px, label, then 20px to the next item.
  const labelWidth = (s: string) => s.length * 9.4;
  const items = medals.map((name) => ({ name, w: 14 + 6 + labelWidth(name) }));
  const keyWidth = d3.sum(items, (i) => i.w) + 20 * (items.length - 1);
  let cursor = (margin.left + width - margin.right) / 2 - keyWidth / 2;
  const placed = items.map((item) => { const at = cursor; cursor += item.w + 20; return { ...item, at }; });
  return (
    <Frame width={width} height={height} label="Gold and silver medals, Paris 2024">
      <text x={16} y={36} fontFamily={m.mont} fontSize={20} fontWeight="bold" fill={m.head}>Gold and silver medals, Paris 2024</text>
      <g fontFamily={m.open}>
        {placed.map((item) => (
          <g key={item.name} transform={`translate(${item.at},${margin.top - 30 - 8})`}>
            <rect y={-12} width={14} height={14} rx={3} fill={m.medals[item.name]} />
            <text x={20} fontSize={14} fontWeight="bold" fill={m.dark}>{item.name}</text>
          </g>
        ))}
        {x.ticks(5).map((v) => (
          <g key={v}>
            {v > 0 && <line x1={x(v)} x2={x(v)} y1={margin.top} y2={bottom} stroke={m.light} strokeDasharray="1 3" />}
            <text x={x(v)} y={bottom + 18} textAnchor="middle" fontSize={12} fill={m.tick}>{v}</text>
          </g>
        ))}
        <text x={(margin.left + width - margin.right) / 2} y={bottom + 48} textAnchor="middle" fontSize={12} fontWeight="bold" fill={m.dark}>Medals (no.)</text>
        <line x1={margin.left} x2={margin.left} y1={margin.top} y2={bottom} stroke={m.light} />
        {d3.range(countries.length + 1).map((i) => {
          const at = margin.top + y.paddingOuter() * step + i * step - (y.paddingInner() * step) / 2;
          const clamped = Math.min(bottom, Math.max(margin.top, at));
          return <line key={i} x1={margin.left - 8} x2={margin.left} y1={clamped} y2={clamped} stroke={m.light} />;
        })}
        {countries.map((c) => (
          <text key={c} x={margin.left - 14} y={y(c)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={12} fill={m.tick}>{c}</text>
        ))}
        {rows.map((r) => (
          <rect key={`${r.Country}-${r.Medal}`} x={margin.left} y={y(r.Country)! + inner(r.Medal)!} width={x(r.Count) - margin.left} height={inner.bandwidth()}
            fill={m.medals[r.Medal]} />
        ))}
      </g>
    </Frame>
  );
}

// ---------------------------------------------------------------- WHO: balanced headline breaks

const WHO = {
  font: "'Noto Sans', sans-serif",
  weaker: '#595959',
  weakest: '#cccccc',
  medals: { Gold: '#f4a81d', Silver: '#f26829', Bronze: '#bd53bd' } as Record<string, string>,
};

/** medals-grouped with WHO's headline broken into two balanced lines; the em dash stays mid-line and never opens a line. */
function WhoMedals() {
  const width = 403;
  const height = 373;
  const w = WHO;
  const medals = ['Gold', 'Silver', 'Bronze'];
  const countries = [...new Set(MEDALS.map((r) => r.Country))];
  const margin = { top: 112, right: 18, bottom: 70, left: 46 };
  const bottom = height - margin.bottom;
  const x = d3.scaleBand(countries, [margin.left, width - margin.right]).paddingInner(0.33).paddingOuter(0.15);
  const inner = d3.scaleBand(medals, [0, x.bandwidth()]).paddingInner(0.04);
  const y = d3.scaleLinear([0, 50], [bottom, margin.top]);
  const legend = medals.map((name) => ({ name, w: 10 + 6 + name.length * 6.9 }));
  const legendWidth = d3.sum(legend, (l) => l.w) + 18 * (legend.length - 1);
  let cursor = width / 2 - legendWidth / 2;
  const placed = legend.map((item) => { const at = cursor; cursor += item.w + 18; return { ...item, at }; });
  return (
    <Frame width={width} height={height} label="Paris 2024 Olympic medals — top nations">
      <g fontFamily={w.font}>
        <text fontSize={18} fontWeight="bold" fill="#000000">
          <tspan x={18} y={30}>Paris 2024 Olympic</tspan>
          <tspan x={18} dy={23}>medals — top nations</tspan>
        </text>
        <text x={18} y={78} fontSize={16} fill={w.weaker}>Count</text>
        <line x1={0} x2={width} y1={93.5} y2={93.5} stroke={w.weakest} />
        {y.ticks(5).map((v) => (
          <g key={v}>
            {v > 0 && <line x1={margin.left} x2={width - margin.right} y1={y(v)} y2={y(v)} stroke={w.weakest} strokeDasharray="2 2" />}
            <text x={margin.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={w.weaker}>{v}</text>
          </g>
        ))}
        {MEDALS.map((r) => (
          <rect key={`${r.Country}-${r.Medal}`} x={x(r.Country)! + inner(r.Medal)!} width={inner.bandwidth()} y={y(r.Count)} height={bottom - y(r.Count)}
            fill={w.medals[r.Medal]} />
        ))}
        <line x1={margin.left} x2={width - margin.right} y1={bottom} y2={bottom} stroke={w.weaker} />
        {countries.map((c) => {
          const words = c.split(' ');
          return (
            <text key={c} x={x(c)! + x.bandwidth() / 2} y={bottom + 18} textAnchor="middle" fontSize={12} fill={w.weaker}>
              {words.map((word, i) => <tspan key={word} x={x(c)! + x.bandwidth() / 2} dy={i === 0 ? 0 : 15}>{word}</tspan>)}
            </text>
          );
        })}
        {placed.map((item) => (
          <g key={item.name} transform={`translate(${item.at},${height - 14})`}>
            <rect y={-10} width={10} height={10} fill={w.medals[item.name]} />
            <text x={16} fontSize={12} fill={w.weaker}>{item.name}</text>
          </g>
        ))}
      </g>
    </Frame>
  );
}

// ---------------------------------------------------------------- Catalyst California: the emphasised phrase

const CATALYST = {
  font: 'Inter, Arial, sans-serif',
  purple: '#3a207d',
  grey: '#dedede',
  canvas: '#fafafa',
  label: '#595959',
  grid: '#ececec',
};

const STOPS = (catalyst.gaps.find((g) => g.id === 'headline-emphasis')?.flint?.data as { values: { Race: string; Rate: number }[] }).values;

/** The headline in three runs, "targets Black people" larger, extra-bold and purple; the bars grey with Black in purple and the measure in the plot. */
function CatalystStops() {
  const width = 531;
  const height = 340;
  const c = CATALYST;
  const margin = { top: 122, right: 16, bottom: 52, left: 40 };
  const bottom = height - margin.bottom;
  const x = d3.scaleBand(STOPS.map((r) => r.Race), [margin.left, width - margin.right]).paddingInner(0.15).paddingOuter(0.1);
  const y = d3.scaleLinear([0, 40], [bottom, margin.top]);
  return (
    <Frame width={width} height={height} background={c.canvas} label="SDPD disproportionately targets Black people as gang members">
      <g fontFamily={c.font}>
        <text x={16} y={34} fontSize={21} fontWeight={400} fill="#000000">SDPD disproportionately</text>
        <text x={16} y={66} fontSize={27} fontWeight={800} fill={c.purple}>targets Black people</text>
        <text x={16} y={94} fontSize={21} fontWeight={400} fill="#000000">as gang members</text>
        {y.ticks(4).map((v) => (
          <g key={v}>
            <line x1={margin.left} x2={width - margin.right} y1={y(v)} y2={y(v)} stroke={c.grid} />
            <text x={margin.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={11} fill={c.label}>{v}</text>
          </g>
        ))}
        {STOPS.map((r) => (
          <rect key={r.Race} x={x(r.Race)} width={x.bandwidth()} y={y(r.Rate)} height={bottom - y(r.Rate)}
            fill={r.Race === 'Black' ? c.purple : c.grey} />
        ))}
        {STOPS.map((r) => (
          <text key={r.Race} transform={`translate(${x(r.Race)! + x.bandwidth() / 2 + 4},${bottom + 10}) rotate(-45)`} textAnchor="end" fontSize={11} fill={c.label}>{r.Race}</text>
        ))}
        <text x={(x('NHPI')! + width - margin.right) / 2 + 20} y={y(37)} textAnchor="middle" fontSize={10.5} fill="#333333">
          <tspan x={(x('NHPI')! + width - margin.right) / 2 + 20}>Number of people stopped for</tspan>
          <tspan x={(x('NHPI')! + width - margin.right) / 2 + 20} dy={13}>field interview cards per 1k people</tspan>
          <tspan x={(x('NHPI')! + width - margin.right) / 2 + 20} dy={13}>of same race</tspan>
        </text>
      </g>
    </Frame>
  );
}

export const REFS: Record<string, D3Reference> = {
  'body-type-scaled-down': {
    caption: 'Opower’s stated sizes held: 14px decade ticks and 14px key labels, the key set above the plot so the plot has room for them',
    render: () => <OpowerAnomaly />,
  },
  'font-not-loaded': {
    caption: 'the named faces loaded: headline in Red Hat Display medium, ticks and axis titles in Red Hat Text',
    render: () => <RedHatUnemployment />,
  },
  'key-label-weight-dropped': {
    caption: 'key labels in bold 14px dark grey, rounded swatches, centred 30px above the bars',
    render: () => <MinnPostKey />,
  },
  'headline-bad-breaks': {
    caption: 'a balanced two-line headline: the em dash stays inside line two’s phrase, never opening a line',
    render: () => <WhoMedals />,
  },
  'headline-emphasis-runs': {
    caption: 'the headline in three runs, the key phrase “targets Black people” larger, extra-bold and purple',
    render: () => <CatalystStops />,
  },
};
