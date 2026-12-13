import { useRef } from 'react';
import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import { siteTheme } from '../shared/theme';
import './playground.css';

type NavLeaf = { to: string; label: string; end?: boolean };
/** A heading splits a long menu into topics; it is not a link. */
type NavItem = NavLeaf | { heading: string };
type NavEntry = NavLeaf | { group: string; children: NavItem[] };

const pages: NavEntry[] = [
  {
    group: 'Charts',
    children: [
      { to: 'illustrations', label: 'Gallery', end: true },
      { to: 'illustrations/architecture', label: 'Architecture' },
      { to: '/dev/design', label: 'Design blueprint' },
      { to: 'demo-wall', label: 'Demo wall' },
      { to: 'full-test-cases', label: 'Full test cases' },
    ],
  },
  {
    group: 'Layout',
    children: [
      { heading: 'Tools' },
      { to: 'layout-inspector', label: 'Layout inspector' },
      { to: 'layout-plan', label: 'Layout plan demos' },
      { to: 'labs', label: 'Figures: colour, bands, dodge' },
      { heading: 'Fit and overflow' },
      { to: 'canvas-fit', label: 'Canvas fit' },
      { to: 'small-canvas', label: 'Small canvases: keys and gaps' },
      { to: 'key-placement', label: 'Key placement: drag the canvas' },
      { to: 'first-layout-budget', label: 'Layout: v1.1 vs latest' },
      { to: 'plot-shape', label: 'Plot shape and surface' },
      { to: 'viewport', label: 'Viewport and clipping' },
      { heading: 'Axes and titles' },
      { to: 'axis-label', label: 'Axis labels' },
      { to: 'gridline-rounding', label: 'Gridline rounding' },
      { to: 'value-stops', label: 'Value stops: axes and keys' },
      { to: 'time-axes', label: 'Time axes' },
      { to: 'titles', label: 'Titles' },
      { heading: 'Marks, colour and maps' },
      { to: 'density', label: 'Density' },
      { to: 'aspect-ratio', label: 'Aspect ratio' },
      { to: 'slope-gym', label: 'Slope chart gym' },
      { to: 'd3-gap', label: 'The gap to d3: plan' },
      { to: 'd3-vs-flint', label: 'App charts: d3 vs Flint' },
      { to: 'heatmaps', label: 'Heatmaps' },
      { to: 'legend', label: 'Legend' },
      { to: 'colour', label: 'Colour' },
      { to: 'color-audit', label: 'Colour audit' },
      { to: 'maps', label: 'Maps' },
    ],
  },
  {
    group: 'Backend layout',
    children: [
      { to: 'backend-layout/echarts', label: 'ECharts' },
      { to: 'backend-layout/chartjs', label: 'Chart.js' },
      { to: 'backend-layout/plotly', label: 'Plotly' },
    ],
  },
  {
    group: 'Interactions',
    children: [
      { to: 'interaction-test-cases', label: 'Test cases' },
      { to: 'interaction-coverage', label: 'Coverage' },
      { to: 'baseline', label: 'Baseline behaviour' },
      { to: 'tooltip-compare', label: 'Tooltip: Vega-Lite vs baseline' },
      { to: 'baseline-sweep', label: 'Baseline sweep (all chart types)' },
      { to: 'interaction-conflicts', label: 'Conflict cases' },
      { to: 'chart-api-design', label: 'API design: FlintChart' },
      { to: 'annotation-lab', label: 'Annotation lab' },
      { to: 'annotation-captions', label: 'Annotation captions' },
      { to: 'muted-annotations', label: 'Muted annotations' },
      { to: 'interaction-dashboard', label: 'Demo: dashboard' },
      { to: 'external-to-chart', label: 'Demo: external to chart' },
      { to: 'chart-to-external', label: 'Demo: chart to external' },
      { to: 'interactive-data-report', label: 'Demo: interactive data report' },
    ],
  },
  {
    group: 'Animation',
    children: [
      { to: 'animation', label: 'Design', end: true },
      { to: 'animation/principles', label: 'Principled demos' },
      { to: 'animation/chart-change', label: 'Chart to chart' },
      { to: 'animation/updates', label: 'Updates and rebuilds' },
      { to: 'animation/wall', label: 'Demo wall' },
    ],
  },
  {
    group: 'Themes',
    children: [
      { to: 'theme-labs', label: 'Theme lab' },
      { to: 'new-theme-test', label: 'Style guides' },
      { to: 'theme-improvement', label: 'Theme improvement' },
      { to: 'row-names', label: 'Names above bars' },
    ],
  },
  {
    group: 'Release examples',
    children: [
      { to: 'release-examples/1.2', label: '1.2' },
      { to: 'release-examples/1.1', label: '1.1' },
      { to: 'release-examples/1.0.0', label: '1.0.0' },
      { to: 'fun/greek', label: 'Greek myths on maps' },
      { to: 'release-examples/chart-wall', label: 'Chart wall (README)' },
    ],
  },
  {
    group: 'Tools',
    children: [
      { to: 'wip', label: 'WIP' },
      { to: 'mcp-ui', label: 'MCP UI test' },
      { to: 'mcp-stories', label: 'MCP chat stories' },
      { to: 'debug-gym', label: 'Debug gym' },
      { to: 'interaction-coverage', label: 'Interaction coverage' },
    ],
  },
  // Eval runs are local (site/public/eval is gitignored), so the tab exists only in dev builds.
  ...(import.meta.env.DEV ? [{ to: 'eval', label: 'Eval' }] : []),
];

/** Links a topic stacks before it wraps into another column. */
const MENU_ROWS = 7;
/** Room kept between an open menu and the window's edge, in px. */
const MENU_MARGIN = 16;

function NavGroupMenu({ group, children }: { group: string; children: NavItem[] }) {
  const { pathname } = useLocation();
  const dropdown = useRef<HTMLDivElement>(null);
  // An open menu that would run past the window's right edge moves left until it fits.
  const keepOnScreen = () => {
    const element = dropdown.current;
    if (!element) return;
    element.style.transform = '';
    requestAnimationFrame(() => {
      const overflow = element.getBoundingClientRect().right - (window.innerWidth - MENU_MARGIN);
      if (overflow > 0) element.style.transform = `translateX(${-Math.ceil(overflow)}px)`;
    });
  };
  const leaves = children.filter((c): c is NavLeaf => 'to' in c);
  // A page may carry further segments, so match the page rather than the end of the path.
  const active = leaves.some((c) => pathname.includes(`/${c.to}`));
  const sections: { heading?: string; pages: NavLeaf[] }[] = [];
  for (const item of children) {
    if ('heading' in item) sections.push({ heading: item.heading, pages: [] });
    else (sections[sections.length - 1] ?? (sections[sections.push({ pages: [] }) - 1])).pages.push(item);
  }
  return (
    <div className="dev-nav-group" onMouseEnter={keepOnScreen} onFocus={keepOnScreen}>
      <button
        type="button"
        className={active ? 'dev-nav-link dev-nav-link-active dev-nav-group-toggle' : 'dev-nav-link dev-nav-group-toggle'}
        aria-haspopup="true"
      >
        {group} <span aria-hidden="true" className="dev-nav-caret">▾</span>
      </button>
      <div className="dev-nav-dropdown" ref={dropdown}>
        {/* A menu split into topics sets each topic in its own block, its links wrapping into columns
            past a few rows, and the blocks wrapping onto rows past the panel's width. */}
        <div className={sections.length > 1 ? 'dev-nav-dropdown-panel dev-nav-dropdown-columns' : 'dev-nav-dropdown-panel'} role="menu">
          {sections.map((section, index) => (
            <div key={section.heading ?? index} className="dev-nav-column">
              {section.heading && <div className="dev-nav-heading" role="presentation">{section.heading}</div>}
              <div className="dev-nav-column-links" style={{ gridTemplateRows: `repeat(${Math.min(MENU_ROWS, section.pages.length)}, auto)` }}>
              {section.pages.map((page) => (
                <NavLink
                  key={page.to}
                  to={page.to}
                  end={page.end}
                  role="menuitem"
                  // Focus would keep the menu open (`:focus-within`) after the page it opened.
                  onClick={(event) => event.currentTarget.blur()}
                  className={({ isActive }) => isActive ? 'dev-nav-link dev-nav-link-active' : 'dev-nav-link'}
                >
                  {page.label}
                </NavLink>
              ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PlaygroundShell() {
  return (
    <div className="dev-shell">
      <header className="dev-header">
        <Link to="/" className="dev-brand" style={{ textDecoration: 'none', color: 'inherit' }} title="Back to the main site">
          <strong>flint dev</strong>
        </Link>
        <nav className="dev-nav" aria-label="Dev pages">
          {pages.map((page) => (
            'group' in page ? (
              <NavGroupMenu key={page.group} group={page.group} children={page.children} />
            ) : (
              <NavLink
                key={page.to}
                to={page.to}
                end={page.end}
                className={({ isActive }) => isActive ? 'dev-nav-link dev-nav-link-active' : 'dev-nav-link'}
              >
                {page.label}
              </NavLink>
            )
          ))}
          <Link to="/" className="dev-nav-link" style={{ marginLeft: 12, color: siteTheme.accent }}>
            ← Back to site
          </Link>
        </nav>
      </header>
      <main className="dev-content" style={{ color: siteTheme.text }}>
        <Outlet />
      </main>
    </div>
  );
}