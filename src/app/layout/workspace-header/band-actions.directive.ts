import { Directive, OnDestroy, TemplateRef, inject } from '@angular/core';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';

/** `<ng-template appBandActions>`: a page's own buttons, shown on the band beside its title while the page is open. */
@Directive({ selector: 'ng-template[appBandActions]' })
export class BandActionsDirective implements OnDestroy {
  private readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly header = inject(WorkspaceHeaderService);

  constructor() {
    // After the check that creates the page: the band above it has already been drawn.
    queueMicrotask(() => this.header.actions.set(this.template));
  }

  ngOnDestroy() {
    if (this.header.actions() === this.template) this.header.actions.set(null);
  }
}
