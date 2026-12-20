import { Injectable, computed, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class LoadingService {
  private readonly activeCount = signal(0);
  readonly isLoading = computed(() => this.activeCount() > 0);

  show() {
    this.activeCount.update((n) => n + 1);
  }

  hide() {
    this.activeCount.update((n) => Math.max(0, n - 1));
  }
}
