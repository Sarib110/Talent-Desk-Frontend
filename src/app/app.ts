import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ToastComponent } from './components/Toast.component';
import { TestAuthPanelComponent } from './components/test-auth-panel/test-auth-panel.component';
import { PortalIntegrationService } from './services/portal-integration.service';
import { ThemeService } from './services/theme.service';
import { TranslationService } from './services/translation.service';
import { TestAuthService } from './services/test-auth.service';

@Component({
  selector: 'cv-recruitment-root',
  standalone: true,
  imports: [RouterOutlet, ToastComponent, TestAuthPanelComponent],
  template: `
    <router-outlet></router-outlet>
    <app-toast></app-toast>
    <app-test-auth-panel></app-test-auth-panel>
  `,
})
export class App {
  title = 'cv-recruitment-frontend';

  constructor() {
    inject(PortalIntegrationService);
    inject(ThemeService);
    inject(TranslationService);
    inject(TestAuthService);
  }
}
