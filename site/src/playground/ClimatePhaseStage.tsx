import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import type { ChartAssemblyInput } from 'flint-chart';
import {
  clickTrigger,
  dragTrigger,
  externalInteraction,
  navigationTrigger,
  type CanvasInteractionDef,
  type ChartUpdate,
  type FlintInteractionEventDetail,
  type InteractionDef,
  type InteractiveChartSurface,
} from 'flint-chart/interactive';
import { FlintChart, type FlintChartHandle } from 'flint-chart/react';
import { withHouseId } from '../shared/test-case-utils';
import { ScaleToFit } from '../components/ScaleToFit';
import { CLIMATE_CITIES, CLIMATE_MONTHS, type ClimateCity } from './climate-phase-data';
import './interaction-candidates.css';

const MARK_CLICK_ID = 'climate-phase-city-mark';
const LEGEND_CLICK_ID = 'climate-phase-city-legend';
const TRAJECTORY_ID = 'climate-phase-trajectory';
const PLAYBACK_ID = 'climate-phase-playback';
const VIEWPORT_ID = 'climate-phase-viewport';

// No pan or zoom gesture: the source only lets the host's updates hold the fixed frame.
const VIEWPORT: CanvasInteractionDef = {
  id: VIEWPORT_ID,
  eventSource: navigationTrigger({ pan: false, zoom: false, reset: [] }),
  affordances: {},
  handle() {
    return null;
  },
};

const MARK_CLICK: CanvasInteractionDef = {
  id: MARK_CLICK_ID,
  eventSource: { ...clickTrigger, defaultAssistDistance: 12 },
  affordances: { mark: { cursor: 'activate', hover: 'target' } },
  handle() {
    return null;
  },
};

const LEGEND_CLICK: CanvasInteractionDef = {
  id: LEGEND_CLICK_ID,
  eventSource: clickTrigger,
  affordances: { 'legend-item': { cursor: 'activate', hover: 'cohort' } },
  handle() {
    return null;
  },
};

type ClimateFrame = {
  phase: number;
  temperature: number;
  precipitation: number;
};

function wrapPhase(phase: number) {
  return ((phase % 12) + 12) % 12;
}

function frameAt(city: ClimateCity, phase: number): ClimateFrame {
  const wrapped = wrapPhase(phase);
  const lower = Math.floor(wrapped);
  const upper = (lower + 1) % 12;
  const t = wrapped - lower;
  return {
    phase: wrapped,
    temperature: city.temperature[lower] + (city.temperature[upper] - city.temperature[lower]) * t,
    precipitation: city.precipitation[lower] + (city.precipitation[upper] - city.precipitation[lower]) * t,
  };
}

function monthLabel(phase: number) {
  const wrapped = wrapPhase(phase);
  const month = Math.floor(wrapped);
  const day = Math.min(28, Math.floor((wrapped - month) * 30) + 1);
  return day === 1 ? CLIMATE_MONTHS[month] : `${CLIMATE_MONTHS[month]} ${day}`;
}

function chartRow(city: ClimateCity, frame: ClimateFrame, order = frame.phase) {
  return {
    City: city.name,
    Phase: order,
    Month: monthLabel(frame.phase),
    Temperature: frame.temperature,
    Precipitation: frame.precipitation,
  };
}

function snapshotRows(phase: number) {
  return CLIMATE_CITIES.map((city) => chartRow(city, frameAt(city, phase)));
}

function trajectoryRows(city: ClimateCity) {
  return Array.from({ length: 13 }, (_, phase) => chartRow(city, frameAt(city, phase), phase));
}

// One fixed frame for every city and month: the chart's own domain fits only the first frame, and
// a frame update re-fits it, so the axes would jump and the loops would leave the plot.
const CLIMATE_BOX = { x: [-5, 30] as [number, number], y: [0, 7] as [number, number] };

function trajectoryOverlayUpdate(city: ClimateCity, phase: number): ChartUpdate {
  const rows = trajectoryRows(city);
  const box = CLIMATE_BOX;
  return {
    id: TRAJECTORY_ID,
    ops: [
      { op: 'set-viewport' as const, axes: 'xy' as const, value: box },
      {
        op: 'set-overlay' as const,
        name: 'active-month',
        value: {
          mark: 'text' as const,
          role: 'month-watermark',
          data: { values: [{ Temperature: box.x[1], Precipitation: box.y[1], Month: monthLabel(phase) }] },
          encodings: {
            x: { field: 'Temperature' },
            y: { field: 'Precipitation' },
            text: { field: 'Month' },
          },
          style: {
            fill: '#69737d', fontSize: 92, fontWeight: 'bold', opacity: 0.1, stroke: 'none',
            textAlign: 'end', dx: -8, dy: 72,
          },
        },
      },
      {
        op: 'set-overlay' as const,
        name: 'trajectory',
        value: {
          mark: 'line' as const,
          role: 'trajectory',
          interactive: true,
          projectable: true,
          data: { values: rows },
          encodings: {
            x: { field: 'Temperature' },
            y: { field: 'Precipitation' },
            order: { field: 'Phase' },
            color: { field: 'City' },
          },
          style: { strokeWidth: 2.5, opacity: 0.78 },
        },
      },
      {
        op: 'set-overlay' as const,
        name: 'trajectory-months',
        value: {
          mark: 'text' as const,
          role: 'trajectory-label',
          data: { values: rows.slice(0, 12) },
          encodings: {
            x: { field: 'Temperature' },
            y: { field: 'Precipitation' },
            color: { field: 'City' },
            text: { field: 'Month' },
          },
          style: { dx: 7, dy: -5, textAlign: 'start', fontSize: 10, opacity: 0.68 },
        },
      },
    ],
  };
}

function trajectoryFrameUpdate(city: ClimateCity, phase: number): ChartUpdate {
  return {
    id: TRAJECTORY_ID,
    ops: [
      ...trajectoryOverlayUpdate(city, phase).ops,
      { op: 'set-data', source: 'main', value: { rows: snapshotRows(phase) } },
    ],
  };
}

function cityFromPoint(detail: FlintInteractionEventDetail) {
  if (detail.event.target?.visual.role !== 'symbol') return null;
  const element = detail.event.target.elements[0];
  const row = (element?.records?.[0] ?? element?.value) as Record<string, unknown> | undefined;
  return typeof row?.City === 'string' ? row.City : null;
}

function cityFromLegend(detail: FlintInteractionEventDetail) {
  if (detail.event.target?.visual.role !== 'legend-item') return null;
  const value = detail.event.target.elements[0]?.value as {
    field?: unknown;
    domain?: { kind?: unknown; value?: unknown };
  } | undefined;
  return value?.field === 'City' && value.domain?.kind === 'value' && typeof value.domain.value === 'string'
    ? value.domain.value
    : null;
}

function chartInput(): ChartAssemblyInput {
  return {
    data: { values: snapshotRows(0) },
    semantic_types: {
      City: 'City',
      Temperature: { semanticType: 'Temperature', unit: '°C', intrinsicDomain: [-5, 30] },
      Precipitation: { semanticType: 'Quantity', intrinsicDomain: [0, 7] },
    },
    field_display_names: {
      Temperature: 'Temperature (°C)',
      Precipitation: 'Precipitation (mm/day)',
    },
    theme_spec: {
      extends: 'datawrapper',
      geometry: { point: { size: 180 } },
    },
    options: { addTooltips: false },
    chart_spec: {
      chartType: 'Scatter Plot',
      title: 'Seasonal climate phase portrait',
      encodings: { x: 'Temperature', y: 'Precipitation', color: 'City' },
      baseSize: { width: 900, height: 520 },
      canvasSize: { width: 900, height: 520 },
      chartProperties: { includeZero_x: false, includeZero_y: true },
    },
  };
}

const CHART_INPUT = chartInput();
export const READOUT_CHART_INPUT: ChartAssemblyInput = {
  ...CHART_INPUT,
  theme_spec: {
    extends: 'datawrapper',
    layout: { targetWidth: 640 },
    geometry: { point: { size: 90 } },
    type: {
      minSize: 10,
      headline: { size: 14 },
      axisLabel: { size: 10 },
      axisTitle: { size: 11 },
      keyLabel: { size: 10 },
      annotation: { size: 10 },
    },
  },
  chart_spec: {
    ...CHART_INPUT.chart_spec,
    // Tall enough for the headline, deck and key row above a near-square plot: Flint holds the drawing
    // within its canvas, so a 360 px canvas left the plot 223 px tall.
    baseSize: { width: 640, height: 480 },
    canvasSize: { width: 640, height: 480 },
  },
};

export function ClimatePhaseStage({ compact = false, height = compact ? 300 : 540, showReadout = false, hint, themeId }: { compact?: boolean; height?: number; showReadout?: boolean; hint?: string; themeId?: string | null } = {}) {
  const spec = useMemo(() => withHouseId(showReadout ? READOUT_CHART_INPUT : CHART_INPUT, themeId), [showReadout, themeId]);
  const [selectedCity, setSelectedCity] = useState('Seattle');
  const [activePhase, setActivePhase] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const selectedCityRef = useRef(selectedCity);
  const activePhaseRef = useRef(activePhase);
  selectedCityRef.current = selectedCity;
  activePhaseRef.current = activePhase;
  const chartRef = useRef<FlintChartHandle>(null);

  const interactions = useMemo<InteractionDef[]>(() => {
    const dragTrajectory: CanvasInteractionDef = {
      id: TRAJECTORY_ID,
      eventSource: dragTrigger(),
      affordances: { mark: { cursor: 'drag', hover: 'target' } },
      handle(event) {
        if (event.action !== 'drag') return null;
        if (event.phase === 'start') setIsPlaying(false);
        const record = event.target?.elements[0]?.records?.[0] ?? event.target?.elements[0]?.value;
        const targetCity = typeof record?.City === 'string' ? record.City : undefined;
        if (event.phase === 'start' && targetCity) {
          const city = CLIMATE_CITIES.find((candidate) => candidate.name === targetCity);
          if (!city) return null;
          selectedCityRef.current = city.name;
          setSelectedCity(city.name);
          return trajectoryOverlayUpdate(city, activePhaseRef.current);
        }

        const projection = event.geometry.projection;
        if (projection?.kind !== 'path') return null;
        const { segment } = projection;
        const start = Number(segment.start.value.Phase);
        const end = Number(segment.end.value.Phase);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
        const phase = wrapPhase(start + (end - start) * segment.t);
        const city = CLIMATE_CITIES.find((candidate) => candidate.name === selectedCityRef.current);
        if (!city) return null;
        activePhaseRef.current = phase;
        setActivePhase(phase);
        return trajectoryFrameUpdate(city, phase);
      },
    };

    const playback = externalInteraction<{ city: string; phase: number }>({
      id: PLAYBACK_ID,
      handle({ city: cityName, phase }) {
        const city = CLIMATE_CITIES.find((candidate) => candidate.name === cityName);
        if (!city) return null;
        selectedCityRef.current = city.name;
        activePhaseRef.current = wrapPhase(phase);
        setSelectedCity(city.name);
        setActivePhase(wrapPhase(phase));
        return trajectoryFrameUpdate(city, phase);
      },
    });

    return [MARK_CLICK, LEGEND_CLICK, VIEWPORT, dragTrajectory, playback];
  }, []);

  // Each mount restores the selected city's trajectory at the active phase.
  const handleRender = useCallback((surface: InteractiveChartSurface) => {
    const city = CLIMATE_CITIES.find((candidate) => candidate.name === selectedCityRef.current);
    if (city) void surface.applyUpdate(trajectoryFrameUpdate(city, activePhaseRef.current));
  }, []);

  const handleInteraction = useCallback((detail: FlintInteractionEventDetail) => {
    if (detail.event.phase !== 'commit') return;
    const cityName = cityFromLegend(detail) ?? cityFromPoint(detail);
    const city = CLIMATE_CITIES.find((candidate) => candidate.name === cityName);
    if (!city) return;
    selectedCityRef.current = city.name;
    setSelectedCity(city.name);
    setIsPlaying(false);
    void chartRef.current?.applyUpdate(trajectoryOverlayUpdate(city, activePhaseRef.current));
  }, []);

  useEffect(() => {
    if (!isPlaying) return undefined;
    let cancelled = false;
    let animationFrame: number | undefined;
    let startTime: number | undefined;
    const cityName = selectedCityRef.current;
    const startPhase = activePhaseRef.current;
    const tick = async (time: number) => {
      if (cancelled) return;
      startTime ??= time;
      const elapsedPhase = (time - startTime) / 400;
      const phase = startPhase + Math.min(12, elapsedPhase);
      await chartRef.current?.dispatch(PLAYBACK_ID, { city: cityName, phase });
      if (cancelled) return;
      if (elapsedPhase >= 12) {
        setIsPlaying(false);
        return;
      }
      animationFrame = window.requestAnimationFrame((nextTime) => void tick(nextTime));
    };
    animationFrame = window.requestAnimationFrame((time) => void tick(time));
    return () => {
      cancelled = true;
      if (animationFrame !== undefined) window.cancelAnimationFrame(animationFrame);
    };
  }, [isPlaying]);

  const selected = CLIMATE_CITIES.find(city => city.name === selectedCity) ?? CLIMATE_CITIES[0];
  const frame = frameAt(selected, activePhase);

  return (
    <div className={`ic-flint-dimpvis-shell climate-phase-shell${showReadout ? ' climate-phase-with-readout' : ''}`}>
      {!compact && <div className="ic-stage-meta">
        <strong>One year hidden in a scatterplot</strong>
        <span>
          Select a city, then drag its closed climate loop. Crossing December into January wraps
          every city through the same interpolated point in the annual cycle.
        </span>
      </div>}
      <div className="ic-flint-dimpvis-panel">
        <ScaleToFit height={height} adaptiveHeight padding={showReadout ? 0 : 8}>
          <div className="ic-flint-dimpvis-mount">
            <FlintChart
              ref={chartRef}
              spec={spec}
              interactions={interactions}
              renderer="svg"
              ariaLabel="Seasonal climate phase portrait"
              chartId="climate-phase-main"
              onInteraction={handleInteraction}
              onRender={handleRender}
            />
          </div>
        </ScaleToFit>
      </div>
      {hint && <p className="climate-phase-hint">{hint}</p>}
      {!showReadout && <div className="ic-toolbar climate-phase-footer">
        <button
          type="button"
          className="ic-pill"
          data-active={isPlaying}
          aria-pressed={isPlaying}
          onClick={() => setIsPlaying((playing) => !playing)}
        >
          {isPlaying ? 'Pause' : `▶ Play ${selectedCity}`}
        </button>
      </div>}
      {showReadout && <aside className="climate-phase-readout" aria-label="Selected city climate">
        <div className="climate-phase-readout-header">
          <h3>{selectedCity}</h3>
          <button type="button" className="cf-demo-play"
            title={isPlaying ? 'Pause' : `Play ${selectedCity}`}
            aria-label={isPlaying ? 'Pause' : `Play ${selectedCity}`} aria-pressed={isPlaying}
            onClick={() => setIsPlaying(playing => !playing)}>
            {isPlaying ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          </button>
        </div>
        <dl>
          <dt>Date</dt><dd>{monthLabel(activePhase)}</dd>
          <dt>Temperature</dt><dd>{frame.temperature.toFixed(1)} <span className="climate-phase-unit">°C</span></dd>
          <dt>Precipitation</dt><dd>{frame.precipitation.toFixed(1)} <span className="climate-phase-unit">mm/day</span></dd>
        </dl>
      </aside>}
    </div>
  );
}
