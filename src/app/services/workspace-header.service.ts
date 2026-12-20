import { Injectable, signal } from '@angular/core';

export interface WorkspaceHeaderOverride {
  title?: string;
  subtitle?: string;
  mode?: 'default' | 'batch-detail';
  backRoute?: string;
}

@Injectable({ providedIn: 'root' })
export class WorkspaceHeaderService {
  readonly override = signal<WorkspaceHeaderOverride | null>(null);
  /** The header's "Add CVs" on a batch page: the page opens its file picker when this moves. */
  readonly addFilesRequest = signal(0);
  readonly isCreateJobModalOpen = signal(false);
  readonly hideAssistant = signal(false);

  setOverride(config: WorkspaceHeaderOverride) {
    this.override.set(config);
  }

  clearOverride() {
    this.override.set(null);
  }

  requestAddFiles() {
    this.addFilesRequest.update((n) => n + 1);
  }

  openCreateJobModal() {
    this.isCreateJobModalOpen.set(true);
  }

  closeCreateJobModal() {
    this.isCreateJobModalOpen.set(false);
  }
}
