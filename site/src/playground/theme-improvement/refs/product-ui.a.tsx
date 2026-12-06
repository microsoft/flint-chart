import * as d3 from 'd3';
import type { D3Reference } from '../topics';
import { EV_SHARE, MEDALS, UNEMPLOYMENT } from '../../new-theme-test/probes';

// Rough text widths, for centring keys and sizing boxes without measuring the DOM.
const textWidth = (text: string, size: number, weight = 400) => text.length * size * (weight >= 600 ? 0.58 : 0.53);
const pathD = (points: [number, number][]) => d3.line()(points) ?? '';

// ── Adobe Spectrum, dark: the grey ramp inverts, the hues stay ───────────────
const SPECTRUM_FONT = "'Adobe Clean', 'Source Sans 3', 'Source Sans Pro', -apple-system, 'Segoe UI', Roboto, sans-serif";
const SPECTRUM_HUES = ['#0FB5AE', '#4046CA', '#F68511', '#DE3D82'];
const SPECTRUM_DARK = { view: '#1D1D1D', text: '#EBEBEB', label: '#D0D0D0', grid: '#4B4B4B' };
const EV4 = ['Norway', 'China', 'Germany', 'United States'];
const evRows = EV_SHARE.filter((row) => EV4.includes(row.Country));

function SpectrumDark() {
  const width = 480;
  const height = 314;
  const ink = SPECTRUM_DARK;
  const plot = { left: 70, right: width - 24, top: 54, bottom: 214 };
  const years = d3.range(2018, 2024);
  const x = d3.scaleLinear([2018, 2023], [plot.left + 10, plot.right - 10]);
  const y = d3.scaleLinear([0, 100], [plot.bottom, plot.top]);
  const key = EV4.map((country, i) => ({ country, color: SPECTRUM_HUES[i], w: 14 + 8 + textWidth(country, 14) }));
  const keyGap = 20;
  const keyWidth = d3.sum(key, (k) => k.w) + keyGap * (key.length - 1);
  let keyX = (width - keyWidth) / 2;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: SPECTRUM_FONT }}>
      <rect width={width} height={height} rx={4} fill={ink.view} />
      <text x={16} y={34} fontSize={22} fontWeight={700} fill={ink.text}>Norway leads electric-car sales</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          <line x1={plot.left} x2={plot.right} y1={y(v)} y2={y(v)} stroke={v === 0 ? ink.text : ink.grid} strokeWidth={1} />
          <text x={plot.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={14} fill={ink.label}>{v}</text>
        </g>
      ))}
      {years.map((year) => (
        <text key={year} x={x(year)} y={plot.bottom + 8} dy="0.8em" textAnchor="middle" fontSize={14} fill={ink.label}>{year}</text>
      ))}
      <text x={(plot.left + plot.right) / 2} y={plot.bottom + 50} textAnchor="middle" fontSize={14} fill={ink.label}>Year</text>
      <text transform={`translate(24 ${(plot.top + plot.bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize={14} fill={ink.label}>EV share (%)</text>
      {EV4.map((country, i) => (
        <path
          key={country}
          d={pathD(evRows.filter((r) => r.Country === country).map((r) => [x(r.Year), y(r['EV share (%)'])]))}
          fill="none"
          stroke={SPECTRUM_HUES[i]}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {key.map((k) => {
        const at = keyX;
        keyX += k.w + keyGap;
        return (
          <g key={k.country} transform={`translate(${at} ${height - 30})`}>
            <rect width={14} height={14} rx={4} fill={k.color} />
            <text x={22} y={7} dy="0.35em" fontSize={14} fill={ink.text}>{k.country}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ── AWS Cloudscape: the chart in its container card ──────────────────────────
const CLOUDSCAPE_FONT = "'Open Sans', 'Helvetica Neue', Roboto, Arial, sans-serif";
const CS = { text: '#0f141a', secondary: '#424650', line: '#dedee3', blue: '#688ae8', palette: ['#688ae8', '#c33d69', '#2ea597'] };

function CloudscapeCard() {
  const width = 480;
  const height = 314;
  const card = { x: 8, y: 6, w: width - 16, h: height - 16, pad: 20 };
  const plot = { left: card.x + card.pad + 22, right: card.x + card.w - card.pad - 6, top: card.y + 112, bottom: card.y + card.h - card.pad - 22 };
  const x = d3.scaleLinear([2000, 2023], [plot.left, plot.right]);
  const y = d3.scaleLinear([0, 10], [plot.bottom, plot.top]);
  const line = pathD(UNEMPLOYMENT.map((r) => [x(r.Year), y(r['Unemployment (%)'])]));
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: CLOUDSCAPE_FONT }}>
      <defs>
        <filter id="cs-card-shadow" x="-10%" y="-10%" width="120%" height="125%">
          <feDropShadow dx={0} dy={1} stdDeviation={0.5} floodColor="#000716" floodOpacity={0.12} />
          <feDropShadow dx={0} dy={1} stdDeviation={4} floodColor="#000716" floodOpacity={0.12} />
        </filter>
      </defs>
      <rect x={card.x} y={card.y} width={card.w} height={card.h} rx={16} fill="#ffffff" filter="url(#cs-card-shadow)" />
      <text x={card.x + card.pad} y={card.y + card.pad + 16} fontSize={18} fontWeight={700} fill={CS.text}>Unemployment rate</text>
      <text x={card.x + card.pad} y={card.y + card.pad + 38} fontSize={14} fill={CS.secondary}>United States, 2000–2023</text>
      <g fill={CS.secondary}>
        {[-6, 0, 6].map((dx) => <circle key={dx} cx={card.x + card.w - card.pad - 8 + dx} cy={card.y + card.pad + 10} r={1.8} />)}
      </g>
      <text x={card.x + card.pad} y={plot.top - 16} fontSize={14} fontWeight={700} fill={CS.text}>Unemployment (%)</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={plot.left} x2={plot.right} y1={y(v)} y2={y(v)} stroke={CS.line} />}
          <text x={plot.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={CS.secondary}>{v}</text>
        </g>
      ))}
      <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} stroke={CS.line} />
      {[2000, 2005, 2010, 2015, 2020].map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={plot.bottom} y2={plot.bottom + 6} stroke={CS.line} />
          <text x={x(year)} y={plot.bottom + 10} dy="0.8em" textAnchor="middle" fontSize={12} fill={CS.secondary}>{year}</text>
        </g>
      ))}
      <path d={line} fill="none" stroke={CS.blue} strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

// ── AWS Cloudscape: the medals chart held at the tile's width ────────────────
const MEDAL_KINDS = ['Gold', 'Silver', 'Bronze'];

function CloudscapeMedals() {
  const width = 520;
  const height = 314;
  const plot = { left: 34, right: width - 8, top: 74, bottom: height - 64 };
  const countries = [...new Set(MEDALS.map((r) => r.Country))];
  const x = d3.scaleBand(countries, [plot.left, plot.right]).paddingInner(0.15).paddingOuter(0.05);
  const xo = d3.scaleBand(MEDAL_KINDS, [0, x.bandwidth()]).padding(0.075);
  const y = d3.scaleLinear([0, 50], [plot.bottom, plot.top]);
  const color = d3.scaleOrdinal(MEDAL_KINDS, CS.palette);
  let keyX = 4;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: CLOUDSCAPE_FONT }}>
      <text x={4} y={22} fontSize={18} fontWeight={700} fill={CS.text}>Paris 2024 Olympic medals — top nations</text>
      <text x={4} y={56} fontSize={14} fontWeight={700} fill={CS.text}>Count</text>
      {y.ticks(5).map((v) => (
        <g key={v}>
          {v > 0 && <line x1={plot.left} x2={plot.right} y1={y(v)} y2={y(v)} stroke={CS.line} />}
          <text x={plot.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={12} fill={CS.secondary}>{v}</text>
        </g>
      ))}
      {MEDALS.map((r) => {
        const bx = x(r.Country)! + xo(r.Medal)!;
        const top = y(r.Count);
        const w = xo.bandwidth();
        const rr = Math.min(4, w / 2);
        const d = `M${bx},${plot.bottom}V${top + rr}Q${bx},${top} ${bx + rr},${top}H${bx + w - rr}Q${bx + w},${top} ${bx + w},${top + rr}V${plot.bottom}Z`;
        return <path key={`${r.Country}-${r.Medal}`} d={d} fill={color(r.Medal)} stroke="#ffffff" strokeWidth={2} />;
      })}
      <line x1={plot.left} x2={plot.right} y1={plot.bottom} y2={plot.bottom} stroke={CS.line} />
      {countries.map((c) => {
        const cx = x(c)! + x.bandwidth() / 2;
        return (
          <g key={c}>
            <line x1={cx} x2={cx} y1={plot.bottom} y2={plot.bottom + 6} stroke={CS.line} />
            <text x={cx} y={plot.bottom + 10} dy="0.8em" textAnchor="middle" fontSize={12} fill={CS.secondary}>{c}</text>
          </g>
        );
      })}
      {MEDAL_KINDS.map((kind) => {
        const at = keyX;
        keyX += 14 + 6 + textWidth(kind, 14) + 14;
        return (
          <g key={kind} transform={`translate(${at} ${height - 20})`}>
            <rect y={-6} width={12} height={12} fill={color(kind)} />
            <text x={18} dy="0.35em" fontSize={14} fill={CS.text}>{kind}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ── Twilio Paste: the inverse tooltip open on the 2020 reading ───────────────
const PASTE_FONT = "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";
const PASTE = { text: '#121C2D', weak: '#606B85', axis: '#CACDD8', grid: '#E1E3EA', navy: '#001489', border: '#8891AA' };

function PasteTooltip() {
  const width = 480;
  const height = 300;
  const plot = { left: 30, right: width - 16, top: 70, bottom: height - 34 };
  const x = d3.scaleLinear([2000, 2023], [plot.left, plot.right]);
  const y = d3.scaleLinear([0, 12], [plot.bottom, plot.top]);
  const points = UNEMPLOYMENT.map((r) => [x(r.Year), y(r['Unemployment (%)'])] as [number, number]);
  const diamond = (size: number) => d3.symbol(d3.symbolDiamond, size)() ?? '';
  const peak = UNEMPLOYMENT.find((r) => r.Year === 2020)!;
  const px = x(peak.Year);
  const py = y(peak['Unemployment (%)']);
  // The inverse card, 12px padding, above and to the left of the hovered reading, clear of the line.
  const box = { w: 204, h: 58 };
  const bx = px - 14 - box.w;
  const by = 34;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ fontFamily: PASTE_FONT }}>
      <text x={4} y={20} fontSize={16} fontWeight={700} fill={PASTE.text}>Unemployment rate</text>
      <text x={4} y={40} fontSize={12} fill={PASTE.weak}>United States, %</text>
      {[0, 3, 6, 9, 12].map((v) => (
        <g key={v}>
          {v > 0 && <line x1={plot.left} x2={plot.right} y1={y(v)} y2={y(v)} stroke={PASTE.grid} strokeDasharray="4 4" />}
          <text x={plot.left - 8} y={y(v)} dy="0.35em" textAnchor="end" fontSize={10} fontWeight={500} fill={PASTE.text}>{v}</text>
        </g>
      ))}
      <path d={`M${plot.left},${plot.top - 6}V${plot.bottom}H${plot.right}`} fill="none" stroke={PASTE.axis} strokeWidth={1.5} />
      {[2000, 2005, 2010, 2015, 2020].map((year) => (
        <text key={year} x={x(year)} y={plot.bottom + 8} dy="0.8em" textAnchor="middle" fontSize={10} fontWeight={500} fill={PASTE.text}>{year}</text>
      ))}
      <path d={pathD(points)} fill="none" stroke={PASTE.navy} strokeWidth={3} strokeLinejoin="round" />
      {points.map(([cx, cy], i) => <path key={i} d={diamond(30)} transform={`translate(${cx} ${cy})`} fill={PASTE.navy} />)}
      <path d={diamond(110)} transform={`translate(${px} ${py})`} fill={PASTE.navy} stroke="#ffffff" strokeWidth={2} />
      <g transform={`translate(${bx} ${by})`}>
        <rect width={box.w} height={box.h} rx={8} fill={PASTE.text} stroke={PASTE.border} strokeWidth={1} />
        <text x={12} y={12} dy="0.8em" fontSize={12} fill="#ffffff">2020</text>
        <path d={diamond(40)} transform="translate(17 40)" fill="#ffffff" />
        <text x={26} y={40} dy="0.35em" fontSize={14} fill="#ffffff">Unemployment:</text>
        <text x={box.w - 12} y={40} dy="0.35em" textAnchor="end" fontSize={14} fontWeight={700} fill="#ffffff">8.1%</text>
      </g>
    </svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'dark-mode-ink-pairs': {
    caption: 'Spectrum’s dark ink pair: the same lines on the #1D1D1D view, every grey swapped by token (text #EBEBEB, labels #D0D0D0, grid #4B4B4B, zero rule light), the series hues unchanged',
    render: () => <SpectrumDark />,
  },
  'card-container': {
    caption: 'the chart inside Cloudscape’s container: white card, 16px radius, soft two-layer shadow, 20px padding, the 18px bold headline and its description as the card header with the actions menu at the right',
    render: () => <CloudscapeCard />,
  },
  'width-not-held': {
    caption: 'laid out at the tile’s full width, not fitted down: the house’s 18px headline and 12px labels at true size, the grouped bars widened to fill the plot',
    render: () => <CloudscapeMedals />,
  },
  'tooltip-paint': {
    caption: 'Paste’s inverse tooltip open on the 2020 reading: #121C2D card, 1px #8891AA border, 8px radius, 12px padding, white 14px Inter',
    render: () => <PasteTooltip />,
  },
};
