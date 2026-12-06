import type { ReactNode } from 'react';
import * as d3 from 'd3';
import worldTopology from 'flint-chart/geo/lazy/world-110m';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/quakes.json';

/**
 * Map explorer · quakes (DF sample_quakes_map, earthquake_review.{d3,flint}.app.jsx): every USGS quake of
 * magnitude 4.5 or more from Sep 16 to Oct 15, 2026, on a world map and on a day × magnitude timeline.
 * The d3 map's land and borders come from DF's `@df/geo` (world-atlas countries-110m); here from the Natural
 * Earth 1:110m topology Flint bundles (`flint-chart/geo/lazy/world-110m`, vega-datasets' copy): the same
 * source and scale, an older cut of it.
 */

const inks = data.inks as Inks;
const MAP = 930;
const TIMELINE = 522;

interface Quake { t: number; magnitude: number; lon?: number; lat?: number; place?: string }
const all = data.quakes as Quake[];
const MIN = 4.5;
const shown = all.filter((row) => row.magnitude >= MIN);
const ranked = [...shown].sort((a, b) => b.magnitude - a.magnitude || b.t - a.t);
const span = data.span.map((value) => new Date(value)) as [Date, Date];

// The app's own text helpers (earthquake_review.d3.app.jsx).
const TOP_MAGNITUDE = 8;
const LABELLED = 5;
const NAMES: Record<string, string> = { CA: 'California', MX: 'Mexico' };
const capital = (text?: string) => (text ? text[0].toUpperCase() + text.slice(1) : '');
const regionOf = (place?: string) => {
  const parts = String(place ?? '').split(', ');
  return parts.length > 1 ? NAMES[parts[parts.length - 1]] ?? parts[parts.length - 1] : parts[0];
};
const magnitudeText = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dayShort = (time: number | Date) => d3.utcFormat('%b %-d')(new Date(time));
const clock = (time: number) => d3.utcFormat('%-I:%M %p')(new Date(time)).toLowerCase();
const when = (time: number) => `${dayShort(time)}, ${clock(time)} UTC`;
const halo = (page: string) => ({ stroke: page, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' });
const radiusOf = (magnitude: number, largest: number) => largest * Math.sqrt(magnitude / TOP_MAGNITUDE);

// DF's `@df/geo` land and country borders, from Natural Earth 1:110m topology (`mesh(a !== b)`), decoded here.
type Topology = { transform: { scale: [number, number]; translate: [number, number] }; arcs: [number, number][][];
  objects: Record<string, { type: string; arcs?: number[][][]; geometries?: { type: string; arcs: number[][] | number[][][] }[] }> };
const world = worldTopology as unknown as Topology;
const arcs = world.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]): [number, number] => {
    x += dx;
    y += dy;
    return [x * world.transform.scale[0] + world.transform.translate[0], y * world.transform.scale[1] + world.transform.translate[1]];
  });
});
const ring = (indices: number[]) => indices.flatMap((index, k) => {
  const points = index < 0 ? [...arcs[~index]].reverse() : arcs[index];
  return k ? points.slice(1) : points;
});
const polygons = (geometry: { type: string; arcs?: unknown }) => (geometry.type === 'Polygon'
  ? [(geometry.arcs as number[][]).map(ring)]
  : geometry.type === 'MultiPolygon' ? (geometry.arcs as number[][][]).map((polygon) => polygon.map(ring)) : []);
const landObject = world.objects.land;
const land: d3.GeoPermissibleObjects = {
  type: 'MultiPolygon',
  coordinates: landObject.type === 'GeometryCollection' ? landObject.geometries!.flatMap(polygons) : polygons(landObject),
};
const countryBorders: d3.GeoPermissibleObjects = (() => {
  const owners = new Map<number, Set<number>>();
  world.objects.countries.geometries!.forEach((geometry, owner) => {
    const rings = geometry.type === 'Polygon' ? (geometry.arcs as number[][]) : (geometry.arcs as number[][][]).flat();
    for (const index of rings.flat()) {
      const arc = index < 0 ? ~index : index;
      if (!owners.has(arc)) owners.set(arc, new Set());
      owners.get(arc)!.add(owner);
    }
  });
  return { type: 'MultiLineString', coordinates: [...owners].filter(([, set]) => set.size > 1).map(([arc]) => arcs[arc]) };
})();

// The world, each quake a circle whose area shows its magnitude, the strongest drawn last (on top). The
// strongest few are named where their labels fit (nothing is picked by default).
function QuakeMap({ rows, ranked, width }: { rows: Quake[]; ranked: Quake[]; width: number }) {
  // Centred on 15°E so the edge falls in the open Pacific, east of Tonga; Antarctica is cropped.
  const projection = d3.geoEqualEarth().rotate([-15, 0]).fitWidth(width, { type: 'Sphere' });
  const [left, top] = [projection.translate()[0], projection([0, 90])![1]];
  projection.translate([left, projection.translate()[1] - top]);
  const path = d3.geoPath(projection);
  const height = Math.ceil(projection([0, -70])![1]);
  const largest = Math.max(9, width / 72);
  const boxes: { x0: number; x1: number; y0: number; y1: number }[] = [];
  const placed: { row: Quake; x: number; y: number; r: number; right: boolean }[] = [];
  for (const row of ranked.slice(0, 20)) {
    if (placed.length >= LABELLED) break;
    const [x, y] = projection([row.lon!, row.lat!])!;
    const r = radiusOf(row.magnitude, largest);
    const text = `${magnitudeText(row.magnitude)}  ${capital(regionOf(row.place))}`;
    const w = text.length * 7 + 6;
    const right = x + r + 4 + w < width;
    const box = { x0: right ? x + r + 2 : x - r - 2 - w, x1: right ? x + r + 2 + w : x - r - 2, y0: y - 9, y1: y + 9 };
    const clash = boxes.some((other) => box.x0 < other.x1 && box.x1 > other.x0 && box.y0 < other.y1 && box.y1 > other.y0);
    if (clash) continue;
    boxes.push(box, { x0: x - r, x1: x + r, y0: y - r, y1: y + r });
    placed.push({ row, x, y, r, right });
  }
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Map of earthquakes" style={{ display: 'block' }}>
      <path d={path(land) ?? ''} fill={inks.grid} />
      <path d={path(countryBorders) ?? ''} fill="none" stroke={inks.page} strokeWidth={0.6} />
      {rows.map((row, index) => {
        const [x, y] = projection([row.lon!, row.lat!])!;
        return (
          <circle key={index} cx={x} cy={y} r={radiusOf(row.magnitude, largest)}
            fill={inks.accent} fillOpacity={0.16} stroke={inks.accent} strokeOpacity={0.75} strokeWidth={0.8}>
            <title>{`Magnitude ${magnitudeText(row.magnitude)}\n${capital(row.place)}\n${when(row.t)}`}</title>
          </circle>
        );
      })}
      {placed.map(({ x, y, r }, index) => (
        <circle key={`ring-${index}`} cx={x} cy={y} r={r} fill={inks.accent} fillOpacity={0.35} pointerEvents="none"
          stroke={inks.accent} strokeWidth={1.5} />
      ))}
      {placed.map(({ row, x, y, r, right }, index) => (
        <text key={`label-${index}`} x={right ? x + r + 4 : x - r - 4} y={y} dy="0.35em"
          textAnchor={right ? 'start' : 'end'} fill={inks.text} pointerEvents="none" {...halo(inks.page)}>
          <tspan fontWeight={700}>{magnitudeText(row.magnitude)}</tspan>
          {`  ${capital(regionOf(row.place))}`}
        </text>
      ))}
      <SizeKey x={16} y={height - 14} largest={largest} />
    </svg>
  );
}

// Three sample circles, bottom-left over the South Pacific.
function SizeKey({ x, y, largest }: { x: number; y: number; largest: number }) {
  let at = x;
  return (
    <g fontSize={12}>
      <text x={x} y={y - 2 * radiusOf(7, largest) - 10} fill={inks.muted}>Magnitude</text>
      {[3, 5, 7].map((value) => {
        const r = radiusOf(value, largest);
        const cx = at + r;
        at += 2 * r + 14;
        return (
          <g key={value}>
            <circle cx={cx} cy={y - r} r={r} fill={inks.accent} fillOpacity={0.16} stroke={inks.accent} strokeWidth={0.8} />
            <text x={cx + r + 3} y={y - 2} fill={inks.muted}>{value}</text>
          </g>
        );
      })}
    </g>
  );
}

// Every quake as a dot by time and magnitude: those the page shows in the accent, the rest grey; the
// threshold dashed and the strongest named. (The drag-to-pick-days brush is left out; no period is picked.)
function Timeline({ rows, min, width, height = 430 }: { rows: Quake[]; min: number; width: number; height?: number }) {
  const margin = { top: 16, right: 14, bottom: 26, left: 30 };
  const x = d3.scaleUtc().domain(span).range([margin.left, Math.max(margin.left + 1, width - margin.right)]);
  const y = d3.scaleLinear().domain([2.5, 8]).range([height - margin.bottom, margin.top]);
  const shownRow = (row: Quake) => row.magnitude >= min;
  const strongest = d3.greatest(rows.filter(shownRow), (row) => row.magnitude);
  const ordered = [...rows].sort((a, b) => Number(shownRow(a)) - Number(shownRow(b)) || a.magnitude - b.magnitude);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Earthquakes by time and magnitude" style={{ display: 'block' }}>
      {[3, 4, 5, 6, 7].map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right} stroke={inks.grid} />
          <text x={margin.left - 8} dy="0.35em" textAnchor="end" fill={inks.muted}>{tick}</text>
        </g>
      ))}
      {x.ticks(d3.utcWeek.every(1)!).map((tick) => (
        <text key={+tick} x={x(tick)} y={height - 6} textAnchor="middle" fill={inks.muted}>{dayShort(tick)}</text>
      ))}
      {min > 2.5 && (
        <line x1={margin.left} x2={width - margin.right} y1={y(min)} y2={y(min)} stroke={inks.muted} strokeDasharray="3 3" />
      )}
      {ordered.map((row, index) => (
        <circle key={index} cx={x(row.t)} cy={y(row.magnitude)} r={shownRow(row) ? 2.6 : 2.2}
          fill={shownRow(row) ? inks.accent : inks.faint} fillOpacity={shownRow(row) ? 0.6 : 0.35} />
      ))}
      {strongest && (
        <text x={x(strongest.t) + (x(strongest.t) > width - 150 ? -9 : 9)} y={y(strongest.magnitude)} dy="0.35em"
          textAnchor={x(strongest.t) > width - 150 ? 'end' : 'start'} fill={inks.text} {...halo(inks.page)}>
          <tspan fontWeight={700}>{magnitudeText(strongest.magnitude)}</tspan>
          {`  ${capital(regionOf(strongest.place))}, ${dayShort(strongest.t)}`}
        </text>
      )}
    </svg>
  );
}

// The FlintChart data each app chart built from the same rows (trimmed to the fields it draws or shows).
const clockOf = (time: number) => d3.utcFormat('%Y-%m-%dT%H:%M:%S')(new Date(time));
const mapRows = shown.map((row) => ({ lon: row.lon, lat: row.lat, magnitude: row.magnitude, place: capital(row.place) }));
const timelineRows = all.map((row) => ({ time: clockOf(row.t), magnitude: row.magnitude }));
const flint = data.flint as unknown as Record<'map' | 'timeline', Record<string, unknown>>;

// The d3 map's own height at this width: the sphere fitted to the width, cropped at 70°S.
const MAP_HEIGHT = 434;
// The same ground as the d3 map: Natural Earth's borders, grey land in the page's ink on the card, no sea.
const bestMapProperties = {
  ...(flint.map.chartProperties as object),
  boundaries: 'natural-earth',
  mapStyle: { sea: inks.surface, land: inks.grid, coast: inks.grid, border: inks.page },
};
// The size key over the map, where it takes no room from it.
const bestMapTheme = { extends: 'board', legend: { placement: ['inside'] } };
const every = { select: { where: { magnitude: { range: [0, 10] } } } };
const translucent = (color: string, alpha: number) => d3.color(color)!.copy({ opacity: alpha }).formatRgb();
// Every dot as d3 draws it, a pale fill inside a ring, in colours stated by hand.
const ringed = { id: 'best-ringed', ops: [{ op: 'set-style', targets: [every],
  value: { fill: translucent(inks.accent, 0.16), stroke: translucent(inks.accent, 0.75), strokeWidth: 0.8 } }] };
// The app's notes, at the d3 labels' 12 px.
const mapNotes = (flint.map.annotations as { at: Record<string, unknown>; text: string }[]).map((note, index) => ({
  id: `best-note-${index}`, ops: [{ op: 'set-annotation', target: { select: { key: note.at } }, value: { text: note.text, style: { fontSize: 12 } } }],
}));
// The quakes under the threshold in the page's faint grey, as d3 draws them, not a paler accent.
const greyBelow = { id: 'best-grey', ops: [{ op: 'set-style', targets: [{ select: { where: { magnitude: { range: [0, MIN - 0.001] } } } }],
  value: { fill: inks.faint } }] };

const df = (props: Record<string, unknown>, rows: Record<string, unknown>[], width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} data={rows} width={width} theme="board" accent={inks.accent} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

export const app: AppDef = {
  id: 'quakes',
  title: 'Map explorer · quakes',
  summary: 'Every USGS quake of magnitude 4.5 or more over a month: a world map of circles sized by area (pale fill, thin ring), the five strongest named and a 3 · 5 · 7 key in the empty South Pacific; and a day × magnitude timeline with the weaker quakes in grey and the 7.7 named. The Flint version names the same five through notes and rewrites times so its days are UTC.',
  inks,
  cases: [
    {
      id: 'map',
      title: 'Indonesia and Panama had the most quakes, 67 each',
      width: MAP,
      d3: <QuakeMap rows={shown} ranked={ranked} width={MAP} />,
      flint: df(flint.map, mapRows, MAP),
      flintBest: df({ ...flint.map, annotations: [], chartProperties: bestMapProperties }, mapRows, MAP,
        { height: MAP_HEIGHT, theme: bestMapTheme, updates: [ringed, ...mapNotes] }),
      flintBestNote: 'At the d3 map\'s height (434 px): `boundaries: "natural-earth"` and a `mapStyle` of grey land on the card with no sea; the size key `placement: ["inside"]`; a `set-style` on every dot with a hand-made translucent fill and ring; the notes as `set-annotation` at 12 px.',
      gaps: [
        { kind: 'missing', area: 'layout', text: 'd3 fits the projection to the card\'s width and takes the height that gives (434 px at 930). Flint draws the map at its own aspect in the 380 px box it is handed (795 × 390 px, scaled down to 775 × 380 by the host), so with the key at the right the world spans 674 of 930 px inside a box. A map wants its height from its width and the projection\'s aspect (a `height: "auto"` for maps).' },
        { kind: 'knob', area: 'maps', text: 'The hand-tuned map stands in a pale-blue sea box with World Bank borders, and dots past the land\'s frame (the Aleutians at the left, a far-north quake at the top) spill out of it. `mapStyle: { sea, land, coast, border }` gives d3\'s grey land on the card with no box, and `boundaries: "natural-earth"` its borders; `list_chart_types` for Map lists only `region`, `projection`, `boundaries`, `arrows`, `curve`, not `mapStyle`, `fit`, `projectionCenter`, `borderWidth` or `graticule`.' },
        { kind: 'workaround', area: 'marks', text: 'Flint weighs the map\'s dots for crowding as a scatter\'s and fades them to 0.65, so the 626 quakes along Japan, Indonesia and Tonga darken where they pile up but still read as bands; d3 draws each as a 0.16 fill inside a 0.75 ring, so overlaps stay countable. `geometry.point.opacity` makes them pale with no ring (a halo is never combined with opacity below 1); only a `set-style` on every row with hand-made rgba `fill` and `stroke` draws it. A point style with its own fill and ring opacity is missing.' },
        { kind: 'missing', area: 'direct-labels', text: 'd3 names each quake on one 12 px line beside its ring with the magnitude in bold (6.5 bold, then Alaska). The app\'s Flint notes print at 15.5 px, wrap ("6.8 Central / Mid-Atlantic / Ridge", "6.4 Papua / New Guinea") and stand off with leaders; a note takes one style for its whole text (`style.fontWeight`), and its wrap width is set by the template (`AnnotationCandidate.maxWidth`), not by an update. Size alone is a knob: at `style.fontSize: 12` (flintBest) only the ridge still wraps.' },
        { kind: 'default', area: 'direct-labels', text: 'The Map\'s own `text` channel (names placed clear of each other, the largest first: what the d3 code does by hand), given the five names (re-checked at 930 × 380), draws only 6.6 New Caledonia and 6.5 Alaska, at 10 px, and drops 7.7 Panama, the largest dot, 6.8 Central Mid-Atlantic Ridge and 6.4 Papua New Guinea. So the author used notes, naming one quake per place since notes on nearby marks merge.' },
      ],
    },
    {
      id: 'timeline',
      title: 'October 9 was the busiest day, with 42 quakes, the day of the magnitude 7.7',
      width: TIMELINE,
      d3: <Timeline rows={all} min={MIN} width={TIMELINE} />,
      flint: df(flint.timeline, timelineRows, TIMELINE),
      flintBest: df(flint.timeline, timelineRows, TIMELINE, { updates: [greyBelow] }),
      flintBestNote: 'Adds a `set-style` filling the quakes below 4.5 in the page\'s faint grey.',
      gaps: [
        { kind: 'default', area: 'emphasis', text: 'The quakes under 4.5 recede as a paler accent (the `emphasized` state only lowers the rest\'s opacity), so the two groups read as one blue cloud; d3 greys them. A `set-style` with `fill: inks.faint` where magnitude is under 4.5 does it; receding to a neutral ink should be the default.' },
        { kind: 'knob', area: 'axes', text: 'Under the board theme\'s `tickDensity: "sparse"` Flint labels Sep 17, 2026 · October, two labels on 520 px; d3 labels the four Sundays (Sep 20 · Sep 27 · Oct 4 · Oct 11). `structure.axis.x.tickDensity: "normal"` gives weekly ticks.' },
        { kind: 'default', area: 'axes', text: 'The magnitude axis runs 2–8 with labelled empty ends (2 · 4 · 6 · 8); d3 ticks 3–7 by one on a 2.5–8 domain.' },
        { kind: 'workaround', area: 'axes', text: 'The days are UTC, but Flint reads and labels times in the viewer\'s zone (a zoneless timestamp as a wall-clock time), so the page rewrites each epoch as a zoneless UTC clock string and converts brushed ranges back. A field or axis that says "UTC" would replace both.' },
        { kind: 'missing', area: 'direct-labels', text: 'The note "7.7 Panama, Oct 9" is one 14 px regular caption above the dot; d3 bolds the magnitude and sets it beside the dot, as on the map.' },
      ],
    },
  ],
};
