/**
 * Never blurred in focus mode: the page's header and action bar (`talk-keep`), as Shazam's case
 * page keeps its tab bar; the ask bar, which belongs to the chat as Shazam's floating bar does;
 * and a table's header row, so the focused row's table can still be sorted.
 */
export const FOCUS_KEEP_SELECTOR = '.talk-keep, app-ask-bar, thead, script, style';

/**
 * Shazam's focus mode (legal-analyst case-details.page.ts, applyFocusBlur): every sibling along
 * the path from `target` up to `root` gets `focus-dim` (blurred, src/styles.css), except what
 * FOCUS_KEEP_SELECTOR keeps. The target itself shows the report's own highlight. Returns the
 * blurred elements, for clearFocusBlur.
 */
export function applyFocusBlur(target: HTMLElement, root: HTMLElement): HTMLElement[] {
  const dimmed: HTMLElement[] = [];
  for (let node: HTMLElement = target; node !== root && node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children) as HTMLElement[]) {
      if (sibling === node || sibling.matches(FOCUS_KEEP_SELECTOR)) continue;
      sibling.classList.add('focus-dim');
      dimmed.push(sibling);
    }
  }
  return dimmed;
}

/** Undoes applyFocusBlur. */
export function clearFocusBlur(dimmed: HTMLElement[]): void {
  dimmed.forEach((element) => element.classList.remove('focus-dim'));
}

/** Scrolls an element into view when it is not, smoothly unless the computer asks for less motion. */
export function intoView(element: HTMLElement | undefined): void {
  const view = element?.ownerDocument.defaultView;
  const still = view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  element?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}
