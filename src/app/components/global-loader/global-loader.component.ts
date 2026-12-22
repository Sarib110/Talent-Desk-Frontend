import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LoadingService } from '../../services/loading.service';

@Component({
  selector: 'app-global-loader',
  standalone: true,
  imports: [CommonModule],
  template: `
    <!-- Non-blocking top progress bar while API requests are in flight -->
    <div *ngIf="loadingService.isLoading()" class="fixed top-0 inset-x-0 z-[100] h-[3px] bg-sky-500/20 overflow-hidden pointer-events-none">
      <div class="loader-bar h-full bg-gradient-to-r from-[var(--td-accent)] via-sky-400 to-[var(--td-accent)]"></div>
    </div>
  `,
  styles: [`
    @keyframes indeterminateBar {
      0% { transform: translateX(-100%); width: 45%; }
      50% { transform: translateX(40%); width: 55%; }
      100% { transform: translateX(220%); width: 45%; }
    }

    .loader-bar {
      animation: indeterminateBar 1.2s ease-in-out infinite;
    }
  `],
})
export class GlobalLoaderComponent {
  loadingService = inject(LoadingService);
}
