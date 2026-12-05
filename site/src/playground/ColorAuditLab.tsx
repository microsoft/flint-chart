import { useMemo, useState, type ReactNode } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import { VegaLiteView } from '../components/VegaLiteView';
import './color-audit-lab.css';

// ---------------------------------------------------------------------------
// Comparison matrix: chart-color-audit skill vs. Flint prompt & compiler
// ---------------------------------------------------------------------------

interface MatrixRow {
  topic: string;
  skill: string;
  flintPrompt: string;
  flintCompiler: string;
  status: 'covered' | 'partial' | 'gap';
  takeawayLayer: 'prompt' | 'compiler' | 'both';
  caseId?: string;
}

const MATRIX: MatrixRow[] = [
  {
    topic: 'Cyclic variables (Direction, Month, Hour, Day, Quarter, Week + custom continuous)',
    skill: 'ordered.cyclic (continuous | stepped); stepped samples a half-open period [0, T) so start and end do not repeat.',
    flintPrompt: 'Documents cyclic scheme names (horizon, wheel, twilight, twilightshifted, romao) + domain/bins for wrap-around continuous data.',
    flintCompiler: 'Done! Discrete cyclic types auto-use cyclic horizon when the cycle wraps (≥4 values, gap < 50%) and fall back to categorical otherwise; agents can customize circular continuous scales via scheme + domain.',
    status: 'covered',
    takeawayLayer: 'both',
    caseId: 'case-cyclic',
  },
  {
    topic: 'Seed-color perceptual deduplication (colors locking)',
    skill: 'When locking brand/seed colours, remaining palette colours must stay perceptually distinct from locked seeds.',
    flintPrompt: 'colors binds known conventions (parties/brands); remaining categories take the palette automatically.',
    flintCompiler: 'Done! value-colors.ts and theme/ground.ts now exclude palette candidates within OKLab ΔE < 0.12 of any locked/role ink (e.g. locking #1f77b4 skips tableau10 #4c78a8).',
    status: 'covered',
    takeawayLayer: 'compiler',
    caseId: 'case-seed-dedup',
  },
  {
    topic: 'Ordered discrete labels (Low / Med / High)',
    skill: 'Semantics decide, not storage type or cardinality: "Low/Med/High" → ordered.sequential.stepped; "Product A/B/C" → qualitative.distinct.',
    flintPrompt: 'Lists Rank as discrete/ordinal, but gives no rule to distinguish ordered categories (severity, Likert) from nominal Category.',
    flintCompiler: 'Category / Status always map to qualitative tableau10, even when sortBy supplies an explicit order.',
    status: 'gap',
    takeawayLayer: 'both',
    caseId: 'case-ordered-cat',
  },
  {
    topic: 'Asymmetric diverging ranges (e.g. [-1, 50], mid 0)',
    skill: 'Task-dependent: symmetric [-50, 50] for magnitude, independent arms [-1, 0, 50] for two-sided detail, or asymmetric stepped tiers [-1,0), 0, (0,5], (5,20], (20,50].',
    flintPrompt: 'Documents mid, domain, bins, and divergingNeutral; auto-classing on skewed diverging.',
    flintCompiler: 'Symmetric continuous default + skewedColorClasses (p95 > 3×) + roundColorClasses (asymmetric counts, uniform step). No non-uniform side-specific breaks or independent arms.',
    status: 'partial',
    takeawayLayer: 'both',
    caseId: 'case-asymmetric-div',
  },
  {
    topic: 'Multi-sequential (bathymetry / topography)',
    skill: 'ordered.multi_sequential: separate sequential ramps on each side of a boundary (e.g. 0m sea level), each reading low → high.',
    flintPrompt: 'Not covered.',
    flintCompiler: 'Not supported; author must pick either diverging (washes shoreline to pale neutral) or single sequential (loses boundary).',
    status: 'gap',
    takeawayLayer: 'both',
    caseId: 'case-multi-seq',
  },
  {
    topic: 'Sequential sub-families (single-hue / multi-hue / turbo)',
    skill: 'Task-driven: single_hue for pure lightness order, multi_hue (viridis/batlow) for reading bands, rainbow_like (turbo) for local texture/fine detail with non-monotonic caveat.',
    flintPrompt: 'Mentions scheme override, but no task guidance on single-hue vs. multi-hue vs. turbo.',
    flintCompiler: 'Defaults by semantic type/template (blues for Heatmap, viridis for generic quant, goldgreen for Amount, reds for Temp).',
    status: 'partial',
    takeawayLayer: 'prompt',
    caseId: 'case-seq-sub',
  },
  {
    topic: 'Background adaptation & missing values (null)',
    skill: 'Match ramp direction & diverging center lightness to plot background; keep diverging center distinct from white canvas and give missing values an independent style + legend entry.',
    flintPrompt: 'Does not mention missing-value styling on continuous/diverging scales.',
    flintCompiler: 'Dark-theme contrast & neutral re-toning exist, and categorical VALUE_ROLES.missing exists, but quantitative null cells on light canvases blend with pale diverging centers and lack a legend swatch.',
    status: 'partial',
    takeawayLayer: 'compiler',
    caseId: 'case-missing-bg',
  },
  {
    topic: 'Grouped qualitative palettes (parent hue × child shade)',
    skill: 'qualitative.grouped (parent hue × child shade via block palette, e.g. glasbey.create_block_palette).',
    flintPrompt: 'No grouped palette guidance.',
    flintCompiler: 'No grouped palette; hierarchical subcategories get flat tableau10 / tableau20.',
    status: 'gap',
    takeawayLayer: 'compiler',
    caseId: 'case-grouped-qual',
  },
  {
    topic: 'Data-aware assignment & context-preserving highlight',
    skill: '.assignment() separates spatially adjacent clusters (Palettailor); .highlight() emits paired (focus, muted) colors that preserve category identity on background.',
    flintPrompt: 'Not covered.',
    flintCompiler: 'Colors assigned by domain order; interactive focus dims unselected marks via uniform low opacity, washing overlapping dimmed classes together.',
    status: 'gap',
    takeawayLayer: 'compiler',
    caseId: 'case-assign-highlight',
  },
];

// ---------------------------------------------------------------------------
// Case 1: Ordered discrete categories vs. unordered categories
// ---------------------------------------------------------------------------

const RISK_ROWS = [
  { team: 'Auth', severity: 'Low', issues: 18 },
  { team: 'Auth', severity: 'Medium', issues: 9 },
  { team: 'Auth', severity: 'High', issues: 4 },
  { team: 'Billing', severity: 'Low', issues: 12 },
  { team: 'Billing', severity: 'Medium', issues: 15 },
  { team: 'Billing', severity: 'High', issues: 11 },
  { team: 'Search', severity: 'Low', issues: 22 },
  { team: 'Search', severity: 'Medium', issues: 8 },
  { team: 'Search', severity: 'High', issues: 2 },
  { team: 'Storage', severity: 'Low', issues: 7 },
  { team: 'Storage', severity: 'Medium', issues: 14 },
  { team: 'Storage', severity: 'High', issues: 16 },
];

const RISK_ORDER = ['Low', 'Medium', 'High'];

const CASE1_FLINT: ChartAssemblyInput = {
  data: { values: RISK_ROWS },
  semantic_types: { team: 'Category', severity: 'Category', issues: 'Count' },
  chart_spec: {
    chartType: 'Stacked Bar Chart',
    title: 'Open incidents by severity (Flint default)',
    encodings: {
      x: 'team',
      y: 'issues',
      color: { field: 'severity', sortBy: JSON.stringify(RISK_ORDER) },
    },
    canvasSize: { width: 420, height: 250 },
  },
};

const CASE1_SKILL: ChartAssemblyInput = {
  data: { values: RISK_ROWS },
  semantic_types: { team: 'Category', severity: 'Category', issues: 'Count' },
  chart_spec: {
    chartType: 'Stacked Bar Chart',
    title: 'Open incidents by severity (ordered.sequential.stepped)',
    encodings: {
      x: 'team',
      y: 'issues',
      color: {
        field: 'severity',
        sortBy: JSON.stringify(RISK_ORDER),
        colors: { Low: '#c6dbef', Medium: '#6baed6', High: '#08519c' },
      },
    },
    canvasSize: { width: 420, height: 250 },
  },
};

// ---------------------------------------------------------------------------
// Case 2: Cyclic colour across cyclic types (now compiled natively by Flint)
// ---------------------------------------------------------------------------

const WIND_ROWS = [
  { station: 'North Pier', dir: 'N', speed: 14, gusts: 22 },
  { station: 'North Pier', dir: 'NW', speed: 13, gusts: 20 },
  { station: 'Harbor', dir: 'NE', speed: 11, gusts: 17 },
  { station: 'East Point', dir: 'E', speed: 8, gusts: 13 },
  { station: 'Bay Mouth', dir: 'SE', speed: 9, gusts: 15 },
  { station: 'South Cape', dir: 'S', speed: 16, gusts: 25 },
  { station: 'Dunes', dir: 'SW', speed: 18, gusts: 28 },
  { station: 'West Cliff', dir: 'W', speed: 15, gusts: 23 },
  { station: 'Headland', dir: 'NW', speed: 14.5, gusts: 21.5 },
  { station: 'Beacon', dir: 'N', speed: 15.2, gusts: 23.1 },
  { station: 'Cove', dir: 'NE', speed: 10.2, gusts: 16.0 },
  { station: 'Reef', dir: 'SW', speed: 17.1, gusts: 26.5 },
];

// 1. Compass direction (full 8-bearing wheel, Flint auto horizon)
const CASE2_DIRECTION: ChartAssemblyInput = {
  data: { values: WIND_ROWS },
  semantic_types: { dir: 'Direction', speed: 'Quantity', gusts: 'Quantity', station: 'Name' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Direction (8 bearings)',
    encodings: { x: 'speed', y: 'gusts', color: 'dir' },
    canvasSize: { width: 340, height: 230 },
  },
};

// 2. Partial subset of compass bearings (N, E, S, NW keep canonical phase 0/8, 2/8, 4/8, 7/8)
const CASE2_DIRECTION_SUBSET: ChartAssemblyInput = {
  data: { values: WIND_ROWS.filter((r) => ['N', 'E', 'S', 'NW'].includes(r.dir)) },
  semantic_types: { dir: 'Direction', speed: 'Quantity', gusts: 'Quantity', station: 'Name' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Partial Direction (N, E, S, NW keep wheel phase)',
    encodings: { x: 'speed', y: 'gusts', color: 'dir' },
    canvasSize: { width: 340, height: 230 },
  },
};

// 2b. Incomplete cycle (only N & W → automatically falls back to categorical tableau10)
const CASE2_DIRECTION_INCOMPLETE: ChartAssemblyInput = {
  data: { values: WIND_ROWS.filter((r) => ['N', 'W'].includes(r.dir)) },
  semantic_types: { dir: 'Direction', speed: 'Quantity', gusts: 'Quantity', station: 'Name' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Incomplete cycle (N & W only → categorical)',
    encodings: { x: 'speed', y: 'gusts', color: 'dir' },
    canvasSize: { width: 340, height: 230 },
  },
};

const CYCLIC_PALETTES = [
  { id: 'horizon', label: 'horizon (default editorial)', stops: ['#2b4c7e', '#3b73a8', '#569ec4', '#88b7bd', '#d4a656', '#d97a4a', '#c25468', '#7c4d84'] },
  { id: 'wheel', label: 'wheel (Tableau/Observable-like)', stops: ['#4c78a8', '#4e9a9b', '#54a24b', '#a5aa3f', '#e5a035', '#e46a45', '#d65778', '#9467bd'] },
  { id: 'twilightshifted', label: 'twilightshifted (dark midnight)', stops: ['#2f1436', '#4d1a3b', '#9e434d', '#d1957e', '#e2d9e2', '#7fa1cb', '#57539e', '#3e1a4d'] },
  { id: 'romao', label: 'romao (scientific Crameri)', stops: ['#725b91', '#467ba8', '#4d9b81', '#90984c', '#c27e4b', '#b75c65', '#895689'] },
] as const;

function withCyclicScheme(base: ChartAssemblyInput, scheme: string): ChartAssemblyInput {
  if (scheme === 'horizon') return base;
  const enc = base.chart_spec.encodings?.color;
  const color = typeof enc === 'string' ? { field: enc, scheme } : { ...enc, scheme };
  return {
    ...base,
    chart_spec: {
      ...base.chart_spec,
      encodings: { ...base.chart_spec.encodings, color },
    },
  };
}
const HOUR_ROWS = Array.from({ length: 24 }, (_, h) => {
  const rad = ((h - 14) / 24) * 2 * Math.PI;
  const temp = Math.round((18 + 7 * Math.cos(rad)) * 10) / 10;
  const load = Math.round((55 + 28 * Math.cos(rad - 0.5) + 6 * Math.sin(rad * 2)) * 10) / 10;
  return { hour: `${String(h).padStart(2, '0')}:00`, temp, load };
});

const CASE2_HOUR: ChartAssemblyInput = {
  data: { values: HOUR_ROWS },
  semantic_types: { hour: 'Hour', temp: { semanticType: 'Temperature', unit: '°C' }, load: 'Quantity' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Hour of day (24h, scheme: twilightshifted)',
    encodings: { x: 'temp', y: 'load', color: { field: 'hour', scheme: 'twilightshifted' } },
    canvasSize: { width: 340, height: 230 },
  },
};

// 4. Month of year (12-month seasonal cycle, Dec wraps into Jan)
const MONTHS_12 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const MONTH_ROWS = MONTHS_12.map((month, i) => {
  const rad = ((i - 6) / 12) * 2 * Math.PI;
  return {
    month,
    temp: Math.round((14 + 11 * Math.cos(rad)) * 10) / 10,
    rain: Math.round((75 - 42 * Math.cos(rad + 0.35)) * 10) / 10,
  };
});

export const CASE2_MONTH: ChartAssemblyInput = {
  data: { values: MONTH_ROWS },
  semantic_types: { month: 'Month', temp: { semanticType: 'Temperature', unit: '°C' }, rain: 'Quantity' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Month of year (Jan–Dec seasonal loop)',
    encodings: { x: 'temp', y: 'rain', color: 'month' },
    canvasSize: { width: 340, height: 230 },
  },
};

// 5. Explicit continuous cyclic scheme (0–360° terrain slope aspect) & 8-sector binned cyclic heatmap
const ASPECT_ROWS = Array.from({ length: 7 }, (_, r) =>
  Array.from({ length: 7 }, (_, c) => {
    const dx = c - 3;
    const dy = 3 - r;
    const deg = dx === 0 && dy === 0 ? 0 : Math.round(((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360);
    return { x: `E${c + 1}`, y: `N${7 - r}`, aspect: deg };
  }),
).flat();

export const CASE2_ANGLE_CONT: ChartAssemblyInput = {
  data: { values: ASPECT_ROWS },
  semantic_types: { x: 'Category', y: 'Category', aspect: { semanticType: 'Quantity', unit: '°' } },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Continuous 0°–360° (scheme + domain)',
    encodings: { x: 'x', y: 'y', color: { field: 'aspect', scheme: 'horizon', domain: [0, 360] } },
    canvasSize: { width: 340, height: 230 },
  },
};

const CASE2_ANGLE_BINNED: ChartAssemblyInput = {
  data: { values: ASPECT_ROWS },
  semantic_types: { x: 'Category', y: 'Category', aspect: { semanticType: 'Quantity', unit: '°' } },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Stepped 0°–360° (scheme + domain + bins: 8)',
    encodings: { x: 'x', y: 'y', color: { field: 'aspect', scheme: 'horizon', domain: [0, 360], bins: 8 } },
    canvasSize: { width: 340, height: 230 },
  },
};

// 6. Custom continuous period (Day of Year 1–365 via explicit scheme + domain)
const DOY_ROWS = Array.from({ length: 18 }, (_, i) => {
  const doy = Math.round(10 + i * 20);
  const rad = ((doy - 172) / 365) * 2 * Math.PI;
  return {
    doy,
    daylight: Math.round((12 + 3.8 * Math.cos(rad)) * 10) / 10,
    solar: Math.round((4.5 + 2.9 * Math.cos(rad - 0.15)) * 10) / 10,
  };
});

const CASE2_DOY: ChartAssemblyInput = {
  data: { values: DOY_ROWS },
  semantic_types: {
    doy: 'Quantity',
    daylight: 'Quantity',
    solar: 'Quantity',
  },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Day of year (scheme + domain: [1, 366])',
    encodings: { x: 'daylight', y: 'solar', color: { field: 'doy', scheme: 'horizon', domain: [1, 366] } },
    canvasSize: { width: 340, height: 230 },
  },
};

// 7. Day of week (7-day weekly cycle)
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const WEEK_ROWS = WEEK_DAYS.map((day, i) => ({
  day,
  commute: [82, 86, 88, 84, 76, 38, 32][i],
  leisure: [24, 26, 28, 34, 58, 92, 85][i],
}));

const CASE2_DAY: ChartAssemblyInput = {
  data: { values: WEEK_ROWS },
  semantic_types: { day: 'Day', commute: 'Quantity', leisure: 'Quantity' },
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Day of week (Mon–Sun weekly loop)',
    encodings: { x: 'commute', y: 'leisure', color: 'day' },
    canvasSize: { width: 340, height: 230 },
  },
};

// ---------------------------------------------------------------------------
// Case 3: Asymmetric diverging [-1, 50] around 0
// ---------------------------------------------------------------------------

const ASYM_REGIONS = ['R1', 'R2', 'R3', 'R4', 'R5'];
const ASYM_QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const ASYM_VALUES = [
  [-0.9, -0.4, 0.0, 1.5],
  [-0.7, 0.0, 3.2, 7.5],
  [0.2, 2.8, 12.0, 18.5],
  [1.8, 6.4, 24.0, 38.0],
  [-0.2, 4.1, 16.5, 49.0],
];

const ASYM_ROWS = ASYM_REGIONS.flatMap((region, r) =>
  ASYM_QUARTERS.map((quarter, c) => ({ region, quarter, delta: ASYM_VALUES[r][c] })),
);

export const CASE3_FLINT_CONT: ChartAssemblyInput = {
  data: { values: ASYM_ROWS },
  semantic_types: {
    region: 'Category',
    quarter: 'Quarter',
    delta: { semanticType: 'Profit', divergingMidpoint: 0 },
  },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Flint continuous ([-10, 0, 50])',
    encodings: { x: 'quarter', y: 'region', color: 'delta' },
    chartProperties: { showTextLabels: true },
    canvasSize: { width: 320, height: 230 },
  },
};

const CASE3_FLINT_BINS: ChartAssemblyInput = {
  data: { values: ASYM_ROWS },
  semantic_types: {
    region: 'Category',
    quarter: 'Quarter',
    delta: { semanticType: 'Profit', divergingMidpoint: 0 },
  },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Flint bins: 5 (uniform step)',
    encodings: { x: 'quarter', y: 'region', color: { field: 'delta', bins: 5 } },
    chartProperties: { showTextLabels: true },
    canvasSize: { width: 320, height: 230 },
  },
};

const CASE3_SKILL_STEPPED_VL = {
  width: 220,
  height: 175,
  title: { text: 'Skill asymmetric stepped: <0 | 0 | 0–5 | 5–20 | >20', fontSize: 12, anchor: 'start' },
  data: { values: ASYM_ROWS },
  layer: [
    {
      mark: { type: 'rect', stroke: '#fff', strokeWidth: 1 },
      encoding: {
        x: { field: 'quarter', type: 'ordinal', title: null, axis: { labelAngle: 0 } },
        y: { field: 'region', type: 'ordinal', title: null },
        color: {
          field: 'delta',
          type: 'quantitative',
          scale: {
            type: 'threshold',
            domain: [0, 0.001, 5, 20],
            range: ['#2f78b3', '#f2f0eb', '#f4ae91', '#df5a49', '#8c0d25'],
          },
          legend: {
            title: 'delta',
            labelExpr: "datum.value === 0 ? '0' : datum.value === 0.001 ? '0+' : datum.label",
          },
        },
        tooltip: [{ field: 'region' }, { field: 'quarter' }, { field: 'delta' }],
      },
    },
    {
      mark: { type: 'text', fontSize: 10 },
      encoding: {
        x: { field: 'quarter', type: 'ordinal' },
        y: { field: 'region', type: 'ordinal' },
        text: { field: 'delta', type: 'quantitative', format: '.1f' },
        color: {
          condition: { test: 'datum.delta < 0 || datum.delta >= 20', value: '#ffffff' },
          value: '#111827',
        },
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Case 4: Multi-sequential (ocean bathymetry vs. land elevation across 0m)
// ---------------------------------------------------------------------------

const ELEV_GRID = [
  [-3200, -2400, -1500, -600, -120, 40, 260, 720],
  [-2800, -1900, -900, -250, 20, 180, 640, 1450],
  [-2100, -1200, -450, -80, 90, 420, 1180, 2200],
  [-1400, -650, -180, 35, 240, 790, 1650, 2850],
  [-800, -220, -40, 150, 520, 1240, 2100, 3100],
];

const ELEV_ROWS = ELEV_GRID.flatMap((row, r) =>
  row.map((elev, c) => ({ lat: `N${5 - r}`, lon: `W${8 - c}`, elev })),
);

const CASE4_FLINT_DIV: ChartAssemblyInput = {
  data: { values: ELEV_ROWS },
  semantic_types: {
    lat: 'Category',
    lon: 'Category',
    elev: { semanticType: 'Quantity', unit: 'm', divergingMidpoint: 0 },
  },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Flint diverging at 0m (shoreline fades to neutral)',
    encodings: { x: 'lon', y: 'lat', color: 'elev' },
    canvasSize: { width: 420, height: 240 },
  },
};

const CASE4_SKILL_MULTISEQ_VL = {
  width: 310,
  height: 175,
  title: { text: 'Skill multi_sequential: ocean blues | land greens → peaks', fontSize: 12, anchor: 'start' },
  data: { values: ELEV_ROWS },
  mark: { type: 'rect', stroke: '#ffffff', strokeWidth: 0.5 },
  encoding: {
    x: { field: 'lon', type: 'ordinal', title: null, axis: { labelAngle: 0 }, sort: null },
    y: { field: 'lat', type: 'ordinal', title: null, sort: null },
    color: {
      field: 'elev',
      type: 'quantitative',
      scale: {
        type: 'threshold',
        domain: [-2500, -1500, -500, 0, 300, 1000, 2000],
        range: ['#08306b', '#2171b5', '#6baed6', '#c6dbef', '#d9f0a3', '#78c679', '#c2a56c', '#8c510a'],
      },
      legend: { title: 'Elevation (m)' },
    },
    tooltip: [{ field: 'lat' }, { field: 'lon' }, { field: 'elev', title: 'Elevation (m)' }],
  },
};

// ---------------------------------------------------------------------------
// Case 5: Sequential sub-families (single_hue vs multi_hue vs rainbow_like)
// ---------------------------------------------------------------------------

const SURFACE_ROWS = Array.from({ length: 14 }, (_, r) =>
  Array.from({ length: 14 }, (_, c) => {
    const x = (c - 6.5) / 4.2;
    const y = (r - 6.5) / 4.2;
    const base = 50 + 35 * Math.exp(-(x * x + y * y) / 1.4);
    const ripple = 6.5 * Math.sin(c * 1.15) * Math.cos(r * 0.95);
    return { col: `C${String(c + 1).padStart(2, '0')}`, row: `R${String(r + 1).padStart(2, '0')}`, depth: Math.round((base + ripple) * 10) / 10 };
  }),
).flat();

const makeSurfaceCase = (title: string, scheme?: string): ChartAssemblyInput => ({
  data: { values: SURFACE_ROWS },
  semantic_types: { col: 'Category', row: 'Category', depth: 'Quantity' },
  chart_spec: {
    chartType: 'Heatmap',
    title,
    encodings: { x: 'col', y: 'row', color: scheme ? { field: 'depth', scheme } : 'depth' },
    canvasSize: { width: 320, height: 240 },
  },
});

const CASE5_BLUES = makeSurfaceCase('single_hue: blues (Flint Heatmap default)');
const CASE5_VIRIDIS = makeSurfaceCase('multi_hue: viridis (bands + order)', 'viridis');
const CASE5_TURBO = makeSurfaceCase('rainbow_like: turbo (local ripples)', 'turbo');

// ---------------------------------------------------------------------------
// Case 6: Missing values (null) vs. pale diverging center on white canvas
// ---------------------------------------------------------------------------

const MISSING_ROWS = [
  { city: 'Oslo', q: 'Q1', chg: -1.8 },
  { city: 'Oslo', q: 'Q2', chg: 0.0 },
  { city: 'Oslo', q: 'Q3', chg: null },
  { city: 'Oslo', q: 'Q4', chg: 1.9 },
  { city: 'Lima', q: 'Q1', chg: 0.05 },
  { city: 'Lima', q: 'Q2', chg: null },
  { city: 'Lima', q: 'Q3', chg: -0.9 },
  { city: 'Lima', q: 'Q4', chg: 1.4 },
  { city: 'Kyoto', q: 'Q1', chg: -1.3 },
  { city: 'Kyoto', q: 'Q2', chg: 0.1 },
  { city: 'Kyoto', q: 'Q3', chg: 2.1 },
  { city: 'Kyoto', q: 'Q4', chg: null },
  { city: 'Cairo', q: 'Q1', chg: null },
  { city: 'Cairo', q: 'Q2', chg: -0.05 },
  { city: 'Cairo', q: 'Q3', chg: 1.1 },
  { city: 'Cairo', q: 'Q4', chg: 2.3 },
];

const CASE6_FLINT: ChartAssemblyInput = {
  data: { values: MISSING_ROWS },
  semantic_types: {
    city: 'City',
    q: 'Quarter',
    chg: { semanticType: 'Temperature', divergingMidpoint: 0 },
  },
  chart_spec: {
    chartType: 'Heatmap',
    title: 'Flint default (null cells look like ~0°C center)',
    encodings: { x: 'q', y: 'city', color: 'chg' },
    canvasSize: { width: 420, height: 230 },
  },
};

const CASE6_SKILL_VL = {
  width: 300,
  height: 170,
  title: { text: 'Skill: distinct missing-value fill + bordered center', fontSize: 12, anchor: 'start' },
  data: { values: MISSING_ROWS },
  layer: [
    {
      mark: { type: 'rect', stroke: '#d1d5db', strokeWidth: 0.8 },
      encoding: {
        x: { field: 'q', type: 'ordinal', title: null, axis: { labelAngle: 0 } },
        y: { field: 'city', type: 'ordinal', title: null },
        color: {
          condition: { test: 'datum.chg === null', value: '#cfd4dc' },
          field: 'chg',
          type: 'quantitative',
          scale: { scheme: 'blueorange', domain: [-2.4, 2.4], domainMid: 0 },
          legend: { title: 'Anomaly (°C)' },
        },
        tooltip: [{ field: 'city' }, { field: 'q' }, { field: 'chg' }],
      },
    },
    {
      transform: [{ filter: 'datum.chg === null' }],
      mark: { type: 'text', text: 'N/A', fontSize: 10, color: '#4b5563', fontWeight: 600 },
      encoding: {
        x: { field: 'q', type: 'ordinal' },
        y: { field: 'city', type: 'ordinal' },
      },
    },
  ],
};

// ---------------------------------------------------------------------------
// Case 7: Grouped qualitative & seed-color perceptual collision
// ---------------------------------------------------------------------------

const GROUPED_ROWS = [
  { group: 'Cloud', sub: 'Cloud · Compute', rev: 42 },
  { group: 'Cloud', sub: 'Cloud · Storage', rev: 28 },
  { group: 'Cloud', sub: 'Cloud · Network', rev: 19 },
  { group: 'AI', sub: 'AI · Inference', rev: 36 },
  { group: 'AI', sub: 'AI · Training', rev: 24 },
  { group: 'AI', sub: 'AI · Agents', rev: 17 },
  { group: 'Edge', sub: 'Edge · IoT', rev: 21 },
  { group: 'Edge', sub: 'Edge · Mobile', rev: 15 },
  { group: 'Edge', sub: 'Edge · POS', rev: 11 },
];

const GROUPED_ORDER = GROUPED_ROWS.map((r) => r.sub);

const CASE7_FLINT_GROUPED: ChartAssemblyInput = {
  data: { values: GROUPED_ROWS },
  semantic_types: { sub: 'Category', rev: 'Amount' },
  chart_spec: {
    chartType: 'Bar Chart',
    title: 'Flint default (flat tableau10 hides parent groups)',
    encodings: {
      y: { field: 'sub', sortBy: JSON.stringify(GROUPED_ORDER) },
      x: 'rev',
      color: { field: 'sub', sortBy: JSON.stringify(GROUPED_ORDER) },
    },
    canvasSize: { width: 420, height: 270 },
  },
};

const CASE7_SKILL_GROUPED: ChartAssemblyInput = {
  data: { values: GROUPED_ROWS },
  semantic_types: { sub: 'Category', rev: 'Amount' },
  chart_spec: {
    chartType: 'Bar Chart',
    title: 'Skill qualitative.grouped (3 hue families × 3 shades)',
    encodings: {
      y: { field: 'sub', sortBy: JSON.stringify(GROUPED_ORDER) },
      x: 'rev',
      color: {
        field: 'sub',
        sortBy: JSON.stringify(GROUPED_ORDER),
        colors: {
          'Cloud · Compute': '#1f5aa6',
          'Cloud · Storage': '#4f86c6',
          'Cloud · Network': '#9ac0e6',
          'AI · Inference': '#c85a17',
          'AI · Training': '#e68a3e',
          'AI · Agents': '#f5be84',
          'Edge · IoT': '#1f7a5c',
          'Edge · Mobile': '#52a687',
          'Edge · POS': '#9bd3bc',
        },
      },
    },
    canvasSize: { width: 420, height: 270 },
  },
};

const SEED_ROWS = [
  { brand: 'Brand A (locked #1f77b4)', share: 34 },
  { brand: 'Brand B', share: 28 },
  { brand: 'Brand C', share: 21 },
  { brand: 'Brand D', share: 17 },
];

const CASE7_SEED_FIXED: ChartAssemblyInput = {
  data: { values: SEED_ROWS },
  semantic_types: { brand: 'Category', share: 'Percentage' },
  chart_spec: {
    chartType: 'Bar Chart',
    title: 'Unthemed: locking #1f77b4 now skips tableau10 #4c78a8',
    encodings: {
      x: 'brand',
      y: 'share',
      color: { field: 'brand', colors: { 'Brand A (locked #1f77b4)': '#1f77b4' } },
    },
    canvasSize: { width: 420, height: 230 },
  },
};

const SEED_THEMED_ROWS = [
  { brand: 'Brand A (locked #d62728)', share: 34 },
  { brand: 'Brand B', share: 28 },
  { brand: 'Brand C', share: 21 },
  { brand: 'Brand D', share: 17 },
];

const CASE7_SEED_THEMED: ChartAssemblyInput = {
  data: { values: SEED_THEMED_ROWS },
  semantic_types: { brand: 'Category', share: 'Percentage' },
  chart_spec: {
    chartType: 'Bar Chart',
    title: 'Themed (economist): locking #d62728 skips near-red #e3120b',
    encodings: {
      x: 'brand',
      y: 'share',
      color: { field: 'brand', colors: { 'Brand A (locked #d62728)': '#d62728' } },
    },
    canvasSize: { width: 420, height: 230 },
  },
  theme_spec: 'economist',
};

// ---------------------------------------------------------------------------
// Case 8: Data-aware assignment & context-preserving highlight
// ---------------------------------------------------------------------------

const CLUSTER_CENTERS = [
  { cls: 'Alpha', cx: 22, cy: 62 },
  { cls: 'Beta', cx: 34, cy: 56 },
  { cls: 'Gamma', cx: 52, cy: 66 },
  { cls: 'Delta', cx: 58, cy: 40 },
  { cls: 'Epsilon', cx: 30, cy: 30 },
  { cls: 'Zeta', cx: 74, cy: 58 },
] as const;

// Deterministic pseudo-random scatter around each cluster center
const SCATTER_ROWS = CLUSTER_CENTERS.flatMap(({ cls, cx, cy }, ci) =>
  Array.from({ length: 14 }, (_, i) => {
    const a = ((ci * 17 + i * 29) % 360) * (Math.PI / 180);
    const r = 2.5 + ((ci * 7 + i * 11) % 9);
    return {
      cls,
      x: Math.round((cx + Math.cos(a) * r) * 10) / 10,
      y: Math.round((cy + Math.sin(a) * r) * 10) / 10,
    };
  }),
);

// Alphabetical assignment puts visually close blue/teal or orange/yellow on touching clusters (Alpha & Beta).
const ALPHABETICAL_COLORS: Record<string, string> = {
  Alpha: '#4c78a8',
  Beta: '#72b7b2',
  Delta: '#e45756',
  Epsilon: '#f58518',
  Gamma: '#54a24b',
  Zeta: '#b279a2',
};

// Proximity-aware assignment gives touching clusters (Alpha/Beta, Gamma/Zeta) maximally separated hues,
// and pairs each with a muted-yet-identifiable de-emphasis color (instead of uniform 0.15 opacity).
const HIGHLIGHT_PAIRS: Record<string, { focus: string; muted: string }> = {
  Alpha: { focus: '#1f5aa6', muted: '#adc3de' },
  Beta: { focus: '#d95f02', muted: '#ecc09f' },
  Gamma: { focus: '#2a9d5c', muted: '#aed8be' },
  Delta: { focus: '#c92a42', muted: '#e5adb6' },
  Epsilon: { focus: '#7b4ea3', muted: '#cbb8dc' },
  Zeta: { focus: '#b58900', muted: '#e4d49e' },
};

const CLASSES = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'] as const;

const TOC_ITEMS: { id: string; label: string }[] = [
  { id: 'matrix', label: 'Comparison matrix' },
  { id: 'case-cyclic', label: 'Done: Cyclic colour' },
  { id: 'case-seed-dedup', label: 'Done: Seed deduplication' },
  { id: 'case-ordered-cat', label: 'Ordered categories' },
  { id: 'case-asymmetric-div', label: 'Asymmetric diverging' },
  { id: 'case-multi-seq', label: 'Multi-sequential' },
  { id: 'case-seq-sub', label: 'Sequential sub-families' },
  { id: 'case-missing-bg', label: 'Missing values & center' },
  { id: 'case-grouped-qual', label: 'Grouped qualitative' },
  { id: 'case-assign-highlight', label: 'Assignment & highlight' },
];

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function CaseSection({
  id,
  title,
  status,
  layer,
  summary,
  takeaway,
  children,
}: {
  id: string;
  title: string;
  status: 'covered' | 'partial' | 'gap';
  layer: 'prompt' | 'compiler' | 'both';
  summary: string;
  takeaway: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="color-audit-case">
      <div className="color-audit-case-head">
        <h2>{title}</h2>
        <div className="color-audit-tags">
          <span className={`color-audit-badge ${status}`}>
            {status === 'gap' ? 'Gap in Flint' : status === 'partial' ? 'Partial in Flint' : 'Covered'}
          </span>
          <span className={`color-audit-badge layer-${layer}`}>
            {layer === 'both' ? 'Prompt + Compiler' : layer === 'prompt' ? 'Prompt' : 'Compiler'}
          </span>
        </div>
      </div>
      <p className="color-audit-summary">{summary}</p>
      {children}
      <p className="color-audit-takeaway">
        <strong>What Flint can learn: </strong>
        {takeaway}
      </p>
    </section>
  );
}

export function ColorAuditLab() {
  const [focusedClass, setFocusedClass] = useState<string>('Alpha');
  const [cyclicScheme, setCyclicScheme] = useState<string>('horizon');

  const cyclicDirection = useMemo(() => withCyclicScheme(CASE2_DIRECTION, cyclicScheme), [cyclicScheme]);
  const cyclicDirectionSubset = useMemo(() => withCyclicScheme(CASE2_DIRECTION_SUBSET, cyclicScheme), [cyclicScheme]);
  const cyclicHour = useMemo(() => withCyclicScheme({
    ...CASE2_HOUR,
    chart_spec: { ...CASE2_HOUR.chart_spec, title: `Hour of day (24h, ${cyclicScheme})`, encodings: { ...CASE2_HOUR.chart_spec.encodings, color: 'hour' } },
  }, cyclicScheme), [cyclicScheme]);
  const cyclicMonth = useMemo(() => withCyclicScheme(CASE2_MONTH, cyclicScheme), [cyclicScheme]);
  const cyclicDay = useMemo(() => withCyclicScheme(CASE2_DAY, cyclicScheme), [cyclicScheme]);
  const cyclicDoy = useMemo(() => withCyclicScheme(CASE2_DOY, cyclicScheme), [cyclicScheme]);
  const cyclicAngleCont = useMemo(() => withCyclicScheme(CASE2_ANGLE_CONT, cyclicScheme), [cyclicScheme]);
  const cyclicAngleBinned = useMemo(() => withCyclicScheme(CASE2_ANGLE_BINNED, cyclicScheme), [cyclicScheme]);

  const opacityDimSpec = useMemo(() => ({
    width: 340,
    height: 220,
    title: { text: `Flint-style focus: uniform opacity 0.18 (${focusedClass})`, fontSize: 12, anchor: 'start' },
    data: { values: SCATTER_ROWS },
    mark: { type: 'circle', size: 64 },
    encoding: {
      x: { field: 'x', type: 'quantitative', scale: { domain: [8, 90] } },
      y: { field: 'y', type: 'quantitative', scale: { domain: [14, 82] } },
      color: {
        field: 'cls',
        type: 'nominal',
        scale: { domain: [...CLASSES], range: CLASSES.map((c) => ALPHABETICAL_COLORS[c]) },
        legend: { title: 'Cluster' },
      },
      opacity: {
        condition: { test: `datum.cls === '${focusedClass}'`, value: 1 },
        value: 0.18,
      },
    },
  }), [focusedClass]);

  const contextHighlightSpec = useMemo(() => ({
    width: 340,
    height: 220,
    title: { text: `Skill .assignment() + .highlight() (${focusedClass})`, fontSize: 12, anchor: 'start' },
    data: { values: SCATTER_ROWS },
    mark: { type: 'circle', size: 64 },
    encoding: {
      x: { field: 'x', type: 'quantitative', scale: { domain: [8, 90] } },
      y: { field: 'y', type: 'quantitative', scale: { domain: [14, 82] } },
      color: {
        field: 'cls',
        type: 'nominal',
        scale: {
          domain: [...CLASSES],
          range: CLASSES.map((c) => (c === focusedClass ? HIGHLIGHT_PAIRS[c].focus : HIGHLIGHT_PAIRS[c].muted)),
        },
        legend: { title: 'Cluster' },
      },
      stroke: {
        condition: { test: `datum.cls === '${focusedClass}'`, value: '#111827' },
        value: null,
      },
      strokeWidth: {
        condition: { test: `datum.cls === '${focusedClass}'`, value: 1.2 },
        value: 0,
      },
    },
  }), [focusedClass]);

  return (
    <div className="dev-page color-audit">
      <header className="dev-page-heading">
        <h1>Colour decision audit: chart-color-audit vs. Flint</h1>
        <p className="color-audit-lead">
          Comparing the <code>chart-color-audit</code> skill decision tree against Flint’s authoring skill
          (<code>agent-skills/flint-chart-author/SKILL.md</code>) and compiler (<code>field-semantics</code>,{' '}
          <code>color-decisions</code>, <code>color-controls</code>, <code>color-classes</code>, <code>value-colors</code>).
          Each case renders Flint’s live output beside the skill’s recommended path.
        </p>
        <nav className="color-audit-toc" aria-label="Jump to case">
          {TOC_ITEMS.map((item) => (
            <button key={item.id} type="button" onClick={() => scrollToSection(item.id)}>
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      <section id="matrix">
        <div className="color-audit-matrix-wrap">
          <table className="color-audit-matrix">
            <thead>
              <tr>
                <th>Decision area</th>
                <th>chart-color-audit skill</th>
                <th>Flint prompt (SKILL.md)</th>
                <th>Flint compiler today</th>
                <th>Status</th>
                <th>Where to act</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX.map((row) => (
                <tr key={row.topic}>
                  <td>
                    {row.caseId ? (
                      <button
                        type="button"
                        className="color-audit-link-btn"
                        onClick={() => scrollToSection(row.caseId!)}
                      >
                        {row.topic}
                      </button>
                    ) : (
                      <strong>{row.topic}</strong>
                    )}
                  </td>
                  <td>{row.skill}</td>
                  <td>{row.flintPrompt}</td>
                  <td>{row.flintCompiler}</td>
                  <td>
                    <span className={`color-audit-badge ${row.status}`}>{row.status}</span>
                  </td>
                  <td>
                    <span className={`color-audit-badge layer-${row.takeawayLayer}`}>
                      {row.takeawayLayer === 'both' ? 'Prompt + Compiler' : row.takeawayLayer}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="color-audit-divider" role="separator">
        <span>Implemented</span>
      </div>

      <CaseSection
        id="case-cyclic"
        title="1. Cyclic fields (Direction, Hour, Month, Day + custom continuous)"
        status="covered"
        layer="both"
        summary="Discrete cyclic types (Direction, Month, Quarter, Week, Day, Hour) auto-emit the editorial horizon cyclic loop when the cycle wraps (≥ 4 values and largest circular gap < 50%) and fall back to categorical colours on incomplete arcs like N & W only or Jan–Mar. For continuous wrap-around measures (angles, day of year, phase), agents can customize directly with scheme + domain (+ optional bins)."
        takeaway="Compare the four cyclic schemes below across all cyclic types, and notice how N & W only (incomplete cycle) drops back to crisp categorical blue/orange while N, E, S, NW (wrapping all 4 quadrants) stays cyclic at its true wheel phase."
      >
        <div className="color-audit-controls">
          <span>Cyclic scheme:</span>
          {CYCLIC_PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              className={cyclicScheme === p.id ? 'is-active' : undefined}
              onClick={() => setCyclicScheme(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="color-audit-swatches">
          {CYCLIC_PALETTES.find((p) => p.id === cyclicScheme)?.stops.map((hex, i) => (
            <span key={i} className="color-audit-swatch">
              <i style={{ background: hex }} />
              {hex}
            </span>
          ))}
        </div>
        <div className="color-audit-grid cols-3">
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Direction (8 bearings)</span>
            </div>
            <p className="color-audit-panel-note">
              <code>dir: &apos;Direction&apos;</code> samples <code>{cyclicScheme}</code> at <code>0/8 … 7/8</code>: N and NW stay adjacent.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicDirection} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Wrapping subset (N, E, S, NW)</span>
            </div>
            <p className="color-audit-panel-note">
              4 quadrants covered (max gap 3/8 &lt; 50%): stays cyclic and keeps NW at <code>7/8</code> next to N.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicDirectionSubset} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Incomplete cycle (N &amp; W only)</span>
            </div>
            <p className="color-audit-panel-note">
              Only 2 bearings present (&lt; 4): falls back to categorical <code>tableau10</code> for maximum contrast instead of two adjacent wheel shades.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE2_DIRECTION_INCOMPLETE} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Hour of day (diurnal)</span>
            </div>
            <p className="color-audit-panel-note">
              <code>hour: &apos;Hour&apos;</code> wraps 23:00 seamlessly into 00:00 (24 half-open steps).
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicHour} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Month of year (seasonal)</span>
            </div>
            <p className="color-audit-panel-note">
              <code>month: &apos;Month&apos;</code> wraps Dec into Jan smoothly instead of jumping yellow → purple on viridis.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicMonth} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Day of week (weekly)</span>
            </div>
            <p className="color-audit-panel-note">
              <code>day: &apos;Day&apos;</code> samples 7 half-open steps around the wheel so Sun connects back to Mon.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicDay} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Continuous day of year (custom)</span>
            </div>
            <p className="color-audit-panel-note">
              Explicit <code>scheme: &apos;{cyclicScheme}&apos;, domain: [1, 366]</code> on generic <code>Quantity</code>.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicDoy} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Continuous 0°–360° (custom)</span>
            </div>
            <p className="color-audit-panel-note">
              Explicit <code>scheme: &apos;{cyclicScheme}&apos;, domain: [0, 360]</code> on a terrain slope-aspect grid.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicAngleCont} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Stepped 0°–360° (bins: 8)</span>
            </div>
            <p className="color-audit-panel-note">
              Explicit <code>scheme: &apos;{cyclicScheme}&apos;, domain: [0, 360], bins: 8</code> — half-open 45° sectors without seam duplication.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={cyclicAngleBinned} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-seed-dedup"
        title="2. Seed-color perceptual deduplication (colors locking)"
        status="covered"
        layer="compiler"
        summary="Previously, binding a category colour via colors only skipped exact hex matches, so locking #1f77b4 still assigned tableau10's near-identical #4c78a8 to the next bar. Both unthemed (value-colors.ts) and themed (theme/ground.ts) pipelines now filter out palette candidates within OKLab ΔE < 0.12 of any locked or role ink."
        takeaway="Locked brand colours (e.g. #1f77b4 or #d62728) now automatically skip near-duplicate hues in both unthemed and themed palettes, keeping adjacent categories cleanly separated."
      >
        <div className="color-audit-grid">
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Unthemed (live Flint fix)</span>
            </div>
            <p className="color-audit-panel-note">
              Locking <code>#1f77b4</code> skips <code>tableau10</code>&apos;s <code>#4c78a8</code> (OKLab ΔE ≈ 0.048), so Brand B gets orange <code>#f58518</code>.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE7_SEED_FIXED} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Themed: economist (live Flint fix)</span>
            </div>
            <p className="color-audit-panel-note">
              Locking <code>#d62728</code> skips Economist&apos;s near-red <code>#e3120b</code> so no second red appears on the chart.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE7_SEED_THEMED} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <div className="color-audit-divider" role="separator">
        <span>Under consideration</span>
      </div>

      <CaseSection
        id="case-ordered-cat"
        title="3. Ordered discrete labels (Low / Medium / High)"
        status="gap"
        layer="both"
        summary="The skill states that cardinality and storage type never decide the color family: three labels 'Low / Medium / High' take ordered.sequential.stepped, whereas 'Product A / B / C' take qualitative.distinct. In Flint, string fields typed as Category or Status always get tableau10 even when sortBy declares an explicit order."
        takeaway="Add an ordered discrete semantic type (or respect ordinal/ordered severity & Likert hints in field-semantics) so ordered labels default to a stepped sequential ramp instead of nominal hues, and document this distinction in SKILL.md."
      >
        <div className="color-audit-grid">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint today</span>
            </div>
            <p className="color-audit-panel-note">
              <code>severity: &apos;Category&apos;</code> with <code>sortBy: [&quot;Low&quot;,&quot;Medium&quot;,&quot;High&quot;]</code> still compiles to qualitative <code>tableau10</code>.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE1_FLINT} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill recommendation</span>
            </div>
            <p className="color-audit-panel-note">
              <code>ordered.sequential.single_hue.stepped</code> preserves monotonic lightness from Low → High.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE1_SKILL} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-asymmetric-div"
        title="4. Asymmetric diverging ranges ([-1, 50] around 0)"
        status="partial"
        layer="both"
        summary="Flint's symmetric continuous scale keeps magnitude honest but washes [-0.9, -0.2] into near-white; uniform-step bins: 5 puts all negatives in [-20, 0] and loses fine positive steps. The skill's task-driven rule lets classification views use asymmetric, non-uniform stepped tiers (e.g. <0, 0, 0–5, 5–20, 20–50)."
        takeaway="Flint's roundColorClasses already supports asymmetric class counts on either side of the pivot (a strength!). Consider letting authors pass explicit break arrays (e.g. bins: [0, 5, 20]) and documenting the three asymmetric-diverging task choices in SKILL.md."
      >
        <div className="color-audit-grid cols-3">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint continuous</span>
            </div>
            <p className="color-audit-panel-note">
              Authentic symmetric strength about <code>0</code>, clipped to nearest outward stops <code>[-10, 50]</code> via <code>extent: [0.4, 1]</code> with crisp <code>[lo, mid, hi]</code> labels (<code>-10 · 0 · 50</code>).
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE3_FLINT_CONT} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint bins: 5</span>
            </div>
            <p className="color-audit-panel-note">
              <code>roundColorClasses</code> uses a uniform step, making the negative side clearer while keeping equal-width bins.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE3_FLINT_BINS} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill asymmetric stepped</span>
            </div>
            <p className="color-audit-panel-note">
              Side-specific tiers: one clear negative bin <code>&lt;0</code>, neutral <code>0</code>, and 3 positive tiers (<code>0–5</code>, <code>5–20</code>, <code>&gt;20</code>).
            </p>
            <div className="color-audit-chart">
              <VegaLiteView spec={CASE3_SKILL_STEPPED_VL} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-multi-seq"
        title="5. Multi-sequential (ocean bathymetry vs. land elevation)"
        status="gap"
        layer="both"
        summary="When a boundary separates two distinct regimes that each read low → high (depth below 0m vs. height above 0m), a standard diverging ramp makes the coastline fade to an ambiguous pale grey. The skill models this as ordered.multi_sequential with two independent sequential ramps meeting at the boundary."
        takeaway="Neither Flint's spec nor its prompt can express a piecewise multi-sequential scale (distinct ramps on either side of a threshold). Supporting piecewise stops/domain or a multi-sequential recipe would unlock bathymetry, elevation, and regime-change maps."
      >
        <div className="color-audit-grid">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint diverging (mid: 0)</span>
            </div>
            <p className="color-audit-panel-note">
              Treats -40m ocean and +40m land as pale neutral near 0, blurring the shoreline.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE4_FLINT_DIV} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill multi_sequential</span>
            </div>
            <p className="color-audit-panel-note">
              Sharp shoreline boundary at 0m: sequential ocean blues below, sequential land greens → browns above.
            </p>
            <div className="color-audit-chart">
              <VegaLiteView spec={CASE4_SKILL_MULTISEQ_VL} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-seq-sub"
        title="6. Sequential sub-families: single-hue vs. multi-hue vs. turbo"
        status="partial"
        layer="prompt"
        summary="Flint defaults Heatmaps to single-hue blues regardless of task, and its prompt doesn't explain when to switch. On a surface with subtle local ripples over a smooth peak, single-hue blues shows global magnitude cleanly, viridis helps read intermediate bands, and turbo reveals the fine texture (at the cost of non-monotonic lightness)."
        takeaway="Flint already accepts scheme: 'blues' | 'viridis' | 'turbo'. Adding concise task-based guidance to SKILL.md (single-hue for clean order, multi-hue for band reading, turbo only for local texture exploration with caveat) is an immediate low-cost win."
      >
        <div className="color-audit-grid cols-3">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">single_hue (Flint default)</span>
            </div>
            <p className="color-audit-panel-note">Clean lightness order; subtle ripples are muted.</p>
            <div className="color-audit-chart">
              <FlintView spec={CASE5_BLUES} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">multi_hue (viridis)</span>
            </div>
            <p className="color-audit-panel-note">Perceptually monotonic lightness + hue cues for intermediate bands.</p>
            <div className="color-audit-chart">
              <FlintView spec={CASE5_VIRIDIS} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">rainbow_like (turbo)</span>
            </div>
            <p className="color-audit-panel-note">Highlights local ripples clearly; warn that equal steps look unequal in lightness.</p>
            <div className="color-audit-chart">
              <FlintView spec={CASE5_TURBO} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-missing-bg"
        title="7. Missing values (null) vs. diverging center on white canvas"
        status="partial"
        layer="compiler"
        summary="Flint handles dark-theme contrast well and gives categorical 'Missing'/'N/A' values a role ink, but on a light-canvas diverging heatmap, null cells disappear into the white background right next to pale #f2f0eb zero cells."
        takeaway="Detect null/missing values on quantitative color channels (Heatmap, Choropleth, Calendar) and render an explicit, background-contrasting missing-value fill (and legend swatch) so '0' and 'no data' never collide."
      >
        <div className="color-audit-grid">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint today</span>
            </div>
            <p className="color-audit-panel-note">
              4 cells are <code>null</code> (Oslo Q3, Lima Q2, Kyoto Q4, Cairo Q1) and 4 are near <code>0°C</code> — nearly indistinguishable.
            </p>
            <div className="color-audit-chart">
              <FlintView spec={CASE6_FLINT} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill recommendation</span>
            </div>
            <p className="color-audit-panel-note">
              Missing cells take a distinct cool-grey fill + <code>N/A</code> label; cell borders separate the pale zero center from the white canvas.
            </p>
            <div className="color-audit-chart">
              <VegaLiteView spec={CASE6_SKILL_VL} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-grouped-qual"
        title="8. Grouped qualitative palettes (parent hue × child shade)"
        status="gap"
        layer="compiler"
        summary="9 subcategories under 3 parent groups (Cloud, AI, Edge) get flat tableau10 instead of 3 hue families × 3 lightness shades, hiding the parent-child hierarchy."
        takeaway="Consider a grouped palette option when categories carry a parent-child hierarchy (e.g. group hues × shade steps)."
      >
        <div className="color-audit-grid">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint today (flat tableau10)</span>
            </div>
            <p className="color-audit-panel-note">Parent groups (Cloud, AI, Edge) share no hue family.</p>
            <div className="color-audit-chart">
              <FlintView spec={CASE7_FLINT_GROUPED} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill qualitative.grouped</span>
            </div>
            <p className="color-audit-panel-note">Blue = Cloud, Orange = AI, Green = Edge; lightness distinguishes subcategories.</p>
            <div className="color-audit-chart">
              <FlintView spec={CASE7_SKILL_GROUPED} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>

      <CaseSection
        id="case-assign-highlight"
        title="9. Data-aware assignment & context-preserving highlight"
        status="gap"
        layer="compiler"
        summary="In multiclass scatter plots, alphabetical color assignment can place similar hues on spatially adjacent clusters (Alpha #4c78a8 next to Beta #72b7b2), and uniform low-opacity dimming washes all unselected clusters into a faint blur. The skill pairs proximity-aware .assignment() with .highlight() (dedicated focus/muted color pairs)."
        takeaway="Even without a full Palettailor solver, Flint's interaction layer could compute OKLCH desaturated/lightened muted pairs (preserving hue identity and background contrast) instead of a fixed low opacity, and optionally permute categorical palettes to separate overlapping scatter clusters."
      >
        <div className="color-audit-controls">
          <span>Focus cluster:</span>
          {CLASSES.map((c) => (
            <button
              key={c}
              type="button"
              className={focusedClass === c ? 'is-active' : undefined}
              onClick={() => setFocusedClass(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="color-audit-swatches">
          {CLASSES.map((c) => (
            <span key={c} className="color-audit-swatch">
              <i style={{ background: HIGHLIGHT_PAIRS[c].focus }} />
              <i style={{ background: HIGHLIGHT_PAIRS[c].muted }} />
              {c}
            </span>
          ))}
        </div>
        <div className="color-audit-grid">
          <div className="color-audit-panel is-flint">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Flint-style order + opacity dimming</span>
            </div>
            <p className="color-audit-panel-note">
              Alphabetical palette puts blue &amp; teal on neighboring Alpha/Beta; <code>opacity: 0.18</code> washes out dimmed cluster identity.
            </p>
            <div className="color-audit-chart">
              <VegaLiteView spec={opacityDimSpec} renderer="svg" />
            </div>
          </div>
          <div className="color-audit-panel is-skill">
            <div className="color-audit-panel-head">
              <span className="color-audit-panel-title">Skill .assignment() + .highlight()</span>
            </div>
            <p className="color-audit-panel-note">
              Adjacent clusters get distant hues (blue vs. orange); muted pairs stay readable and distinguishable in context.
            </p>
            <div className="color-audit-chart">
              <VegaLiteView spec={contextHighlightSpec} renderer="svg" />
            </div>
          </div>
        </div>
      </CaseSection>
    </div>
  );
}
