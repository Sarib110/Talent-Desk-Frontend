import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../pipes/translate.pipe';

/** One step of the trail: its words, and where it opens (the last step, the page itself, has no link). */
export interface Crumb {
  label: string;
  link?: readonly unknown[] | null;
}

/**
 * The trail of pages above a page's content ("Local Hiring › advert › job"): each step but the last opens its page.
 * Long names are cut with an ellipsis and shown whole on hover. The chevrons turn for right-to-left.
 */
@Component({
  selector: 'app-page-crumbs',
  standalone: true,
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav [attr.aria-label]="'common.breadcrumb' | translate">
      <ol class="crumbs">
        @for (crumb of items(); track $index; let last = $last) {
          <li class="crumb">
            @if (crumb.link && !last) {
              <a class="crumb-link" [routerLink]="crumb.link" [title]="crumb.label">{{ crumb.label }}</a>
            } @else {
              <span class="crumb-here" [attr.aria-current]="last ? 'page' : null" [title]="crumb.label">{{ crumb.label }}</span>
            }
            @if (!last) {
              <svg class="chevron rtl:-scale-x-100" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7" />
              </svg>
            }
          </li>
        }
      </ol>
    </nav>
  `,
  styles: [
    `
      :host {
        display: block;
      }
      .crumbs {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 4px;
        margin: 0;
        padding: 0;
        list-style: none;
        font-size: 12px;
        line-height: 18px;
      }
      .crumb {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
      }
      .crumb-link,
      .crumb-here {
        max-width: 320px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
      .crumb-link {
        color: var(--text-muted);
        text-decoration: none;
        transition: color 0.15s ease;
      }
      .crumb-link:hover,
      .crumb-link:focus-visible {
        color: var(--text-primary);
        text-decoration: underline;
      }
      .crumb-here {
        color: var(--text-secondary);
        font-weight: 500;
      }
      .chevron {
        width: 12px;
        height: 12px;
        flex: none;
        color: var(--text-muted);
      }
    `,
  ],
})
export class PageCrumbsComponent {
  readonly items = input.required<readonly Crumb[]>();
}
