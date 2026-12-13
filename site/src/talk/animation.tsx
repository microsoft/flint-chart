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
  occasion: 'A walkthrough of the animation branch, on live charts',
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

export const ANIMATION_SLIDES: SlideDef[] = [
  {
    id: 'title', section: 'The idea', kind: 'title', render: () => (<>
      <h1>{ANIMATION.title}</h1>
      <p className="talk-lead">What moves, what fades, and how one chart becomes another.</p>
      <div className="talk-chips is-large" style={{ marginTop: 28 }}>
        <span className="meaning">Updates</span><span className="look">First paint</span><span className="behavior">Chart to chart</span>
      </div>
    </>),
  },
  {
    id: 'idea', render: () => (<>
      <h2 className="is-act">Every animation is one drawn scene becoming another</h2>
      <div className="talk-body">
        <Points>
          <p className="meaning"><strong>What stays, moves.</strong>Its value changed.</p>
          <p className="behavior"><strong>What has no counterpart, fades.</strong>Its presence changed.</p>
          <p className="look"><strong>A mark and its axis share one scale.</strong>A bar stays on its gridline mid-way.</p>
        </Points>
        <div className="talk-col wide"><Live show={['opening']} card={960} height={520}><OpeningTour {...SHARED} /></Live></div>
      </div>
    </>),
  },
  {
    id: 'why', render: () => (<>
      <h2>The same update, with and without motion</h2>
      <div className="talk-body column"><Live show={['compare']} card={960} height={470}><WithAndWithout {...SHARED} /></Live></div>
    </>),
  },

  {
    id: 'scale', section: 'Updates', render: () => (<>
      <h2 className="is-act">Rule 1: a mark and its axis move through one scale</h2>
      <div className="talk-body column"><Live show={['stack', 'size', 'zoom']} height={470}><AnimationLab view="principles" only={['stack', 'size', 'zoom']} duration={SHARED.duration} /></Live></div>
    </>),
  },
  {
    id: 'identity', render: () => (<>
      <h2>Rule 2: a move for a value, a fade for a thing</h2>
      <p className="talk-anim-sub">A mark is followed by what it is about (its identity), not by what it says.</p>
      <div className="talk-body column"><Live show={['type-identity-gantt', 'type-identity-radar', 'identity-absent', 'identity-shared']} height={480}><IdentityCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'stages', render: () => (<>
      <h2>Leave, then move, then arrive</h2>
      <div className="talk-anim-timing">
        <span>New values</span><Bar parts={[['move', 300]]} />
        <span>Rows dropped and added</span><Bar parts={[['out', 150], ['move', 300], ['in', 150]]} />
        <span>Nothing stays</span><Bar parts={[['out', 150], ['in', 150]]} />
      </div>
      <div className="talk-body column"><Live show={['drill', 'race', 'story']} height={450}>
        <BespokeCases only={['drill', 'race']} {...SHARED} />
        <AnimationLab view="principles" only={['story']} duration={SHARED.duration} />
      </Live></div>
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
      <h2>Linked charts move together; a feed never stops</h2>
      <div className="talk-body column"><Live show={['linked', 'feed']} card={[960, CARD]} height={470}>
        <LinkedPair {...SHARED} />
        <BespokeCases only={['feed']} {...SHARED} />
      </Live></div>
    </>),
  },

  {
    id: 'reveal', section: 'First paint', render: () => (<>
      <h2 className="is-act">Rule 3: a first paint builds each mark from its own zero</h2>
      <p className="talk-anim-sub"><code>{'transition: { reveal: true }'}</code> · read from what a mark draws, not from its chart type</p>
      <div className="talk-body column"><Live show={['reveal-bars', 'reveal-stack', 'reveal-line', 'reveal-pie']} height={460}><RevealCases {...SHARED} duration={1200} /></Live></div>
    </>),
  },
  {
    id: 'reveal-order', render: () => (<>
      <h2>Items arrive in the order the data has</h2>
      <p className="talk-anim-sub">A date, a rank or a bin gives an order. With none, they arrive together. <code>{'reveal: { by }'}</code> states the author’s.</p>
      <div className="talk-body column"><Live show={['reveal-dots-ordered', 'reveal-dots-together', 'reveal-by-region']} height={460}><RevealCases {...SHARED} duration={1200} /></Live></div>
    </>),
  },
  {
    id: 'playback', render: () => (<>
      <h2>Playback is a source of changes, not a kind of motion</h2>
      <p className="talk-anim-sub">A filter field that shows one value takes <code>play: true</code>.</p>
      <div className="talk-body column"><Live show={['playback']} card={960} height={460}><PlaybackCase {...SHARED} /></Live></div>
    </>),
  },

  {
    id: 'morph-intro', section: 'Chart to chart', kind: 'statement', render: () => (<>
      <h1>A new chart type is a new spec, not an update.</h1>
      <p className="talk-lead"><code>surface.setInput(input)</code> mounts the next chart beside the one on screen, and a layer draws both while they hand over.</p>
    </>),
  },
  {
    id: 'retype', render: () => (<>
      <h2 className="is-act">Marks that name the same element morph into each other</h2>
      <div className="talk-body column"><Live show={['retype-stack', 'retype-line', 'pie-bars']} height={450}>
        <AnimationLab view="chart-change" only={['retype-stack', 'retype-line']} duration={SHARED.duration} />
        <PieToBars {...SHARED} />
      </Live></div>
    </>),
  },
  {
    id: 'morph-polar', render: () => (<>
      <h2>Between cartesian and polar: gather, then curl</h2>
      <p className="talk-anim-sub">Edges pair by role: a bar’s length becomes a wedge’s sweep. Each stage takes the duration.</p>
      <div className="talk-body column"><Live show={['morph-ring', 'morph-across', 'morph-stack']} height={480}><MorphCases {...SHARED} /></Live></div>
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
    id: 'rebuilds', section: 'Rebuilds', render: () => (<>
      <h2 className="is-act">A chart built again keeps what its reader held</h2>
      <div className="talk-body column"><Live show={['gate', 'held', 'zoom']} card={471} height={720}><UpdateCases {...SHARED} /></Live></div>
    </>),
  },
  {
    id: 'rebuilds-2', render: () => (<>
      <h2>Filters, selections and a new spec carry across too</h2>
      <div className="talk-body column"><Live show={['filter', 'selection', 'retype']} card={471} height={690}><UpdateCases {...SHARED} /></Live></div>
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
    id: 'timeline', section: 'The branch', render: () => (<>
      <h2 className="is-act">How it was built, in five passes</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
        <Card when="29 Oct – 6 Nov" title="Updates move">Identity across data changes. Commit and preview phases. One <code>transition</code>. Scales in data units. The frame moves only between resting layouts.</Card>
        <Card tone="behavior" when="6 – 9 Nov" title="Charts morph"><code>setInput</code> swaps a chart in place. Marks pair by identity and morph by role. Map outlines, dissolve and gather.</Card>
        <Card tone="look" when="20 Nov" title="Time and first paint">Each stage gets its own time. <code>reveal</code> builds marks from zero, in data order. A filter field can play.</Card>
        <Card tone="plain" when="21 – 30 Nov" title="Rebuilds">Rows that change a chart’s structure rebuild it. Reader state survives. Filters narrow host rows.</Card>
        <Card when="11 – 12 Dec" title="Held state">Rows update in place. A held mark reports its value now and is listed once. A resize that rebuilds keeps the reader’s state.</Card>
      </div>
    </>),
  },
  {
    id: 'architecture', render: () => (<>
      <h2>One plan, two drawers</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <Card tone="plain" when="motion-plan.ts · transition.ts" title="The plan">What names an item, and how the stages are timed. Stated once.</Card>
        <Card when="scene-motion.ts · motion-transform.ts" title="Drawer 1: in place">A transform on each mark mixes from a frame captured before the render. No data transform re-runs; at rest it costs nothing.</Card>
        <Card tone="behavior" when="morph.ts" title="Drawer 2: handover">Two charts are mounted and neither draws. A layer draws both, pairing outlines by role.</Card>
      </div>
      <p className="talk-note">Motion is interaction state, not style: <code>theme_spec</code> does not carry it, and a static render has none.</p>
    </>),
  },
  {
    id: 'leftovers', render: () => (<>
      <h2>What is left</h2>
      <div className="talk-anim-cards" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <Card tone="behavior" title="Next">Named effects a change can choose: drop, dissolve, a curved move, a count-up. Which kinds of change Flint names.</Card>
        <Card tone="look" title="Known gaps">A chart that scrolls its categories remounts on a resize and drops the reader’s state. Radar spokes run opposite to bar order.</Card>
        <Card title="Not animated yet">A faceted chart’s own scales. Updates past 2,000 items jump. Morphs past 1,000 items cross-fade. A theme change only cross-fades.</Card>
        <Card tone="plain" title="Undecided">Whether <code>setInput</code> becomes <code>setSpec</code>.</Card>
      </div>
    </>),
  },
];
