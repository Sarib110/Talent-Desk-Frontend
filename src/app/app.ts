import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastComponent } from './components/Toast.component';
import { PortalIntegrationService } from './services/portal-integration.service';
import { ThemeService } from './services/theme.service';
import { TranslationService } from './services/translation.service';

@Component({
  selector: 'talentdesk-root',
  standalone: true,
  imports: [RouterOutlet, ToastComponent],
  template: `
    <router-outlet></router-outlet>
    <app-toast></app-toast>
  `,
})
export class App {
  title = 'talentdesk';

  constructor() {
    inject(PortalIntegrationService);
    inject(ThemeService);
    inject(TranslationService);
  }
}
