import { useId, type ReactNode } from 'react';
import { AnimationLab } from '../playground/AnimationLab';
import { BespokeCases, ChartTypeGallery, IdentityCases } from '../playground/animation-gallery';
import { MorphCases } from '../playground/animation-morph';
import { PlaybackCase, RevealCases } from '../playground/animation-reveal';
import { InterruptAndRepeat, LinkedPair, OpeningTour, PieToBars, WithAndWithout } from '../playground/animation-showcase';
import { UpdateCases } from '../playground/animation-updates';
import { SenateMorphLab } from '../playground/SenateMorphLab';
import '../playground/animation-lab.css';
import { Stable } from './parts';
import type { SlideDef } from './slides';
import './animation-deck.css';

export const ANIMATION = {
  title: 'How Flint charts move',
  occasion: 'Motion that follows what a chart means, on live charts',
};

/** Slower than the 300 ms default, so each stage can be followed from the back of a room. */
const SHARED = { duration: 600, renderer: 'svg' as const };
const CARD = 420;
const GAP = 20;

/**
 * Live lab cases on a slide. `show` names the cases to keep, in order; the rest of what the children
 * render stays hidden. The row is laid out at the lab's own card width and scaled to the slide.
 */
function Live({ show, height, card = CARD, columns, children }: { show: readonly string[]; height: number; card?: number | readonly number[]; columns?: number; children: ReactNode }) {
  const scope = `anim${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const widths = typeof card === 'number' ? show.map(() => card) : card;
  const perRow = columns ?? show.length;
  const width = widths.slice(0, perRow).reduce((sum, w) => sum + w, 0) + GAP * (perRow - 1);
  const css = show.map((id, at) => `.${scope} [data-case="${id}"] { display: block; order: ${at}; }`).join('\n');
  return (
    <Stable width={width} height={height}>
      <style>{css}</style>
      <div className={`talk-anim talk-anim-row ${scope}`} style={{ gridTemplateColumns: widths.slice(0, perRow).map((w) => `${w}px`).join(' ') }}>
        {children}
      </div>
    </Stable>
  );
}

const Points = ({ children }: { children: ReactNode }) => <div className="talk-col narrow talk-anim-points">{children}</div>;

const Bar = ({ parts }: { parts: readonly (readonly ['out' | 'move' | 'in', number])[] }) => (
  <div className="talk-anim-bar">
    {parts.map(([kind, ms], at) => <span key={at} className={kind} style={{ width: ms * 0.9 }}>{kind === 'move' ? `move ${ms}` : kind}</span>)}
  </div>
);

const Card = ({ tone, when, title, children }: { tone?: 'look' | 'behavior' | 'plain'; when?: string; title: string; children: ReactNode }) => (
  <div className={`talk-anim-card${tone ? ` ${tone}` : ''}`}>
    {when && <p className="when">{when}</p>}
    <h3>{title}</h3>
    <p>{children}</p>
  </div>
);

/** A step of the pipeline: a name, what it does, and its tone. */
const Step = ({ tone, name, children }: { tone?: 'look' | 'behavior' | 'plain'; name: string; children: ReactNode }) => (
  <div className={`talk-anim-step${tone ? ` ${tone}` : ''}`}>
    <h3>{name}</h3>
    <p>{children}</p>
  </div>
);

export const ANIMATION_SLIDES: SlideDef[] = [
  {
    id: 'title', section: 'The idea', kind: 'title', render: () => (<>
      <h1>{ANIMATION.title}</h1>
      <p className="talk-lead">Motion that follows what a chart means: what moves, what fades, and how one chart becomes another.</p>
      <div className="talk-chips is-large" style={{ marginTop: 28 }}>
        <span className="meaning">Updates</span><span className="look">First paint</span><span className="behavior">Chart to chart</span>
      </div>
    </>),
  },
  {
    id: 'why', render: () => (<>
      <h2 className="is-act">Motion lets a reader follow what changed</h2>
      <div className="talk-body column"><Live show={['compare']} card={960} height={470}><WithAndWithout {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'why-flint', render: () => (<>
      <h2>Flint already knows what each mark is about</h2>
      <div className="talk-body">
        <Points>
          <p className="meaning"><strong>What a mark is.</strong>Its identity, from the data’s meaning: a country, a month.</p>
          <p className="look"><strong>What it says.</strong>Which channel carries its value, through which scale.</p>
          <p className="behavior"><strong>Where it rests.</strong>Both ends are planned layouts.</p>
        </Points>
        <div className="talk-col wide"><Live show={['race']} height={470}><BespokeCases only={['race']} {...SHARED} /></Live></div>
      </div>
      <p className="talk-note">A chart library tweens what it drew. Flint derives the motion from meaning: an author sets a duration, not keyframes.</p>
    </>),
  },
  {
    id: 'pipeline', render: () => (<>
      <h2>From a change to motion</h2>
      <div className="talk-anim-flow">
        <Step tone="plain" name="A change">New rows, a click, a host’s update, a new chart type.</Step>
        <span className="talk-arrow">→</span>
        <Step name="Pair">Items on both sides are matched by identity.</Step>
        <span className="talk-arrow">→</span>
        <Step tone="look" name="Classify">Each item arrived, left, changed a value or changed a word.</Step>
        <span className="talk-arrow">→</span>
        <Step tone="behavior" name="Plan">Stages and their time; the resting layout at each end.</Step>
        <span className="talk-arrow">→</span>
        <Step tone="plain" name="Draw">In place, or by handing one chart over to the next.</Step>
      </div>
      <p className="talk-note">Pairing, classifying and planning hold the rules and are the same for every chart. Drawing uses Vega’s renderer today.</p>
    </>),
  },

  {
    id: 'idea', section: 'The rules', render: () => (<>
      <h2 className="is-act">Every animation is one drawn scene becoming another</h2>
      <div className="talk-body">
        <Points>
          <p className="meaning"><strong>1. A mark is followed by what it is about.</strong>Not by its place in a list.</p>
          <p className="behavior"><strong>2. A move for a value, a fade for a thing.</strong>What has no counterpart fades.</p>
          <p className="look"><strong>3. A mark and its axis share one scale.</strong>A bar stays on its gridline mid-way.</p>
          <p><strong>4. A first paint builds from zero.</strong>It has nothing earlier to contradict.</p>
        </Points>
        <div className="talk-col wide"><Live show={['opening']} card={960} height={520}><OpeningTour {...SHARED} /></Live></div>
      </div>
    </>),
  },
  {
    id: 'identity', render: () => (<>
      <h2>Rule 1: a mark is followed by what it is about</h2>
      <p className="talk-anim-sub">Its identity, not its position or its value. With no identity, a mark fades rather than pretend.</p>
      <div className="talk-body column"><Live show={['type-identity-gantt', 'type-identity-radar', 'identity-absent', 'identity-shared']} height={480}><IdentityCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'stages', render: () => (<>
      <h2>Rule 2: a move for a value, a fade for a thing</h2>
      <div className="talk-anim-timing">
        <span>New values</span><Bar parts={[['move', 300]]} />
        <span>Rows dropped and added</span><Bar parts={[['out', 150], ['move', 300], ['in', 150]]} />
        <span>Nothing stays</span><Bar parts={[['out', 150], ['in', 150]]} />
      </div>
      <div className="talk-body column"><Live show={['drill', 'story']} height={450}>
        <BespokeCases only={['drill']} {...SHARED} />
        <AnimationLab view="principles" only={['story']} duration={SHARED.duration} />
      </Live></div>
    </>),
  },
  {
    id: 'scale', render: () => (<>
      <h2>Rule 3: a mark and its axis move through one scale</h2>
      <p className="talk-anim-sub">What is animated is the mapping, so every frame is a true chart. The frame moves only between planned layouts.</p>
      <div className="talk-body column"><Live show={['stack', 'size', 'zoom']} height={450}><AnimationLab view="principles" only={['stack', 'size', 'zoom']} duration={SHARED.duration} /></Live></div>
    </>),
  },
  {
    id: 'reveal', render: () => (<>
      <h2>Rule 4: a first paint builds each mark from its own zero</h2>
      <p className="talk-anim-sub">It has nothing earlier to contradict. Items arrive in the order the data has; <code>{'reveal: { by }'}</code> states the author’s.</p>
      <div className="talk-body column"><Live show={['reveal-bars', 'reveal-line', 'reveal-pie', 'reveal-by-region']} height={460}><RevealCases {...SHARED} duration={1200} /></Live></div>
    </>),
  },
  {
    id: 'phase', render: () => (<>
      <h2>Commits ease; previews follow the hand</h2>
      <div className="talk-body">
        <Points>
          <p className="meaning"><strong>Commit</strong>A click, a legend toggle, a brush release, a host’s <code>applyUpdate</code>.</p>
          <p className="look"><strong>Preview</strong>A hover, a pan, a scrub, a brush in progress.</p>
          <p><strong>One option</strong><code>transition</code>: the call’s, the interaction’s, the chart’s, else 300 ms.</p>
        </Points>
        <div className="talk-col wide"><Live show={['scatter', 'interrupt']} height={470}>
          <AnimationLab view="principles" only={['scatter']} duration={SHARED.duration} />
          <InterruptAndRepeat {...SHARED} />
        </Live></div>
      </div>
    </>),
  },
  {
    id: 'linked', render: () => (<>
      <h2>Every source of change follows the same rules</h2>
      <p className="talk-anim-sub">Linked charts move together; a feed never stops.</p>
      <div className="talk-body column"><Live show={['linked', 'feed']} card={[960, CARD]} height={450}>
        <LinkedPair {...SHARED} />
        <BespokeCases only={['feed']} {...SHARED} />
      </Live></div>
    </>),
  },
  {
    id: 'playback', render: () => (<>
      <h2>Playback is one more source of changes</h2>
      <p className="talk-anim-sub">A <code>playback</code> entry names the field whose values it steps.</p>
      <div className="talk-body column"><Live show={['playback']} card={960} height={460}><PlaybackCase {...SHARED} /></Live></div>
    </>),
  },

  {
    id: 'morph-intro', section: 'Chart to chart', kind: 'statement', render: () => (<>
      <h1>A new chart type is a new spec, not an update.</h1>
      <p className="talk-lead"><code>surface.setInput(input)</code> mounts the next chart beside the one on screen. A layer draws both while one hands over to the other.</p>
    </>),
  },
  {
    id: 'retype', render: () => (<>
      <h2 className="is-act">Marks that name the same thing morph into each other</h2>
      <p className="talk-anim-sub">Shared parts are matched by meaning too: a gridline by its value, a label by its text.</p>
      <div className="talk-body column"><Live show={['retype-stack', 'retype-line', 'pie-bars']} height={450}>
        <AnimationLab view="chart-change" only={['retype-stack', 'retype-line']} duration={SHARED.duration} />
        <PieToBars {...SHARED} />
      </Live></div>
    </>),
  },
  {
    id: 'morph-polar', render: () => (<>
      <h2>Between cartesian and polar: gather, then curl</h2>
      <p className="talk-anim-sub">The pie is unrolled into a strip where the bars stand. The bars gather into it, and it curls into the ring. A bar’s length becomes a wedge’s sweep.</p>
      <div className="talk-body column"><Live show={['morph-ring', 'morph-across', 'morph-stack']} height={460}><MorphCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'morph-merge', render: () => (<>
      <h2>Segments merge into totals; totals split into parts</h2>
      <div className="talk-body column"><Live show={['morph-merge', 'morph-cities', 'morph-panels']} height={450}><MorphCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'morph-more', render: () => (<>
      <h2>The same rules cover lines, areas, radars and scatters</h2>
      <div className="talk-body column"><Live show={['morph-radar', 'morph-countries', 'morph-months']} height={470}><MorphCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'senate', render: () => (<>
      <h2>States dissolve into votes; votes regroup into bars</h2>
      <div className="talk-body column"><Stable width={1000} height={590}><div className="talk-anim"><SenateMorphLab embedded /></div></Stable></div>
    </>),
  },

  {
    id: 'architecture', section: 'How it works', render: () => (<>
      <h2 className="is-act">One plan, two drawers</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <Card tone="plain" title="The plan">What names an item, what kind of change it went through, and how the stages are timed. Stated once, for every chart.</Card>
        <Card title="Drawing in place">The chart renders its new state once. A transform on each mark mixes from a frame captured before the render, so no data transform re-runs and a chart at rest costs nothing.</Card>
        <Card tone="behavior" title="Handing over">Both charts are mounted and neither draws. A layer draws both with Vega’s own renderer, pairing outlines by role.</Card>
      </div>
      <p className="talk-note">Motion is interaction state, not style: a theme does not carry it, and a static render has none.</p>
    </>),
  },
  {
    id: 'rebuilds', render: () => (<>
      <h2>A chart built again keeps what its reader held</h2>
      <p className="talk-anim-sub">Some changes need a new chart: more categories, a resize. The reader’s selection, filter and zoom are handed to it.</p>
      <div className="talk-body column"><Live show={['gate', 'held', 'zoom']} card={471} height={690}><UpdateCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'wall', render: () => (<>
      <h2>One rule set, every chart type</h2>
      <div className="talk-body column"><Live card={357} columns={6} height={800}
        show={['type-bar', 'type-stacked', 'type-slope', 'type-bump', 'type-line', 'type-stream', 'type-pie', 'type-rose', 'type-heatmap', 'type-scatter', 'type-boxplot', 'type-ridgeline']}>
        <ChartTypeGallery {...SHARED} />
      </Live></div>
    </>),
  },

  {
    id: 'direction', section: 'Next', render: () => (<>
      <h2 className="is-act">Where it goes: one cause at a time, effects by kind</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <Card title="One cause per stage">When the data changes and the axis rescales together, the axis moves first with each mark keeping its value, then the values change. A mark never leaves its axis.</Card>
        <Card tone="behavior" title="When, how, between types">Stages and their order; the effect and easing for each kind of change; named effects for a change of coordinates, aggregation or orientation.</Card>
        <Card tone="look" title="Presets">A preset names a set of these choices, as an interaction preset does. Flint’s defaults never show a value the data does not hold.</Card>
        <Card tone="plain" title="States in between">Bars that stack before they merge are a chart of their own. A sequence of states is several changes in a row, each planned like any chart.</Card>
      </div>
    </>),
  },
  {
    id: 'close', kind: 'statement', render: () => (<>
      <h1>Flint moves what a chart means, not what it drew.</h1>
    </>),
  },

  {
    id: 'backup', kind: 'section', section: 'Backup', restartCount: true, render: () => (<>
      <h1 className="talk-backup-title">Backup: open questions</h1>
      <p className="talk-lead">For the team. Cases that are rough, and decisions still open.</p>
    </>),
  },
  {
    id: 'backup-causes', render: () => (<>
      <h2>Two causes still move at once</h2>
      <p className="talk-anim-sub">Change the year: segments change value while the y axis rescales, so a reader cannot tell how much of a change is data and how much is scale. Stage them by default, or only when asked?</p>
      <div className="talk-body column"><Live show={['stack']} height={460}><AnimationLab view="principles" only={['stack']} duration={SHARED.duration} /></Live></div>
    </>),
  },
  {
    id: 'backup-across', render: () => (<>
      <h2>Rough: bars across bulge sideways as they curl</h2>
      <p className="talk-anim-sub">Along the strip the curl stays within both charts. Across it, horizontal bars swing well past both on their way to a pie.</p>
      <div className="talk-body column"><Live show={['morph-across']} height={460}><MorphCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'backup-radar', render: () => (<>
      <h2>Rough: radar spokes run opposite to bar order</h2>
      <p className="talk-anim-sub">The bars cross each other while they gather. Mirroring the radar would fix the order but turn the outlines inside out.</p>
      <div className="talk-body column"><Live show={['morph-radar']} height={460}><MorphCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'backup-limits', render: () => (<>
      <h2>Where motion stops today</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <Card title="Size">Updates past 2,000 items jump. Morphs past 1,000 items cross-fade.</Card>
        <Card tone="look" title="Not animated">A faceted chart’s own scales. A theme change only cross-fades.</Card>
        <Card tone="behavior" title="Reader state">A chart that scrolls its categories remounts on a resize and drops what the reader held.</Card>
        <Card tone="plain" title="Merges">A bar drawn over raw rows has a segment per row, so it cannot merge into a total: totals need pre-summed rows.</Card>
      </div>
    </>),
  },
  {
    id: 'backup-decisions', render: () => (<>
      <h2>Decisions still open</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <Card title="Who comes first">Agents need good defaults; stories need schedules and states. Which to build first?</Card>
        <Card tone="look" title="Effects that mislead">May an author pick an effect that reads as another kind: a bounce on a value, a bar that grows in as it arrives?</Card>
        <Card tone="behavior" title="Presets by kind">Chart-to-chart effects named per kind of structural change, not per pair of chart types. Which kinds?</Card>
        <Card tone="plain" title="API">Whether <code>setInput</code> becomes <code>setSpec</code>. Whether <code>transition</code> names effects by kind: <code>{"{ arrive: 'drop' }"}</code>.</Card>
      </div>
    </>),
  },
  {
    id: 'backup-timeline', render: () => (<>
      <h2>How it was built, in five passes</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
        <Card when="29 Oct – 6 Nov" title="Updates move">Identity across data changes. Commit and preview phases. One <code>transition</code>. Scales in data units. The frame moves only between resting layouts.</Card>
        <Card tone="behavior" when="6 – 9 Nov" title="Charts morph"><code>setInput</code> swaps a chart in place. Marks pair by identity and morph by role. Map outlines, dissolve and gather.</Card>
        <Card tone="look" when="20 Nov" title="Time and first paint">Each stage gets its own time. <code>reveal</code> builds marks from zero, in data order. A filter field can play.</Card>
        <Card tone="plain" when="21 – 30 Nov" title="Rebuilds">Rows that change a chart’s structure rebuild it. Reader state survives. Filters narrow host rows.</Card>
        <Card when="11 – 13 Dec" title="Held state and morph fixes">Rows update in place. A held mark reports its value now. A resize that rebuilds keeps the reader’s state. A curl stays within both charts.</Card>
      </div>
    </>),
  },
];
