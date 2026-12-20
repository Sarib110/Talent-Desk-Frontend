import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { TalkState } from './talk.state';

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
