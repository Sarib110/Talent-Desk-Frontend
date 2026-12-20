import { Component, inject, OnInit, PLATFORM_ID } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TestAuthService, ROLE_PRESETS } from '../../services/test-auth.service';
import { ToastService } from '../../services/toast.service';
import { environment } from '../../../environments/environment';
import { TranslatePipe } from '../../pipes/translate.pipe';

@Component({
  selector: 'app-test-auth-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe],
  templateUrl: './test-auth-panel.component.html',
})
export class TestAuthPanelComponent implements OnInit {
  private testAuthService = inject(TestAuthService);
  private toastService = inject(ToastService);
  private platformId = inject(PLATFORM_ID);

  isVisible = Boolean((environment as any).showTestAuthPanel === true);
  isOpen = false;
  selectedRoleKey: 'admin' | 'recruiter' | 'reviewer' = 'admin';
  email = 'sarah_admin@diyarme.com';
  name = 'Sarah Admin';
  jwtSecret = (environment as any).jwtSecret || '';
  currentToken = '';

  ngOnInit() {
    if (!this.isVisible || !isPlatformBrowser(this.platformId)) return;
    this.currentToken = this.testAuthService.getToken() || '';
    if (!this.currentToken && this.jwtSecret) {
      this.generateAndApply();
    }
  }

  togglePanel() {
    this.isOpen = !this.isOpen;
  }

  selectRole(key: 'admin' | 'recruiter' | 'reviewer') {
    this.selectedRoleKey = key;
    const preset = ROLE_PRESETS[key];
    this.email = preset.defaultEmail;
    this.name = preset.defaultName;
  }

  async generateAndApply() {
    const preset = ROLE_PRESETS[this.selectedRoleKey];
    this.currentToken = await this.testAuthService.generateTestToken(
      preset.roleList,
      this.email,
      this.name,
      this.jwtSecret
    );
    if (this.currentToken) {
      this.toastService.show(`JWT Auth token generated for ${preset.name} (${this.email})`, 'success');
    }
  }

  clearToken() {
    this.testAuthService.clearToken();
    this.currentToken = '';
    this.toastService.show('JWT Auth token cleared.', 'info');
  }

  copyToken() {
    if (this.currentToken && isPlatformBrowser(this.platformId)) {
      navigator.clipboard.writeText(this.currentToken);
      this.toastService.show('JWT Token copied to clipboard!', 'success');
    }
  }
}
