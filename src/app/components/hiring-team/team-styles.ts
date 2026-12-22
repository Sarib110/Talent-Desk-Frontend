/**
 * The hiring team's shared looks: avatars, role pills and the hover card (the frame of the applicants table's
 * status card, itself hr-sync's .sync-preview). Used by the Team cells, the team editor and the Hiring team page.
 */
export const TEAM_STYLES = `
  .tm-av {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    border-radius: 999px;
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    background: rgba(148, 163, 184, 0.18);
    color: var(--text-secondary);
    border: 2px solid var(--bg-card);
  }
  .tm-av.is-lg {
    width: 32px;
    height: 32px;
    font-size: 11px;
    border-width: 0;
  }
  .tm-av[data-hue='0'] { background: color-mix(in srgb, var(--td-accent) 20%, transparent); color: var(--td-accent-ink); }
  .tm-av[data-hue='1'] { background: rgba(124, 110, 246, 0.2); color: var(--td-violet); }
  .tm-av[data-hue='2'] { background: rgba(16, 185, 129, 0.18); color: var(--td-ok); }
  .tm-av[data-hue='3'] { background: rgba(245, 158, 11, 0.18); color: var(--td-warn); }
  .tm-av[data-hue='4'] { background: rgba(244, 63, 94, 0.18); color: var(--td-bad); }
  .tm-av[data-hue='5'] { background: rgba(6, 182, 212, 0.18); color: var(--td-accent-ink); }
  :host-context(.light) .tm-av[data-hue='0'] { color: var(--td-accent-ink); }
  :host-context(.light) .tm-av[data-hue='1'] { color: var(--td-violet); }
  :host-context(.light) .tm-av[data-hue='2'] { color: var(--td-ok); }
  :host-context(.light) .tm-av[data-hue='3'] { color: var(--td-warn); }
  :host-context(.light) .tm-av[data-hue='4'] { color: var(--td-bad); }
  :host-context(.light) .tm-av[data-hue='5'] { color: var(--td-accent-ink); }
  .tm-av.is-me {
    box-shadow: 0 0 0 1.5px var(--td-accent-ink);
  }

  .tm-role { display: inline-flex; align-items: center; flex: none; padding: 3px 9px; border-radius: 6px; font-size: 13px; font-weight: 600; line-height: 1.3; white-space: nowrap; }
  .tm-role[data-role='admin'] { background: var(--td-inverse); color: var(--td-inverse-ink); }
  .tm-role[data-role='screener'] { background: var(--td-ok-tint); color: var(--td-ok); }
  .tm-role[data-role='reviewer'] { background: var(--td-warn-tint); color: var(--td-warn); }
  .tm-role[data-role='viewer'] { box-shadow: inset 0 0 0 1px var(--td-line); color: var(--td-t2); }


  .tm-you {
    display: inline-flex;
    align-items: center;
    padding: 0 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 500;
    line-height: 16px;
    background: color-mix(in srgb, var(--td-accent) 15%, transparent);
    color: var(--td-accent-ink);
  }
  :host-context(.light) .tm-you { color: var(--td-accent-ink); }

  /* The hover card: fixed to the screen, so the table's sideways scroll box never clips it. */
  .tm-card {
    position: fixed;
    z-index: 80;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 248px;
    max-height: 236px;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    padding: 12px 14px;
    border-radius: 12px;
    border: 1px solid var(--border-card);
    background: var(--bg-card);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
    text-align: start;
    white-space: normal;
    animation: tm-card-in 0.15s ease;
  }
  .tm-card::-webkit-scrollbar { display: none; }
  .tm-card.is-above { transform: translateY(-100%); }
  :host-context(.light) .tm-card { box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12); }
  @keyframes tm-card-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
  .tm-card-title {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
  }
  .tm-card-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .tm-card-label {
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .tm-card-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .tm-card-name {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tm-card-via {
    margin-inline-start: auto;
    flex-shrink: 0;
    font-size: 10.5px;
    color: var(--text-muted);
  }
  .tm-card-hint {
    padding-top: 8px;
    border-top: 1px solid var(--border-divider);
    font-size: 11px;
    line-height: 1.45;
    color: var(--text-muted);
  }
`;
