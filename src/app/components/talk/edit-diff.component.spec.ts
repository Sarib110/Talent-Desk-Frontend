import { TestBed } from '@angular/core/testing';
import { EditDiffComponent } from './edit-diff.component';

const BEFORE = `## Award
| Package | Company | Price (KWD) |
|---|---|---|
| Package 1 | ALPHA CO | 4,523,677.000 |

## Rules applied
- A company may be awarded at most two packages.
- GAMMA TRADING was disqualified.`;

const AFTER = `## Award
| Package | Company | Price (KWD) |
|---|---|---|
| Package 1 | ALPHA CO | 4,523,677.561 |

## Rules applied
- Each company wins two packages at most.
- GAMMA TRADING was disqualified.`;

function render(inputs: Record<string, unknown>): HTMLElement {
  const fixture = TestBed.createComponent(EditDiffComponent);
  Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const words = (elements: NodeListOf<Element>) => Array.from(elements, (el) => el.textContent).join(' ');

describe('EditDiffComponent', () => {
  it('shows a price as plain text, the old figure struck through and the new one added', () => {
    const diff = render({ before: '4,523,677.000', after: '4,523,677.561' });

    expect(diff.querySelector('del')!.textContent!.trim()).toBe('4,523,677.000');
    expect(diff.querySelector('ins')!.textContent!.trim()).toBe('4,523,677.561');
    expect(diff.querySelector('table')).toBeNull();
  });

  it('keeps the AI Reasoning rendered, every list item and table row whole', () => {
    const diff = render({ before: BEFORE, after: AFTER, markdown: true });

    // The reworded rule stays one list item with its marks inside; nothing spills out of the list.
    const items = diff.querySelectorAll('li');
    expect(items).toHaveLength(2);
    expect(words(items[0].querySelectorAll('ins'))).toContain('Each');
    expect(words(items[0].querySelectorAll('del'))).toContain('A');
    expect(items[1].querySelector('ins, del')).toBeNull();
    expect(diff.querySelectorAll('p')).toHaveLength(0);

    const rows = diff.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0].querySelectorAll('td')).toHaveLength(3);
    expect(rows[0].querySelector('del')!.textContent).toBe('4,523,677.000');
    expect(rows[0].querySelector('ins')!.textContent).toBe('4,523,677.561');
    expect(diff.querySelectorAll('h2')).toHaveLength(2);
  });

  it('shows the final text rendered, without marks', () => {
    const diff = render({ before: BEFORE, after: AFTER, markdown: true, mode: 'final' });

    expect(diff.querySelector('ins, del')).toBeNull();
    expect(diff.querySelector('li')!.textContent).toBe('Each company wins two packages at most.');
  });
});
