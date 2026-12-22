import { Component, ElementRef, afterRenderEffect, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter, map } from 'rxjs/operators';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { ThemeService } from '../../services/theme.service';
import { TranslationService } from '../../services/translation.service';
import { WorkCountsService } from '../../services/work-counts.service';
import { AccountMenuComponent } from './account-menu.component';

type Section = 'home' | 'cv-extraction' | 'local-hiring' | 'onboarding' | 'team';

function sectionOf(url: string): Section {
  const path = url.split(/[?#]/)[0];
  if (path.startsWith('/local-hiring/team')) return 'team';
  if (path.startsWith('/local-hiring')) return 'local-hiring';
  if (path.startsWith('/onboarding')) return 'onboarding';
  if (path.startsWith('/cv-extraction')) return 'cv-extraction';
  return 'home';
}

/** The petrol band every page starts with: the menu, how many people wait in each part, and the page's own title. */
@Component({
  selector: 'app-top-band',
  standalone: true,
  imports: [RouterModule, TranslatePipe, AccountMenuComponent],
  templateUrl: './top-band.component.html',
  styleUrl: './top-band.component.css',
})
export class TopBandComponent {
  private readonly router = inject(Router);
  private readonly work = inject(WorkCountsService);
  readonly theme = inject(ThemeService);
  readonly translation = inject(TranslationService);

  /** Leaves room below for the page's first cards, which then sit half on the band. */
  readonly overlap = input(false);

  /** Inside the portal, the portal has the language and theme switches. */
  readonly embedded = typeof window !== 'undefined' && !!(window as any).__NIBRAS_CONTEXT__;

  readonly section = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => sectionOf(e.urlAfterRedirects)),
    ),
    { initialValue: sectionOf(this.router.url) },
  );

  readonly items = computed<{ id: Section; route: string; labelKey: string; count: number }[]>(() => [
    { id: 'home', route: '/home', labelKey: 'nav.overview', count: 0 },
    { id: 'cv-extraction', route: '/cv-extraction', labelKey: 'workspace.tabs.cvExtraction', count: this.work.cvs() },
    { id: 'local-hiring', route: '/local-hiring', labelKey: 'workspace.tabs.localHiring', count: this.work.screen() + this.work.review() },
    { id: 'onboarding', route: '/onboarding', labelKey: 'workspace.tabs.onboarding', count: this.work.onboarding() },
    { id: 'team', route: '/local-hiring/team', labelKey: 'nav.team', count: 0 },
  ]);

  /** On a phone the menu scrolls sideways: the open part is always in sight. */
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly showOpenPart = afterRenderEffect(() => {
    this.section();
    this.translation.language();
    const nav = this.host.nativeElement.querySelector('nav');
    const open = nav?.querySelector<HTMLElement>('.is-active');
    if (!nav || !open) return;
    const [box, item] = [nav.getBoundingClientRect(), open.getBoundingClientRect()];
    if (item.left < box.left || item.right > box.right) nav.scrollLeft += item.left + item.width / 2 - box.left - box.width / 2;
  });

  readonly themeLabel = computed(() => this.translation.translate(this.theme.theme() === 'dark' ? 'nav.light' : 'nav.dark'));

  /** The faint contour lines behind the title. */
  readonly lines = Array.from({ length: 15 }, (_, i) => ({
    d: `M-20 ${120 + i * 17}C260 ${20 + i * 20} 520 ${290 + i * 4} 820 ${150 + i * 13}S1240 ${10 + i * 19} 1470 ${120 + i * 11}`,
    opacity: 0.05 + i * 0.012,
  }));

  num(value: number): string {
    return this.translation.translateNumbers(value);
  }
}
