import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { BROWSERS, EV_SHARE, MEDALS } from '../../new-theme-test/probes';
import gitlab from '../../new-theme-test/themes/gitlab';

type Ev = { Year: number; Country: string; 'EV share (%)': number };
const COUNTRIES = ['Norway', 'China', 'Germany', 'United States'];
const evOf = (country: string) => (EV_SHARE as Ev[]).filter((r) => r.Country === country);
// A rough text width, for laying out keys.
const textWidth = (text: string, size: number) => text.length * size * 0.54;

// ---------------------------------------------------------------- Red Hat PatternFly · bar-width
// Victory's `barWidth: 10`: every bar 10px whatever the band, standing alone in wide equal gaps.

function PatternflyGold() {
  const FONT = "'Red Hat Text', RedHatText, 'Noto Sans', Helvetica, Arial, sans-serif";
  const TITLE_FONT = "'Red Hat Display', RedHatDisplay, 'Noto Sans', Helvetica, Arial, sans-serif";
  const TEXT = '#1F1F1F';
  const TICK_TEXT = '#383838';
  const LINE = '#E0E0E0';
  const BLUE = '#0066CC';
  const rows = MEDALS.filter((r) => r.Medal === 'Gold' && ['United States', 'China', 'Japan'].includes(r.Country));
  const width = 460;
  const height = 320;
  const m = { top: 56, right: 18, bottom: 62, left: 70 };
  const x = d3.scaleBand(rows.map((r) => r.Country), [m.left, width - m.right]);
  const y = d3.scaleLinear([0, d3.max(rows, (r) => r.Count)!], [height - m.bottom, m.top]).nice();
  const base = height - m.bottom;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={16} y={30} fontFamily={TITLE_FONT} fontSize={18} fontWeight={500} fill={TEXT}>Gold medals, Paris 2024</text>
      {/* the light-grey L of axis lines with 5px outward ticks on both axes, no gridlines */}
      <line x1={m.left} x2={m.left} y1={m.top - 6} y2={base} stroke={LINE} />
      <line x1={m.left} x2={width - m.right} y1={base} y2={base} stroke={LINE} />
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          <line x1={m.left - 5} x2={m.left} y1={y(tick)} y2={y(tick)} stroke={LINE} />
          <text x={m.left - 9} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={TICK_TEXT}>{tick}</text>
        </g>
      ))}
      {rows.map((r) => {
        const mid = x(r.Country)! + x.bandwidth() / 2;
        return (
          <g key={r.Country}>
            <line x1={mid} x2={mid} y1={base} y2={base + 5} stroke={LINE} />
            <text x={mid} y={base + 20} textAnchor="middle" fontSize={12} fill={TICK_TEXT}>{r.Country}</text>
            <rect x={mid - 5} width={10} y={y(r.Count)} height={base - y(r.Count)} fill={BLUE} />
          </g>
        );
      })}
      <text transform={`translate(${22},${(m.top + base) / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={TEXT}>Count</text>
      <text x={(m.left + width - m.right) / 2} y={height - 14} textAnchor="middle" fontSize={14} fill={TEXT}>Country</text>
    </svg>
  );
}

// ---------------------------------------------------------------- USWDS · ev-share
// `redundantChannels: ['dash']`: the first line solid, each after it dashed; every point a plain
// circle (the guide's own marker), the dashed orange line marked in the darker orange.

function UswdsEvShare() {
  const FONT = "'Public Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
  const INK = '#1B1B1B';
  const BASE = '#71767A';
  const GRID = '#DFE1E2';
  const LINES = ['#005EA2', '#FA9441', '#1A4480', '#D83933'];
  const MARKERS = ['#005EA2', '#C05600', '#1A4480', '#D83933'];
  const DASHES = [undefined, '7 4', '2 4', '12 4 2 4'];
  const width = 480;
  const height = 340;
  const m = { top: 118, right: 22, bottom: 30, left: 44 };
  const x = d3.scaleLinear([2018, 2023], [m.left + 8, width - m.right - 8]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<Ev>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  let at = m.left;
  const key = COUNTRIES.map((name, i) => {
    const from = at;
    at += 40 + textWidth(name, 12) + 22;
    return { name, i, from };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={16} y={32} fontSize={18} fontWeight={700} fill={INK}>Electric-vehicle share of new car sales (%)</text>
      <text x={16} y={56} fontSize={14} fill={BASE}>EV share (%)</text>
      {key.map((k) => (
        <g key={k.name} transform={`translate(${k.from},88)`}>
          <line x1={0} x2={32} stroke={LINES[k.i]} strokeWidth={2.5} strokeDasharray={DASHES[k.i]} strokeLinecap={k.i === 0 ? 'round' : 'butt'} />
          <circle cx={16} cy={0} r={4} fill={MARKERS[k.i]} />
          <text x={40} dy="0.35em" fontSize={12} fill={INK}>{k.name}</text>
        </g>
      ))}
      {[0, 25, 50, 75, 100].map((tick) => (
        <g key={tick}>
          {tick > 0 && <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={GRID} />}
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={INK}>{tick}</text>
        </g>
      ))}
      <line x1={m.left} x2={m.left} y1={m.top - 4} y2={height - m.bottom} stroke={BASE} />
      <line x1={m.left} x2={width - m.right} y1={height - m.bottom} y2={height - m.bottom} stroke={BASE} />
      {[2018, 2020, 2022, 2023].map((year) => (
        <text key={year} x={x(year)} y={height - m.bottom + 18} textAnchor="middle" fontSize={12} fill={INK}>{year}</text>
      ))}
      {COUNTRIES.map((name, i) => (
        <g key={name}>
          <path d={line(evOf(name)) ?? ''} fill="none" stroke={LINES[i]} strokeWidth={2.5} strokeDasharray={DASHES[i]}
            strokeLinecap={i === 0 ? 'round' : 'butt'} strokeLinejoin="round" />
          {evOf(name).map((r) => <circle key={r.Year} cx={x(r.Year)} cy={y(r['EV share (%)'])} r={4} fill={MARKERS[i]} />)}
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Liferay · area-opacity
// The 10% wash is for areas that overlap: the four countries drawn from zero, not stacked, each under
// its 2px line with markers, so the overlaps show through.

function LiferayAreas() {
  const FONT = "'Source Sans 3', 'Source Sans Pro', system-ui, sans-serif";
  const SLATE = '#6B6C7E';
  const LINE = '#E7E7ED';
  const FLAT = ['#4B9FFF', '#FFB46E', '#FF5F5F', '#50D2A0'];
  const width = 500;
  const height = 320;
  const m = { top: 46, right: 132, bottom: 32, left: 40 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const area = d3.area<Ev>().x((d) => x(d.Year)).y0(y(0)).y1((d) => y(d['EV share (%)']));
  const line = d3.line<Ev>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const keyTop = (m.top + height - m.bottom) / 2 - 1.5 * 26;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={16} y={24} fontSize={13} fill={SLATE}>EV share (%)</text>
      {[2018, 2019, 2020, 2021, 2022, 2023].map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={m.top} y2={height - m.bottom} stroke={LINE} />
          <text x={x(year)} y={height - m.bottom + 18} textAnchor="middle" fontSize={12} fill={SLATE}>{year}</text>
        </g>
      ))}
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={LINE} />
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={SLATE}>{tick}</text>
        </g>
      ))}
      <rect x={m.left} y={m.top} width={width - m.right - m.left} height={height - m.bottom - m.top} rx={4} fill="none" stroke={LINE} />
      {COUNTRIES.map((name, i) => <path key={name} d={area(evOf(name)) ?? ''} fill={FLAT[i]} fillOpacity={0.1} />)}
      {COUNTRIES.map((name, i) => (
        <g key={name}>
          <path d={line(evOf(name)) ?? ''} fill="none" stroke={FLAT[i]} strokeWidth={2} />
          {evOf(name).map((r) => <circle key={r.Year} cx={x(r.Year)} cy={y(r['EV share (%)'])} r={3.8} fill={FLAT[i]} />)}
        </g>
      ))}
      {COUNTRIES.map((name, i) => (
        <g key={name} transform={`translate(${width - m.right + 24},${keyTop + i * 26})`}>
          <rect x={0} y={-6.5} width={13} height={13} rx={3} fill={FLAT[i]} />
          <text x={21} dy="0.35em" fontSize={13} fill={SLATE}>{name}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- GitLab · data-gap
// “Represent gaps in continuous data with a dashed $grey-300 line, and without a data point”: each line
// stops at Wednesday and resumes at Friday, joined across Thursday by a dashed grey bridge.

function GitlabGap() {
  const FONT = "'GitLab Sans', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Noto Sans', sans-serif";
  const TEXT = '#3a383f';
  const SUBTLE = '#626168';
  const LINE = '#bfbfc3';
  const CHEVRON = ['#617ae2', '#b14f18', '#0090b1'];
  type Reading = { Day: string; Series: string; Value: number | null };
  const rows = ((gitlab.gaps.find((g) => g.id === 'data-gap')?.flint?.data as { values?: Reading[] })?.values ?? []);
  const days = [...new Set(rows.map((r) => r.Day))];
  const series = [...new Set(rows.map((r) => r.Series))];
  const width = 460;
  const height = 320;
  const m = { top: 20, right: 18, bottom: 78, left: 66 };
  const x = d3.scalePoint(days, [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 1800], [height - m.bottom, m.top]);
  const k = (v: number) => (v >= 1000 ? `${+(v / 1000).toFixed(2)}k` : `${v}`);
  const line = d3.line<Reading>().defined((d) => d.Value !== null).x((d) => x(d.Day)!).y((d) => y(d.Value ?? 0));
  const base = height - m.bottom;
  let at = m.left;
  const key = series.map((name, i) => {
    const from = at;
    at += 18 + textWidth(name, 13) + 18;
    return { name, i, from };
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <rect width={width} height={height} fill="#FFFFFF" />
      {d3.range(0, 1801, 300).map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={LINE} />
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={SUBTLE}>{k(tick)}</text>
        </g>
      ))}
      {days.map((day) => (
        <g key={day}>
          <line x1={x(day)} x2={x(day)} y1={base} y2={base + 4} stroke={LINE} />
          <text x={x(day)} y={base + 18} textAnchor="middle" fontSize={12} fill={SUBTLE}>{day}</text>
        </g>
      ))}
      <text transform={`translate(${18},${(m.top + base) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12} fontWeight={700} fill={TEXT}>Value</text>
      <text x={(m.left + width - m.right) / 2} y={base + 38} textAnchor="middle" fontSize={12} fontWeight={700} fill={TEXT}>Day</text>
      {series.map((name) => {
        const list = rows.filter((r) => r.Series === name);
        // A dashed grey bridge from the last reading before each gap to the first after it.
        const bridges = list.flatMap((r, i) => {
          if (r.Value === null || i === 0 || list[i - 1].Value !== null) return [];
          const before = list.slice(0, i).reverse().find((p) => p.Value !== null);
          return before ? [[before, r] as const] : [];
        });
        return bridges.map(([a, b]) => (
          <line key={`${name}-${a.Day}`} x1={x(a.Day)} y1={y(a.Value!)} x2={x(b.Day)} y2={y(b.Value!)} stroke={LINE} strokeWidth={2} strokeDasharray="5 5" />
        ));
      })}
      {series.map((name, i) => (
        <path key={name} d={line(rows.filter((r) => r.Series === name)) ?? ''} fill="none" stroke={CHEVRON[i]} strokeWidth={2} />
      ))}
      {key.map((item) => (
        <g key={item.name} transform={`translate(${item.from},${height - 16})`}>
          <rect x={0} y={-2} width={12} height={4} fill={CHEVRON[item.i]} />
          <text x={18} dy="0.35em" fontSize={13} fill={TEXT}>{item.name}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- CFPB · browser-pie
// Flat fills, “no rounding or outline”: the slices meet edge to edge with no rim, the house's white dot
// and hatch patterns kept as the redundant cue, and the key above with wide pattern swatches.

function CfpbPie() {
  const FONT = "'Source Sans 3', 'Source Sans 3 Variable', Arial, sans-serif";
  const HEAD = "'Avenir Next', 'Source Sans 3', Arial, sans-serif";
  const GREY = '#5a5d61';
  const BLACK = '#101820';
  const PALETTE = ['#20aa3f', '#254b87', '#7eb7e8', '#ffb858', '#c55998'];
  const TEXTURES = ['solid', 'dots', 'diagonal'] as const;
  const width = 540;
  const fillOf = (i: number) => (TEXTURES[i % 3] === 'solid' ? PALETTE[i] : `url(#mc-cfpb-${TEXTURES[i % 3]}-${i})`);
  const pie = d3.pie<{ Browser: string; Share: number }>().value((d) => d.Share).sort(null);
  const radius = 135;
  const arc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(0).outerRadius(radius);
  const slices = pie(BROWSERS);
  const rowsOfKey: { name: string; i: number; from: number; row: number }[] = [];
  let at = 16;
  let row = 0;
  BROWSERS.forEach((b, i) => {
    const w = 30 + 8 + b.Browser.length * 16 * 0.47 + 22;
    if (at + w > width - 10) { at = 16; row += 1; }
    rowsOfKey.push({ name: b.Browser, i, from: at, row });
    at += w;
  });
  const keyY = 62;
  const cy = keyY + (row + 1) * 26 + 6 + radius;
  const height = cy + radius + 14;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', fontFamily: FONT }}>
      <defs>
        {PALETTE.map((ink, i) => (
          TEXTURES[i % 3] === 'dots' ? (
            <pattern key={i} id={`mc-cfpb-dots-${i}`} width={6} height={6} patternUnits="userSpaceOnUse">
              <rect width={6} height={6} fill={ink} />
              <circle cx={3} cy={3} r={1} fill="#FFFFFF" fillOpacity={0.75} />
            </pattern>
          ) : TEXTURES[i % 3] === 'diagonal' ? (
            <pattern key={i} id={`mc-cfpb-diagonal-${i}`} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width={8} height={8} fill={ink} />
              <rect width={2.5} height={8} fill="#FFFFFF" fillOpacity={0.7} />
            </pattern>
          ) : null
        ))}
      </defs>
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={16} y={34} fontFamily={HEAD} fontSize={22} fontWeight={700} fill={BLACK}>Desktop browser market share, 2024</text>
      {rowsOfKey.map((k) => (
        <g key={k.name} transform={`translate(${k.from},${keyY + k.row * 26})`}>
          <rect x={0} y={-7} width={30} height={14} fill={fillOf(k.i)} />
          <text x={38} dy="0.35em" fontSize={16} fill={GREY}>{k.name}</text>
        </g>
      ))}
      <g transform={`translate(${width / 2},${cy})`}>
        {slices.map((s, i) => <path key={s.data.Browser} d={arc(s) ?? ''} fill={fillOf(i)} stroke="none" />)}
      </g>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'bar-width-px': {
    caption: 'three fixed 10px columns standing alone in wide, equal gaps, as Victory draws them at any count',
    render: () => <PatternflyGold />,
  },
  'redundant-cue-scope': {
    caption: 'only the dash the house lists: the first line solid, each after it dashed, every point a plain circle',
    render: () => <UswdsEvShare />,
  },
  'stacked-area-tint': {
    caption: 'the 10% wash kept for areas that overlap: four unstacked areas from zero, each under its 2px line with markers',
    render: () => <LiferayAreas />,
  },
  'missing-data': {
    caption: 'each line stops at Wed and resumes at Fri, joined across Thursday by a dashed grey bridge with no point',
    render: () => <GitlabGap />,
  },
  'unasked-mark-edges': {
    caption: 'flat slices with no rim or outline, the house patterns kept, the key above with wide pattern swatches',
    render: () => <CfpbPie />,
  },
};
