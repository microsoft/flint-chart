import { useId } from 'react';
import './architecture-illustrations.css';

const WIDTH = 1943;
const HEIGHT = 770;
const ROWS = [220, 320, 420] as const;

const column = {
  input: { x: 20, width: 212 },
  read: { x: 260, width: 236 },
  pair: { x: 524, width: 230 },
  plan: { x: 782, width: 292 },
  motion: { x: 1102, width: 232 },
  drawer: { x: 1390, width: 292 },
  output: { x: 1738, width: 163 },
} as const;

const right = (key: keyof typeof column): number => column[key].x + column[key].width;
const centre = (key: keyof typeof column): number => column[key].x + column[key].width / 2;
const PLAN_BUS = 1362;
const OUTPUT_BUS = 1710;

export function Artifact({ x, y, width, height, title, lines = [], centred }: {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  lines?: readonly { text: string; key?: boolean }[];
  centred?: boolean;
}) {
  const anchor = centred ? 'middle' : 'start';
  const textX = centred ? x + width / 2 : x + 18;
  return (
    <g className="iai-item iai-item-expanded">
      <rect x={x} y={y} width={width} height={height} />
      <text x={textX} y={y + 30} textAnchor={anchor} className="iai-item-title">{title}</text>
      {lines.map((line, index) => (
        <text
          key={line.text}
          x={textX}
          y={y + 53 + index * 21}
          textAnchor={anchor}
          className={line.key ? 'iai-item-detail iai-item-detail-key' : 'iai-item-detail'}
        >
          {line.text}
        </text>
      ))}
    </g>
  );
}

export function Process({ x, y, width, height, title, qualifier, lines = [] }: {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  qualifier?: string;
  lines?: readonly string[];
}) {
  const middle = x + width / 2;
  return (
    <g className="iai-box">
      <rect x={x} y={y} width={width} height={height} />
      <text x={middle} y={lines.length > 0 ? y + 30 : y + height / 2 + 6} textAnchor="middle" className="iai-title">
        {title}{qualifier && <tspan className="iai-title-qualifier"> {qualifier}</tspan>}
      </text>
      {lines.map((line, index) => (
        <text key={line} x={middle} y={y + 54 + index * 20} textAnchor="middle" className="iai-detail">{line}</text>
      ))}
    </g>
  );
}

function Stages({ x, width, title, qualifier, stages, compiler }: {
  x: number;
  width: number;
  title: string;
  qualifier?: string;
  stages: readonly { title: string; detail: string }[];
  compiler?: boolean;
}) {
  const middle = x + width / 2;
  return (
    <g className="iai-acquisition">
      <rect x={x} y="132" width={width} height="344" />
      <text x={middle} y="164" textAnchor="middle" className="iai-title">
        {title}{qualifier && <tspan className="iai-title-qualifier"> {qualifier}</tspan>}
      </text>
      {stages.map((stage, index) => (
        <g key={stage.title} className={compiler ? 'iai-stage-box iai-compiler-pass' : 'iai-stage-box'}>
          <rect x={x + 14} y={ROWS[index]! - 32} width={width - 28} height="64" />
          <text x={middle} y={ROWS[index]! - 5} textAnchor="middle" className="iai-stage-title">{stage.title}</text>
          <text x={middle} y={ROWS[index]! + 17} textAnchor="middle" className="iai-flow-label">{stage.detail}</text>
        </g>
      ))}
    </g>
  );
}

/** The proposed animation architecture: three triggers, one scene pair, one plan, two drawers. */
export function AnimationArchitectureIllustration() {
  const id = useId().replace(/:/g, '');
  const arrow = `${id}-arrow`;
  const flow = (d: string, dashed = false) => (
    <path d={d} className={dashed ? 'iai-flow iai-flow-dashed' : 'iai-flow'} markerEnd={`url(#${arrow})`} />
  );
  const line = (d: string) => <path d={d} className="iai-flow" />;

  return (
    <div className="architecture-page">
      <figure className="iai-figure">
        <div className="iai-stage">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label="A first paint, a committed update and a new input each become a pair of scenes; one plan names their items and times each stage; two drawers pair the items and draw the frames"
          >
            <defs>
              <marker id={arrow} viewBox="0 0 8 10" refX="7" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
                <path d="M1 1L7 5L1 9" className="iai-arrow-head" />
              </marker>
            </defs>

            <g className="iai-boundary">
              <path d={`M${column.read.x - 18} 120H${right('drawer') + 18}V492H${column.read.x - 18}Z`} />
              <text x={column.read.x} y="110">flint-interactive</text>
            </g>

            <Artifact x={column.input.x} y={ROWS[0] - 36} width={column.input.width} height={72} title="First paint" lines={[{ text: 'mount with reveal' }]} />
            <Artifact x={column.input.x} y={ROWS[1] - 36} width={column.input.width} height={72} title="Committed update" lines={[{ text: 'gesture, timer, host call' }]} />
            <Artifact x={column.input.x} y={ROWS[2] - 36} width={column.input.width} height={72} title="New input" lines={[{ text: 'setInput: a new chart' }]} />
            {ROWS.map((y) => <g key={y}>{flow(`M${right('input')} ${y}H${column.read.x}`)}</g>)}

            <Stages
              x={column.read.x}
              width={column.read.width}
              title="Read two scenes"
              stages={[
                { title: '∅ → B', detail: 'empty, then the chart' },
                { title: 'A → A′', detail: 'capture, then apply' },
                { title: 'A → B', detail: 'mount the next beside' },
              ]}
            />
            {flow(`M${right('read')} 320H${column.pair.x}`)}

            <Artifact
              x={column.pair.x}
              y={256}
              width={column.pair.width}
              height={128}
              title="Scene pair"
              lines={[{ text: '- Before A, after B' }, { text: '- Items: identity, values' }, { text: '- Scales, frame at rest' }]}
            />
            {flow(`M${right('pair')} 320H${column.plan.x}`)}

            <Stages
              x={column.plan.x}
              width={column.plan.width}
              title="Plan the motion"
              qualifier="(stated once)"
              compiler
              stages={[
                { title: 'Name each item', detail: 'the identity both drawers pair by' },
                { title: 'What each item does', detail: 'move, fade, or build (first paint)' },
                { title: 'Timing per item', detail: "each item's stage, in data order" },
              ]}
            />
            {flow(`M${right('plan')} 320H${column.motion.x}`)}

            <Artifact
              x={column.motion.x}
              y={246}
              width={column.motion.width}
              height={148}
              title="Motion plan"
              lines={[
                { text: '- Value changed: move' },
                { text: '- Came or went: fade' },
                { text: '- First paint: build' },
                { text: "- Each item's stage at t", key: true },
              ]}
            />
            {line(`M${right('motion')} 320H${PLAN_BUS}`)}
            {line(`M${PLAN_BUS} ${ROWS[0]}V${ROWS[2]}`)}
            {flow(`M${PLAN_BUS} ${ROWS[0]}H${column.drawer.x}`)}
            {flow(`M${PLAN_BUS} ${ROWS[2]}H${column.drawer.x}`)}

            <Artifact x={centre('drawer') - 110} y={24} width={220} height={64} title="Planned frame" lines={[{ text: 'title, axes, room' }]} centred />
            {flow(`M${centre('drawer')} 88V172`)}
            <text x={centre('drawer') + 12} y="112" className="iai-flow-label">moves only between resting layouts</text>

            <Process
              x={column.drawer.x}
              y={172}
              width={column.drawer.width}
              height={96}
              title="In-place drawer"
              qualifier="(one chart)"
              lines={['First paint and updates:', 'marks mix through the scales']}
            />
            <Process x={centre('drawer') - 100} y={292} width={200} height={56} title="Clock" qualifier="(duration, easing)" />
            <Process
              x={column.drawer.x}
              y={372}
              width={column.drawer.width}
              height={96}
              title="Overlay drawer"
              qualifier="(two charts)"
              lines={['New input: a layer draws both,', 'outlines morph, parts move']}
            />
            {flow(`M${centre('drawer')} 292V268`)}
            {flow(`M${centre('drawer')} 348V372`)}

            {line(`M${right('drawer')} ${ROWS[0]}H${OUTPUT_BUS}`)}
            {line(`M${right('drawer')} ${ROWS[2]}H${OUTPUT_BUS}`)}
            {line(`M${OUTPUT_BUS} ${ROWS[0]}V${ROWS[2]}`)}
            {flow(`M${OUTPUT_BUS} 320H${column.output.x}`)}
            <Artifact x={column.output.x} y={272} width={column.output.width} height={96} title="Chart at rest" lines={[{ text: 'getState reports B' }]} centred />

            <Artifact
              x={centre('plan') - 130}
              y={568}
              width={260}
              height={178}
              title="Chart type declares"
              lines={[
                { text: '- Identity fields' },
                { text: '- Value channel, polar origin' },
                { text: 'Semantic types say', key: true },
                { text: '- Which fields name an element' },
                { text: '- Is there an order to follow' },
              ]}
            />
            {flow(`M${centre('plan')} 568V476`)}
            <text x={centre('plan') + 12} y="530" className="iai-extension-label">declare</text>

            <Artifact
              x={column.drawer.x}
              y={568}
              width={column.drawer.width}
              height={148}
              title="transition"
              lines={[
                { text: '- duration, easing: the clock' },
                { text: '- reveal: animate the first paint' },
                { text: '- reveal.by: a field to order by' },
                { text: '- false: no motion' },
              ]}
            />
            {flow(`M${centre('drawer')} 568V492`, true)}
            <text x={centre('drawer') + 12} y="536" className="iai-flow-label">set by the application</text>
          </svg>
        </div>
        <figcaption style={{ maxWidth: 960, margin: '14px auto 0', fontSize: 13, lineHeight: 1.6 }}>
          Every animation is a change from one drawn scene to another. The plan states what names an item, that a
          changed value moves and a thing that came or went fades, how a first paint builds each mark, and how long
          each stage takes. Both drawers read it, and each pairs the items it draws by that identity. Previews (a
          hover, a drag, a pan) skip all of this and draw at once.
        </figcaption>
      </figure>
    </div>
  );
}
