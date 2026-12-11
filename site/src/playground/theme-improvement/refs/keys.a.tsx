import * as d3 from 'd3';
import type { ReactElement } from 'react';
import type { D3Reference } from '../topics';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import { MEDALS } from '../../new-theme-test/probes';
import { placeholderLogo, realLogo } from '../../new-theme-test/house-logos';
import nzz from '../../new-theme-test/themes/nzz';
import dell from '../../new-theme-test/themes/dell';
import type { StyleGuideTheme } from '../../new-theme-test/types';

/**
 * Keys (part a): where a key stands, whether it is titled, what its swatch shows, how it wraps and
 * where it starts, each drawn by hand the way the house's guide asks, from the issue chart's own rows.
 */

type Row = Record<string, string | number>;
const caseRows = (id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as Row[];
const gapRows = (theme: StyleGuideTheme, id: string) =>
  ((theme.gaps.find((g) => g.id === id)?.flint?.data as { values?: Row[] } | undefined)?.values ?? []) as Row[];

// ---------------------------------------------------------------- text measuring and wrapping

let measureContext: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, size: number, family: string, weight: string | number = 'normal', style = 'normal'): number {
  if (measureContext === undefined) measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!measureContext) return text.length * size * 0.55;
  measureContext.font = `${style} ${weight} ${size}px ${family}`;
  return measureContext.measureText(text).width;
}

function wrap(text: string, max: number, size: number, family: string, weight: string | number = 'normal'): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, size, family, weight) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

interface KeyEntry { label: string; x: number; y: number; width: number }
/** A row key laid out against the width its edge offers: whole entries per row, each row aligned as asked. */
function keyRows(labels: string[], o: { x: number; y: number; width: number; swatch: number; gap: number; spacing: number; size: number; family: string; weight?: string | number; lineHeight: number; align: 'start' | 'center' }): KeyEntry[] {
  const widths = labels.map((label) => o.swatch + o.gap + textWidth(label, o.size, o.family, o.weight));
  const rows: { label: string; width: number }[][] = [[]];
  let used = 0;
  labels.forEach((label, i) => {
    const row = rows[rows.length - 1];
    const need = (row.length ? o.spacing : 0) + widths[i];
    if (row.length && used + need > o.width) {
      rows.push([{ label, width: widths[i] }]);
      used = widths[i];
    } else {
      row.push({ label, width: widths[i] });
      used += need;
    }
  });
  return rows.flatMap((row, r) => {
    const total = d3.sum(row, (e) => e.width) + o.spacing * (row.length - 1);
    let x = o.align === 'center' ? o.x + (o.width - total) / 2 : o.x;
    return row.map((e) => {
      const entry = { label: e.label, x, y: o.y + r * o.lineHeight, width: e.width };
      x += e.width + o.spacing;
      return entry;
    });
  });
}

/** Black or white, whichever reads better on a fill. */
function contrastInk(fill: string, dark: string, light: string) {
  const c = d3.rgb(fill);
  const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? dark : light;
}

// ---------------------------------------------------------------- WWF · medals grouped: the key under the plot

function WwfMedals() {
  const W = 400;
  const HEAD = "'WWF', 'Arial Narrow', 'Roboto Condensed', Arial, sans-serif";
  const BODY = "'Open Sans', Arial, sans-serif";
  const AQUA = '#009191';
  const palette = [AQUA, '#66BDBD', '#007476'];
  const medals = ['Gold', 'Silver', 'Bronze'];
  const countries = ['United States', 'China', 'Japan', 'Australia'];
  const rows = MEDALS.filter((r) => countries.includes(r.Country));
  const pad = 12;
  const logo = realLogo('wwf') ?? `data:image/svg+xml;utf8,${encodeURIComponent(placeholderLogo('WWF logo', '#000000', 84, 28))}`;
  const title = wrap('THE US AND CHINA SHARED THE TOP OF THE MEDAL TABLE', W - 2 * pad, 24, HEAD, 'bold');
  const titleTop = pad + 40 + 14;
  const deckY = titleTop + 20 + (title.length - 1) * 26 + 22;
  const top = deckY + 22;
  const plotH = 150;
  const bottom = top + plotH;
  const left = pad + 30;
  const right = W - pad;
  const x = d3.scaleBand(countries, [left, right]).paddingInner(0.25).paddingOuter(0.12);
  const xm = d3.scaleBand(medals, [0, x.bandwidth()]);
  const y = d3.scaleLinear([0, 50], [bottom, top]);
  const color = d3.scaleOrdinal(medals, palette);
  const labelLines = countries.map((c) => wrap(c, x.step(), 13, HEAD));
  const xLabelsEnd = bottom + 18 + (d3.max(labelLines, (l) => l.length)! - 1) * 15;
  const keyTitleY = xLabelsEnd + 24;
  const ruleY = keyTitleY + 7;
  const entryY = (i: number) => ruleY + 9 + i * 18;
  const H = entryY(medals.length - 1) + 12 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#FFFFFF' }}>
      <image href={logo} x={pad} y={pad} width={27} height={40} preserveAspectRatio="xMinYMin meet" />
      <text x={pad} y={titleTop + 20} fontFamily={HEAD} fontSize={24} fontWeight="bold" fill="#000000">
        {title.map((line, i) => <tspan key={line} x={pad} dy={i ? 26 : 0}>{line}</tspan>)}
      </text>
      <text x={pad} y={deckY} fontFamily={BODY} fontSize={13} fill="#000000">Paris 2024 Olympic medals by type</text>
      {rows.map((r) => (
        <rect key={`${r.Country}-${r.Medal}`} x={x(r.Country)! + xm(r.Medal)!} y={y(r.Count)} width={xm.bandwidth()} height={bottom - y(r.Count)} fill={color(r.Medal)} />
      ))}
      <line x1={left} x2={left} y1={top} y2={bottom} stroke="#000000" />
      {y.ticks(5).map((t) => (
        <g key={t}>
          <line x1={left - 5} x2={left} y1={y(t)} y2={y(t)} stroke="#000000" />
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" fontFamily={HEAD} fontSize={13} fill="#000000">{t}</text>
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom + 0.5} y2={bottom + 0.5} stroke="#000000" />
      {countries.map((c, i) => (
        <text key={c} x={x(c)! + x.bandwidth() / 2} y={bottom + 18} textAnchor="middle" fontFamily={HEAD} fontSize={13} fill="#000000">
          {labelLines[i].map((line, j) => <tspan key={line} x={x(c)! + x.bandwidth() / 2} dy={j ? 15 : 0}>{line}</tspan>)}
        </text>
      ))}
      <text x={pad} y={keyTitleY} fontFamily={BODY} fontSize={12} fontStyle="italic" fill="#000000">Key</text>
      <line x1={pad} x2={right} y1={ruleY} y2={ruleY} stroke="#000000" />
      {medals.map((m, i) => (
        <g key={m}>
          <rect x={pad} y={entryY(i)} width={26} height={12} fill={color(m)} />
          <text x={pad + 34} y={entryY(i) + 6} dy="0.35em" fontFamily={BODY} fontSize={12} fill="#000000">{m}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- London City Intelligence · electricity stacked: no key title

function LciElectricity() {
  const W = 380;
  const FONT = "'Helvetica Neue', Arimo, Arial, sans-serif";
  const INK = '#353d42';
  const GREY = '#666666';
  const rows = caseRows('electricity-stacked') as { Country: string; Source: string; Share: number }[];
  const countries = [...new Set(rows.map((r) => r.Country))];
  const sources = [...new Set(rows.map((r) => r.Source))];
  const color = d3.scaleOrdinal(sources, ['#6da7de', '#9e0059', '#dee000']);
  const pad = 12;
  const title = wrap('Electricity generation mix by country, 2023 (%)', W - 2 * pad, 18, FONT, 'bold');
  const titleY = pad + 15;
  const keyY = titleY + (title.length - 1) * 22 + 28;
  const top = keyY + 34;
  const bottom = top + 190;
  const left = pad + 30;
  const right = W - pad;
  const x = d3.scaleBand(countries, [left, right]).paddingInner(0.2).paddingOuter(0.1);
  const y = d3.scaleLinear([0, 100], [bottom, top]);
  // Fossil at the foot, then renewables, nuclear on top: the order the key reads, from the top down.
  const stack = d3.stack<string>().keys([...sources].reverse()).value((country, source) => rows.find((r) => r.Country === country && r.Source === source)?.Share ?? 0)(countries);
  const entries = keyRows(sources, { x: pad, y: keyY, width: W - 2 * pad, swatch: 10, gap: 5, spacing: 16, size: 12, family: FONT, lineHeight: 18, align: 'start' });
  const labelLines = countries.map((c) => wrap(c, x.step() - 4, 12, FONT));
  const H = bottom + 18 + (d3.max(labelLines, (l) => l.length)! - 1) * 14 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#ffffff' }}>
      <text x={pad} y={titleY} fontFamily={FONT} fontSize={18} fontWeight="bold" fill={INK}>
        {title.map((line, i) => <tspan key={line} x={pad} dy={i ? 22 : 0}>{line}</tspan>)}
      </text>
      {entries.map((e) => (
        <g key={e.label}>
          <rect x={e.x} y={e.y - 5} width={10} height={10} fill={color(e.label)} />
          <text x={e.x + 15} y={e.y} dy="0.35em" fontFamily={FONT} fontSize={12} fill={GREY}>{e.label}</text>
        </g>
      ))}
      {y.ticks(4).map((t) => (
        <g key={t}>
          {t > 0 && <line x1={pad} x2={right} y1={y(t) + 0.5} y2={y(t) + 0.5} stroke="#d8d8d8" />}
          <text x={pad} y={y(t) - 4} fontFamily={FONT} fontSize={12} fill={GREY}>{t}</text>
        </g>
      ))}
      {stack.map((layer) => layer.map((d) => (
        <rect key={`${layer.key}-${d.data}`} x={x(d.data)} y={y(d[1])} width={x.bandwidth()} height={y(d[0]) - y(d[1])} fill={color(layer.key)} />
      )))}
      <line x1={pad} x2={right} y1={bottom} y2={bottom} stroke={GREY} strokeWidth={2} />
      {countries.map((c, i) => (
        <text key={c} x={x(c)! + x.bandwidth() / 2} y={bottom + 18} textAnchor="middle" fontFamily={FONT} fontSize={12} fill={GREY}>
          {labelLines[i].map((line, j) => <tspan key={line} x={x(c)! + x.bandwidth() / 2} dy={j ? 14 : 0}>{line}</tspan>)}
        </text>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- NZZ · EV lines: 45° stroke keys

function NzzStrokeKey() {
  const W = 400;
  const SERIF = "'NZZ Serif', Merriweather, Georgia, serif";
  const SANS = "'NZZ Sans', 'GT America', 'Libre Franklin', system-ui, sans-serif";
  const rows = gapRows(nzz, 'stroke-key') as { Year: number; Country: string; 'EV share (%)': number }[];
  const countries = ['Norway', 'China', 'Germany'];
  const color = d3.scaleOrdinal(countries, ['#374e8e', '#4fbbae', '#df7c18']);
  const pad = 12;
  const titleY = pad + 18;
  const deckY = titleY + 22;
  const keyY = deckY + 26;
  const top = keyY + 28;
  const bottom = top + 200;
  const left = pad + 32;
  const right = W - pad;
  const x = d3.scaleLinear([2018, 2023], [left, right]);
  const y = d3.scaleLinear([0, 100], [bottom, top]);
  const line = d3.line<{ Year: number; 'EV share (%)': number }>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const entries = keyRows(countries, { x: pad, y: keyY, width: W - 2 * pad, swatch: 11, gap: 6, spacing: 16, size: 14, family: SANS, lineHeight: 20, align: 'start' });
  const H = bottom + 24 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#FFFFFF' }}>
      <text x={pad} y={titleY} fontFamily={SERIF} fontSize={20} fontWeight="bold" fill="#000000">Norway leads electric-car sales</text>
      <text x={pad} y={deckY} fontFamily={SANS} fontSize={14} fill="#333333">Share of new cars sold that are electric, in percent</text>
      {entries.map((e) => (
        <g key={e.label}>
          <line x1={e.x} y1={e.y + 5.5} x2={e.x + 11} y2={e.y - 5.5} stroke={color(e.label)} strokeWidth={2} />
          <text x={e.x + 17} y={e.y} dy="0.35em" fontFamily={SANS} fontSize={14} fill="#333333">{e.label}</text>
        </g>
      ))}
      {y.ticks(5).map((t) => (
        <g key={t}>
          {t > 0 && <line x1={left} x2={right} y1={y(t) + 0.5} y2={y(t) + 0.5} stroke="#E6E6E6" />}
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" fontFamily={SANS} fontSize={14} fill="#707070">{t}</text>
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom + 0.5} y2={bottom + 0.5} stroke="#707070" />
      {countries.map((c) => (
        <path key={c} d={line(rows.filter((r) => r.Country === c))!} fill="none" stroke={color(c)} strokeWidth={2} strokeLinejoin="round" />
      ))}
      <text x={left} y={bottom + 20} fontFamily={SANS} fontSize={14} fill="#707070">2018</text>
      <text x={right} y={bottom + 20} textAnchor="end" fontFamily={SANS} fontSize={14} fill="#707070">2023</text>
    </svg>
  );
}

// ---------------------------------------------------------------- Dell · laptop sales: rounded-square chips

function DellSwatch() {
  const W = 470;
  const FONT = "Roboto, 'Helvetica Neue', Arial, sans-serif";
  const rows = gapRows(dell, 'legend-swatch') as { Month: string; Product: string; 'Total sales': number }[];
  const months = ['January', 'February', 'March', 'April'];
  const products = ['Latitude', 'XPS'];
  const color = d3.scaleOrdinal(products, ['#002a58', '#a64600']);
  const pad = 20;
  const titleY = pad + 18;
  const deckY = titleY + 24;
  const top = deckY + 36;
  const bottom = top + 200;
  const left = pad + 50;
  const keyW = d3.max(products, (p) => 14 + 10 + textWidth(p, 14, FONT))!;
  const right = W - pad - keyW - 24 - 14;
  const x = d3.scalePoint(months, [left, right]);
  const y = d3.scaleLinear([0, 40], [bottom, top]);
  const line = d3.line<{ Month: string; 'Total sales': number }>().x((d) => x(d.Month)!).y((d) => y(d['Total sales']));
  const H = bottom + 8 + 14 + 16 + 16 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#ffffff' }}>
      <text x={pad} y={titleY} fontFamily={FONT} fontSize={20} fill="#0e0e0e">Total laptop sales</text>
      <text x={pad} y={deckY} fontFamily={FONT} fontSize={14} fill="#636363">Comparing Latitude and XPS</text>
      {y.ticks(4).map((t) => (
        <g key={t}>
          <line x1={left} x2={right} y1={y(t) + 0.5} y2={y(t) + 0.5} stroke="#e1e1e1" />
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" fontFamily={FONT} fontSize={12} fill="#636363">{t}</text>
        </g>
      ))}
      {months.map((m) => (
        <g key={m}>
          <line x1={x(m)! + 0.5} x2={x(m)! + 0.5} y1={top} y2={bottom} stroke="#e1e1e1" />
          <text x={x(m)} y={bottom + 8 + 12} textAnchor="middle" fontFamily={FONT} fontSize={12} fill="#636363">{m}</text>
        </g>
      ))}
      <line x1={left + 0.5} x2={left + 0.5} y1={top} y2={bottom} stroke="#636363" />
      <line x1={left} x2={right} y1={bottom + 0.5} y2={bottom + 0.5} stroke="#636363" />
      <text transform={`translate(${pad + 10},${(top + bottom) / 2}) rotate(-90)`} textAnchor="middle" fontFamily={FONT} fontSize={14} fill="#0e0e0e">Total sales</text>
      <text x={(left + right) / 2} y={bottom + 8 + 14 + 16 + 14} textAnchor="middle" fontFamily={FONT} fontSize={14} fill="#0e0e0e">Month</text>
      {[...products].reverse().map((p) => {
        const series = rows.filter((r) => r.Product === p);
        return (
          <g key={p}>
            <path d={line(series)!} fill="none" stroke={color(p)} strokeWidth={2} />
            {series.map((r) => <circle key={r.Month} cx={x(r.Month)} cy={y(r['Total sales'])} r={4.7} fill={color(p)} />)}
          </g>
        );
      })}
      {products.map((p, i) => {
        const kx = right + 24;
        const ky = top + 4 + i * 26;
        return (
          <g key={p}>
            <rect x={kx} y={ky} width={14} height={14} rx={3} fill={color(p)} />
            <text x={kx + 14 + 10} y={ky + 7} dy="0.35em" fontFamily={FONT} fontSize={14} fill="#636363">{p}</text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- Finastra · browser pie: one key row

function FinastraPie() {
  const W = 360;
  const FONT = 'Roboto, sans-serif';
  const rows = caseRows('browser-pie') as { Browser: string; Share: number }[];
  const browsers = rows.map((r) => r.Browser);
  const color = d3.scaleOrdinal(browsers, ['#694ED6', '#F04E98', '#ED8B00', '#FFD100', '#E5E5E5']);
  const pad = 12;
  const titleY = pad + 14;
  const r = 108;
  const cx = W / 2;
  const cy = titleY + 18 + r;
  const arcs = d3.pie<{ Browser: string; Share: number }>().sort(null).value((d) => d.Share)(rows);
  const arc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(0).outerRadius(r);
  const labelArc = d3.arc<d3.PieArcDatum<{ Browser: string; Share: number }>>().innerRadius(r * 0.68).outerRadius(r * 0.68);
  const total = d3.sum(rows, (d) => d.Share);
  const entries = keyRows(browsers, { x: pad, y: cy + r + 22, width: W - 2 * pad, swatch: 10, gap: 4, spacing: 16, size: 12, family: FONT, weight: 300, lineHeight: 18, align: 'center' });
  const H = d3.max(entries, (e) => e.y)! + 8 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#FFFFFF' }}>
      <text x={pad} y={titleY} fontFamily={FONT} fontSize={16} fontWeight={500} fill="#000000">Desktop browser market share, 2024</text>
      <g transform={`translate(${cx},${cy})`}>
        {arcs.map((a) => <path key={a.data.Browser} d={arc(a)!} fill={color(a.data.Browser)} stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" />)}
        {arcs.map((a) => {
          const [lx, ly] = labelArc.centroid(a);
          return (
            <text key={a.data.Browser} x={lx} y={ly} dy="0.35em" textAnchor="middle" fontFamily={FONT} fontSize={12} fontWeight={300} fill={contrastInk(color(a.data.Browser), '#000000', '#FFFFFF')}>
              {d3.format('.0%')(a.data.Share / total)}
            </text>
          );
        })}
      </g>
      {entries.map((e) => (
        <g key={e.label}>
          <circle cx={e.x + 5} cy={e.y} r={5} fill={color(e.label)} />
          <text x={e.x + 14} y={e.y} dy="0.35em" fontFamily={FONT} fontSize={12} fontWeight={300} fill="#000000">{e.label}</text>
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Kraft Heinz · EV lines: the key on the headline's edge

function KraftHeinzEv() {
  const W = 430;
  const FONT = "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif";
  const rows = caseRows('ev-share') as { Year: number; Country: string; 'EV share (%)': number }[];
  const countries = [...new Set(rows.map((r) => r.Country))];
  const color = d3.scaleOrdinal(countries, ['#295CAD', '#A2AEB5', '#B94431', '#05A3B1']);
  const pad = 12;
  const title = wrap('Electric-vehicle share of new car sales (%)', W - 2 * pad, 20, FONT, 600);
  const titleY = pad + 17;
  const keyY = titleY + (title.length - 1) * 25 + 24;
  const entries = keyRows(countries, { x: pad, y: keyY, width: W - 2 * pad, swatch: 10, gap: 6, spacing: 14, size: 12, family: FONT, lineHeight: 18, align: 'start' });
  const top = d3.max(entries, (e) => e.y)! + 26;
  const bottom = top + 200;
  const left = pad + 34;
  const right = W - pad - 6;
  const x = d3.scaleLinear([2018, 2023], [left + 6, right]);
  const y = d3.scaleLinear([0, 100], [bottom, top]);
  const line = d3.line<{ Year: number; 'EV share (%)': number }>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const H = bottom + 24 + pad;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ background: '#FFFFFF' }}>
      <text x={pad} y={titleY} fontFamily={FONT} fontSize={20} fontWeight={600} fill="#36383A">
        {title.map((l, i) => <tspan key={l} x={pad} dy={i ? 25 : 0}>{l}</tspan>)}
      </text>
      {entries.map((e) => (
        <g key={e.label}>
          <circle cx={e.x + 5} cy={e.y} r={5} fill={color(e.label)} />
          <text x={e.x + 16} y={e.y} dy="0.35em" fontFamily={FONT} fontSize={12} fill="#595959">{e.label}</text>
        </g>
      ))}
      {[0, 50, 100].map((t) => (
        <g key={t}>
          {t > 0 && <line x1={left} x2={right} y1={y(t) + 0.5} y2={y(t) + 0.5} stroke="#CACECE" />}
          <text x={left - 8} y={y(t)} dy="0.35em" textAnchor="end" fontFamily={FONT} fontSize={14} fill="#595959">{t}</text>
        </g>
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="#595959" strokeWidth={1.5} />
      {[2018, 2020, 2022].map((t) => (
        <text key={t} x={x(t)} y={bottom + 20} textAnchor="middle" fontFamily={FONT} fontSize={14} fill="#595959">{t}</text>
      ))}
      {countries.map((c) => {
        const series = rows.filter((r) => r.Country === c);
        return (
          <g key={c}>
            <path d={line(series)!} fill="none" stroke={color(c)} strokeWidth={3.5} strokeLinejoin="round" />
            {series.map((r) => <circle key={r.Year} cx={x(r.Year)} cy={y(r['EV share (%)'])} r={4.4} fill={color(c)} />)}
          </g>
        );
      })}
    </svg>
  );
}

const ref = (caption: string, Chart: () => ReactElement): D3Reference => ({ caption, render: () => <Chart /> });

export const REFS: Record<string, D3Reference> = {
  'placement-falls-right': ref('the key under the plot as the bottom-only theme allows, headed “Key” over a black rule with rectangular swatches, so the plot keeps the full width', WwfMedals),
  'key-title-never': ref('an untitled key of square swatches above the plot, left-aligned with the headline, as the guide never titles its keys', LciElectricity),
  'key-auto-misses-line-look': ref('each line keyed by a short 45° stroke in its own colour and weight, above the plot on the headline’s edge', NzzStrokeKey),
  'swatch-vocabulary': ref('rounded-square chips for the line series, untitled, in the column beside the plot', DellSwatch),
  'key-wraps-early': ref('all five entries in one centred row under the pie, since the canvas has room for them', FinastraPie),
  'key-align-plot-not-title': ref('the key row starts at the headline’s left edge, not the plot’s', KraftHeinzEv),
};
