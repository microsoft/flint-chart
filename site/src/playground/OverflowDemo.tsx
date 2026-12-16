import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { assembleVegaLite, injectCanvasFurnitureSVG, readCanvasFurniture, readCanvasPatterns, type ChartAssemblyInput, type ChartWarning } from 'flint-chart';
import { fitScale } from 'flint-chart/react';
import { renderSvg } from 'flint-chart/render';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { FlintView } from '../components/FlintView';
import { siteTheme } from '../shared/theme';
import cases from '../data/overflow-demo/inputs.json';

/**
 * Overflow, before (Flint 1.2.1) and after: the same inputs in datawrapper, base 400 × 300 in a
 * 600 × 450 canvas. Dynamic draws the chart as a host mounts it (`FlintChart`): a cut axis scrolls
 * through all its values. Static is one picture (an export, an image): what is cut is left out of it.
 * 1.2.1 is shown from the specs it compiled, so it is a picture either way.
 */

type Mode = 'dynamic' | 'static';
/** `shrink`: the canvas is the host's box and whatever overflows it scales down to fit, as in a
 *  card in Data Formulator. `natural`: the chart at its own size, spilling past the canvas. */
type Fit = 'shrink' | 'natural';
interface DemoCase { id: string; title: string; input: ChartAssemblyInput }

const CANVAS = { width: 600, height: 450 };
const beforeUrl = (id: string) => `${import.meta.env.BASE_URL}debug-gym/overflow-1.2.1/${id}.vl.json`;

/** An SVG string at its own size, or scaled down into the canvas as a host box would. */
function Picture({ svg, error, fit, onScale }: { svg?: string; error?: string; fit: Fit; onScale: (scale: number) => void }) {
  if (error) return <pre style={{ color: siteTheme.error, fontSize: 11, whiteSpace: 'pre-wrap' }}>{error}</pre>;
  if (!svg) return <div style={{ fontSize: 12, color: siteTheme.textMuted }}>drawing…</div>;
  return <FitBox fit={fit} onScale={onScale}><div dangerouslySetInnerHTML={{ __html: svg }} /></FitBox>;
}

/** Scales its content down to fit the canvas, never up — FlintChart's `scale-down`, for pictures. */
function FitBox({ fit, onScale, children }: { fit: Fit; onScale: (scale: number) => void; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) return;
    // The content's own size: layout ignores the transform, so this is the unscaled picture.
    const measure = () => setNatural((current) => {
      const next = { width: element.scrollWidth, height: element.scrollHeight };
      return current?.width === next.width && current.height === next.height ? current : next;
    });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const scale = fit === 'shrink' && natural?.width && natural.height ? fitScale(natural, CANVAS, 'scale-down') : 1;
  useEffect(() => onScale(scale), [scale]);
  return (
    <div style={fit === 'shrink' ? { width: CANVAS.width, height: CANVAS.height, overflow: 'hidden' } : undefined}>
      <div ref={inner} style={{ width: 'max-content', transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        {children}
      </div>
    </div>
  );
}

async function svgOfSpec(spec: any): Promise<string> {
  const view = new View(parse(compile(spec).spec as any), { renderer: 'none' });
  try {
    const svg = await view.toSVG();
    return injectCanvasFurnitureSVG(svg, readCanvasFurniture(spec), readCanvasPatterns(spec));
  } finally {
    view.finalize();
  }
}

function useSvg(make: () => Promise<string>, key: string) {
  const [state, setState] = useState<{ svg?: string; error?: string }>({});
  useEffect(() => {
    let live = true;
    setState({});
    make().then((svg) => live && setState({ svg }), (error) => live && setState({ error: String(error?.message ?? error) }));
    return () => { live = false; };
  }, [key]);
  return state;
}

function Before({ id, fit, onScale }: { id: string; fit: Fit; onScale: (scale: number) => void }) {
  const { svg, error } = useSvg(async () => svgOfSpec(await (await fetch(beforeUrl(id))).json()), id);
  return <Picture svg={svg} error={error} fit={fit} onScale={onScale} />;
}

function AfterStatic({ input, id, fit, onScale }: { input: ChartAssemblyInput; id: string; fit: Fit; onScale: (scale: number) => void }) {
  const { svg, error } = useSvg(() => renderSvg(input), id);
  return <Picture svg={svg} error={error} fit={fit} onScale={onScale} />;
}

function scaleNote(scale: number | null): ReactNode {
  if (scale === null || scale >= .995) return null;
  return <span style={{ color: '#9a6700' }}> · shrunk to {Math.round(scale * 100)}%</span>;
}

/** The cut each version reports, as a host reads it. */
function Cuts({ warnings }: { warnings: readonly ChartWarning[] }) {
  const cuts = warnings.filter((warning) => warning.code === 'overflow' || warning.code === 'color-folded');
  if (!cuts.length) return <div style={{ fontSize: 11, color: '#1a7f37' }}>nothing cut</div>;
  return (
    <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11, lineHeight: 1.45, color: siteTheme.text }}>
      {cuts.map((warning, index) => (
        <li key={index}>
          <code>{warning.channel}</code> {warning.message}
          {warning.needed ? <> — needs <code>{JSON.stringify(warning.needed)}</code></> : null}
        </li>
      ))}
    </ul>
  );
}

function useBeforeWarnings(id: string): readonly ChartWarning[] {
  const [warnings, setWarnings] = useState<readonly ChartWarning[]>([]);
  useEffect(() => {
    let live = true;
    fetch(beforeUrl(id)).then((r) => r.json()).then((spec) => live && setWarnings(spec._warnings ?? []), () => undefined);
    return () => { live = false; };
  }, [id]);
  return warnings;
}

function Pane({ label, tone, note, children, footer }: { label: string; tone: string; note?: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <div style={{ minWidth: CANVAS.width, flex: '0 0 auto' }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 6 }}>
        <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, color: tone }}>{label}</span>
        {note ? <span style={{ fontSize: 11, color: siteTheme.textMuted }}>{note}</span> : null}
      </div>
      <div style={{ position: 'relative', minHeight: CANVAS.height, background: '#fff' }}>
        <div style={{ position: 'absolute', inset: 0, width: CANVAS.width, height: CANVAS.height, outline: `1px dashed ${siteTheme.border}`, pointerEvents: 'none', zIndex: 1 }} />
        {children}
      </div>
      <div style={{ marginTop: 6 }}>{footer}</div>
    </div>
  );
}

function CaseRow({ item, mode, fit }: { item: DemoCase; mode: Mode; fit: Fit }) {
  const beforeWarnings = useBeforeWarnings(item.id);
  const [beforeScale, setBeforeScale] = useState<number | null>(null);
  const [afterScale, setAfterScale] = useState<number | null>(null);
  const shrink = fit === 'shrink';
  const afterWarnings = useRef<readonly ChartWarning[]>([]);
  afterWarnings.current = (() => {
    try { return (assembleVegaLite(item.input) as any)._warnings ?? []; } catch { return []; }
  })();
  return (
    <section id={item.id} style={{ borderTop: `1px solid ${siteTheme.border}`, paddingTop: 12 }}>
      <h2 style={{ margin: '0 0 8px', fontSize: 15 }}>{item.title}</h2>
      <div style={{ display: 'flex', flexWrap: 'nowrap', gap: 32, alignItems: 'flex-start', overflowX: 'auto', paddingBottom: 8 }}>
        <Pane label="Flint 1.2.1" tone={siteTheme.textMuted} note={<>the picture it compiled{scaleNote(beforeScale)}</>}
          footer={<Cuts warnings={beforeWarnings} />}>
          <Before id={item.id} fit={fit} onScale={setBeforeScale} />
        </Pane>
        <Pane
          label="After"
          tone="#1a7f37"
          note={mode === 'dynamic'
            ? <>FlintChart: a cut axis scrolls{shrink ? ', scaled down to fit its box' : ''}</>
            : <>one picture: what is cut is left out{scaleNote(afterScale)}</>}
          footer={<Cuts warnings={afterWarnings.current} />}
        >
          {mode === 'dynamic'
            ? (
              <FlintView key={`${item.id}-dynamic-${fit}`} spec={item.input} renderer="svg" compact
                {...(shrink ? { width: CANVAS.width, height: CANVAS.height, fit: 'scale-down' as const } : {})} />
            )
            : <AfterStatic key={`${item.id}-static`} input={item.input} id={item.id} fit={fit} onScale={setAfterScale} />}
        </Pane>
      </div>
    </section>
  );
}

function Toggle<T extends string>({ value, current, onPick, label }: { value: T; current: T; onPick: (value: T) => void; label: string }) {
  return (
    <button
      type="button"
      onClick={() => onPick(value)}
      aria-pressed={current === value}
      style={{
        padding: '4px 12px', fontSize: 13, cursor: 'pointer', borderRadius: 6,
        border: `1px solid ${current === value ? '#0969da' : siteTheme.border}`,
        background: current === value ? '#ddf4ff' : siteTheme.surface, color: siteTheme.text,
      }}
    >
      {label}
    </button>
  );
}

export function OverflowDemo() {
  const [mode, setMode] = useState<Mode>('dynamic');
  const [fit, setFit] = useState<Fit>('shrink');
  return (
    <div className="dev-page" style={{ gap: 18 }}>
      <header className="dev-page-heading" style={{ width: 'min(100%, 1320px)' }}>
        <h1>Overflow: before and after</h1>
        <p style={{ margin: '4px 0 10px', fontSize: 13, color: siteTheme.textMuted, maxWidth: 900, lineHeight: 1.5 }}>
          The same inputs in datawrapper, base 400 × 300 in a 600 × 450 canvas (dashed). After: rows never closer than a line of
          their names (fewer kept, the rest named in an “…N items omitted” band); a minor overflow keeps every value; small
          multiples keep every panel up to {36} at a readable size, the grid larger than its canvas; every cut reports
          <code> total</code>, <code>shown</code> and <code>needed</code>. <b>Dynamic</b> mounts the chart as a host does — a cut axis
          scrolls through all its values. <b>Static</b> is one picture, as an export: what is cut is left out of it.
          <b> Shrink to fit</b> treats the canvas as the host's box, as a card in Data Formulator does: a chart larger than
          it scales down to fit, never up. <b>Natural size</b> shows how far each spills past it.
        </p>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Toggle value="dynamic" current={mode} onPick={setMode} label="Dynamic · FlintChart" />
          <Toggle value="static" current={mode} onPick={setMode} label="Static · one picture" />
          <span style={{ width: 16 }} />
          <Toggle value="shrink" current={fit} onPick={setFit} label="Shrink to fit canvas" />
          <Toggle value="natural" current={fit} onPick={setFit} label="Natural size" />
        </div>
      </header>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, width: 'min(100%, 1320px)' }}>
        {(cases as unknown as DemoCase[]).map((item) => <CaseRow key={item.id} item={item} mode={mode} fit={fit} />)}
      </div>
    </div>
  );
}
