import { useEffect, useState } from 'react';
import { BACKENDS, type PreviewBackend } from '../../shared/supported-backends';
import { siteTheme } from '../../shared/theme';
import { mono, muted } from './parts';

const PEERS: PreviewBackend[] = ['echarts', 'chartjs', 'plotly', 'canvasxpress'];

/** A core decision and the core module a backend imports to take it. */
const ROWS: { label: string; module: string }[] = [
  { label: 'Canvas size and band width', module: 'compute-layout' },
  { label: 'Dropping what overflows', module: 'filter-overflow' },
  { label: 'Colours', module: 'color-decisions' },
  { label: 'Legend placement', module: 'legend-layout' },
  { label: 'Room for titles and keys', module: 'backend-frame' },
  { label: 'Room for axis text', module: 'furniture-reserve' },
  { label: 'Which axis is banded', module: 'axis-detection' },
  { label: 'Grouped or nested bands', module: 'band-dodge' },
  { label: 'Calendar names on date bands', module: 'calendar-labels' },
  { label: 'Sort action', module: 'encoding-actions' },
  { label: 'Pivot (flip, stack)', module: 'pivot' },
  { label: 'Line width from density', module: 'line-density' },
  { label: 'Aggregation', module: 'aggregate' },
  { label: 'Exact values in a key', module: 'sample-format' },
  { label: 'Title wrap', module: 'title-fit' },
  { label: 'Axis title wrap', module: 'axis-title-fit' },
  { label: 'The library’s own spacing', module: 'backend-profile' },
];

const sources = import.meta.glob('../../../../packages/flint-js/src/{echarts,chartjs,plotly,canvasxpress}/**/*.ts', { query: '?raw', import: 'default' });

/** Which core modules each backend's source imports, read from the source itself. */
export function WiringMatrix({ highlight }: { highlight?: PreviewBackend }) {
  const [used, setUsed] = useState<Record<string, Set<string>> | null>(null);
  useEffect(() => {
    let live = true;
    Promise.all(Object.entries(sources).map(async ([path, load]) => [path, await load() as string] as const)).then((files) => {
      const next: Record<string, Set<string>> = Object.fromEntries(PEERS.map((backend) => [backend, new Set<string>()]));
      for (const [path, text] of files) {
        const backend = PEERS.find((id) => path.includes(`/src/${id}/`));
        if (!backend) continue;
        for (const match of text.matchAll(/from '(?:\.\.\/)+core\/([a-z-]+)'/g)) next[backend].add(match[1]);
      }
      if (live) setUsed(next);
    });
    return () => { live = false; };
  }, []);
  if (!used) return null;
  const cell = { padding: '5px 14px', borderBottom: `1px solid ${siteTheme.border}`, fontSize: 13 } as const;
  return (
    <div>
      <p style={{ ...muted, margin: '0 0 10px', maxWidth: 720 }}>
        Read live from each backend’s imports of <span style={mono}>core/</span>. Vega-Lite is left out: it runs the full layout plan.
      </p>
      <table style={{ borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ ...cell, textAlign: 'left' }}>Decision</th>
            <th style={{ ...cell, textAlign: 'left', color: siteTheme.textMuted, fontWeight: 400 }}>core module</th>
            {PEERS.map((backend) => <th key={backend} style={{ ...cell, background: backend === highlight ? 'rgba(9, 105, 218, 0.08)' : undefined }}>{BACKENDS[backend].label}</th>)}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.module}>
              <td style={cell}>{row.label}</td>
              <td style={{ ...cell, ...mono, color: siteTheme.textMuted }}>{row.module}</td>
              {PEERS.map((backend) => (
                <td key={backend} style={{ ...cell, textAlign: 'center', background: backend === highlight ? 'rgba(9, 105, 218, 0.08)' : undefined }}>
                  {used[backend].has(row.module) ? '●' : <span style={{ color: siteTheme.textMuted }}>–</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
