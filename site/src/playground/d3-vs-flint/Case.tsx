import type { ReactNode } from 'react';
import type { AppDef, CaseDef, GapKind } from './types';

export const KIND_LABEL: Record<GapKind, string> = {
  missing: 'Missing',
  workaround: 'Workaround',
  knob: 'Unused option',
  default: 'Default',
  bug: 'Bug',
};

export function Panel({ label, width, app, children }: { label: string; width: number; app: AppDef; children: ReactNode }) {
  return (
    <figure className="dvf-panel" style={{ width: width + 26 }}>
      <figcaption>{label}</figcaption>
      <div className="dvf-surface" style={{ width, background: app.inks.surface, color: app.inks.text, fontFamily: app.inks.font }}>
        {children}
      </div>
    </figure>
  );
}

export function Case({ app, item }: { app: AppDef; item: CaseDef }) {
  return (
    <section className="dvf-case" id={`${app.id}-${item.id}`}>
      <h3 style={{ color: app.inks.text }}>{item.title}</h3>
      <div className="dvf-row">
        <Panel label="d3, by hand" width={item.width} app={app}>{item.d3}</Panel>
        <Panel label="Flint, as hand-tuned in the app" width={item.width} app={app}>{item.flint}</Panel>
        {item.flintBest && <Panel label="Flint, every option that helps" width={item.width} app={app}>{item.flintBest}</Panel>}
      </div>
      {item.flintBestNote && <p className="dvf-best-note">{item.flintBestNote}</p>}
      <ul className="dvf-gaps">
        {item.gaps.map((gap, index) => (
          <li key={index}>
            <span className={`dvf-kind dvf-kind-${gap.kind}`}>{KIND_LABEL[gap.kind]}</span>
            <span className="dvf-area">{gap.area}</span>
            <span>{gap.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
