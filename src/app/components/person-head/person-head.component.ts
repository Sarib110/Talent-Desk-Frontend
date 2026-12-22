import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Crumb, PageCrumbsComponent } from '../page-crumbs/page-crumbs.component';
import { AvatarComponent } from '../ui/avatar.component';

/** One person's page, on the band: a large badge, where the page sits, their name and a line under it. The page's own
 *  buttons go inside it. */
@Component({
  selector: 'app-person-head',
  imports: [AvatarComponent, PageCrumbsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="td-page-title">
      <div class="who">
        <app-avatar [name]="name() || '–'" [size]="84" [square]="true" />
        <div class="min-w-0">
          <app-page-crumbs [items]="crumbs()" data-crumbs />
          <h1 dir="auto">{{ name() || '…' }}</h1>
          <p>{{ subtitle() }}</p>
        </div>
      </div>
      <div class="td-page-actions"><ng-content /></div>
    </div>
  `,
  styles: `
    .who { display: flex; align-items: center; gap: 20px; min-width: 0; }
    .who p { margin-top: 2px; }
    :host-context([dir='rtl']) h1 { text-align: right; }
    :host-context([dir='ltr']) h1 { text-align: left; }
    @media (max-width: 639px) {
      .who { gap: 14px; }
      app-avatar { zoom: 0.7; }
    }
  `,
})
export class PersonHeadComponent {
  readonly name = input.required<string>();
  readonly subtitle = input('');
  readonly crumbs = input<readonly Crumb[]>([]);
}
