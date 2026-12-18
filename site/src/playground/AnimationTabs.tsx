import { Link } from 'react-router-dom';

export type AnimationView = 'design' | 'principles' | 'playback' | 'chart-change' | 'updates' | 'wall';

const TABS: readonly { view: AnimationView; label: string; to: string }[] = [
  { view: 'design', label: 'Design', to: '../animation' },
  { view: 'principles', label: 'Principled demos', to: '../animation/principles' },
  { view: 'playback', label: 'Playback', to: '../animation/playback' },
  { view: 'chart-change', label: 'Chart to chart', to: '../animation/chart-change' },
  { view: 'updates', label: 'Updates and rebuilds', to: '../animation/updates' },
  { view: 'wall', label: 'Demo wall', to: '../animation/wall' },
];

/** The switch between the animation pages, as the illustrations pages switch between theirs. */
export function AnimationTabs({ active }: { active: AnimationView }) {
  return (
    <nav className="illustration-page-switch" aria-label="Animation pages">
      {TABS.map((tab) => (tab.view === active
        ? <span key={tab.view} aria-current="page">{tab.label}</span>
        : <Link key={tab.view} to={tab.to}>{tab.label}</Link>))}
    </nav>
  );
}
