/**
 * General Hiring: the styles its batch page and position page share (the head card with its tiles, the buttons and
 * badges, the minimums as tags, how candidates did as one bar, and the candidates' table).
 */
export const GENERAL_HIRING_STYLES = `
  .surface-card {
    background: var(--bg-card);
    border: 1px solid var(--border-card);
  }

  .filter-control {
    background-color: var(--bg-card);
    border: 1px solid var(--border-card);
    color: var(--text-primary);
  }

  .filter-control:focus {
    outline: none;
    border-color: #0d7ecc;
  }

  .gh-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding: 0.45rem 0.85rem;
    border-radius: 0.5rem;
    font-size: 0.75rem;
    font-weight: 500;
    white-space: nowrap;
    border: 1px solid var(--border-card);
    background: var(--bg-card);
    color: var(--text-primary);
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .gh-btn:hover:not(:disabled) {
    border-color: #0d7ecc;
  }

  .gh-btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  .gh-btn--primary {
    background: #0d7ecc;
    border-color: #0d7ecc;
    color: #fff;
  }

  .gh-btn--primary:hover:not(:disabled) {
    background: #0b6cb3;
  }

  .gh-btn--danger {
    color: #f43f5e;
    border-color: rgba(244, 63, 94, 0.35);
  }

  .gh-btn--small {
    padding: 0.25rem 0.6rem;
    font-size: 0.6875rem;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.6rem;
    height: 1.6rem;
    border-radius: 0.375rem;
    color: var(--text-muted);
    cursor: pointer;
  }

  .icon-btn:hover {
    color: var(--text-primary);
    background: var(--table-row-hover);
  }

  .code-chip,
  .verdict-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0.15rem 0.5rem;
    border-radius: 0.375rem;
    font-size: 0.6875rem;
    font-weight: 500;
    border: 1px solid var(--border-card);
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .code-chip {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #0d7ecc;
    border-color: rgba(13, 126, 204, 0.35);
  }

  .tone-ok { color: #34d399; background: rgba(16, 185, 129, 0.12); border-color: rgba(16, 185, 129, 0.3); }
  .tone-warn { color: #fbbf24; background: rgba(245, 158, 11, 0.12); border-color: rgba(245, 158, 11, 0.3); }
  .tone-bad { color: #fb7185; background: rgba(244, 63, 94, 0.12); border-color: rgba(244, 63, 94, 0.3); }
  .tone-wait { color: #38bdf8; background: rgba(14, 165, 233, 0.12); border-color: rgba(14, 165, 233, 0.3); }
  .tone-muted { color: var(--text-muted); }
  :host-context(.light) .tone-ok { color: #047857; }
  :host-context(.light) .tone-warn { color: #b45309; }
  :host-context(.light) .tone-bad { color: #be123c; }
  :host-context(.light) .tone-wait { color: #0369a1; }

  .skeleton {
    display: inline-block;
    width: 4rem;
    height: 0.6rem;
    border-radius: 999px;
    background: var(--border-divider);
    animation: gh-pulse 1.2s ease-in-out infinite;
  }

  @keyframes gh-pulse {
    50% {
      opacity: 0.4;
    }
  }

  /* The head card: as the job page's (icon, title, state pill), its counts as tiles. */
  .batch-head {
    background: linear-gradient(135deg, rgba(13, 126, 204, 0.08) 0%, var(--bg-card) 55%);
    border: 1px solid var(--border-card);
  }

  .head-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: rgba(14, 165, 233, 0.12);
    color: #38bdf8;
  }

  .head-icon svg {
    width: 22px;
    height: 22px;
  }

  :host-context(.light) .head-icon {
    color: #0284c7;
  }

  .state-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 10px;
    border-radius: 999px;
    border: 1px solid var(--border-card);
    font-size: 11px;
    font-weight: 500;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .state-pill[data-tone='ok'] { border-color: rgba(16, 185, 129, 0.3); background: rgba(16, 185, 129, 0.1); color: #34d399; }
  .state-pill[data-tone='warn'] { border-color: rgba(245, 158, 11, 0.3); background: rgba(245, 158, 11, 0.1); color: #fbbf24; }
  .state-pill[data-tone='wait'] { border-color: rgba(14, 165, 233, 0.3); background: rgba(14, 165, 233, 0.1); color: #38bdf8; }
  :host-context(.light) .state-pill[data-tone='ok'] { color: #047857; }
  :host-context(.light) .state-pill[data-tone='warn'] { color: #b45309; }
  :host-context(.light) .state-pill[data-tone='wait'] { color: #0369a1; }

  .state-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: currentColor;
  }

  .read-line {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .read-track {
    flex: 1;
    max-width: 360px;
    height: 4px;
    border-radius: 999px;
    background: var(--border-divider);
    overflow: hidden;
  }

  .read-bar {
    display: block;
    height: 100%;
    background: #0d7ecc;
    transition: width 0.3s ease;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    gap: 10px;
  }

  .tile {
    --tone: 56, 189, 248;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 10px 12px 12px;
    border-radius: 10px;
    border: 1px solid var(--border-card);
    background: rgba(255, 255, 255, 0.025);
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
  }

  :host-context(.light) .tile {
    background: #ffffff;
  }

  .tile[data-tone='ok'] { --tone: 52, 211, 153; }
  .tile[data-tone='warn'] { --tone: 251, 191, 36; }
  .tile[data-tone='bad'] { --tone: 251, 113, 133; }

  button.tile {
    cursor: pointer;
  }

  button.tile:hover {
    border-color: rgba(var(--tone), 0.45);
  }

  .tile.is-on {
    border-color: rgba(var(--tone), 0.7);
    background: rgba(var(--tone), 0.08);
    box-shadow: 0 0 0 1px rgba(var(--tone), 0.35);
  }

  .tile-label {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .tile-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: rgb(var(--tone));
  }

  .tile-value {
    font-size: 22px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
  }

  .tile-of {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-muted);
  }

  .tile-track {
    height: 3px;
    border-radius: 999px;
    background: var(--border-divider);
    overflow: hidden;
  }

  .tile-fill {
    display: block;
    height: 100%;
    background: rgb(var(--tone));
  }

  .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: 999px;
    border: 1px solid rgba(13, 126, 204, 0.4);
    background: rgba(13, 126, 204, 0.1);
    font-size: 11.5px;
    color: var(--text-primary);
    cursor: pointer;
  }

  /* A position's minimums as tags, and how its candidates did as one bar. */
  .req-tag {
    display: inline-flex;
    align-items: flex-start;
    gap: 6px;
    max-width: 100%;
    padding: 4px 10px;
    border-radius: 8px;
    border: 1px solid var(--border-card);
    background: rgba(255, 255, 255, 0.025);
    font-size: 11.5px;
    line-height: 1.4;
    color: var(--text-primary);
  }

  :host-context(.light) .req-tag {
    background: #f8fafc;
  }

  .req-tag svg {
    width: 14px;
    height: 14px;
    flex-shrink: 0;
    margin-top: 1px;
    color: #38bdf8;
  }

  .seg-bar {
    display: flex;
    gap: 2px;
    width: 100%;
    height: 6px;
    border-radius: 999px;
    overflow: hidden;
    background: var(--border-divider);
  }

  .seg { flex-basis: 0; }
  .seg[data-tone='ok'] { background: #22c55e; }
  .seg[data-tone='warn'] { background: #f5b041; }
  .seg[data-tone='bad'] { background: #f43f5e; }
  .seg[data-tone='none'] { background: transparent; }

  .pos-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .pos-legend i {
    display: inline-block;
    width: 6px;
    height: 6px;
    margin-inline-end: 4px;
    border-radius: 999px;
    vertical-align: middle;
  }

  .pos-legend [data-tone='ok'] i { background: #22c55e; }
  .pos-legend [data-tone='warn'] i { background: #f5b041; }
  .pos-legend [data-tone='bad'] i { background: #f43f5e; }

  /* The candidates' table: five plain columns, no sideways scrolling. */
  .cand-wrap {
    container-type: inline-size;
    container-name: cand;
  }

  .cand-table {
    table-layout: fixed;
  }

  .cand-table thead tr {
    background: var(--bg-table-header);
    border-bottom: 1px solid var(--border-divider);
  }

  .cand-table th {
    padding: 10px 14px;
    text-align: start;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-secondary);
    white-space: nowrap;
  }

  .cand-table td {
    padding: 11px 14px;
    vertical-align: middle;
    min-width: 0;
  }

  .col-person { width: 26%; }
  .col-degree { width: 22%; }
  .col-exp { width: 15%; }
  .col-job { width: 18%; }
  .col-result { width: 13%; }
  .col-actions { width: 64px; }

  @container cand (max-width: 760px) {
    .col-job { display: none; }
    .col-person { width: 34%; }
  }

  .cand-row {
    border-bottom: 1px solid var(--border-divider);
    background: var(--bg-table-row);
    transition: background-color 0.15s ease;
  }

  .cand-row:last-child {
    border-bottom: none;
  }

  .cand-row:last-child > td:first-child {
    border-end-start-radius: 0.75rem;
  }

  .cand-row:last-child > td:last-child {
    border-end-end-radius: 0.75rem;
  }

  .cand-row.is-link {
    cursor: pointer;
  }

  .cand-row:hover {
    background: var(--table-row-hover);
  }

  .avatar {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    border-radius: 999px;
    background: rgba(13, 126, 204, 0.15);
    color: #38a3eb;
    font-size: 11px;
    font-weight: 600;
  }

  :host-context(.light) .avatar {
    color: #0d7ecc;
  }

  .sub {
    margin-top: 2px;
    font-size: 11px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sub--warn {
    color: #fbbf24;
  }

  :host-context(.light) .sub--warn {
    color: #b45309;
  }

  .val {
    display: block;
    min-width: 0;
    color: var(--text-primary);
  }

  .val[data-state='warning'] {
    color: #fbbf24;
  }

  :host-context(.light) .val[data-state='warning'] {
    color: #b45309;
  }

  .val--missing {
    color: var(--text-muted);
    font-style: italic;
  }

  .mark {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    border-radius: 999px;
    color: var(--text-muted);
    background: var(--border-divider);
  }

  .mark svg {
    width: 10px;
    height: 10px;
  }

  .mark[data-tone='ok'] { color: #34d399; background: rgba(16, 185, 129, 0.15); }
  .mark[data-tone='bad'] { color: #fb7185; background: rgba(244, 63, 94, 0.15); }
  .mark[data-tone='warn'] { color: #fbbf24; background: rgba(245, 158, 11, 0.15); }
  :host-context(.light) .mark[data-tone='ok'] { color: #047857; }
  :host-context(.light) .mark[data-tone='bad'] { color: #be123c; }
  :host-context(.light) .mark[data-tone='warn'] { color: #b45309; }
`;
