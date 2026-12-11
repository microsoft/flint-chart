import { useId } from 'react';

// How the plot's shape is decided (design-layout-plan §4.10, architecture §4), in the house style of the
// architecture diagrams: artifacts on warm grey, processes on white, the key pass in blue, ink flows.
// On the right, the case that showed the rule was missing: a scatter at base = canvas 400 × 300, a
// two-line headline and a key, laid out for its measured furniture without the hold and with it.

const ink = '#1f2328';
const muted = '#66707a';
const blue = '#2878a8';
const font = "'Helvetica Neue', Helvetica, 'Inter Variable', Inter, sans-serif";

function Lines({ x, y, lines, className, gap = 21 }: { x: number; y: number; lines: string[]; className: string; gap?: number }) {
  return (
    <text x={x} y={y} className={className}>
      {lines.map((line, index) => <tspan key={line} x={x} dy={index === 0 ? 0 : gap}>{line}</tspan>)}
    </text>
  );
}

function Box({ x, y, width, height, title, qualifier, detail, kind }: {
  x: number; y: number; width: number; height: number; title: string; qualifier?: string; detail: string[];
  kind: 'artifact' | 'process' | 'pass';
}) {
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} className={`psi-${kind}`} />
      <text x={x + 18} y={y + 31} className={kind === 'pass' ? 'psi-pass-title' : kind === 'process' ? 'psi-title psi-title-process' : 'psi-title'}>
        {title}{qualifier && <tspan className="psi-qualifier"> {qualifier}</tspan>}
      </text>
      <Lines x={x + 18} y={y + 58} lines={detail} className="psi-detail" />
    </g>
  );
}

/** Scatter dots in a plot, placed by fixed fractions so both sketches show the same data. */
const DOTS: Array<[number, number]> = [
  [0.06, 0.82], [0.1, 0.35], [0.16, 0.6], [0.22, 0.18], [0.27, 0.71], [0.33, 0.44], [0.39, 0.12], [0.44, 0.58],
  [0.5, 0.3], [0.55, 0.84], [0.61, 0.22], [0.66, 0.66], [0.72, 0.4], [0.78, 0.1], [0.83, 0.52], [0.89, 0.28], [0.94, 0.74],
];

/** One drawing in its 400 × 300 canvas, at `scale`: headline, key, the plot, and the room the hold leaves unused. */
function Sketch({ x, y, scale, plot, held, hatch, label, caption }: {
  x: number; y: number; scale: number; plot: { width: number; height: number }; held: boolean; hatch: string; label: string; caption: string[];
}) {
  const s = (v: number) => v * scale;
  const top = 96;
  const left = 40;
  return (
    <g>
      <rect x={x} y={y} width={s(400)} height={s(300)} className="psi-canvas" />
      <rect x={x + s(12)} y={y + s(12)} width={s(300)} height={s(15)} className="psi-ink-bar" />
      <rect x={x + s(12)} y={y + s(34)} width={s(190)} height={s(15)} className="psi-ink-bar" />
      {[0, 1, 2].map((k) => (
        <g key={k}>
          <circle cx={x + s(18 + k * 76)} cy={y + s(70)} r={s(5)} className="psi-swatch" />
          <rect x={x + s(28 + k * 76)} y={y + s(66)} width={s(44)} height={s(8)} className="psi-ink-bar" />
        </g>
      ))}
      <rect x={x + s(left)} y={y + s(top)} width={s(plot.width)} height={s(plot.height)} className={held ? 'psi-plot-held' : 'psi-plot'} />
      {DOTS.map(([fx, fy]) => <circle key={`${fx}-${fy}`} cx={x + s(left + 8 + fx * (plot.width - 16))} cy={y + s(top + 8 + fy * (plot.height - 16))} r={s(4.5)} className="psi-dot" />)}
      <rect x={x + s(8)} y={y + s(top)} width={s(22)} height={s(plot.height)} className="psi-ink-bar" opacity={0.55} />
      <rect x={x + s(left)} y={y + s(top + plot.height + 8)} width={s(plot.width)} height={s(10)} className="psi-ink-bar" opacity={0.55} />
      {held && (
        <g>
          <rect x={x + s(left + plot.width + 8)} y={y + s(top)} width={s(400 - left - plot.width - 14)} height={s(plot.height)} fill={`url(#${hatch})`} className="psi-unused" />
          <text x={x + s(left + plot.width + 8 + (400 - left - plot.width - 14) / 2)} y={y + s(top + plot.height / 2) + 5} textAnchor="middle" className="psi-note">unused</text>
        </g>
      )}
      <text x={x} y={y + s(300) + 26} className={held ? 'psi-note psi-note-blue' : 'psi-note psi-note-ink'}>{label}</text>
      <Lines x={x} y={y + s(300) + 48} lines={caption} className="psi-note" gap={19} />
    </g>
  );
}

export function PlotShapeIllustration({ caption = true }: { caption?: boolean } = {}) {
  const id = useId().replace(/:/g, '');
  const arrow = `${id}-arrow`;
  const hatch = `${id}-hatch`;

  return (
    <figure className="psi-figure" style={{ width: 'min(100%, 1400px)', margin: 0 }}>
      <div style={{ width: '100%', overflowX: 'auto', background: '#fff' }}>
        <svg viewBox="0 0 1720 600" role="img" data-plot-shape-illustration xmlns="http://www.w3.org/2000/svg"
          aria-label="The first layout sets the plot's shape; every layout planned after it is held near that shape, the base's or the banked one, by shrinking only, and the room freed is left unused; a stated plotAspect replaces the hold"
          style={{ display: 'block', width: '100%', minWidth: 980, height: 'auto' }}>
          <style>{styles}</style>
          <defs>
            <marker id={arrow} viewBox="0 0 8 10" refX="7" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
              <path d="M1 1L7 5L1 9" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="square" strokeLinejoin="miter" />
            </marker>
            <pattern id={hatch} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="rgba(31, 35, 40, 0.16)" strokeWidth="2" />
            </pattern>
          </defs>

          {/* Inputs */}
          <Box kind="artifact" x={40} y={110} width={230} height={104} title="Base size" detail={['the author’s room:', 'plot + furniture']} />
          <Box kind="artifact" x={40} y={248} width={230} height={104} title="Data" detail={['banking, equalAxes:', 'the ideal shape']} />
          <Box kind="artifact" x={40} y={418} width={230} height={104} title="plotAspect" qualifier="(optional)" detail={['author or theme:', 'a range of shapes']} />

          {/* The plot-shape pass */}
          <rect x={300} y={64} width={700} height={496} className="psi-boundary" />
          <text x={318} y={90} className="psi-kicker">plot shape</text>

          <Box kind="process" x={330} y={110} width={220} height={242} title="First layout" detail={['the plot’s shape r₀', 'from the base, banking', 'and the stretch cap;', 'furniture guessed,', 'not yet measured']} />
          <path d="M270 162H330" className="psi-flow" markerEnd={`url(#${arrow})`} />
          <path d="M270 300H330" className="psi-flow" markerEnd={`url(#${arrow})`} />

          <Box kind="pass" x={600} y={110} width={370} height={140} title="Hold [lo, hi]" detail={['the least of r₀, the base’s and', 'the banked shape ÷ 1.15, to', 'the greatest × 1.15']} />
          <path d="M550 180H600" className="psi-flow" markerEnd={`url(#${arrow})`} />

          <Box kind="process" x={600} y={310} width={370} height={182} title="Every layout planned"
            detail={['measured, fitted or rewrapped:', 'a continuous side past the hold', 'shrinks; bands the room widened', 'step back, never under r₀’s step;', 'nothing grows: the room freed is unused']} />
          <path d="M785 250V310" className="psi-flow" markerEnd={`url(#${arrow})`} />

          <path d="M270 470H576V222H600" className="psi-flow psi-flow-dashed" markerEnd={`url(#${arrow})`} />
          <text x={318} y={460} className="psi-flow-label">replaces the hold</text>

          {/* The case */}
          <text x={1040} y={112} className="psi-kicker">a scatter · base = canvas 400 × 300 · two-line headline, key on top</text>
          <Sketch x={1040} y={140} scale={0.75} plot={{ width: 346, height: 145 }} held={false} hatch={hatch}
            label="without the hold · 346 × 145 · 2.39" caption={['the plot takes what the', 'furniture leaves']} />
          <Sketch x={1380} y={140} scale={0.75} plot={{ width: 235, height: 153 }} held hatch={hatch}
            label="with the hold · 235 × 153 · 1.53" caption={['held at 4:3 × 1.15,', 'the rest left unused']} />
        </svg>
      </div>
      {caption && (
        <figcaption style={{ maxWidth: 1060, margin: '18px 0 0', color: '#4b525a', fontFamily: font, fontSize: 15, lineHeight: 1.55 }}>
          The plot&apos;s shape is the layout&apos;s first criterion, and Flint infers no range for it. The first layout gives the plot its
          shape, from the base, banking and the stretch cap. Every layout planned after it, for measured furniture, a fit or another wrap,
          is held near that shape, the base&apos;s or the banked one, within 1.15×, and only by shrinking: the room it frees is left unused,
          never filled by stretching the plot. An author or a theme may state a range instead (<code>plotAspect</code>).
        </figcaption>
      )}
    </figure>
  );
}

const styles = `
  text { font-family: ${font}; }
  .psi-kicker { fill: ${muted}; font-size: 13px; font-weight: 400; }
  .psi-boundary { fill: #f7f7f5; stroke: none; }
  .psi-artifact { fill: #f1f1ef; stroke: ${ink}; stroke-width: 1.5; }
  .psi-process { fill: #fff; stroke: ${ink}; stroke-width: 1.5; }
  .psi-pass { fill: #eaf4f8; stroke: ${blue}; stroke-width: 2.25; }
  .psi-title { fill: ${ink}; font-size: 19px; font-weight: 600; }
  .psi-title-process { font-weight: 500; }
  .psi-pass-title { fill: ${blue}; font-size: 19px; font-weight: 600; }
  .psi-qualifier { fill: ${muted}; font-size: 13px; font-weight: 400; }
  .psi-detail { fill: ${muted}; font-size: 15px; font-weight: 400; }
  .psi-note { fill: ${muted}; font-size: 14px; font-weight: 400; }
  .psi-note-ink { fill: ${ink}; }
  .psi-note-blue { fill: ${blue}; }
  .psi-flow { fill: none; stroke: ${ink}; stroke-width: 2; stroke-linecap: square; stroke-linejoin: miter; }
  .psi-flow-dashed { stroke-dasharray: 7 6; }
  .psi-flow-label { fill: ${muted}; font-size: 14px; }
  .psi-canvas { fill: #fff; stroke: ${muted}; stroke-width: 1.25; stroke-dasharray: 5 4; }
  .psi-ink-bar { fill: #c9ced4; }
  .psi-swatch { fill: #9aa3ad; }
  .psi-plot { fill: #fff; stroke: ${ink}; stroke-width: 1.5; }
  .psi-plot-held { fill: #eaf4f8; stroke: ${blue}; stroke-width: 2.25; }
  .psi-dot { fill: ${muted}; }
  .psi-unused { stroke: none; }
`;
