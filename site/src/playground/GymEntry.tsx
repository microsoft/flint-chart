import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { siteTheme } from '../shared/theme';

/**
 * One entry of the debug gym: what changed, in a sentence or two, and the charts that show it —
 * after, and before where the old drawing can still be made. Recent entries stand open; older ones
 * fold to a line and draw their charts only when opened (or linked to with `?at=<id>`).
 */

export type EntryStatus = 'fixed' | 'decided' | 'open' | 'check';

const STATUS: Record<EntryStatus, { label: string; ink: string; wash: string }> = {
  fixed: { label: 'fixed', ink: '#1a7f37', wash: '#dafbe1' },
  decided: { label: 'decided', ink: '#9a6700', wash: '#fff8c5' },
  open: { label: 'open', ink: '#cf222e', wash: '#ffebe9' },
  check: { label: 'live check', ink: '#0969da', wash: '#ddf4ff' },
};

export const GYM_WIDTH = 'min(100%, 1280px)';

export function StatusBadge({ status }: { status: EntryStatus }) {
  const { label, ink, wash } = STATUS[status];
  return (
    <span style={{ fontSize: 11, fontWeight: 600, color: ink, background: wash, padding: '1px 7px', borderRadius: 999, whiteSpace: 'nowrap' }}>
      {label}
    </span>
  );
}

const dateLabel = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

interface EntryProps {
  id: string;
  title: ReactNode;
  status: EntryStatus;
  date: string;
  /** A sentence or two: what to look at and what changed. */
  summary: ReactNode;
  /** Folded to a line until opened. */
  folded?: boolean;
  children: ReactNode;
}

export function GymEntry({ id, title, status, date, summary, folded = false, children }: EntryProps) {
  const [params] = useSearchParams();
  const linked = params.get('at') === id;
  const [open, setOpen] = useState(!folded || linked);
  useEffect(() => { if (linked) setOpen(true); }, [linked]);
  const heading = (
    <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
      {folded ? <span aria-hidden style={{ width: 10, color: siteTheme.textMuted, fontSize: 11 }}>{open ? '▾' : '▸'}</span> : null}
      <span style={{ fontSize: folded ? 14 : 16, fontWeight: 600, color: siteTheme.text }}>{title}</span>
      <StatusBadge status={status} />
      <span style={{ fontSize: 11, color: siteTheme.textMuted }}>{dateLabel(date)}</span>
    </span>
  );
  const body = (
    <>
      <p style={{ margin: '4px 0 10px', fontSize: 13, lineHeight: 1.5, color: siteTheme.textMuted, maxWidth: 860 }}>{summary}</p>
      {children}
    </>
  );
  const frame = { width: GYM_WIDTH, scrollMarginTop: 72 };
  if (!folded) {
    return (
      <section id={id} data-gym={id} style={{ ...frame, paddingTop: 14, borderTop: `1px solid ${siteTheme.border}` }}>
        <h2 style={{ margin: 0 }}>{heading}</h2>
        {body}
      </section>
    );
  }
  return (
    <details
      id={id}
      data-gym={id}
      open={open}
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
      style={{ ...frame, border: `1px solid ${siteTheme.border}`, borderRadius: 8, background: siteTheme.surface, padding: '8px 12px' }}
    >
      <summary className="gym-entry-summary" style={{ cursor: 'pointer', listStyle: 'none' }}>{heading}</summary>
      {open ? <div style={{ marginTop: 4 }}>{body}</div> : null}
    </details>
  );
}

/** The charts of an entry: after, and before where there is one, side by side. */
export function BeforeAfter({ before, after, beforeLabel = 'Before', afterLabel = 'After' }: {
  before?: ReactNode;
  after: ReactNode;
  beforeLabel?: ReactNode;
  afterLabel?: ReactNode;
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: before ? 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))' : 'minmax(0, 1fr)', gap: 14 }}>
      <Pane label={afterLabel} tone="after">{after}</Pane>
      {before ? <Pane label={beforeLabel} tone="before">{before}</Pane> : null}
    </div>
  );
}

function Pane({ label, tone, children }: { label: ReactNode; tone: 'before' | 'after'; children: ReactNode }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6, color: tone === 'after' ? '#1a7f37' : siteTheme.textMuted }}>
        {label}
      </div>
      {children}
    </div>
  );
}

/** A divider between the open, recent entries and the folded, older ones. */
export function GymGroup({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', alignItems: 'center' }}>
      <header style={{ width: GYM_WIDTH, marginTop: 12 }}>
        <h2 style={{ margin: 0, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6, color: siteTheme.textMuted }}>{title}</h2>
        {note ? <p style={{ margin: '2px 0 0', fontSize: 12, color: siteTheme.textMuted }}>{note}</p> : null}
      </header>
      {children}
    </div>
  );
}
