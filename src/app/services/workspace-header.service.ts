import { Injectable, TemplateRef, signal } from '@angular/core';
import type { Crumb } from '../components/page-crumbs/page-crumbs.component';

export interface WorkspaceHeaderOverride {
  title?: string;
  subtitle?: string;
  mode?: 'default' | 'batch-detail';
  /** The pages above this one, shown over its title. */
  crumbs?: readonly Crumb[];
}

@Injectable({ providedIn: 'root' })
export class WorkspaceHeaderService {
  readonly override = signal<WorkspaceHeaderOverride | null>(null);
  /** The page's own buttons on the band (BandActionsDirective). */
  readonly actions = signal<TemplateRef<unknown> | null>(null);
  /** A page's own tabs, at the foot of the band. */
  readonly tabs = signal<TemplateRef<unknown> | null>(null);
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
