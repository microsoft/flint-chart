import * as d3 from 'd3';
import type { ReactNode } from 'react';
import type { D3Reference } from '../topics';
import { EV_SHARE, POPULATION } from '../../new-theme-test/probes';
import { PREVIEW_CASES } from '../../../shared/preview-cases';
import who from '../../new-theme-test/themes/who';
import bbcAudiences from '../../new-theme-test/themes/bbc-audiences';
import awsCloudscape from '../../new-theme-test/themes/aws-cloudscape';
import type { StyleGuideTheme } from '../../new-theme-test/types';

type Row = Record<string, unknown>;

/** The rows the issue chart draws: the gap's Flint input. */
const gapRows = (house: StyleGuideTheme, gap: string) =>
  ((house.gaps.find((g) => g.id === gap)?.flint?.data as { values?: Row[] } | undefined)?.values ?? []) as Row[];
const caseRows = (id: string) => (PREVIEW_CASES.find((c) => c.id === id)?.data ?? []) as Row[];

function Svg({ width, height, font, label, children }: { width: number; height: number; font: string; label: string; children: ReactNode }) {
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}
      style={{ display: 'block', fontFamily: font }}>
      {children}
    </svg>
  );
}

// ---------------------------------------------------------------- BBC News · highlight
// bbplot: Nigeria alone in #1380A1, every other country in the #dddddd context grey; vertical
// #cbcbcb gridlines, the heavy #333333 line at zero, 28/22/18px Reith.

function BbcHighlight() {
  const FONT = "'BBC Reith Sans', Helvetica, Arial, sans-serif";
  const INK = '#222222';
  const rows = POPULATION;
  const width = 500;
  const height = 380;
  const m = { top: 96, right: 34, bottom: 40, left: 132 };
  const x = d3.scaleLinear([0, 1500], [m.left, width - m.right]);
  const y = d3.scaleBand(rows.map((r) => r.Country), [m.top, height - m.bottom]).padding(0.1);
  const ticks = [0, 500, 1000, 1500];
  return (
    <Svg width={width} height={height} font={FONT} label="Population by country, Nigeria highlighted">
      <rect width={width} height={height} fill="#ffffff" />
      <text x={10} y={34} fontSize={28} fontWeight={700} fill={INK}>Nigeria leads Africa</text>
      <text x={10} y={66} fontSize={22} fill={INK}>Population, millions, 2023</text>
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={x(tick)} x2={x(tick)} y1={m.top} y2={height - m.bottom} stroke="#cbcbcb" />
          <text x={x(tick)} y={height - m.bottom + 24} textAnchor="middle" fontSize={18} fill={INK}>{d3.format(',')(tick)}</text>
        </g>
      ))}
      {rows.map((r) => (
        <g key={r.Country}>
          <rect x={x(0)} width={x(r.Population) - x(0)} y={y(r.Country)} height={y.bandwidth()}
            fill={r.Country === 'Nigeria' ? '#1380A1' : '#dddddd'} />
          <text x={m.left - 8} y={y(r.Country)! + y.bandwidth() / 2} dy="0.35em" textAnchor="end" fontSize={18} fill={INK}>{r.Country}</text>
        </g>
      ))}
      <line x1={x(0)} x2={x(0)} y1={m.top} y2={height - m.bottom} stroke="#333333" strokeWidth={2.2} />
    </Svg>
  );
}

// ---------------------------------------------------------------- WHO · projected-hatch
// One brand blue for the measure: estimated columns solid, the projected 2020 and 2025 hatched in
// the same blue with an outline, their labels italic; no Status key. In WHO's card.

function WhoProjected() {
  const FONT = "'Noto Sans', sans-serif";
  const BRAND = '#008dc9';
  const LABEL = '#245993';
  const WEAKER = '#595959';
  const WEAKEST = '#cccccc';
  const rows = gapRows(who, 'projected-hatch') as { Year: string; Prevalence: number; Status: string }[];
  const width = 540;
  const height = 380;
  const m = { top: 104, right: 24, bottom: 46, left: 58 };
  const x = d3.scaleBand(rows.map((r) => r.Year), [m.left, width - m.right]).paddingInner(0.33).paddingOuter(0.3);
  const y = d3.scaleLinear([0, 60], [height - m.bottom, m.top]);
  return (
    <Svg width={width} height={height} font={FONT} label="Tobacco use prevalence, projected years hatched">
      <defs>
        <pattern id="who-projected-hatch" patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
          <rect width={6} height={6} fill="#ffffff" />
          <rect width={3} height={6} fill={BRAND} />
        </pattern>
      </defs>
      <rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={6} fill="#ffffff" stroke={WEAKEST} />
      <text x={18} y={34} fontSize={18} fontWeight={700} fill="#000000">Estimate of current tobacco use prevalence (%)</text>
      <text x={18} y={58} fontSize={16} fill={WEAKER}>Austria, selected years 2000-2025</text>
      <line x1={0.5} x2={width - 0.5} y1={74} y2={74} stroke={WEAKEST} />
      {[0, 20, 40, 60].map((tick) => (
        <g key={tick}>
          {tick > 0 && <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={WEAKEST} strokeDasharray="2 2" />}
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={WEAKER}>{tick === 0 ? '0' : `${tick}%`}</text>
        </g>
      ))}
      {rows.map((r) => {
        const projected = r.Status === 'Projected';
        const top = y(r.Prevalence);
        return (
          <g key={r.Year}>
            <rect x={x(r.Year)! + (projected ? 0.75 : 0)} y={top + (projected ? 0.75 : 0)}
              width={x.bandwidth() - (projected ? 1.5 : 0)} height={y(0) - top - (projected ? 0.75 : 0)}
              fill={projected ? 'url(#who-projected-hatch)' : BRAND} stroke={projected ? BRAND : 'none'} strokeWidth={1.5} />
            <text x={x(r.Year)! + x.bandwidth() / 2} y={top - 6} textAnchor="middle" fontSize={12}
              fontStyle={projected ? 'italic' : 'normal'} fill={LABEL}>{`${r.Prevalence.toFixed(1)}%`}</text>
            <text x={x(r.Year)! + x.bandwidth() / 2} y={y(0) + 20} textAnchor="middle" fontSize={12} fill={WEAKER}>{r.Year}</text>
          </g>
        );
      })}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke="#c4c4cc" strokeWidth={1.5} />
    </Svg>
  );
}

// ---------------------------------------------------------------- CMU · electricity-stacked
// CMU red is kept for CMU itself, so the three sources take the PDF's Categorical CMU Secondary
// (#007bc0, #043673, #008f91); a centred key of round swatches, hairline grid, no axis lines.

function CmuElectricity() {
  const FONT = "Helvetica, 'Helvetica Neue', Arimo, Arial, sans-serif";
  const MUTED = '#3c3c3c';
  const rows = caseRows('electricity-stacked') as { Country: string; Source: string; Share: number }[];
  const countries = Array.from(new Set(rows.map((r) => r.Country)));
  const sources = ['Nuclear', 'Renewables', 'Fossil'];
  const inks: Record<string, string> = { Nuclear: '#007bc0', Renewables: '#043673', Fossil: '#008f91' };
  const width = 480;
  const height = 380;
  const m = { top: 108, right: 16, bottom: 54, left: 48 };
  const x = d3.scaleBand(countries, [m.left, width - m.right]).padding(0.25);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  // Fossil at the base, then renewables, nuclear on top: the order the issue chart stacks.
  const stack = d3.stack<string, string>()
    .keys([...sources].reverse())
    .value((country, source) => rows.find((r) => r.Country === country && r.Source === source)?.Share ?? 0)(countries);
  let keyX = 0;
  const key = sources.map((name) => {
    const at = keyX;
    keyX += 16 + name.length * 8.6 + 22;
    return { name, at };
  });
  const keyWidth = keyX - 22;
  return (
    <Svg width={width} height={height} font={FONT} label="Electricity generation mix by country">
      <rect width={width} height={height} fill="#ffffff" />
      <text x={12} y={30} fontSize={20} fontWeight={700} fill="#000000">Electricity generation mix by country,</text>
      <text x={12} y={54} fontSize={20} fontWeight={700} fill="#000000">2023 (%)</text>
      <g transform={`translate(${(m.left + width - m.right) / 2 - keyWidth / 2},82)`}>
        {key.map((k) => (
          <g key={k.name} transform={`translate(${k.at},0)`}>
            <circle cx={6} cy={0} r={6} fill={inks[k.name]} />
            <text x={16} y={0} dy="0.35em" fontSize={16} fill="#000000">{k.name}</text>
          </g>
        ))}
      </g>
      {[0, 20, 40, 60, 80, 100].map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke="#e1e1e1" />
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={16} fill={MUTED}>{tick}</text>
        </g>
      ))}
      {stack.map((layer) => layer.map((seg) => (
        <rect key={`${layer.key}-${seg.data}`} x={x(seg.data)} width={x.bandwidth()} y={y(seg[1])} height={y(seg[0]) - y(seg[1])}
          fill={inks[layer.key]} />
      )))}
      {countries.map((country) => {
        const lines = country === 'United States' ? ['United', 'States'] : [country];
        return (
          <text key={country} x={x(country)! + x.bandwidth() / 2} y={y(0) + 22} textAnchor="middle" fontSize={16} fill={MUTED}>
            {lines.map((line, i) => <tspan key={line} x={x(country)! + x.bandwidth() / 2} dy={i === 0 ? 0 : 19}>{line}</tspan>)}
          </text>
        );
      })}
    </Svg>
  );
}

// ---------------------------------------------------------------- BBC Audiences · in-text-legend
// The deck is the key: “Gold / Silver / Bronze” in bold, each in its segment's ink; no swatch key.
// Gold, the subject, stacks at the base in teal, silver and bronze above in mid and light grey.

function AudiencesInTextLegend() {
  const FONT = "'BBC Reith Sans', 'Open Sans', Arial, sans-serif";
  const TEAL = '#21a9be';
  const rows = gapRows(bbcAudiences, 'in-text-legend') as { Country: string; Medal: string; Share: number }[];
  const countries = Array.from(new Set(rows.map((r) => r.Country)));
  const medals = ['Gold', 'Silver', 'Bronze'];
  const inks: Record<string, string> = { Gold: TEAL, Silver: '#cccccc', Bronze: '#eaeaea' };
  const words: Record<string, string> = { Gold: TEAL, Silver: '#9a9a9a', Bronze: '#c4c4c4' };
  const width = 420;
  const height = 330;
  const m = { top: 62, right: 14, bottom: 34, left: 14 };
  const x = d3.scaleBand(countries, [m.left, width - m.right]).paddingInner(0.35).paddingOuter(0.1);
  const share = (country: string, medal: string) => rows.find((r) => r.Country === country && r.Medal === medal)?.Share ?? 0;
  const total = (country: string) => d3.sum(medals, (medal) => share(country, medal));
  const y = d3.scaleLinear([0, d3.max(countries, total)!], [height - m.bottom, m.top]);
  const stack = d3.stack<string, string>().keys(medals).value((country, medal) => share(country, medal))(countries);
  return (
    <Svg width={width} height={height} font={FONT} label="Share of medals by type">
      <rect width={width} height={height} fill="#ffffff" />
      <text x={m.left} y={20} fontSize={16} fill="#000000">Share of medals by type, Paris 2024</text>
      <text x={m.left} y={40} fontSize={13}>
        {medals.map((medal, i) => (
          <tspan key={medal}>
            {i > 0 && <tspan fill="#000000">{' / '}</tspan>}
            <tspan fontWeight={700} fill={words[medal]}>{medal}</tspan>
          </tspan>
        ))}
      </text>
      {stack.map((layer) => layer.map((seg) => (
        <g key={`${layer.key}-${seg.data}`}>
          <rect x={x(seg.data)} width={x.bandwidth()} y={y(seg[1])} height={y(seg[0]) - y(seg[1])} fill={inks[layer.key]} />
          <text x={x(seg.data)! + x.bandwidth() / 2} y={(y(seg[0]) + y(seg[1])) / 2} dy="0.35em" textAnchor="middle" fontSize={11}
            fill={layer.key === 'Gold' ? '#ffffff' : '#7a7a7a'}>{`${seg[1] - seg[0]}%`}</text>
        </g>
      )))}
      {countries.map((country) => (
        <text key={country} x={x(country)! + x.bandwidth() / 2} y={y(0) + 18} textAnchor="middle" fontSize={12} fill="#000000">{country}</text>
      ))}
    </Svg>
  );
}

// ---------------------------------------------------------------- Microsoft · highlight-thicker
// “Current Users” anatomy: the subject (Norway) ~3.5px in Office blue over ~1px peers, and a
// white callout with a thin blue border on its 2020 reading.

function MicrosoftThicker() {
  const FONT = "'Segoe UI', 'Open Sans', 'Helvetica Neue', Arial, sans-serif";
  const PRIMARY = '#323130';
  const SECONDARY = '#605E5C';
  const BLUE = '#0078D4';
  const names = ['Norway', 'China', 'Germany', 'United States'];
  const inks: Record<string, string> = { Norway: BLUE, China: '#FFB900', Germany: '#2B2457', 'United States': '#D83B01' };
  const width = 480;
  const height = 350;
  const m = { top: 92, right: 22, bottom: 34, left: 44 };
  const x = d3.scaleLinear([2018, 2023], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<(typeof EV_SHARE)[number]>().x((d) => x(d.Year)).y((d) => y(d['EV share (%)']));
  const weight = (name: string) => (name === 'Norway' ? 3.5 : 1.2);
  const point = EV_SHARE.find((r) => r.Country === 'Norway' && r.Year === 2020)!;
  const px = x(point.Year);
  const py = y(point['EV share (%)']);
  let keyX = m.left - 32;
  const key = names.map((name) => {
    const at = keyX;
    keyX += 24 + name.length * 6.6 + 18;
    return { name, at };
  });
  return (
    <Svg width={width} height={height} font={FONT} label="Electric-car share of sales, Norway emphasised">
      <rect width={width} height={height} fill="#FFFFFF" />
      <text x={m.left - 32} y={28} fontSize={20} fontWeight={600} fill={PRIMARY}>Electric-car share of sales</text>
      <text x={m.left - 32} y={46} fontSize={11} fill={PRIMARY}>NEW CARS SOLD THAT ARE ELECTRIC, 2018 - 2023</text>
      {key.map((k) => (
        <g key={k.name} transform={`translate(${k.at},68)`}>
          <line x1={0} x2={18} stroke={inks[k.name]} strokeWidth={k.name === 'Norway' ? 3.5 : 2} />
          <text x={24} y={0} dy="0.35em" fontSize={12} fill={PRIMARY}>{k.name}</text>
        </g>
      ))}
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          {tick > 0 && <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke="#EDEBE9" />}
          <text x={m.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={SECONDARY}>{tick === 100 ? '100%' : tick}</text>
        </g>
      ))}
      <line x1={m.left} x2={width - m.right} y1={y(0)} y2={y(0)} stroke={SECONDARY} />
      {d3.range(2018, 2024).map((year) => (
        <g key={year}>
          <line x1={x(year)} x2={x(year)} y1={y(0)} y2={y(0) + 4} stroke={SECONDARY} />
          <text x={x(year)} y={y(0) + 18} textAnchor="middle" fontSize={12} fill={SECONDARY}>{year}</text>
        </g>
      ))}
      {[...names].reverse().map((name) => (
        <path key={name} d={line(EV_SHARE.filter((r) => r.Country === name)) ?? ''} fill="none" stroke={inks[name]}
          strokeWidth={weight(name)} strokeLinejoin="round" />
      ))}
      <circle cx={px} cy={py} r={3.5} fill="#FFFFFF" stroke={BLUE} strokeWidth={2} />
      <rect x={px + 8} y={py + 6} width={62} height={34} fill="#FFFFFF" stroke={BLUE} />
      <text x={px + 13} y={py + 20} fontSize={11} fill={PRIMARY}>Norway</text>
      <text x={px + 13} y={py + 34} fontSize={11} fill={PRIMARY}>{`${point['EV share (%)']}%`}</text>
    </Svg>
  );
}

// ---------------------------------------------------------------- AWS Cloudscape · threshold
// The house's reference line: a 2px dashed threshold in its meaning colour (positive #00802f),
// named in the key beside the series, on a 0–100 scale in the Cloudscape container.

function AwsThreshold() {
  const FONT = "'Open Sans', 'Helvetica Neue', Roboto, Arial, sans-serif";
  const TEXT = '#0f141a';
  const SECONDARY = '#424650';
  const LINE = '#dedee3';
  const SERIES = '#688ae8';
  const POSITIVE = '#00802f';
  const parse = d3.timeParse('%Y-%m-%dT%H:%M:%S');
  const rows = (gapRows(awsCloudscape, 'threshold') as { Time: string; 'Percent (%)': number }[])
    .map((r) => ({ time: parse(r.Time)!, value: r['Percent (%)'] }));
  const width = 500;
  const height = 370;
  const m = { top: 104, right: 34, bottom: 92, left: 62 };
  const x = d3.scaleTime(d3.extent(rows, (r) => r.time) as [Date, Date], [m.left, width - m.right]);
  const y = d3.scaleLinear([0, 100], [height - m.bottom, m.top]);
  const line = d3.line<(typeof rows)[number]>().x((d) => x(d.time)).y((d) => y(d.value));
  const ticks = x.ticks(d3.timeMinute.every(30)!);
  const keyY = height - 34;
  return (
    <Svg width={width} height={height} font={FONT} label="Average CPU utilization with a 54% target">
      <defs>
        <filter id="aws-card-shadow" x="-5%" y="-5%" width="110%" height="115%">
          <feDropShadow dx={0} dy={1} stdDeviation={4} floodColor="#000716" floodOpacity={0.18} />
        </filter>
      </defs>
      <rect x={6} y={6} width={width - 12} height={height - 14} rx={16} fill="#ffffff" filter="url(#aws-card-shadow)" />
      <text x={26} y={44} fontSize={18} fontWeight={700} fill={TEXT}>Average CPU utilization</text>
      <text x={26} y={80} fontSize={14} fontWeight={700} fill={TEXT}>Percent (%)</text>
      {y.ticks(5).map((tick) => (
        <g key={tick}>
          <line x1={m.left} x2={width - m.right} y1={y(tick)} y2={y(tick)} stroke={LINE} />
          <text x={m.left - 10} y={y(tick)} dy="0.35em" textAnchor="end" fontSize={12} fill={SECONDARY}>{tick}</text>
        </g>
      ))}
      {ticks.map((tick) => (
        <g key={+tick}>
          <line x1={x(tick)} x2={x(tick)} y1={y(0)} y2={y(0) + 6} stroke={LINE} />
          <text x={x(tick)} y={y(0) + 22} textAnchor="middle" fontSize={12} fill={SECONDARY}>{d3.timeFormat('%H:%M')(tick)}</text>
        </g>
      ))}
      <path d={line(rows) ?? ''} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />
      <line x1={m.left} x2={width - m.right} y1={y(54)} y2={y(54)} stroke={POSITIVE} strokeWidth={2} strokeDasharray="4 4" />
      <g transform={`translate(26,${keyY})`}>
        <line x1={1} x2={15} stroke={SERIES} strokeWidth={3} strokeLinecap="round" />
        <text x={22} dy="0.35em" fontSize={14} fill={TEXT}>Average CPU</text>
        <line x1={122} x2={136} stroke={POSITIVE} strokeWidth={3} strokeLinecap="round" strokeDasharray="3 4" />
        <text x={143} dy="0.35em" fontSize={14} fill={TEXT}>Target (54%)</text>
      </g>
    </Svg>
  );
}

export const REFS: Record<string, D3Reference> = {
  'emphasis-context-inks': {
    caption: 'the subject in the house emphasis ink (BBC #1380A1 Nigeria) against opaque #dddddd context bars, not an opacity fade',
    render: () => <BbcHighlight />,
  },
  'forecast-status': {
    caption: 'projected columns keep the series blue, hatched with an outline and italic labels; no second colour or Status key',
    render: () => <WhoProjected />,
  },
  'meaning-inks-by-order': {
    caption: 'CMU red withheld from the rotation: the sources take the Categorical Secondary blues and teal',
    render: () => <CmuElectricity />,
  },
  'in-text-legend': {
    caption: 'the deck is the key: Gold / Silver / Bronze as bold coloured words, no swatch key, Gold stacked at the base',
    render: () => <AudiencesInTextLegend />,
  },
  'emphasis-by-weight-and-labels': {
    caption: 'emphasis by weight: Norway 3.5px in Office blue over 1.2px peers, with a bordered callout on its 2020 reading',
    render: () => <MicrosoftThicker />,
  },
  'reference-ignores-house': {
    caption: 'the threshold in the house rule style (2px dashed) and its meaning ink (positive #00802f), named in the key',
    render: () => <AwsThreshold />,
  },
};
