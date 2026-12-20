import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { TalkState } from './talk.state';

/**
 * The confirmation a page shows before a conversation is deleted from its Conversations tab, as
 * the claims pages render it (overview-history.page.html): red, Delete or Cancel.
 */
@Component({
  selector: 'app-talk-dialogs',
  imports: [ConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.deleting()) {
      <app-confirm-dialog
        title="talk.deleteConversationTitle"
        message="talk.deleteConversationMessage"
        confirmText="talk.delete"
        cancelText="talk.cancel"
        confirmColor="red"
        (onConfirm)="state.confirmDelete()"
        (onCancel)="state.cancelDelete()"
      />
    }
  `,
})
export class TalkDialogsComponent {
  protected readonly state = inject(TalkState);
}
