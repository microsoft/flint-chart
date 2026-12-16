/**
 * A small patch for each vocabulary term: a faint scrap of chart for context, and the term itself in
 * the accent ink. Each draws in a 120 × 72 box (with a little room past it for labels outside the
 * plot); the plot runs from (L, T) to (R, B).
 */
import type { ReactNode } from 'react';

const A = '#e8590c';
const AF = 'rgba(232, 89, 12, 0.18)';
const G = '#c3c8d0';
const GL = '#e4e7ec';
const K = '#5c6370';
const L = 24;
const R = 112;
const T = 12;
const B = 58;
const FONT = 'system-ui, sans-serif';

const BAR_X = [32, 52, 72, 92];
const BAR_TOP = [34, 22, 40, 28];
const LINE: [number, number][] = [[28, 46], [46, 32], [64, 38], [82, 22], [104, 28]];
const pts = (points: [number, number][]) => points.map((p) => p.join(',')).join(' ');

function Txt({ x, y, children, size = 7, fill = K, anchor = 'start', weight = 400, italic, rotate }: { x: number; y: number; children: ReactNode; size?: number; fill?: string; anchor?: 'start' | 'middle' | 'end'; weight?: number; italic?: boolean; rotate?: number }) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor} fontWeight={weight} fontStyle={italic ? 'italic' : undefined} fontFamily={FONT} transform={rotate ? `rotate(${rotate} ${x} ${y})` : undefined}>
      {children}
    </text>
  );
}

const Axes = ({ c = G, x = true, y = true }: { c?: string; x?: boolean; y?: boolean }) => (
  <g stroke={c} strokeWidth={1}>
    {x && <line x1={L} y1={B} x2={R} y2={B} />}
    {y && <line x1={L} y1={T} x2={L} y2={B} />}
  </g>
);
const Bars = ({ c = G, only, w = 12 }: { c?: string; only?: number[]; w?: number }) => (
  <g fill={c}>{BAR_X.map((x, i) => (!only || only.includes(i)) && <rect key={i} x={x - w / 2} y={BAR_TOP[i]} width={w} height={B - BAR_TOP[i]} />)}</g>
);
const Line = ({ c = G, w = 1.5, dash }: { c?: string; w?: number; dash?: string }) => (
  <polyline points={pts(LINE)} fill="none" stroke={c} strokeWidth={w} strokeDasharray={dash} strokeLinejoin="round" />
);
const Dots = ({ c = G, r = 2.4 }: { c?: string; r?: number }) => (
  <g fill={c}>{[[34, 44], [44, 36], [52, 40], [62, 28], [70, 32], [82, 22], [90, 26], [100, 18]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>
);
const GridH = ({ c = GL, w = 1 }: { c?: string; w?: number }) => (
  <g stroke={c} strokeWidth={w}>{[20, 32, 44].map((y) => <line key={y} x1={L} y1={y} x2={R} y2={y} />)}</g>
);
const Chart = () => (<><GridH /><Bars /><Axes /></>);
const LineChart = () => (<><GridH /><Line /><Axes /></>);
/** A bar of grey standing for a line of text. */
const TextBar = ({ x, y, w, h = 3, c = G }: { x: number; y: number; w: number; h?: number; c?: string }) => <rect x={x} y={y} width={w} height={h} rx={1} fill={c} />;
const Canvas = ({ stroke = GL }: { stroke?: string }) => <rect x={4} y={4} width={112} height={64} rx={2} fill="#fff" stroke={stroke} />;
const Mini = ({ x = 30, y = 30, s = 0.55 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <line x1={0} y1={40} x2={80} y2={40} stroke={G} />
    {[8, 26, 44, 62].map((bx, i) => <rect key={i} x={bx} y={[18, 8, 24, 14][i]} width={10} height={40 - [18, 8, 24, 14][i]} fill={G} />)}
  </g>
);
const Button = ({ x, y, w = 14, h = 12, children, c = A }: { x: number; y: number; w?: number; h?: number; children?: ReactNode; c?: string }) => (
  <g><rect x={x} y={y} width={w} height={h} rx={2} fill="#fff" stroke={c} strokeWidth={1.2} />{children}</g>
);
const Panel = ({ x, y, w, h, children }: { x: number; y: number; w: number; h: number; children?: ReactNode }) => (
  <g>
    <line x1={x} y1={y + h} x2={x + w} y2={y + h} stroke={G} />
    {[0.2, 0.45, 0.7].map((f, i) => <rect key={i} x={x + w * f} y={y + h * [0.4, 0.15, 0.55][i]} width={w * 0.16} height={h * (1 - [0.4, 0.15, 0.55][i])} fill={G} />)}
    {children}
  </g>
);
const Pie = ({ cx = 60, cy = 36, r = 22, hole = 0, c = G, gap = 1, explode = 0 }: { cx?: number; cy?: number; r?: number; hole?: number; c?: string; gap?: number; explode?: number }) => {
  const arcs = [0, 0.4, 0.65, 0.85, 1];
  return (
    <g>
      {arcs.slice(0, -1).map((a0, i) => {
        const a1 = arcs[i + 1];
        const p = (a: number, rr: number) => [cx + rr * Math.sin(a * 2 * Math.PI), cy - rr * Math.cos(a * 2 * Math.PI)];
        const [x0, y0] = p(a0, r);
        const [x1, y1] = p(a1, r);
        const [x2, y2] = p(a1, hole);
        const [x3, y3] = p(a0, hole);
        const large = a1 - a0 > 0.5 ? 1 : 0;
        const d = hole
          ? `M${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${hole},${hole} 0 ${large} 0 ${x3},${y3} Z`
          : `M${cx},${cy} L${x0},${y0} A${r},${r} 0 ${large} 1 ${x1},${y1} Z`;
        const mid = (a0 + a1) * Math.PI;
        return <path key={i} d={d} fill={c} opacity={1 - i * 0.18} stroke="#fff" strokeWidth={gap} transform={explode ? `translate(${explode * Math.sin(mid)} ${-explode * Math.cos(mid)})` : undefined} />;
      })}
    </g>
  );
};
const radarPoint = (i: number, r: number, cx = 60, cy = 37) => {
  const a = (i / 5) * 2 * Math.PI;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)] as [number, number];
};
const Radar = ({ spokes = G, rings = GL, poly = false, shape = true }: { spokes?: string; rings?: string; poly?: boolean; shape?: boolean }) => (
  <g>
    {[10, 20, 28].map((r) => (poly
      ? <polygon key={r} points={pts([0, 1, 2, 3, 4].map((i) => radarPoint(i, r)))} fill="none" stroke={rings} />
      : <circle key={r} cx={60} cy={37} r={r} fill="none" stroke={rings} />))}
    {[0, 1, 2, 3, 4].map((i) => { const [x, y] = radarPoint(i, 28); return <line key={i} x1={60} y1={37} x2={x} y2={y} stroke={spokes} />; })}
    {shape && <polygon points={pts([22, 16, 25, 12, 20].map((r, i) => radarPoint(i, r)))} fill="rgba(160,168,180,0.25)" stroke={G} />}
  </g>
);
const LegendRows = ({ x = 76, y = 18, c = G, swatch = 'square' as 'square' | 'circle' | 'line', label = G }: { x?: number; y?: number; c?: string; swatch?: 'square' | 'circle' | 'line'; label?: string }) => (
  <g>
    {[0, 1, 2].map((i) => (
      <g key={i}>
        {swatch === 'square' && <rect x={x} y={y + i * 12} width={7} height={7} fill={c} opacity={1 - i * 0.25} />}
        {swatch === 'circle' && <circle cx={x + 3.5} cy={y + i * 12 + 3.5} r={3.5} fill={c} opacity={1 - i * 0.25} />}
        {swatch === 'line' && <line x1={x} y1={y + i * 12 + 3.5} x2={x + 9} y2={y + i * 12 + 3.5} stroke={c} strokeWidth={2} opacity={1 - i * 0.25} />}
        <TextBar x={x + 12} y={y + i * 12 + 2} w={20} c={label} />
      </g>
    ))}
  </g>
);
const Table = ({ head = G, rows = G, cells = G, borders = GL, keys }: { head?: string; rows?: string; cells?: string; borders?: string; keys?: string }) => (
  <g>
    <rect x={14} y={10} width={92} height={52} fill="#fff" stroke={borders} />
    {[23, 36, 49].map((y) => <line key={y} x1={14} y1={y} x2={106} y2={y} stroke={borders} />)}
    <line x1={54} y1={10} x2={54} y2={62} stroke={borders} />
    <TextBar x={20} y={15} w={24} c={head} /><TextBar x={70} y={15} w={24} c={head} />
    {[28, 41, 54].map((y, i) => (
      <g key={y}>
        {keys && <rect x={18} y={y - 1} width={5} height={5} fill={keys} opacity={1 - i * 0.25} />}
        <TextBar x={keys ? 26 : 20} y={y} w={20} c={rows} />
        <TextBar x={80} y={y} w={16} c={cells} />
      </g>
    ))}
  </g>
);
const Tip = ({ x = 58, y = 14, box = A, title = K, rows = G, swatch, caret, shadow }: { x?: number; y?: number; box?: string; title?: string; rows?: string; swatch?: string; caret?: boolean; shadow?: boolean }) => (
  <g>
    {shadow && <rect x={x + 3} y={y + 3} width={46} height={30} rx={3} fill="rgba(0,0,0,0.18)" />}
    <rect x={x} y={y} width={46} height={30} rx={3} fill="#fff" stroke={box} strokeWidth={1.2} />
    {caret && <path d={`M${x + 8},${y + 30} l5,6 l5,-6`} fill="#fff" stroke={A} strokeWidth={1.2} />}
    <TextBar x={x + 5} y={y + 5} w={26} c={title} />
    {[0, 1].map((i) => (
      <g key={i}>
        {swatch && <rect x={x + 5} y={y + 13 + i * 8} width={4} height={4} fill={swatch} />}
        <TextBar x={x + (swatch ? 12 : 5)} y={y + 14 + i * 8} w={18} c={rows} />
        <TextBar x={x + 33} y={y + 14 + i * 8} w={8} c={rows} />
      </g>
    ))}
  </g>
);
const Box3d = ({ c = G, wall = GL, accentWall }: { c?: string; wall?: string; accentWall?: 'floor' | 'grid' }) => (
  <g>
    <polygon points="30,52 80,52 98,40 48,40" fill={accentWall === 'floor' ? AF : '#fafbfc'} stroke={accentWall === 'floor' ? A : wall} />
    <polygon points="48,40 98,40 98,10 48,10" fill={accentWall === 'floor' ? AF : '#fafbfc'} stroke={accentWall === 'floor' ? A : wall} />
    {accentWall === 'grid' && [18, 26, 34].map((y) => <line key={y} x1={48} y1={y} x2={98} y2={y} stroke={A} />)}
    <g fill={c}><rect x={56} y={26} width={8} height={20} /><rect x={72} y={18} width={8} height={28} /></g>
  </g>
);

const GLYPHS: Record<string, () => ReactNode> = {
  // Overall container
  canvas: () => (<><rect x={4} y={4} width={112} height={64} fill="none" stroke={A} strokeWidth={1.5} strokeDasharray="4 2" /><Mini x={28} y={22} /><Txt x={8} y={13} size={6} fill={A}>svg</Txt></>),
  canvasFill: () => (<><rect x={4} y={4} width={112} height={64} fill={AF} /><Mini x={28} y={22} /></>),
  canvasBorder: () => (<><rect x={4} y={4} width={112} height={64} rx={3} fill="#fff" stroke={A} strokeWidth={2} /><Mini x={28} y={22} /></>),
  margins: () => (<><rect x={4} y={4} width={112} height={64} fill={AF} /><rect x={18} y={14} width={84} height={44} fill="#fff" /><Mini x={28} y={20} /></>),
  dropShadow: () => (<><rect x={14} y={12} width={92} height={50} rx={3} fill={A} opacity={0.35} transform="translate(4 4)" /><rect x={14} y={12} width={92} height={50} rx={3} fill="#fff" stroke={GL} /><Mini x={30} y={22} /></>),
  clip: () => (<><Canvas /><rect x={20} y={14} width={80} height={46} fill="none" stroke={A} strokeDasharray="3 2" /><polyline points="10,50 34,40 58,20 82,30 112,8" fill="none" stroke={G} strokeWidth={2} /><polyline points="20,46 34,40 58,20 82,30 100,22" fill="none" stroke={A} strokeWidth={2} /></>),
  // Titles and text blocks
  title: () => (<><Canvas /><Txt x={10} y={17} size={9} weight={700} fill={A}>Sales doubled</Txt><Mini x={14} y={24} /></>),
  subtitle: () => (<><Canvas /><Txt x={10} y={15} size={8} weight={700}>Sales doubled</Txt><Txt x={10} y={25} size={6.5} fill={A}>Units sold, 2020–2025</Txt><Mini x={14} y={30} s={0.45} /></>),
  kicker: () => (<><Canvas /><Txt x={10} y={14} size={5.5} weight={700} fill={A}>FIGURE 2 · RETAIL</Txt><Txt x={10} y={24} size={8} weight={700}>Sales doubled</Txt><Mini x={14} y={30} s={0.45} /></>),
  lede: () => (<><Canvas /><Txt x={10} y={14} size={8} weight={700}>Sales doubled</Txt>{[20, 25, 30].map((y, i) => <TextBar key={y} x={10} y={y} w={[96, 90, 60][i]} h={2.5} c={A} />)}<Mini x={14} y={36} s={0.4} /></>),
  takeaway: () => (<><Canvas /><rect x={8} y={8} width={70} height={14} rx={2} fill={AF} stroke={A} /><Txt x={12} y={18} size={7} weight={700} fill={A}>Up 2× since 2020</Txt><Mini x={14} y={28} s={0.5} /></>),
  caption: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={50} size={6.5} fill={A} italic>Fig. 2 — Sales doubled</Txt><TextBar x={10} y={55} w={80} h={2.5} c={A} /></>),
  footnote: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={56} size={5.5} fill={A}>* Excludes online sales.</Txt></>),
  note: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={56} size={5.5} fill={A}><tspan fontWeight={700}>Note:</tspan> 2025 is estimated.</Txt></>),
  source: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={58} size={5.5} fill={A}>Source: Census Bureau</Txt></>),
  credit: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={58} size={5.5} fill={G}>Source: Census</Txt><Txt x={110} y={58} size={5.5} anchor="end" fill={A}>Chart: J. Doe</Txt></>),
  author: () => (<><Canvas /><Mini x={14} y={8} s={0.55} /><Txt x={10} y={58} size={5.5} fill={A}>By Jane Doe</Txt></>),
  date: () => (<><Canvas /><Mini x={14} y={14} s={0.55} /><Txt x={110} y={13} size={5.5} anchor="end" fill={A}>As of Dec 11, 2026</Txt></>),
  logo: () => (<><Canvas /><Mini x={14} y={14} s={0.55} /><rect x={92} y={8} width={18} height={10} rx={2} fill={A} /><Txt x={101} y={15} size={5} anchor="middle" fill="#fff" weight={700}>LOGO</Txt></>),
  watermark: () => (<><Canvas /><Mini x={28} y={22} /><Txt x={60} y={44} size={14} anchor="middle" fill={A} weight={700} rotate={-18}><tspan opacity={0.3}>DRAFT</tspan></Txt></>),
  alt: () => (<><Canvas /><Mini x={14} y={12} s={0.45} /><rect x={58} y={20} width={54} height={26} rx={3} fill="#fff" stroke={A} strokeDasharray="3 2" /><Txt x={62} y={30} size={5.5} fill={A}>alt="Bar chart</Txt><Txt x={62} y={39} size={5.5} fill={A}>of sales…"</Txt></>),
  // Plot area
  plotArea: () => (<><Canvas /><rect x={L} y={T} width={R - L} height={B - T} fill={AF} stroke={A} strokeDasharray="3 2" /><Bars /><Axes /></>),
  plotFill: () => (<><Canvas /><rect x={L} y={T} width={R - L} height={B - T} fill={AF} /><Bars /><Axes /></>),
  plotBorder: () => (<><Bars /><rect x={L} y={T} width={R - L} height={B - T} fill="none" stroke={A} strokeWidth={1.5} /></>),
  plotClip: () => (<><rect x={L} y={T} width={R - L} height={B - T} fill="none" stroke={A} strokeDasharray="3 2" /><Dots /><circle cx={L} cy={30} r={6} fill={A} opacity={0.5} /><circle cx={L + 3} cy={30} r={6} fill="none" stroke={A} /></>),
  innerPad: () => (<><Axes /><rect x={L + 1} y={T} width={8} height={B - T - 1} fill={AF} /><rect x={R - 8} y={T} width={8} height={B - T - 1} fill={AF} /><Bars /></>),
  stripes: () => (<>{[0, 1, 2, 3].map((i) => i % 2 === 0 && <rect key={i} x={L} y={T + i * 11.5} width={R - L} height={11.5} fill={AF} />)}<Line /><Axes /></>),
  panels: () => (<><rect x={8} y={8} width={48} height={56} fill="none" stroke={A} strokeDasharray="3 2" /><rect x={64} y={8} width={48} height={56} fill="none" stroke={A} strokeDasharray="3 2" /><Panel x={12} y={20} w={40} h={40} /><Panel x={68} y={20} w={40} h={40} /></>),
  panelFill: () => (<><rect x={8} y={16} width={48} height={46} fill={AF} /><rect x={64} y={16} width={48} height={46} fill={AF} /><Panel x={12} y={20} w={40} h={40} /><Panel x={68} y={20} w={40} h={40} /></>),
  panelBorder: () => (<><rect x={8} y={16} width={48} height={46} fill="none" stroke={A} strokeWidth={1.5} /><rect x={64} y={16} width={48} height={46} fill="none" stroke={A} strokeWidth={1.5} /><Panel x={12} y={20} w={40} h={40} /><Panel x={68} y={20} w={40} h={40} /></>),
  panelTitle: () => (<><Txt x={10} y={13} size={7} weight={700} fill={A}>North</Txt><Txt x={66} y={13} size={7} weight={700} fill={A}>South</Txt><Panel x={10} y={20} w={44} h={40} /><Panel x={66} y={20} w={44} h={40} /></>),
  panelStrip: () => (<><rect x={8} y={6} width={48} height={10} fill={A} /><rect x={64} y={6} width={48} height={10} fill={A} /><Txt x={32} y={13.5} size={6.5} anchor="middle" fill="#fff">North</Txt><Txt x={88} y={13.5} size={6.5} anchor="middle" fill="#fff">South</Txt><Panel x={10} y={20} w={44} h={40} /><Panel x={66} y={20} w={44} h={40} /></>),
  panelGutter: () => (<><rect x={54} y={8} width={12} height={56} fill={AF} /><line x1={54} y1={36} x2={66} y2={36} stroke={A} markerEnd="" /><Panel x={10} y={20} w={44} h={40} /><Panel x={66} y={20} w={44} h={40} /></>),
  // X-axis
  xLine: () => (<><GridH /><Bars /><line x1={L} y1={B} x2={R} y2={B} stroke={A} strokeWidth={2} /></>),
  xTicks: () => (<><Bars /><Axes /><g stroke={A} strokeWidth={1.5}>{BAR_X.map((x) => <line key={x} x1={x} y1={B} x2={x} y2={B + 5} />)}</g></>),
  xMinor: () => (<><Line /><Axes /><g stroke={K}>{[28, 52, 76, 100].map((x) => <line key={x} x1={x} y1={B} x2={x} y2={B + 5} />)}</g><g stroke={A}>{[34, 40, 46, 58, 64, 70, 82, 88, 94].map((x) => <line key={x} x1={x} y1={B} x2={x} y2={B + 2.5} />)}</g></>),
  xLabels: () => (<><Bars /><Axes />{['Jan', 'Feb', 'Mar', 'Apr'].map((m, i) => <Txt key={m} x={BAR_X[i]} y={B + 9} anchor="middle" fill={A}>{m}</Txt>)}</>),
  xNested: () => (<><Bars /><Axes />{['Q1', 'Q2', 'Q3', 'Q4'].map((m, i) => <Txt key={m} x={BAR_X[i]} y={B + 7} size={6} anchor="middle">{m}</Txt>)}<Txt x={L} y={B + 14} size={6.5} weight={700} fill={A}>2025</Txt></>),
  xBrackets: () => (<><Bars /><Axes /><path d={`M26,${B + 3} v3 h32 v-3 M66,${B + 3} v3 h32 v-3`} fill="none" stroke={A} strokeWidth={1.2} /><Txt x={42} y={B + 12} size={6} anchor="middle" fill={A}>East</Txt><Txt x={82} y={B + 12} size={6} anchor="middle" fill={A}>West</Txt></>),
  xTitle: () => (<><Bars /><Axes /><Txt x={68} y={B + 11} anchor="middle" fill={A} weight={600}>Month</Txt></>),
  xUnits: () => (<><Dots /><Axes />{[0, 20, 40].map((v, i) => <Txt key={v} x={L + i * 26} y={B + 8} size={6} anchor="middle">{v}</Txt>)}<Txt x={L + 78} y={B + 8} size={6} anchor="middle" fill={A}>60 km</Txt></>),
  xArrow: () => (<><Bars /><Axes y /><path d={`M${R - 4},${B - 3} L${R + 3},${B} L${R - 4},${B + 3}`} fill={A} /><line x1={L} y1={B} x2={R} y2={B} stroke={A} /></>),
  xBreak: () => (<><Bars /><line x1={L} y1={B} x2={60} y2={B} stroke={G} /><line x1={66} y1={B} x2={R} y2={B} stroke={G} /><path d={`M56,${B + 4} l4,-8 M62,${B + 4} l4,-8`} stroke={A} strokeWidth={1.5} /><line x1={L} y1={T} x2={L} y2={B} stroke={G} /></>),
  zeroV: () => (<><g fill={G}><rect x={64} y={16} width={30} height={8} /><rect x={40} y={28} width={24} height={8} /><rect x={64} y={40} width={18} height={8} /></g><line x1={64} y1={T} x2={64} y2={B} stroke={A} strokeWidth={1.5} /><Txt x={64} y={B + 8} size={6} anchor="middle" fill={A}>0</Txt></>),
  xDomain: () => (<><Dots /><line x1={34} y1={B} x2={100} y2={B} stroke={A} strokeWidth={2} /><Txt x={34} y={B + 8} size={6} anchor="middle" fill={A}>12</Txt><Txt x={100} y={B + 8} size={6} anchor="middle" fill={A}>86</Txt></>),
  xScale: () => (<><Dots /><Axes />{['1', '10', '100', '1k'].map((v, i) => <Txt key={v} x={L + i * 29} y={B + 8} size={6} anchor="middle" fill={A}>{v}</Txt>)}<g stroke={A}>{[0, 1, 2, 3].map((i) => <line key={i} x1={L + i * 29} y1={B} x2={L + i * 29} y2={B + 2} />)}</g></>),
  xTop: () => (<><g fill={G}>{BAR_X.map((x, i) => <rect key={x} x={x - 6} y={T + 6} width={12} height={B - BAR_TOP[i] - 6} />)}</g><line x1={L} y1={T + 6} x2={R} y2={T + 6} stroke={A} strokeWidth={1.5} />{['Q1', 'Q2', 'Q3', 'Q4'].map((m, i) => <Txt key={m} x={BAR_X[i]} y={T + 1} size={6} anchor="middle" fill={A}>{m}</Txt>)}</>),
  xRotated: () => (<><Bars /><Axes />{['Alpha', 'Bravo', 'Charlie', 'Delta'].map((m, i) => <Txt key={m} x={BAR_X[i] + 3} y={B + 4} size={6} anchor="end" fill={A} rotate={-40}>{m}</Txt>)}</>),
  xEllipsis: () => (<><Bars /><Axes />{['Califo…', 'Massa…', 'Penns…', 'Conn…'].map((m, i) => <Txt key={m} x={BAR_X[i]} y={B + 8} size={5.5} anchor="middle" fill={A}>{m}</Txt>)}</>),
  // Y-axis
  yLine: () => (<><Bars /><line x1={L} y1={B} x2={R} y2={B} stroke={G} /><line x1={L} y1={T} x2={L} y2={B} stroke={A} strokeWidth={2} /></>),
  yTicks: () => (<><Bars /><Axes /><g stroke={A} strokeWidth={1.5}>{[20, 32, 44].map((y) => <line key={y} x1={L - 5} y1={y} x2={L} y2={y} />)}</g></>),
  yMinor: () => (<><Bars /><Axes /><g stroke={K}>{[20, 44].map((y) => <line key={y} x1={L - 5} y1={y} x2={L} y2={y} />)}</g><g stroke={A}>{[24, 28, 32, 36, 40, 48, 52].map((y) => <line key={y} x1={L - 2.5} y1={y} x2={L} y2={y} />)}</g></>),
  yLabels: () => (<><GridH /><Bars /><Axes />{['30', '20', '10'].map((v, i) => <Txt key={v} x={L - 4} y={22 + i * 12} size={6} anchor="end" fill={A}>{v}</Txt>)}</>),
  yTitle: () => (<><Bars /><Axes /><Txt x={10} y={36} size={6.5} anchor="middle" fill={A} weight={600} rotate={-90}>Revenue</Txt></>),
  yUnits: () => (<><GridH /><Bars /><Axes />{['$30M', '20', '10'].map((v, i) => <Txt key={v} x={L - 3} y={22 + i * 12} size={6} anchor="end" fill={i === 0 ? A : K}>{v}</Txt>)}</>),
  yArrow: () => (<><Bars /><Axes x /><line x1={L} y1={T - 4} x2={L} y2={B} stroke={A} /><path d={`M${L - 3},${T} L${L},${T - 7} L${L + 3},${T}`} fill={A} /></>),
  yBreak: () => (<><Bars /><line x1={L} y1={B} x2={R} y2={B} stroke={G} /><line x1={L} y1={T} x2={L} y2={34} stroke={G} /><line x1={L} y1={40} x2={L} y2={B} stroke={G} /><path d={`M${L - 4},36 l8,-3 M${L - 4},41 l8,-3`} stroke={A} strokeWidth={1.5} /></>),
  zeroH: () => (<><g fill={G}><rect x={30} y={20} width={12} height={16} /><rect x={50} y={36} width={12} height={14} /><rect x={70} y={26} width={12} height={10} /><rect x={90} y={36} width={12} height={8} /></g><line x1={L} y1={36} x2={R} y2={36} stroke={A} strokeWidth={1.5} /><Txt x={L - 3} y={38} size={6} anchor="end" fill={A}>0</Txt></>),
  yDomain: () => (<><Line /><line x1={L} y1={B} x2={R} y2={B} stroke={G} /><line x1={L} y1={20} x2={L} y2={48} stroke={A} strokeWidth={2} /><Txt x={L - 3} y={22} size={6} anchor="end" fill={A}>84</Txt><Txt x={L - 3} y={50} size={6} anchor="end" fill={A}>12</Txt></>),
  yScale: () => (<><Dots /><Axes />{['1k', '100', '10', '1'].map((v, i) => <Txt key={v} x={L - 3} y={T + 3 + i * 15} size={6} anchor="end" fill={A}>{v}</Txt>)}</>),
  yRight: () => (<><GridH /><Bars /><line x1={L} y1={B} x2={R} y2={B} stroke={G} /><line x1={R} y1={T} x2={R} y2={B} stroke={A} strokeWidth={1.5} /><Txt x={R + 2} y={22} size={6} fill={A}>30</Txt><Txt x={R + 2} y={46} size={6} fill={A}>10</Txt></>),
  yRightTitle: () => (<><Bars /><Line c={K} /><Axes /><line x1={R} y1={T} x2={R} y2={B} stroke={G} /><Txt x={R + 5} y={36} size={6} anchor="middle" fill={A} weight={600} rotate={90}>Margin %</Txt></>),
  yRightTicks: () => (<><Bars /><Line c={K} /><Axes /><line x1={R} y1={T} x2={R} y2={B} stroke={G} /><g stroke={A} strokeWidth={1.5}>{[20, 32, 44].map((y) => <line key={y} x1={R} y1={y} x2={R + 5} y2={y} />)}</g></>),
  yRightLabels: () => (<><Bars /><Line c={K} /><Axes /><line x1={R} y1={T} x2={R} y2={B} stroke={G} />{['9%', '6%', '3%'].map((v, i) => <Txt key={v} x={R + 2} y={22 + i * 12} size={5.5} fill={A}>{v}</Txt>)}</>),
  yFlatTitle: () => (<><GridH /><Bars /><Axes x /><Txt x={L - 14} y={T - 3} size={6.5} fill={A} weight={600}>Revenue ($M)</Txt>{['30', '20', '10'].map((v, i) => <Txt key={v} x={L - 3} y={22 + i * 12} size={6} anchor="end">{v}</Txt>)}</>),
  origin: () => (<><Dots /><Axes /><circle cx={L} cy={B} r={4} fill="none" stroke={A} strokeWidth={1.5} /><Txt x={L - 3} y={B + 9} size={6} anchor="end" fill={A}>(0,0)</Txt></>),
  // Other axes
  z3d: () => (<><Box3d /><line x1={30} y1={52} x2={48} y2={40} stroke={A} strokeWidth={2} /><Txt x={30} y={44} size={6} fill={A}>z</Txt></>),
  radial: () => (<><Radar /><line x1={60} y1={37} x2={60} y2={9} stroke={A} strokeWidth={2} />{[10, 20].map((r) => <Txt key={r} x={62} y={37 - r} size={5} fill={A}>{r * 5}</Txt>)}</>),
  angular: () => (<><Radar rings={GL} /><circle cx={60} cy={37} r={28} fill="none" stroke={A} strokeWidth={1.5} /></>),
  spokes: () => <Radar spokes={A} />,
  rings: () => <Radar rings={A} />,
  theta: () => (<><Radar />{['Speed', 'Power', 'Range', 'Cost', 'Size'].map((name, i) => { const [x, y] = radarPoint(i, 33); return <Txt key={name} x={x} y={y + 2} size={5.5} anchor={x > 62 ? 'start' : x < 58 ? 'end' : 'middle'} fill={A}>{name}</Txt>; })}</>),
  colorAxis: () => (<><defs><linearGradient id="vg-seq" x1="0" x2="1"><stop offset="0" stopColor="#fde4d0" /><stop offset="1" stopColor={A} /></linearGradient></defs>{[0, 1, 2, 3, 4].map((c) => [0, 1, 2].map((r) => <rect key={`${c}${r}`} x={16 + c * 14} y={10 + r * 14} width={13} height={13} fill={A} opacity={0.15 + ((c * 3 + r * 5) % 7) / 8} />))}<rect x={92} y={10} width={8} height={40} fill="url(#vg-seq)" /><Txt x={102} y={14} size={5}>max</Txt><Txt x={102} y={50} size={5}>min</Txt></>),
  sizeAxis: () => (<><Axes />{[[36, 44, 3], [54, 30, 6], [76, 38, 9], [98, 22, 4]].map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={G} />)}<g fill="none" stroke={A}>{[3, 6, 9].map((r) => <circle key={r} cx={12} cy={B - r} r={r} />)}</g></>),
  depth3d: () => (<><Box3d /><line x1={80} y1={52} x2={98} y2={40} stroke={A} strokeWidth={2} /><Txt x={102} y={50} size={6} fill={A}>depth</Txt></>),
  // Gridlines
  gridH: () => (<><GridH c={A} /><Bars /><Axes /></>),
  gridV: () => (<><g stroke={A}>{[46, 68, 90].map((x) => <line key={x} x1={x} y1={T} x2={x} y2={B} />)}</g><Dots /><Axes /></>),
  minorH: () => (<><GridH c={K} /><g stroke={A} strokeWidth={0.5} strokeDasharray="1 1">{[14, 17, 23, 26, 29, 35, 38, 41, 47, 50, 53].map((y) => <line key={y} x1={L} y1={y} x2={R} y2={y} />)}</g><Line c={G} /><Axes /></>),
  minorV: () => (<><g stroke={K}>{[46, 68, 90].map((x) => <line key={x} x1={x} y1={T} x2={x} y2={B} />)}</g><g stroke={A} strokeWidth={0.5} strokeDasharray="1 1">{[30, 35, 40, 52, 57, 62, 74, 79, 84, 96, 101, 106].map((x) => <line key={x} x1={x} y1={T} x2={x} y2={B} />)}</g><Line /><Axes /></>),
  gridRadial: () => <Radar rings={A} spokes={G} />,
  gridPoly: () => <Radar rings={A} poly />,
  gridZero: () => (<><GridH /><line x1={L} y1={36} x2={R} y2={36} stroke={A} strokeWidth={2} /><polyline points="28,44 46,30 64,40 82,24 104,48" fill="none" stroke={G} strokeWidth={1.5} /></>),
  gridLabels: () => (<><g stroke={GL}>{[20, 34, 48].map((y) => <line key={y} x1={10} y1={y} x2={R} y2={y} />)}</g>{['30%', '20%', '10%'].map((v, i) => <Txt key={v} x={10} y={18 + i * 14} size={6} fill={A}>{v}</Txt>)}<Line /></>),
  gridCaps: () => (<><GridH /><Line /><g fill={A}>{[20, 32, 44].map((y) => <g key={y}><circle cx={L} cy={y} r={1.6} /><circle cx={R} cy={y} r={1.6} /></g>)}</g></>),
  wall3d: () => <Box3d accentWall="grid" />,
  floor3d: () => <Box3d accentWall="floor" />,
  // Data marks
  series: () => (<><GridH /><polyline points={pts(LINE)} fill="none" stroke={A} strokeWidth={2} /><polyline points="28,52 46,46 64,48 82,40 104,42" fill="none" stroke={G} strokeWidth={2} /><Axes /></>),
  datum: () => (<><Dots /><Axes /><circle cx={62} cy={28} r={3.5} fill={A} /><circle cx={62} cy={28} r={7} fill="none" stroke={A} strokeDasharray="2 1.5" /></>),
  fill: () => (<><Bars c={A} /><Axes /></>),
  stroke: () => (<><g fill={GL} stroke={A} strokeWidth={1.5}>{BAR_X.map((x, i) => <rect key={x} x={x - 6} y={BAR_TOP[i]} width={12} height={B - BAR_TOP[i]} />)}</g><Axes /></>),
  opacity: () => (<><g fill={A}>{BAR_X.map((x, i) => <rect key={x} x={x - 6} y={BAR_TOP[i]} width={12} height={B - BAR_TOP[i]} opacity={[1, 0.7, 0.45, 0.25][i]} />)}</g><Axes /></>),
  hatch: () => (<><defs><pattern id="vg-hatch" width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1={0} y1={0} x2={0} y2={4} stroke={A} strokeWidth={1.5} /></pattern></defs><g fill="url(#vg-hatch)" stroke={A}>{BAR_X.map((x, i) => <rect key={x} x={x - 6} y={BAR_TOP[i]} width={12} height={B - BAR_TOP[i]} />)}</g><Axes /></>),
  gradient: () => (<><defs><linearGradient id="vg-fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={A} stopOpacity={0.6} /><stop offset="1" stopColor={A} stopOpacity={0} /></linearGradient></defs><polygon points={`${pts(LINE)} 104,${B} 28,${B}`} fill="url(#vg-fade)" /><polyline points={pts(LINE)} fill="none" stroke={A} strokeWidth={1.5} /><Axes /></>),
  markShadow: () => (<><g fill={A} opacity={0.3}>{BAR_X.map((x, i) => <rect key={x} x={x - 3} y={BAR_TOP[i] + 3} width={12} height={B - BAR_TOP[i] - 3} />)}</g><Bars /><Axes /></>),
  hover: () => (<><Bars only={[0, 2, 3]} /><rect x={46} y={22} width={12} height={36} fill={A} /><path d="M58,32 l7,9 l-3,0 l2,5 l-2,1 l-2,-5 l-2,2 Z" fill="#fff" stroke={K} strokeWidth={0.8} /><Axes /></>),
  selected: () => (<><Bars only={[0, 2, 3]} /><rect x={46} y={22} width={12} height={36} fill={G} stroke={A} strokeWidth={2} /><Axes /></>),
  muted: () => (<><Bars c={GL} /><rect x={46} y={22} width={12} height={36} fill={A} /><Axes /></>),
  missing: () => (<><polyline points="28,46 46,32 54,35" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="76,26 82,22 104,28" fill="none" stroke={G} strokeWidth={1.5} /><rect x={56} y={T} width={18} height={B - T} fill={AF} /><Txt x={65} y={36} size={6} anchor="middle" fill={A}>n/a</Txt><Axes /></>),
  interpolated: () => (<><polyline points="28,46 46,32" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="46,32 64,38 82,22" fill="none" stroke={A} strokeWidth={1.5} strokeDasharray="3 2" /><polyline points="82,22 104,28" fill="none" stroke={G} strokeWidth={1.5} /><Axes /></>),
  forecastRegion: () => (<><rect x={82} y={T} width={R - 82} height={B - T} fill={AF} /><Line /><Txt x={97} y={T + 7} size={5.5} anchor="middle" fill={A}>Forecast</Txt><Axes /></>),
  forecastLine: () => (<><polyline points="28,46 46,32 64,38 82,22" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="82,22 104,16" fill="none" stroke={A} strokeWidth={1.5} strokeDasharray="3 2" /><Axes /></>),
  ciBand: () => (<><polygon points="28,40 46,26 64,30 82,14 104,18 104,38 82,30 64,46 46,38 28,52" fill={AF} /><Line c={K} /><Axes /></>),
  // Labels and annotations
  valueLabels: () => (<><Bars /><Axes />{BAR_X.map((x, i) => <Txt key={x} x={x} y={BAR_TOP[i] - 2} size={6} anchor="middle" fill={A}>{[24, 36, 18, 30][i]}</Txt>)}</>),
  catLabels: () => (<><Pie />{[['Rent', 78, 22], ['Food', 74, 50], ['Fun', 44, 54], ['Other', 40, 24]].map(([t, x, y]) => <Txt key={t as string} x={x as number} y={y as number} size={6} anchor="middle" fill={A}>{t}</Txt>)}</>),
  pctLabels: () => (<><Pie c={G} />{[['40%', 70, 32], ['25%', 66, 50], ['20%', 50, 48], ['15%', 50, 28]].map(([t, x, y]) => <Txt key={t as string} x={x as number} y={y as number} size={5.5} anchor="middle" fill={A} weight={700}>{t}</Txt>)}</>),
  labelHalo: () => (<><GridH c={K} /><Line /><Axes /><rect x={68} y={10} width={28} height={10} rx={2} fill="#fff" stroke={A} /><Txt x={82} y={17.5} size={6} anchor="middle" fill={K}>Peak 84</Txt></>),
  leader: () => (<><Pie /><polyline points="76,18 86,10 98,10" fill="none" stroke={A} /><Txt x={100} y={12} size={6} fill={K}>Rent</Txt></>),
  totals: () => (<><g>{BAR_X.map((x, i) => <g key={x}><rect x={x - 6} y={BAR_TOP[i]} width={12} height={(B - BAR_TOP[i]) / 2} fill={G} /><rect x={x - 6} y={(BAR_TOP[i] + B) / 2} width={12} height={(B - BAR_TOP[i]) / 2} fill={GL} /></g>)}</g><Axes />{BAR_X.map((x, i) => <Txt key={x} x={x} y={BAR_TOP[i] - 2} size={6} anchor="middle" fill={A} weight={700}>{[24, 36, 18, 30][i]}</Txt>)}</>),
  minmax: () => (<><LineChart /><circle cx={82} cy={22} r={2.5} fill={A} /><circle cx={28} cy={46} r={2.5} fill={A} /><Txt x={82} y={17} size={5.5} anchor="middle" fill={A}>max 84</Txt><Txt x={30} y={54} size={5.5} fill={A}>min 12</Txt></>),
  firstLast: () => (<><LineChart /><circle cx={28} cy={46} r={2.5} fill={A} /><circle cx={104} cy={28} r={2.5} fill={A} /><Txt x={30} y={42} size={5.5} fill={A}>12</Txt><Txt x={104} y={23} size={5.5} anchor="middle" fill={A}>71</Txt></>),
  directLabels: () => (<><polyline points="24,44 46,30 64,36 86,20" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="24,52 46,46 64,48 86,40" fill="none" stroke={K} strokeWidth={1.5} /><Txt x={89} y={22} size={6} fill={A}>Japan</Txt><Txt x={89} y={42} size={6} fill={A}>Italy</Txt></>),
  textNote: () => (<><LineChart /><Txt x={52} y={10} size={6} fill={A}>Strike ends</Txt></>),
  calloutBox: () => (<><LineChart /><rect x={38} y={6} width={40} height={12} rx={2} fill="#fff" stroke={A} /><Txt x={58} y={14} size={6} anchor="middle" fill={A}>Strike ends</Txt><line x1={70} y1={18} x2={81} y2={21} stroke={A} /></>),
  noteLine: () => (<><LineChart /><Txt x={28} y={10} size={6} fill={K}>Strike ends</Txt><polyline points="62,8 72,8 80,19" fill="none" stroke={A} strokeWidth={1.2} /></>),
  arrow: () => (<><LineChart /><Txt x={28} y={10} size={6} fill={K}>Strike ends</Txt><path d="M63,8 Q74,6 79,16" fill="none" stroke={A} strokeWidth={1.2} /><path d="M80,19 l-4,-4 l5,-1 Z" fill={A} /></>),
  arrowhead: () => (<><LineChart /><line x1={56} y1={14} x2={78} y2={20} stroke={G} /><path d="M80,21 l-7,-5 l-1,6 Z" fill={A} /></>),
  ring: () => (<><LineChart /><circle cx={82} cy={22} r={6} fill="none" stroke={A} strokeWidth={1.5} /></>),
  bracket: () => (<><Bars /><Axes /><path d={`M44,${T + 4} q0,-4 4,-4 h9 q4,0 4,-4 q0,4 4,4 h9 q4,0 4,4`} fill="none" stroke={A} strokeWidth={1.2} transform="translate(0 6)" /><Txt x={61} y={T} size={5.5} anchor="middle" fill={A}>+40%</Txt></>),
  numbered: () => (<><LineChart />{[[46, 32, 1], [82, 22, 2]].map(([x, y, n]) => <g key={n}><circle cx={x} cy={y - 8} r={4.5} fill={A} /><Txt x={x} y={y - 6} size={6} anchor="middle" fill="#fff" weight={700}>{n}</Txt></g>)}</>),
  refH: () => (<><Bars /><Axes /><line x1={L} y1={30} x2={R} y2={30} stroke={A} strokeWidth={1.2} strokeDasharray="4 2" /></>),
  refLabel: () => (<><Bars /><Axes /><line x1={L} y1={30} x2={R} y2={30} stroke={G} strokeDasharray="4 2" /><Txt x={R} y={28} size={6} anchor="end" fill={A}>Average 28</Txt></>),
  refV: () => (<><LineChart /><line x1={64} y1={T} x2={64} y2={B} stroke={A} strokeWidth={1.2} strokeDasharray="4 2" /><Txt x={66} y={T + 5} size={5.5} fill={A}>Launch</Txt></>),
  refDiag: () => (<><Dots /><Axes /><line x1={L} y1={B} x2={R} y2={T} stroke={A} strokeWidth={1.2} strokeDasharray="4 2" /><Txt x={58} y={T + 2} size={5.5} anchor="end" fill={A}>y = x</Txt></>),
  target: () => (<><g fill={G}>{[20, 34, 48].map((y, i) => <rect key={y} x={L} y={y - 4} width={[60, 44, 72][i]} height={8} />)}</g><g stroke={A} strokeWidth={2}>{[20, 34, 48].map((y, i) => <line key={y} x1={L + [70, 58, 66][i]} y1={y - 6} x2={L + [70, 58, 66][i]} y2={y + 6} />)}</g><line x1={L} y1={T} x2={L} y2={B} stroke={G} /></>),
  average: () => (<><Bars /><Axes /><line x1={L} y1={34} x2={R} y2={34} stroke={A} strokeWidth={1.2} /><Txt x={L + 2} y={32} size={5.5} fill={A}>mean</Txt></>),
  threshold: () => (<><g>{BAR_X.map((x, i) => <rect key={x} x={x - 6} y={BAR_TOP[i]} width={12} height={B - BAR_TOP[i]} fill={BAR_TOP[i] < 30 ? A : G} />)}</g><Axes /><line x1={L} y1={30} x2={R} y2={30} stroke={K} strokeDasharray="2 2" /><Txt x={R} y={28} size={5.5} anchor="end" fill={K}>limit</Txt></>),
  regionBand: () => (<><rect x={L} y={22} width={R - L} height={14} fill={AF} /><Line /><Axes /></>),
  regionLabel: () => (<><rect x={L} y={22} width={R - L} height={14} fill={GL} /><Line /><Axes /><Txt x={R - 2} y={31} size={6} anchor="end" fill={A}>Target range</Txt></>),
  recession: () => (<><rect x={50} y={T} width={20} height={B - T} fill={AF} /><Line /><Axes /><Txt x={60} y={T + 6} size={5} anchor="middle" fill={A}>2008–09</Txt></>),
  axisBreakNote: () => (<><g fill={G}><rect x={34} y={30} width={12} height={28} /><rect x={54} y={36} width={12} height={22} /><rect x={74} y={8} width={12} height={50} /></g><path d="M70,22 l20,-3 M70,26 l20,-3" stroke="#fff" strokeWidth={3} /><path d="M70,22 l20,-3 M70,26 l20,-3" stroke={A} strokeWidth={1} /><Txt x={92} y={16} size={5.5} fill={A}>412</Txt><Axes /></>),
  inlineUnit: () => (<><Bars /><Axes />{BAR_X.map((x, i) => <Txt key={x} x={x} y={BAR_TOP[i] - 2} size={6} anchor="middle" fill={i === 0 ? A : K}>{i === 0 ? '$24M' : [24, 36, 18, 30][i]}</Txt>)}</>),
  emoji: () => (<><LineChart /><Txt x={82} y={17} size={10} anchor="middle">🚀</Txt><circle cx={82} cy={22} r={2} fill={A} /></>),
  image: () => (<><LineChart /><rect x={66} y={4} width={20} height={14} rx={2} fill={AF} stroke={A} /><path d="M68,16 l5,-6 l4,4 l3,-3 l4,5 Z" fill={A} /></>),
  footMarker: () => (<><Canvas /><Txt x={10} y={16} size={8} weight={700}>Sales doubled<tspan fill={A} baselineShift="super" fontSize={5}>1</tspan></Txt><Mini x={14} y={22} s={0.45} /><Txt x={10} y={60} size={5.5} fill={A}>¹ Excludes online.</Txt></>),
  // Legend
  legendBox: () => (<><Mini x={6} y={20} s={0.6} /><rect x={72} y={12} width={42} height={40} fill="none" stroke={A} strokeDasharray="3 2" /><LegendRows /></>),
  legendFill: () => (<><Mini x={6} y={20} s={0.6} /><rect x={72} y={12} width={42} height={40} rx={2} fill={AF} /><LegendRows /></>),
  legendBorder: () => (<><Mini x={6} y={20} s={0.6} /><rect x={72} y={12} width={42} height={40} rx={2} fill="none" stroke={A} strokeWidth={1.5} /><LegendRows /></>),
  legendTitle: () => (<><Mini x={6} y={20} s={0.6} /><Txt x={76} y={14} size={6.5} weight={700} fill={A}>Region</Txt><LegendRows y={20} /></>),
  legendItems: () => (<><Mini x={6} y={20} s={0.6} />{[0, 1, 2].map((i) => <rect key={i} x={74} y={16 + i * 12} width={36} height={10} fill="none" stroke={A} strokeDasharray="2 1.5" />)}<LegendRows y={17.5} /></>),
  swatches: () => (<><Mini x={6} y={20} s={0.6} /><LegendRows c={A} /></>),
  legendShapes: () => (<><Mini x={6} y={20} s={0.6} /><LegendRows c={A} swatch="circle" /></>),
  legendLines: () => (<><Mini x={6} y={20} s={0.6} /><LegendRows c={A} swatch="line" /></>),
  legendLabels: () => (<><Mini x={6} y={20} s={0.6} />{['North', 'South', 'West'].map((t, i) => <g key={t}><rect x={76} y={18 + i * 12} width={7} height={7} fill={G} /><Txt x={87} y={24 + i * 12} size={6.5} fill={A}>{t}</Txt></g>)}</>),
  legendSpacing: () => (<><Mini x={6} y={20} s={0.6} /><LegendRows /><rect x={76} y={25} width={36} height={5} fill={AF} /><rect x={76} y={37} width={36} height={5} fill={AF} /></>),
  legendToggle: () => (<><Mini x={6} y={20} s={0.6} />{['North', 'South', 'West'].map((t, i) => <g key={t} opacity={i === 1 ? 0.35 : 1}><rect x={76} y={18 + i * 12} width={7} height={7} fill={i === 1 ? 'none' : G} stroke={i === 1 ? A : 'none'} /><Txt x={87} y={24 + i * 12} size={6.5} fill={i === 1 ? A : K} >{t}</Txt></g>)}<line x1={86} y1={33} x2={106} y2={33} stroke={A} /></>),
  ramp: () => (<><defs><linearGradient id="vg-ramp" x1="0" x2="1"><stop offset="0" stopColor="#fde4d0" /><stop offset="1" stopColor={A} /></linearGradient></defs><rect x={16} y={28} width={88} height={10} fill="url(#vg-ramp)" /></>),
  rampTicks: () => (<><defs><linearGradient id="vg-ramp2" x1="0" x2="1"><stop offset="0" stopColor="#eef0f3" /><stop offset="1" stopColor={G} /></linearGradient></defs><rect x={16} y={28} width={88} height={10} fill="url(#vg-ramp2)" /><g stroke={A} strokeWidth={1.5}>{[16, 38, 60, 82, 104].map((x) => <line key={x} x1={x} y1={38} x2={x} y2={42} />)}</g></>),
  rampLabels: () => (<><defs><linearGradient id="vg-ramp3" x1="0" x2="1"><stop offset="0" stopColor="#eef0f3" /><stop offset="1" stopColor={G} /></linearGradient></defs><rect x={16} y={24} width={88} height={10} fill="url(#vg-ramp3)" />{['0', '25k', '50k', '75k', '100k'].map((v, i) => <Txt key={v} x={16 + i * 22} y={44} size={6} anchor="middle" fill={A}>{v}</Txt>)}</>),
  sizeKey: () => (<><g fill="none" stroke={A}>{[[24, 4], [48, 8], [80, 13]].map(([x, r]) => <circle key={x} cx={x} cy={46 - r} r={r} />)}</g>{['10', '50', '100'].map((v, i) => <Txt key={v} x={[24, 48, 80][i]} y={56} size={6} anchor="middle">{v}</Txt>)}</>),
  shapeKey: () => (<>{[0, 1, 2].map((i) => <g key={i}>{i === 0 && <circle cx={40} cy={22} r={3.5} fill={A} />}{i === 1 && <rect x={36.5} y={30.5} width={7} height={7} fill={A} />}{i === 2 && <path d="M40,42 l4,7 h-8 Z" fill={A} />}<TextBar x={50} y={20 + i * 12} w={28} /></g>)}</>),
  legendPages: () => (<><Mini x={6} y={20} s={0.6} /><LegendRows y={12} /><Txt x={92} y={58} size={6} anchor="middle" fill={A}>◀ 1/3 ▶</Txt></>),
  legendScroll: () => (<><Mini x={6} y={20} s={0.6} /><rect x={72} y={12} width={42} height={40} fill="none" stroke={GL} /><LegendRows y={16} /><rect x={110} y={14} width={3} height={36} rx={1.5} fill={GL} /><rect x={110} y={14} width={3} height={14} rx={1.5} fill={A} /></>),
  legendPosition: () => (<><Mini x={30} y={26} s={0.6} />{[[34, 8, 50, 8], [96, 26, 16, 24], [34, 60, 50, 6]].map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill="none" stroke={A} strokeDasharray="2 1.5" />)}<Txt x={60} y={14} size={5.5} anchor="middle" fill={A}>1st</Txt><Txt x={104} y={40} size={5.5} anchor="middle" fill={A}>2nd</Txt></>),
  legendOrient: () => (<><Mini x={30} y={30} s={0.6} />{[0, 1, 2].map((i) => <g key={i}><rect x={20 + i * 28} y={10} width={7} height={7} fill={G} /><TextBar x={30 + i * 28} y={12} w={14} /></g>)}<line x1={20} y1={22} x2={100} y2={22} stroke={A} strokeWidth={1.2} /><path d="M100,22 l-4,-3 v6 Z" fill={A} /></>),
  // Interactivity and UI
  tooltip: () => (<><Bars c={GL} /><Axes /><Tip /></>),
  tooltipTitle: () => (<><Bars c={GL} /><Axes /><Tip box={G} title={A} /></>),
  tooltipRows: () => (<><Bars c={GL} /><Axes /><Tip box={G} rows={A} /></>),
  tooltipSwatch: () => (<><Bars c={GL} /><Axes /><Tip box={G} swatch={A} /></>),
  tooltipCaret: () => (<><Bars c={GL} /><Axes /><Tip box={G} caret /></>),
  tooltipShadow: () => (<><Bars c={GL} /><Axes /><Tip box={G} shadow /></>),
  crossV: () => (<><LineChart /><line x1={64} y1={T} x2={64} y2={B} stroke={A} strokeWidth={1.2} /><circle cx={64} cy={38} r={2.5} fill={A} /></>),
  crossH: () => (<><Dots /><Axes /><line x1={L} y1={28} x2={R} y2={28} stroke={A} strokeWidth={1.2} /><circle cx={62} cy={28} r={2.5} fill={A} /></>),
  crossLabels: () => (<><LineChart /><line x1={64} y1={T} x2={64} y2={B} stroke={G} /><rect x={55} y={B + 1} width={18} height={9} rx={2} fill={A} /><Txt x={64} y={B + 7.5} size={5.5} anchor="middle" fill="#fff">Mar 3</Txt><rect x={2} y={33} width={20} height={9} rx={2} fill={A} /><Txt x={12} y={39.5} size={5.5} anchor="middle" fill="#fff">38.2</Txt></>),
  hoverRing: () => (<><LineChart /><circle cx={82} cy={22} r={2.5} fill={K} /><circle cx={82} cy={22} r={6} fill="none" stroke={A} strokeWidth={1.5} /></>),
  hitArea: () => (<><Dots /><Axes /><g fill={AF} stroke={A} strokeDasharray="1.5 1">{[[62, 28], [70, 32]].map(([x, y]) => <circle key={x} cx={x} cy={y} r={7} />)}</g></>),
  clickOutline: () => (<><Bars only={[0, 2, 3]} /><rect x={46} y={22} width={12} height={36} fill={G} /><rect x={44} y={20} width={16} height={40} fill="none" stroke={A} strokeWidth={1.5} /><Axes /></>),
  brush: () => (<><LineChart /><rect x={46} y={T} width={36} height={B - T} fill={AF} stroke={A} /></>),
  brushHandles: () => (<><LineChart /><rect x={46} y={T} width={36} height={B - T} fill="rgba(0,0,0,0.04)" stroke={G} />{[46, 82].map((x) => <rect key={x} x={x - 2.5} y={28} width={5} height={14} rx={1.5} fill={A} />)}</>),
  zoomButtons: () => (<><LineChart /><Button x={92} y={6} w={10} h={10}><Txt x={97} y={13.5} size={8} anchor="middle" fill={A}>+</Txt></Button><Button x={92} y={18} w={10} h={10}><Txt x={97} y={25.5} size={8} anchor="middle" fill={A}>−</Txt></Button></>),
  zoomReset: () => (<><LineChart /><Button x={84} y={4} w={26} h={10}><Txt x={97} y={11} size={5.5} anchor="middle" fill={A}>Reset</Txt></Button></>),
  pan: () => (<><LineChart /><g stroke={A} strokeWidth={1.5} fill="none"><path d="M64,26 v16 M56,34 h16" /><path d="M64,23 l-3,4 h6 Z M64,45 l-3,-4 h6 Z M53,34 l4,-3 v6 Z M75,34 l-4,-3 v6 Z" fill={A} /></g></>),
  rangeSlider: () => (<><polyline points="24,10 46,6 64,12 82,4 104,8" fill="none" stroke={G} transform="translate(0 6)" /><rect x={14} y={44} width={92} height={14} fill="#f4f5f7" stroke={GL} /><rect x={46} y={44} width={30} height={14} fill={AF} stroke={A} /></>),
  sliderHandles: () => (<><rect x={14} y={30} width={92} height={14} fill="#f4f5f7" stroke={GL} /><rect x={46} y={30} width={30} height={14} fill="rgba(0,0,0,0.04)" stroke={G} />{[46, 76].map((x) => <rect key={x} x={x - 2.5} y={31} width={5} height={12} rx={1.5} fill={A} />)}</>),
  sliderMini: () => (<><rect x={14} y={30} width={92} height={18} fill="#f4f5f7" stroke={GL} /><polyline points="16,44 30,38 44,42 58,34 72,36 86,32 104,38" fill="none" stroke={A} /><rect x={46} y={30} width={30} height={18} fill="none" stroke={G} /></>),
  play: () => (<><Mini x={30} y={4} s={0.5} /><circle cx={20} cy={54} r={7} fill={A} /><path d="M18,50.5 l6,3.5 l-6,3.5 Z" fill="#fff" /><line x1={32} y1={54} x2={108} y2={54} stroke={GL} strokeWidth={2} /><circle cx={60} cy={54} r={3} fill={A} /></>),
  transition: () => (<><Bars c={GL} /><g fill={A}><rect x={46} y={22} width={12} height={36} /></g><rect x={46} y={34} width={12} height={24} fill="none" stroke={A} strokeDasharray="2 1.5" /><path d="M64,34 v-10" stroke={A} /><path d="M64,22 l-3,4 h6 Z" fill={A} /><Axes /></>),
  dropdown: () => (<><Button x={12} y={8} w={48} h={12}><Txt x={16} y={16} size={6}>Region: All</Txt><path d="M52,12 l3,4 l3,-4 Z" fill={A} /></Button><Mini x={20} y={26} s={0.5} /></>),
  toggles: () => (<>{['Day', 'Week', 'Month'].map((t, i) => <g key={t}><rect x={12 + i * 26} y={8} width={26} height={11} fill={i === 1 ? A : '#fff'} stroke={A} /><Txt x={25 + i * 26} y={15.5} size={5.5} anchor="middle" fill={i === 1 ? '#fff' : A}>{t}</Txt></g>)}<Mini x={20} y={26} s={0.5} /></>),
  tabs: () => (<>{['Sales', 'Costs'].map((t, i) => <g key={t}><Txt x={22 + i * 32} y={14} size={6.5} anchor="middle" fill={i === 0 ? A : K}>{t}</Txt>{i === 0 && <line x1={10} y1={18} x2={34} y2={18} stroke={A} strokeWidth={2} />}</g>)}<line x1={6} y1={18} x2={114} y2={18} stroke={GL} /><Mini x={20} y={26} s={0.5} /></>),
  search: () => (<><Button x={12} y={7} w={56} h={12}><circle cx={18} cy={12.5} r={2.5} fill="none" stroke={A} /><line x1={20} y1={14.5} x2={22} y2={16.5} stroke={A} /><Txt x={25} y={15} size={5.5} fill={G}>Find a country</Txt></Button><Mini x={20} y={26} s={0.5} /></>),
  contextMenu: () => (<><Bars c={GL} /><Axes /><rect x={56} y={14} width={44} height={34} rx={2} fill="#fff" stroke={A} />{['Filter to', 'Exclude', 'Annotate'].map((t, i) => <Txt key={t} x={60} y={24 + i * 10} size={6} fill={i === 0 ? A : K}>{t}</Txt>)}</>),
  download: () => (<><Mini x={14} y={18} s={0.55} /><Button x={96} y={6} w={14} h={12}><path d="M103,9 v6 M100,12.5 l3,3 l3,-3" stroke={A} fill="none" /></Button></>),
  fullscreen: () => (<><Mini x={14} y={18} s={0.55} /><Button x={96} y={6} w={14} h={12}><path d="M99,11 v-2.5 h3 M107,11 v-2.5 h-3 M99,13 v2.5 h3 M107,13 v2.5 h-3" stroke={A} fill="none" /></Button></>),
  info: () => (<><Canvas /><Txt x={10} y={16} size={8} weight={700}>Sales doubled</Txt><circle cx={80} cy={13} r={4.5} fill="none" stroke={A} /><Txt x={80} y={15.5} size={6.5} anchor="middle" fill={A} weight={700}>i</Txt><Mini x={14} y={24} s={0.5} /></>),
  spinner: () => (<><Canvas /><circle cx={60} cy={36} r={10} fill="none" stroke={GL} strokeWidth={3} /><path d="M60,26 a10,10 0 0 1 10,10" fill="none" stroke={A} strokeWidth={3} strokeLinecap="round" /></>),
  empty: () => (<><Axes /><Txt x={68} y={38} size={7} anchor="middle" fill={A}>No data for 2026</Txt></>),
  error: () => (<><Canvas /><circle cx={60} cy={28} r={7} fill={A} /><Txt x={60} y={31} size={9} anchor="middle" fill="#fff" weight={700}>!</Txt><Txt x={60} y={48} size={6.5} anchor="middle" fill={A}>Couldn’t load data</Txt></>),
  scrollbars: () => (<><rect x={8} y={8} width={104} height={56} fill="none" stroke={GL} /><g fill={G}>{[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x={12} y={12 + i * 8} width={[80, 60, 70, 50, 40, 30][i]} height={5} />)}</g><rect x={107} y={10} width={3} height={52} rx={1.5} fill={GL} /><rect x={107} y={10} width={3} height={20} rx={1.5} fill={A} /></>),
  focusRing: () => (<><Bars only={[0, 2, 3]} /><rect x={46} y={22} width={12} height={36} fill={G} /><rect x={43} y={19} width={18} height={42} rx={2} fill="none" stroke={A} strokeWidth={2} strokeDasharray="0" /><Axes /></>),
  aria: () => (<><Bars c={GL} /><Axes /><rect x={30} y={8} width={82} height={14} rx={2} fill="#fff" stroke={A} strokeDasharray="3 2" /><Txt x={34} y={17} size={5.5} fill={A}>role="img" aria-label="…"</Txt></>),
  srTable: () => (<><Bars c={GL} /><Axes /><g opacity={0.95}><rect x={56} y={8} width={52} height={30} fill="#fff" stroke={A} strokeDasharray="3 2" />{[14, 22, 30].map((y) => <g key={y}><TextBar x={60} y={y} w={18} c={A} /><TextBar x={88} y={y} w={14} c={A} /></g>)}</g></>),
  // Data table companion
  table: () => (<><Table borders={A} /></>),
  tableHeader: () => <Table head={A} />,
  tableRows: () => <Table rows={A} />,
  tableCells: () => <Table cells={A} />,
  tableBorders: () => <Table borders={A} />,
  tableKeys: () => <Table keys={A} />,
  // Structural
  data: () => (<>{[0, 1, 2, 3].map((i) => <g key={i}><rect x={20} y={10 + i * 13} width={80} height={11} fill={i === 0 ? AF : '#fff'} stroke={A} /><Txt x={24} y={18 + i * 13} size={6} fill={i === 0 ? A : K}>{['month,sales', 'Jan,24', 'Feb,36', 'Mar,18'][i]}</Txt></g>)}</>),
  schema: () => (<>{[['month', 'YearMonth'], ['sales', 'Amount ($)'], ['region', 'Region']].map(([f, t], i) => <g key={f}><Txt x={16} y={22 + i * 15} size={7}>{f}</Txt><rect x={54} y={14 + i * 15} width={52} height={11} rx={5.5} fill={AF} stroke={A} /><Txt x={80} y={22 + i * 15} size={6} anchor="middle" fill={A}>{t}</Txt></g>)}</>),
  scales: () => (<><Txt x={14} y={24} size={7}>36</Txt><path d="M30,22 h30" stroke={A} strokeWidth={1.2} /><path d="M60,22 l-4,-3 v6 Z" fill={A} /><Txt x={66} y={24} size={7} fill={A}>142 px</Txt><Txt x={14} y={48} size={7}>“West”</Txt><path d="M38,46 h22" stroke={A} strokeWidth={1.2} /><path d="M60,46 l-4,-3 v6 Z" fill={A} /><rect x={66} y={40} width={10} height={10} fill={A} /></>),
  domain: () => (<><line x1={16} y1={36} x2={104} y2={36} stroke={G} strokeWidth={2} /><line x1={30} y1={36} x2={88} y2={36} stroke={A} strokeWidth={4} /><Txt x={30} y={30} size={6.5} anchor="middle" fill={A}>12</Txt><Txt x={88} y={30} size={6.5} anchor="middle" fill={A}>86</Txt><Txt x={60} y={50} size={6} anchor="middle">domain</Txt></>),
  range: () => (<>{['#fde4d0', '#f7b58a', '#f08546', A, '#a63e08'].map((c, i) => <rect key={c} x={16 + i * 18} y={24} width={16} height={16} fill={c} />)}<Txt x={60} y={52} size={6} anchor="middle">range</Txt></>),
  scalePad: () => (<><line x1={L} y1={B} x2={R} y2={B} stroke={G} />{BAR_X.map((x, i) => <g key={x}><rect x={x - 10} y={T} width={20} height={B - T} fill="none" stroke={GL} strokeDasharray="2 1.5" /><rect x={x - 6} y={BAR_TOP[i]} width={12} height={B - BAR_TOP[i]} fill={G} /><rect x={x + 6} y={BAR_TOP[i]} width={4} height={B - BAR_TOP[i]} fill={AF} /></g>)}</>),
  nice: () => (<><line x1={16} y1={36} x2={104} y2={36} stroke={G} />{[0, 25, 50, 75, 100].map((v, i) => <g key={v}><line x1={16 + i * 22} y1={36} x2={16 + i * 22} y2={40} stroke={A} /><Txt x={16 + i * 22} y={48} size={6} anchor="middle" fill={A}>{v}</Txt></g>)}<Txt x={16} y={24} size={6} fill={K}>data 3.2 – 96.8</Txt></>),
  tickGen: () => (<><line x1={16} y1={36} x2={104} y2={36} stroke={G} />{[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <line key={i} x1={16 + i * 11} y1={36} x2={16 + i * 11} y2={i % 2 ? 39 : 42} stroke={A} />)}<Txt x={60} y={26} size={6} anchor="middle">step 1-2-5</Txt></>),
  tickFormat: () => (<><Txt x={60} y={28} size={7} anchor="middle" fill={G}>1250000</Txt><path d="M60,32 v6" stroke={A} /><path d="M60,40 l-3,-4 h6 Z" fill={A} /><Txt x={60} y={52} size={9} anchor="middle" fill={A} weight={700}>$1.25M</Txt></>),
  locale: () => (<>{[['en', '1,234.5'], ['de', '1.234,5'], ['fr', '1 234,5']].map(([l, v], i) => <g key={l}><Txt x={30} y={22 + i * 14} size={6.5}>{l}</Txt><Txt x={50} y={22 + i * 14} size={8} fill={A}>{v}</Txt></g>)}</>),
  layoutEngine: () => (<><Canvas /><rect x={10} y={8} width={100} height={8} fill={AF} stroke={A} strokeDasharray="2 1" /><rect x={10} y={20} width={14} height={36} fill={AF} stroke={A} strokeDasharray="2 1" /><rect x={28} y={20} width={82} height={36} fill="none" stroke={A} /><rect x={28} y={58} width={82} height={6} fill={AF} stroke={A} strokeDasharray="2 1" /></>),
  coords: () => (<><Axes /><path d="M60,36 m-0,0" /><g transform="translate(0 0)"><circle cx={92} cy={30} r={14} fill="none" stroke={A} /><line x1={92} y1={30} x2={104} y2={22} stroke={A} /><path d="M100,30 a8,8 0 0 0 -2,-6" fill="none" stroke={A} /></g><Txt x={44} y={36} size={6} anchor="middle" fill={A}>(x, y)</Txt><Txt x={92} y={54} size={6} anchor="middle" fill={A}>(r, θ)</Txt></>),
  stack: () => (<>{BAR_X.map((x, i) => <g key={x}><rect x={x - 6} y={BAR_TOP[i]} width={12} height={(B - BAR_TOP[i]) * 0.4} fill={A} /><rect x={x - 6} y={BAR_TOP[i] + (B - BAR_TOP[i]) * 0.4} width={12} height={(B - BAR_TOP[i]) * 0.6} fill={G} /></g>)}<Axes /></>),
  sort: () => (<>{[44, 36, 28, 18, 10].map((w, i) => <rect key={i} x={L} y={12 + i * 9} width={w * 1.8} height={7} fill={i === 0 ? A : G} />)}<line x1={L} y1={T - 2} x2={L} y2={B} stroke={G} /><path d="M106,14 v34" stroke={A} /><path d="M106,50 l-3,-4 h6 Z" fill={A} /></>),
  aggregate: () => (<><g fill={G}>{[30, 34, 38, 50, 52, 56, 58, 76, 80].map((x, i) => <circle key={i} cx={x} cy={18 + (i % 3) * 4} r={1.8} />)}</g><path d="M60,30 v6" stroke={A} /><path d="M60,38 l-3,-4 h6 Z" fill={A} /><g fill={A}><rect x={28} y={46} width={12} height={12} /><rect x={48} y={42} width={12} height={16} /><rect x={74} y={50} width={12} height={8} /></g></>),
  themeSheet: () => (<><rect x={14} y={8} width={42} height={56} rx={2} fill="#fff" stroke={A} /><Txt x={18} y={18} size={5.5} fill={A}>{'{ ink,'}</Txt><Txt x={20} y={27} size={5.5} fill={A}>type,</Txt><Txt x={20} y={36} size={5.5} fill={A}>structure,</Txt><Txt x={20} y={45} size={5.5} fill={A}>marks… {'}'}</Txt><path d="M60,36 h8" stroke={A} /><path d="M70,36 l-4,-3 v6 Z" fill={A} /><Mini x={72} y={24} s={0.45} /></>),
  fonts: () => (<><Txt x={14} y={22} size={10} fill={A} weight={700}>Aa</Txt><Txt x={34} y={22} size={6.5}>Inter, Segoe UI,</Txt><Txt x={34} y={31} size={6.5}>Helvetica, Arial,</Txt><Txt x={34} y={40} size={6.5}>sans-serif</Txt></>),
  palette: () => (<>{['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b'].map((c, i) => <rect key={c} x={14 + i * 16} y={26} width={14} height={20} rx={2} fill={c} />)}<rect x={12} y={24} width={98} height={24} rx={3} fill="none" stroke={A} strokeDasharray="3 2" /></>),
  zorder: () => (<><GridH c={GL} /><g fill={G}><rect x={40} y={22} width={14} height={36} /></g><line x1={L} y1={32} x2={R} y2={32} stroke={A} strokeWidth={1.5} /><Txt x={60} y={30} size={6} fill={A}>grid over bars</Txt><Axes /></>),
  responsive: () => (<><rect x={6} y={10} width={64} height={46} fill="none" stroke={GL} /><Mini x={10} y={20} s={0.65} /><rect x={80} y={10} width={30} height={46} fill="none" stroke={A} /><Mini x={83} y={26} s={0.3} /><Txt x={95} y={64} size={5.5} anchor="middle" fill={A}>&lt; 320px</Txt></>),
  aspect: () => (<><rect x={14} y={14} width={50} height={40} fill="none" stroke={A} /><rect x={76} y={22} width={34} height={24} fill="none" stroke={A} strokeDasharray="3 2" /><Txt x={39} y={64} size={6} anchor="middle" fill={A}>5 : 4</Txt><Txt x={93} y={56} size={6} anchor="middle" fill={A}>1.4 : 1</Txt></>),
  dpi: () => (<><g fill={G}>{[0, 1, 2, 3].map((i) => <rect key={i} x={16 + i * 8} y={24} width={8} height={8} opacity={(i % 2) ? 1 : 0.5} />)}</g><Txt x={36} y={46} size={6} anchor="middle">1×</Txt><circle cx={86} cy={28} r={12} fill="none" stroke={A} strokeWidth={1.5} /><Txt x={86} y={46} size={6} anchor="middle" fill={A}>2× / 300 dpi</Txt></>),
  // Often forgotten
  bleed: () => (<><GridH /><Bars /><line x1={L - 6} y1={B} x2={R + 6} y2={B} stroke={A} strokeWidth={1.5} /></>),
  tickDir: () => (<><Bars /><Axes /><g stroke={A} strokeWidth={1.5}>{[20, 32, 44].map((y) => <line key={y} x1={L} y1={y} x2={L + 5} y2={y} />)}</g><g stroke={K}>{BAR_X.map((x) => <line key={x} x1={x} y1={B} x2={x} y2={B + 4} />)}</g></>),
  tickAlign: () => (<><GridH /><Bars /><Axes />{['30', '20', '10'].map((v, i) => <Txt key={v} x={L - 8} y={22 + i * 12} size={6} anchor="end" fill={K}>{v}</Txt>)}<rect x={L - 8} y={16} width={8} height={32} fill={AF} /></>),
  wrap: () => (<><Bars /><Axes />{[['North', 'America'], ['South', 'America'], ['East', 'Asia'], ['West', 'Europe']].map(([a, b], i) => <g key={a + b}><Txt x={BAR_X[i]} y={B + 7} size={5.5} anchor="middle" fill={A}>{a}</Txt><Txt x={BAR_X[i]} y={B + 13} size={5.5} anchor="middle" fill={A}>{b}</Txt></g>)}</>),
  separators: () => (<><Txt x={60} y={34} size={13} anchor="middle" fill={K}><tspan fill={A}>$</tspan>1<tspan fill={A}>,</tspan>250<tspan fill={A}>,</tspan>000</Txt><Txt x={60} y={54} size={13} anchor="middle" fill={K}>42<tspan fill={A}>%</tspan></Txt></>),
  zeros: () => (<><Txt x={30} y={30} size={9} fill={K}>0<tspan fill={A}>.</tspan>5</Txt><Txt x={30} y={46} size={9} fill={K}>2<tspan fill={A}>.0</tspan></Txt><Txt x={70} y={30} size={9} fill={A}>0.50</Txt><Txt x={70} y={46} size={9} fill={A}>2.00</Txt></>),
  hiddenZero: () => (<><Dots /><Axes /><Txt x={L - 3} y={B + 1} size={6} anchor="end" fill={A}>0</Txt><Txt x={L} y={B + 8} size={6} anchor="middle" fill={A}>0</Txt><circle cx={L - 3} cy={B + 2} r={7} fill="none" stroke={A} strokeDasharray="1.5 1" /></>),
  crossing: () => (<><Dots /><line x1={L - 6} y1={B} x2={R} y2={B} stroke={G} /><line x1={L} y1={T} x2={L} y2={B + 6} stroke={G} /><circle cx={L} cy={B} r={3} fill={A} /></>),
  plotVsChart: () => (<><rect x={4} y={4} width={112} height={64} fill="#f6efe9" /><rect x={L} y={T} width={R - L} height={B - T} fill="#fff" stroke={A} /><Bars /><Txt x={8} y={12} size={5.5} fill={A}>chart</Txt><Txt x={R - 2} y={T + 7} size={5.5} anchor="end" fill={A}>plot</Txt></>),
  dataInk: () => (<><GridH c="#f0f1f3" /><Bars c={A} /><line x1={L} y1={B} x2={R} y2={B} stroke={G} strokeWidth={0.5} /></>),
  halo: () => (<><Dots c={G} r={3} /><circle cx={62} cy={28} r={4} fill={A} stroke="#fff" strokeWidth={2} /><circle cx={66} cy={30} r={4} fill={A} stroke="#fff" strokeWidth={2} /><Axes /></>),
  collision: () => (<><polyline points="24,30 60,26 100,22" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="24,34 60,30 100,26" fill="none" stroke={K} strokeWidth={1.5} /><Txt x={102} y={20} size={6} fill={A}>A</Txt><Txt x={102} y={32} size={6} fill={A}>B</Txt><path d="M100,26 L101,30" stroke={A} strokeDasharray="1 1" /></>),
  highlightGray: () => (<><polyline points="24,44 46,40 64,42 86,36" fill="none" stroke={GL} strokeWidth={1.5} /><polyline points="24,50 46,46 64,48 86,44" fill="none" stroke={GL} strokeWidth={1.5} /><polyline points="24,40 46,30 64,32 86,18" fill="none" stroke={A} strokeWidth={2} /><Txt x={89} y={20} size={6} fill={A}>Japan</Txt></>),

  // Flint-only terms
  'f-presence': () => (<>{['omit', 'hairline', 'quiet', 'full', 'emph.'].map((t, i) => <g key={t}>{i > 0 && <line x1={14 + i * 21} y1={18} x2={14 + i * 21} y2={46} stroke={i === 4 ? A : K} strokeWidth={[0, 0.5, 1, 1.5, 2.5][i]} opacity={[0, 0.35, 0.55, 0.85, 1][i]} />}<Txt x={14 + i * 21} y={56} size={5} anchor="middle" fill={i === 4 ? A : K}>{t}</Txt></g>)}</>),
  'f-axisRole': () => (<><g fill={G}><rect x={14} y={14} width={8} height={36} /><rect x={26} y={26} width={8} height={24} /></g><line x1={10} y1={50} x2={42} y2={50} stroke={A} strokeWidth={1.5} /><Txt x={26} y={60} size={5} anchor="middle" fill={A}>category</Txt><g fill={G}><rect x={68} y={14} width={36} height={8} /><rect x={68} y={26} width={24} height={8} /></g><line x1={68} y1={10} x2={68} y2={40} stroke={A} strokeWidth={1.5} /><Txt x={68} y={50} size={5} anchor="middle" fill={A}>category</Txt></>),
  'f-gridRole': () => (<><g stroke={A}>{[18, 30, 42].map((y) => <line key={y} x1={8} y1={y} x2={48} y2={y} />)}</g><g fill={G}><rect x={14} y={22} width={8} height={28} /><rect x={30} y={30} width={8} height={20} /></g><g stroke={A}>{[78, 94, 110].map((x) => <line key={x} x1={x} y1={12} x2={x} y2={50} />)}</g><g fill={G}><rect x={64} y={18} width={40} height={8} /><rect x={64} y={32} width={28} height={8} /></g><Txt x={28} y={62} size={5} anchor="middle" fill={A}>measure grid</Txt><Txt x={88} y={62} size={5} anchor="middle" fill={A}>measure grid</Txt></>),
  'f-rangeFrame': () => (<><Dots /><line x1={34} y1={B + 2} x2={100} y2={B + 2} stroke={A} strokeWidth={1.5} /><line x1={L - 2} y1={18} x2={L - 2} y2={44} stroke={A} strokeWidth={1.5} /></>),
  'f-gridFront': () => (<><Bars c={A} /><g stroke="#fff" strokeWidth={1.2}>{[20, 32, 44].map((y) => <line key={y} x1={L} y1={y} x2={R} y2={y} />)}</g><Axes /></>),
  'f-suppressAxis': () => (<><Bars /><line x1={L} y1={B} x2={R} y2={B} stroke={G} /><line x1={L} y1={T} x2={L} y2={B} stroke={A} strokeDasharray="2 2" opacity={0.6} /><line x1={L - 6} y1={T} x2={L + 6} y2={B} stroke={A} strokeWidth={1.2} />{BAR_X.map((x, i) => <Txt key={x} x={x} y={BAR_TOP[i] - 2} size={6} anchor="middle" fill={K}>{[24, 36, 18, 30][i]}</Txt>)}</>),
  'f-suppressKey': () => (<><Bars c={G} /><Axes />{['N', 'S', 'E', 'W'].map((m, i) => <Txt key={m} x={BAR_X[i]} y={B + 8} size={6} anchor="middle">{m}</Txt>)}<rect x={86} y={4} width={28} height={18} fill="none" stroke={A} strokeDasharray="2 1.5" /><line x1={86} y1={4} x2={114} y2={22} stroke={A} /></>),
  'f-band': () => (<><line x1={L} y1={B} x2={R} y2={B} stroke={G} />{[[30, 36], [70, 76]].map(([a, b]) => <g key={a}><rect x={a - 5} y={24} width={10} height={34} fill={G} /><rect x={b - 1} y={30} width={10} height={28} fill={K} opacity={0.5} /></g>)}<rect x={35} y={20} width={0.1} height={1} /><path d="M35,62 h6" stroke={A} strokeWidth={2} /><path d="M54,62 h12" stroke={A} strokeWidth={2} /><Txt x={38} y={18} size={5} anchor="middle" fill={A}>gap</Txt><Txt x={60} y={18} size={5} anchor="middle" fill={A}>spacing</Txt></>),
  'f-corner': () => (<><g fill={A}>{BAR_X.map((x, i) => <path key={x} d={`M${x - 6},${B} V${BAR_TOP[i] + 4} q0,-4 4,-4 h4 q4,0 4,4 V${B} Z`} />)}</g><Axes /></>),
  'f-separator': () => (<>{BAR_X.map((x, i) => { const h = B - BAR_TOP[i]; return <g key={x}><rect x={x - 6} y={BAR_TOP[i]} width={12} height={h} fill={G} />{[0.35, 0.7].map((f) => <line key={f} x1={x - 6} y1={BAR_TOP[i] + h * f} x2={x + 6} y2={BAR_TOP[i] + h * f} stroke={A} strokeWidth={1.5} />)}</g>; })}<Axes /></>),
  'f-slice': () => (<><Pie cx={32} r={20} c={A} gap={3} /><Txt x={32} y={66} size={5.5} anchor="middle" fill={A}>rule</Txt><Pie cx={88} r={20} c={A} gap={0} explode={3} /><Txt x={88} y={66} size={5.5} anchor="middle" fill={A}>pad</Txt></>),
  'f-arc': () => (<><g transform="translate(-26 0)"><Pie r={20} /></g><g transform="translate(26 0)"><Pie r={20} hole={10} c={A} /></g><Txt x={86} y={39} size={6} anchor="middle" fill={A}>hole</Txt></>),
  'f-tile': () => (<>{[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => <rect key={`a${c}${r}`} x={8 + c * 11} y={14 + r * 11} width={11} height={11} fill={K} opacity={0.2 + ((c + r * 2) % 5) / 6} />))}{[0, 1, 2, 3].map((c) => [0, 1, 2].map((r) => <rect key={`b${c}${r}`} x={64 + c * 12} y={14 + r * 12} width={10} height={10} rx={1} fill={A} opacity={0.2 + ((c + r * 2) % 5) / 6} />))}<Txt x={30} y={58} size={5} anchor="middle">flush</Txt><Txt x={88} y={58} size={5} anchor="middle" fill={A}>gap</Txt></>),
  'f-connector': () => (<>{[[30, 26], [46, 18], [62, 34]].map(([x, y]) => <g key={x}><line x1={x} y1={B} x2={x} y2={y} stroke={A} strokeWidth={0.8} /><circle cx={x} cy={y} r={3} fill={G} /></g>)}{[[22, 40], [32, 52]].map(([y, w]) => <g key={y}><line x1={78} y1={y} x2={78 + w - 52 + 30} y2={y} stroke={A} strokeWidth={2.5} /><circle cx={78} cy={y} r={3} fill={G} /><circle cx={78 + w - 52 + 30} cy={y} r={3} fill={K} /></g>)}<line x1={L - 6} y1={B} x2={70} y2={B} stroke={G} /></>),
  'f-vertex': () => (<><LineChart />{LINE.map(([x, y]) => <circle key={x} cx={x} cy={y} r={2.5} fill="#fff" stroke={A} strokeWidth={1.5} />)}</>),
  'f-hollow': () => (<>{[['solid', A, A], ['hollow', '#fff', A], ['tint', AF, A]].map(([t, f, s], i) => <g key={t}><circle cx={28 + i * 32} cy={32} r={8} fill={f} stroke={s} strokeWidth={1.5} /><Txt x={28 + i * 32} y={54} size={6} anchor="middle" fill={A}>{t}</Txt></g>)}</>),
  'f-interp': () => (<><polyline points="16,46 34,26 52,40 70,20" fill="none" stroke={G} strokeWidth={1.5} /><path d="M16,46 C24,34 28,26 34,26 S46,40 52,40 S64,20 70,20" fill="none" stroke={A} strokeWidth={1.5} transform="translate(0 8)" /><polyline points="76,46 86,46 86,30 96,30 96,40 106,40 106,22 112,22" fill="none" stroke={A} strokeWidth={1.5} /></>),
  'f-areaEdge': () => (<><polygon points={`${pts(LINE)} 104,${B} 28,${B}`} fill={AF} /><polyline points={pts(LINE)} fill="none" stroke={A} strokeWidth={2} /><Axes /></>),
  'f-minLength': () => (<><g fill={G}><rect x={26} y={20} width={12} height={38} /><rect x={66} y={34} width={12} height={24} /></g><rect x={46} y={56} width={12} height={2} fill={A} /><rect x={86} y={56} width={12} height={2} fill={A} /><Txt x={52} y={52} size={5.5} anchor="middle" fill={A}>0.1</Txt><Axes /></>),
  'f-stackOrder': () => (<>{[0, 1].map((side) => <g key={side} transform={`translate(${side * 50} 0)`}>{['first', 'second', 'third'].map((t, i) => { const order = side === 0 ? i : 2 - i; return <rect key={t} x={20} y={B - 14 - order * 14} width={24} height={14} fill={i === 0 ? A : i === 1 ? G : GL} stroke="#fff" />; })}<Txt x={32} y={B + 8} size={5} anchor="middle" fill={A}>{side === 0 ? 'firstAtBase' : 'firstOnTop'}</Txt></g>)}</>),
  'f-redundant': () => (<><polyline points={pts(LINE)} fill="none" stroke={A} strokeWidth={1.5} /><polyline points="28,52 46,46 64,48 82,40 104,42" fill="none" stroke={A} strokeWidth={1.5} strokeDasharray="4 2" opacity={0.6} />{LINE.map(([x, y]) => <circle key={x} cx={x} cy={y} r={2.2} fill={A} />)}{[[28, 52], [46, 46], [64, 48], [82, 40], [104, 42]].map(([x, y]) => <rect key={x} x={x - 2} y={y - 2} width={4} height={4} fill={A} opacity={0.6} />)}<Axes /></>),
  'f-summary': () => (<>{[40, 80].map((x, i) => <g key={x}><line x1={x} y1={14} x2={x} y2={54} stroke={K} /><rect x={x - 9} y={22 + i * 4} width={18} height={22} fill={AF} stroke={A} /><line x1={x - 9} y1={34 + i * 3} x2={x + 9} y2={34 + i * 3} stroke={A} strokeWidth={2} />{[18, 26, 31, 38, 42, 50].map((y, j) => <circle key={y} cx={x + 14 + (j % 2) * 3} cy={y + i * 2} r={1.5} fill={G} />)}</g>)}</>),
  'f-textInk': () => (<>{[['primary', '#1f2328'], ['secondary', '#57606a'], ['muted', '#8c959f']].map(([t, c], i) => <Txt key={t} x={14} y={20 + i * 12} size={8} fill={c}>{t}</Txt>)}<rect x={70} y={34} width={42} height={14} fill={A} /><Txt x={91} y={44} size={7} anchor="middle" fill="#fff">inverse</Txt></>),
  'f-roles': () => (<>{['N', 'S', 'E', 'Other', 'Total'].map((t, i) => <g key={t}><rect x={14 + i * 20} y={B - [30, 24, 20, 12, 40][i]} width={14} height={[30, 24, 20, 12, 40][i]} fill={i < 3 ? ['#4c78a8', '#f58518', '#54a24b'][i] : i === 3 ? '#b8bec7' : '#3b4048'} stroke={i >= 3 ? A : 'none'} strokeWidth={1.5} /><Txt x={21 + i * 20} y={B + 8} size={5.5} anchor="middle" fill={i >= 3 ? A : K}>{t}</Txt></g>)}</>),
  'f-overflow': () => (<>{['#4c78a8', '#f58518', '#54a24b', '#e45756', '#b8bec7', '#b8bec7', '#b8bec7'].map((c, i) => <rect key={i} x={10 + i * 15} y={24} width={13} height={18} fill={c} stroke={i >= 4 ? A : 'none'} />)}<Txt x={85} y={54} size={6} anchor="middle" fill={A}>overflow ink</Txt></>),
  'f-byCount': () => (<>{[2, 3, 4].map((n, r) => <g key={n}><Txt x={12} y={20 + r * 15} size={6.5}>{n}</Txt>{[['#1d4e89', '#e8590c'], ['#1d4e89', '#7aa6d8', '#e8590c'], ['#1d4e89', '#4f86c6', '#9ec3ec', '#e8590c']][r].map((c, i) => <rect key={i} x={24 + i * 18} y={14 + r * 15} width={16} height={9} fill={c} />)}</g>)}</>),
  'f-status': () => (<>{[18, -10, 24, -16, 8].map((v, i) => <rect key={i} x={18 + i * 18} y={v > 0 ? 36 - v : 36} width={12} height={Math.abs(v)} fill={v > 0 ? '#2b8a3e' : '#c92a2a'} />)}<line x1={12} y1={36} x2={110} y2={36} stroke={A} /></>),
  'f-ordinal': () => (<>{['#fde4d0', '#f7b58a', '#f08546', A].map((c, i) => <rect key={c} x={12 + i * 12} y={24} width={11} height={18} fill={c} />)}<Txt x={36} y={54} size={5.5} anchor="middle">ordinal</Txt>{['#2f6fb0', '#9ec3ec', '#e9ecef', '#f7b58a', A].map((c, i) => <rect key={c} x={62 + i * 10} y={24} width={9} height={18} fill={c} stroke={i === 2 ? A : 'none'} />)}<Txt x={86} y={54} size={5.5} anchor="middle" fill={A}>neutral middle</Txt></>),
  'f-textVariant': () => (<><line x1={14} y1={30} x2={70} y2={22} stroke="#f7c948" strokeWidth={2.5} /><Txt x={74} y={24} size={8} fill="#f7c948">Gold</Txt><line x1={14} y1={52} x2={70} y2={44} stroke="#f7c948" strokeWidth={2.5} /><Txt x={74} y={46} size={8} fill="#a07800" weight={600}>Gold</Txt><circle cx={104} cy={43} r={6} fill="none" stroke={A} /></>),
  'f-host': () => (<><rect x={0} y={0} width={120} height={72} fill="#eef3fb" /><rect x={8} y={8} width={104} height={56} fill="none" stroke={A} strokeDasharray="3 2" /><Mini x={28} y={20} /><Txt x={12} y={16} size={5.5} fill={A}>page shows through</Txt></>),
  'f-minSize': () => (<>{[11, 9, 7, 7, 7].map((s, i) => <Txt key={i} x={14 + [0, 18, 34, 50, 66][i]} y={40} size={s} fill={i >= 2 ? A : K}>Aa</Txt>)}<line x1={44} y1={46} x2={100} y2={46} stroke={A} /><Txt x={72} y={56} size={5.5} anchor="middle" fill={A}>floor</Txt></>),
  'f-case': () => (<><Txt x={14} y={24} size={7}>Sales by region</Txt><Txt x={14} y={38} size={7} fill={A} weight={600}>SALES BY REGION</Txt><Txt x={14} y={52} size={7} fill={A}>Sales By Region</Txt></>),
  'f-display': () => (<><Canvas /><Txt x={14} y={18} size={6}>Revenue</Txt><Txt x={14} y={44} size={22} fill={A} weight={700}>$4.2M</Txt><Txt x={14} y={58} size={6} fill="#2b8a3e">▲ 12%</Txt></>),
  'f-overflowPath': () => (<>{['wrap', 'skip', '45°', '90°'].map((t, i) => <g key={t}><rect x={6 + i * 28} y={26} width={22} height={14} rx={7} fill={i === 0 ? A : '#fff'} stroke={A} /><Txt x={17 + i * 28} y={35.5} size={6} anchor="middle" fill={i === 0 ? '#fff' : A}>{t}</Txt>{i < 3 && <path d={`M${29 + i * 28},33 h4`} stroke={A} />}</g>)}</>),
  'f-rowNames': () => (<>{['Diseases of heart', 'Malignant neoplasms', 'Unintentional injuries'].map((t, i) => <g key={t}><Txt x={10} y={14 + i * 18} size={6} fill={A}>{t}</Txt><rect x={10} y={17 + i * 18} width={[96, 82, 36][i]} height={7} fill={G} /></g>)}</>),
  'f-labelColumn': () => (<>{[64, 48, 30].map((w, i) => <g key={w}><rect x={10} y={14 + i * 14} width={w} height={9} fill={G} /><Txt x={110} y={21 + i * 14} size={6.5} anchor="end" fill={A}>{['703', '608', '227'][i]}</Txt></g>)}<line x1={92} y1={10} x2={92} y2={56} stroke={A} strokeDasharray="2 1.5" /></>),
  'f-compact': () => (<>{[['1,250,000', '1.25M'], ['826,000,000', '826M'], ['3,100,000,000', '3.1bn']].map(([a, b], i) => <g key={a}><Txt x={14} y={22 + i * 14} size={7} fill={G}>{a}</Txt><Txt x={74} y={22 + i * 14} size={8} fill={A} weight={700}>{b}</Txt></g>)}</>),
  'f-ambiguous': () => (<><g fill={G}><rect x={10} y={20} width={8} height={24} /><rect x={22} y={28} width={8} height={16} /><rect x={34} y={24} width={8} height={20} /></g><line x1={6} y1={44} x2={46} y2={44} stroke={G} />{['Jan', 'Feb', 'Mar'].map((m, i) => <Txt key={m} x={14 + i * 12} y={51} size={5} anchor="middle">{m}</Txt>)}<Txt x={26} y={62} size={5} anchor="middle" fill={G}>(no title)</Txt><g fill={G}><rect x={70} y={20} width={8} height={24} /><rect x={82} y={28} width={8} height={16} /><rect x={94} y={24} width={8} height={20} /></g><line x1={66} y1={44} x2={106} y2={44} stroke={G} />{['26', '20', '14'].map((m, i) => <Txt key={m} x={74 + i * 12} y={51} size={5} anchor="middle">{m}</Txt>)}<Txt x={86} y={62} size={6} anchor="middle" fill={A} weight={600}>Age</Txt></>),
  'f-endValue': () => (<><polyline points="16,44 40,30 60,36 82,20" fill="none" stroke={G} strokeWidth={1.5} /><polyline points="16,52 40,46 60,48 82,42" fill="none" stroke={K} strokeWidth={1.5} /><Txt x={85} y={22} size={6}>Japan <tspan fill={A} fontWeight={700}>84.5</tspan></Txt><Txt x={85} y={44} size={6}>Italy <tspan fill={A}>71.2</tspan></Txt></>),
  'f-inlineKey': () => (<><Txt x={8} y={16} size={6} weight={700} fill={A}>Region</Txt>{['North', 'South', 'West'].map((t, i) => <g key={t}><rect x={36 + i * 28} y={11} width={6} height={6} fill={G} opacity={1 - i * 0.25} /><Txt x={45 + i * 28} y={16} size={6}>{t}</Txt></g>)}<Mini x={22} y={26} s={0.5} /></>),
  'f-tab': () => (<><Canvas /><rect x={4} y={4} width={112} height={2} fill={A} /><rect x={10} y={6} width={12} height={5} fill={A} /><Txt x={10} y={21} size={8} weight={700}>Sales doubled</Txt><line x1={10} y1={26} x2={110} y2={26} stroke={A} strokeWidth={0.8} /><Mini x={14} y={30} s={0.45} /></>),
  'f-sourceRule': () => (<><Canvas /><Mini x={14} y={8} s={0.5} /><line x1={10} y1={50} x2={110} y2={50} stroke={A} /><Txt x={10} y={59} size={5.5}><tspan fill={A} fontWeight={700}>SOURCE:</tspan> Census Bureau</Txt></>),
  'f-titleFrame': () => (<><Txt x={30} y={12} size={7} weight={700} fill={A}>Sales doubled</Txt><line x1={30} y1={4} x2={30} y2={B} stroke={A} strokeDasharray="2 1.5" />{['30', '20', '10'].map((v, i) => <Txt key={v} x={26} y={24 + i * 12} size={6} anchor="end">{v}</Txt>)}<g transform="translate(6 0)"><Bars /></g><line x1={30} y1={B} x2={R} y2={B} stroke={G} /></>),
  'f-facetAxes': () => (<>{[0, 1, 2].map((i) => <g key={i}><Panel x={24 + i * 32} y={14} w={26} h={40} /></g>)}<line x1={22} y1={14} x2={22} y2={54} stroke={A} strokeWidth={1.5} />{['30', '0'].map((v, i) => <Txt key={v} x={18} y={18 + i * 36} size={5.5} anchor="end" fill={A}>{v}</Txt>)}<Txt x={70} y={66} size={5.5} anchor="middle" fill={A}>one axis, one scale</Txt></>),
  'f-variants': () => (<><rect x={8} y={10} width={36} height={22} rx={2} fill="#fff" stroke={K} /><Txt x={26} y={23} size={6} anchor="middle">house</Txt><path d="M44,21 h10" stroke={A} /><rect x={56} y={8} width={58} height={26} rx={2} fill={AF} stroke={A} /><Txt x={60} y={18} size={5} fill={A}>when series &gt; 6</Txt><Txt x={60} y={28} size={5} fill={A}>then key: right</Txt><rect x={8} y={42} width={36} height={20} rx={2} fill="#fff" stroke={G} /><Txt x={26} y={54} size={5.5} anchor="middle" fill={G}>extends</Txt><path d="M26,42 v-10" stroke={G} /></>),
};

export function Glyph({ id, width = 144 }: { id: string; width?: number }) {
  const draw = GLYPHS[id];
  return (
    <svg viewBox="0 0 124 78" width={width} height={(width * 78) / 124} role="img" aria-label={id} style={{ display: 'block', background: '#fff', borderRadius: 4 }}>
      {draw ? draw() : <Txt x={60} y={38} anchor="middle" fill={A}>{id}?</Txt>}
    </svg>
  );
}

export const GLYPH_IDS = Object.keys(GLYPHS);
