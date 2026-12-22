import { Directive, OnDestroy, TemplateRef, inject } from '@angular/core';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';

/** `<ng-template appBandTabs>`: a page's own tabs, at the foot of the band while the page is open. */
@Directive({ selector: 'ng-template[appBandTabs]' })
export class BandTabsDirective implements OnDestroy {
  private readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly header = inject(WorkspaceHeaderService);

  constructor() {
    queueMicrotask(() => this.header.tabs.set(this.template));
  }

  ngOnDestroy() {
    if (this.header.tabs() === this.template) this.header.tabs.set(null);
  }
}
