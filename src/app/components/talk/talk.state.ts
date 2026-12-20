import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import {
  APPLICANT_WORDS,
  ChatMessage,
  PendingAttachment,
  PromptSet,
  ProposalStatus,
  TalkApplied,
  TalkAppliedChange,
  TalkApplyBody,
  TalkContext,
  TalkConversation,
  TalkConversationSummary,
  TalkDone,
  TalkFocus,
  TalkProposal,
  TalkProposalChange,
  TalkTargetRef,
  TalkVersion,
  TalkWords,
  sameTarget,
  targetId,
} from './talk.models';
import { TalkService, applicantScope } from '../../services/talk.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';

/** A proposal as the chat card shows it. */
export interface ProposalView extends TalkProposal {
  /** The reply whose card shows it. */
  messageId: number;
  /** The change the walk-through shows, for proposals that change several texts. */
  index: number;
  /** "changes" shows the word diff, "final" the text as it would read. */
  mode: 'changes' | 'final';
  busy: 'apply' | 'discard' | 'undo' | null;
  /** Why the last Apply did not go through: a text moved on ("changed"), or anything else. */
  problem: { kind: 'changed' | 'error'; message: string } | null;
  /** The versions Apply saved, which Undo puts back. */
  applied?: TalkAppliedChange[];
  undone?: boolean;
  /** Positions of the changes the user left out of Apply. */
  skipped: number[];
  /** The user's own wording, by change position. */
  edits: Record<number, string>;
  /** The changes whose text box is open. */
  editing: number[];
  /** Fact-check problems in the user's wording from the last Apply; Apply anyway saves it regardless. */
  warnings: string[] | null;
}

/** Where a stored question was asked from: the text it targeted, and the title of its focus. */
export interface AskedFrom {
  target: TalkTargetRef | null;
  focusTitle: string | null;
}

/** A cited file for the page's document viewer: its attachment's id, and the page. */
export interface CitedFile {
  name: string;
  page: number;
}

const ATTACHMENT_TYPES = ['.pdf', '.docx', '.txt'];
const MAX_ATTACHMENT_MB = 30;
const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;
/** The backend's limits for selected page text sent as a quote, and for a focus's title. */
const MAX_QUOTE = 8000;
const MAX_FOCUS_TITLE = 300;
/** How long the text an Apply changed flashes green. */
const APPLIED_FLASH_MS = 1_000;
/** How long a text the walk-through scrolled to stays highlighted. */
const SPOTLIGHT_MS = 2_500;

/**
 * State of Ask Gemini on a page: the panel with its conversations, the focus that blurs the rest of
 * the page, and, on the applicant page, the edits the assistant suggests, which are applied from the
 * chat only. The claims results page's state (claims-agent ClaimsReportState) as the Best
 * Combination frontend ported it, without a report: the page keeps its own data and reads it again
 * through `onSaved`. Provided by each page: the applicant page opens it on its applicant (open),
 * every other page on its own scope, where the chat answers only (openPage).
 */
@Injectable()
export class TalkState {
  private readonly talkService = inject(TalkService);
  private readonly toastService = inject(ToastService);
  private readonly translationService = inject(TranslationService);
  private readonly destroyRef = inject(DestroyRef);

  /** True once the page shows what the chat talks about. */
  readonly ready = signal(false);
  /** Where the chat's endpoints are (TalkService): the applicant's, or the page's. */
  private readonly scope = signal<string | null>(null);
  /** The starter prompts of a chat with nothing in focus: the page's own. */
  private readonly pagePrompts = signal<PromptSet>('general');
  readonly prompts = computed<PromptSet>(() => this.pagePrompts());
  /** What the greeting, the ask bar and the Conversations tab call what the chat is about. */
  readonly words = signal<TalkWords>(APPLICANT_WORDS);

  /** The applicant, or the Conversations tab with the user's conversations; the header shows on both. */
  readonly tab = signal<'results' | 'chats'>('results');
  /** The chat docked beside the applicant. */
  readonly panelOpen = signal(false);
  readonly panelExpanded = signal(false);

  /** What the open conversation is focused on; the rest of the page blurs while it is set. */
  readonly context = signal<TalkContext | null>(null);
  /** The focus of a chat reopened from the Conversations tab, for the page to scroll to. */
  readonly reveal = signal<TalkContext | null>(null);
  /**
   * Turns where a stored question was asked from back into the page's focus. The page sets it,
   * as it knows the sections and rows; without it a reopened chat has no focus.
   */
  focusResolver: ((asked: AskedFrom) => TalkContext | null) | null = null;
  /**
   * Reads the page again once the backend saved texts (Apply, Undo, or an Apply that stopped
   * part way): a status also changes the AI match, the counts and the applicant's status.
   * Resolves to false when the page could not read itself.
   */
  onSaved: ((targets: TalkTargetRef[]) => Promise<boolean> | void) | null = null;
  readonly conversationId = signal<string | null>(null);
  readonly title = signal<string | null>(null);
  readonly messages = signal<ChatMessage[]>([]);
  /** The open conversation's proposals, by id. */
  readonly proposals = signal<Record<string, ProposalView>>({});
  /** Selected page text for the next message, shown as a chip above the message box. */
  readonly quote = signal<string | null>(null);
  /** Files for the next message. */
  readonly attachments = signal<PendingAttachment[]>([]);
  readonly uploading = computed(() => this.attachments().some((file) => file.id === null));

  /** True while a turn runs; Send and the Ask Gemini buttons wait for it. */
  readonly working = signal(false);
  /** True once the reply of the current turn starts to arrive. */
  readonly replying = signal(false);
  /** The conversation being reopened. */
  readonly opening = signal<string | null>(null);
  /** True when the chat has nothing yet, so it shows the starter prompts. */
  readonly isEmpty = computed(
    () => !this.messages().length && !this.working() && this.opening() === null,
  );

  readonly conversations = signal<TalkConversationSummary[]>([]);
  readonly conversationsStatus = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  /** The conversation the delete confirmation asks about. */
  readonly deleting = signal<string | null>(null);

  /** Read out by the page's live region: what Apply, Discard and Undo did. */
  readonly announcement = signal('');
  /** The proposal Apply just saved; its texts flash on the page for a second. */
  readonly recentlyApplied = signal<string | null>(null);
  /** The texts that proposal changed (targetIds): they flash green for a moment. */
  readonly appliedTargets = computed(() => {
    const id = this.recentlyApplied();
    const proposal = id ? this.proposals()[id] : undefined;
    if (!proposal || proposal.undone) return new Set<string>();
    return new Set(
      proposal.changes
        .filter((change) => change.status !== 'skipped')
        .map((change) => targetId(change.target)),
    );
  });
  /** The text the walk-through scrolled to (a targetId), highlighted for a moment. */
  readonly spotlight = signal<string | null>(null);
  /** A cited file, for the page to open in its file viewer. */
  readonly citedFile = signal<CitedFile | null>(null);

  private nextId = 1;
  private turn: AbortController | null = null;
  private appliedTimer: ReturnType<typeof setTimeout> | undefined;
  private spotlightTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.turn?.abort();
      clearTimeout(this.appliedTimer);
      clearTimeout(this.spotlightTimer);
    });
  }

  /** The applicant page's chat, about one applicant. Conversations stay on the server until opened. */
  open(applicantId: string): void {
    this.openScope(applicantScope(applicantId), 'general', APPLICANT_WORDS);
  }

  /**
   * A page's chat, which answers only (the backend's page_talk.py): `scope` names the page (its
   * TalkService scope), `prompts` its starter prompts and `words` what the chat calls the page.
   * Ready at once, as the backend reads the page's data itself.
   */
  openPage(scope: string, prompts: PromptSet, words: TalkWords): void {
    this.openScope(scope, prompts, words);
    this.ready.set(true);
  }

  /** Another scope closes what belonged to the one before: its chat, focus and conversations. */
  private openScope(scope: string, prompts: PromptSet, words: TalkWords): void {
    if (this.scope() !== null && this.scope() !== scope) {
      this.reset();
      this.closePanel();
      this.conversations.set([]);
      this.conversationsStatus.set('idle');
      this.tab.set('results');
    }
    this.scope.set(scope);
    this.pagePrompts.set(prompts);
    this.words.set(words);
  }

  // ── The panel and focus ──

  /**
   * The header's Conversations: the Conversations tab in place of the results, which reads the
   * conversations again, or back to the results when it already shows. The open chat stays.
   */
  openChats(): void {
    if (this.tab() === 'chats') {
      this.showResults();
      return;
    }
    this.tab.set('chats');
    this.loadConversations();
  }

  showResults(): void {
    this.tab.set('results');
  }

  /**
   * A row icon, an Ask Gemini pill, or Ask Gemini by words selected on the page: a new
   * conversation, docked, focused on the item (on the whole evaluation when `context` is null),
   * with the selected words as the quote of its first message.
   */
  ask(context: TalkContext | null, quote: string | null = null): void {
    if (this.working()) return;
    this.reset();
    this.context.set(context);
    this.quote.set(quote?.trim() ? quote.trim().slice(0, MAX_QUOTE) : null);
    this.tab.set('results');
    this.panelExpanded.set(false);
    this.panelOpen.set(true);
  }

  /** The ask bar at the end of the page: a new conversation about the whole applicant. */
  askAnything(text: string): void {
    const prompt = text.trim();
    if (!prompt || !this.ready() || this.working()) return;
    this.ask(null);
    void this.run(prompt);
  }

  clearFocus(): void {
    this.context.set(null);
  }

  /** Escape in the panel: leaves focus first, then closes the panel. */
  escape(): void {
    if (this.context()) this.clearFocus();
    else this.closePanel();
  }

  /**
   * Closes the panel; the conversation stays open, to continue from the Conversations tab. The
   * focus and selected words not yet sent go, and with them the page's highlights.
   */
  closePanel(): void {
    this.panelOpen.set(false);
    this.panelExpanded.set(false);
    this.context.set(null);
    this.quote.set(null);
    this.stopHighlights();
  }

  /** New chat: an empty chat with no focus, in the panel beside the results. */
  newConversation(): void {
    this.reset();
    this.tab.set('results');
    this.panelOpen.set(true);
  }

  // ── Sending ──

  send(text: string): void {
    const prompt = text.trim();
    if (!prompt || !this.ready() || this.working() || this.uploading()) return;
    void this.run(prompt);
  }

  /** The conversation was deleted elsewhere: start a new one with the same question and focus. */
  restart(message: ChatMessage): void {
    const question = this.questionBefore(message.id);
    if (!question || this.working()) return;
    const context = this.context();
    this.reset();
    this.context.set(context);
    this.quote.set(question.quote ?? null);
    void this.run(question.text, question.about);
  }

  // ── Conversations ──

  loadConversations(): void {
    const scope = this.scope();
    if (!scope) return;
    this.conversationsStatus.set('loading');
    this.talkService
      .conversations(scope)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (conversations) => {
          this.conversations.set(conversations);
          this.conversationsStatus.set('ready');
        },
        error: () => this.conversationsStatus.set('error'),
      });
  }

  /**
   * Reopens a conversation in the panel beside the results, with its quotes, sources, follow-ups
   * and proposals, focused where its latest question was asked from.
   */
  openConversation(id: string): void {
    const scope = this.scope();
    if (!scope || this.opening() === id) return;
    this.tab.set('results');
    this.panelOpen.set(true);
    if (id === this.conversationId()) {
      this.refocus();
      return;
    }
    this.reset();
    this.opening.set(id);
    this.talkService
      .conversation(scope, id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (conversation) => {
          if (this.opening() !== id) return;
          this.opening.set(null);
          this.show(conversation);
        },
        error: (error: HttpErrorResponse) => {
          if (this.opening() !== id) return;
          this.opening.set(null);
          this.toastService.show(
            this.translate(
              error.status === 404 ? 'talk.conversationGone' : 'talk.conversationError',
            ),
          );
          this.closePanel();
          this.openChats();
        },
      });
  }

  askDelete(id: string): void {
    this.deleting.set(id);
  }

  cancelDelete(): void {
    this.deleting.set(null);
  }

  /** Deletes the conversation the confirmation asked about; an open one makes way for a new one. */
  confirmDelete(): void {
    const scope = this.scope();
    const id = this.deleting();
    this.deleting.set(null);
    if (!scope || !id) return;
    this.talkService
      .deleteConversation(scope, id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.conversations.update((list) => list.filter((c) => c.id !== id));
          if (id === this.conversationId()) this.reset();
          this.announce('talk.conversationDeleted');
        },
        error: (error: HttpErrorResponse) => {
          if (error.status === 404) {
            this.conversations.update((list) => list.filter((c) => c.id !== id));
            if (id === this.conversationId()) this.reset();
          } else {
            this.toastService.show(this.translate('talk.deleteConversationError'));
          }
        },
      });
  }

  // ── Suggested edits ──

  setMode(proposalId: string, mode: ProposalView['mode']): void {
    this.patchProposal(proposalId, () => ({ mode }));
  }

  /** Moves the walk-through to another change and highlights its text on the page. */
  step(proposalId: string, delta: number): TalkProposalChange | null {
    const proposal = this.proposals()[proposalId];
    if (!proposal) return null;
    const index = Math.min(Math.max(proposal.index + delta, 0), proposal.changes.length - 1);
    this.patchProposal(proposalId, () => ({ index }));
    const change = proposal.changes[index];
    this.highlight(change.target);
    return change;
  }

  /** Highlights a text on the page for a moment. */
  highlight(target: TalkTargetRef): void {
    clearTimeout(this.spotlightTimer);
    this.spotlight.set(targetId(target));
    this.spotlightTimer = setTimeout(() => this.spotlight.set(null), SPOTLIGHT_MS);
  }

  /** Includes or leaves out one change of a pending proposal. */
  toggleChange(proposalId: string, index: number): void {
    this.patchProposal(proposalId, (p) => ({
      skipped: p.skipped.includes(index)
        ? p.skipped.filter((i) => i !== index)
        : [...p.skipped, index],
      warnings: null,
      problem: null,
    }));
  }

  /** Opens a change's text box, filled with the user's wording so far or the suggestion. */
  editChange(proposalId: string, index: number): void {
    this.patchProposal(proposalId, (p) => ({
      editing: p.editing.includes(index) ? p.editing : [...p.editing, index],
      edits: index in p.edits ? p.edits : { ...p.edits, [index]: p.changes[index]?.after ?? '' },
    }));
  }

  setChangeText(proposalId: string, index: number, text: string): void {
    this.patchProposal(proposalId, (p) => ({
      edits: { ...p.edits, [index]: text },
      warnings: null,
    }));
  }

  /** Closes a change's text box; wording that reads as the suggestion counts as not edited. */
  finishEdit(proposalId: string, index: number): void {
    this.patchProposal(proposalId, (p) => ({
      editing: p.editing.filter((i) => i !== index),
      edits: isEdited(p, index) ? p.edits : withoutKey(p.edits, index),
    }));
  }

  /** Back to the assistant's wording for a change. */
  resetChange(proposalId: string, index: number): void {
    this.patchProposal(proposalId, (p) => ({
      editing: p.editing.filter((i) => i !== index),
      edits: withoutKey(p.edits, index),
      warnings: null,
    }));
  }

  /** After the fact check: back to the text boxes of the reworded changes, the first one shown. */
  keepEditing(proposalId: string): void {
    this.patchProposal(proposalId, (p) => {
      const reworded = included(p).filter((i) => isEdited(p, i));
      return { warnings: null, editing: reworded, index: reworded[0] ?? p.index };
    });
  }

  /** True when Apply can go: a pending proposal with a change to save and no empty wording. */
  canApply(proposalId: string): boolean {
    const proposal = this.proposals()[proposalId];
    if (!proposal || proposal.status !== 'pending' || proposal.busy) return false;
    const chosen = included(proposal);
    return chosen.length > 0 && chosen.every((i) => (proposal.edits[i] ?? 'x').trim() !== '');
  }

  /**
   * Apply: saves the included changes, each in the user's wording where they gave it, then has
   * the page read itself again; Undo stands in for "are you sure?". When the user's wording fails
   * the fact check, nothing is saved until they choose Apply anyway (`acceptWarnings`).
   */
  async apply(proposalId: string, acceptWarnings = false): Promise<void> {
    const scope = this.scope();
    const proposal = this.proposals()[proposalId];
    if (!scope || !proposal || !this.canApply(proposalId)) return;
    this.patchProposal(proposalId, () => ({ busy: 'apply', problem: null }));
    try {
      const body = applyBody(proposal, acceptWarnings);
      const result = await firstValueFrom(
        body
          ? this.talkService.applyProposal(scope, proposalId, body)
          : this.talkService.applyProposal(scope, proposalId),
      );
      this.patchProposal(proposalId, (p) => appliedView(p, result));
      await this.saved(result.changes.map((change) => change.target));
      this.flashApplied(proposalId);
      this.announce(result.status === 'partially_applied' ? 'talk.editAppliedPart' : 'talk.editApplied');
    } catch (error) {
      this.applyFailed(proposalId, error as HttpErrorResponse);
    } finally {
      this.patchProposal(proposalId, () => ({ busy: null }));
    }
  }

  async discard(proposalId: string): Promise<void> {
    const scope = this.scope();
    const proposal = this.proposals()[proposalId];
    if (!scope || proposal?.status !== 'pending' || proposal.busy) return;
    this.patchProposal(proposalId, () => ({ busy: 'discard', problem: null }));
    try {
      await firstValueFrom(this.talkService.discardProposal(scope, proposalId));
      this.patchProposal(proposalId, () => ({ status: 'discarded' }));
      this.announce('talk.editDiscarded');
    } catch (error) {
      const resolved = resolvedStatus(error as HttpErrorResponse);
      if (resolved) this.patchProposal(proposalId, () => ({ status: resolved }));
      else this.toastService.show(this.translate('talk.discardError'));
    } finally {
      this.patchProposal(proposalId, () => ({ busy: null }));
    }
  }

  /** True while Undo can put back the texts of an applied proposal: it is their latest edit. */
  canUndo(proposalId: string): boolean {
    const proposals = this.proposals();
    const proposal = proposals[proposalId];
    if (!proposal || proposal.undone || !SAVED.includes(proposal.status)) return false;
    const later = Object.values(proposals).filter(
      (other) =>
        other.messageId > proposal.messageId && SAVED.includes(other.status) && !other.undone,
    );
    return !later.some((other) =>
      savedChanges(other).some((c) =>
        savedChanges(proposal).some((p) => sameTarget(c.target, p.target)),
      ),
    );
  }

  /**
   * Restores each text to the version before the proposal's edit, unless it changed since. A
   * status put back changes the AI match, the counts and the applicant's status back too.
   */
  async undo(proposalId: string): Promise<void> {
    const scope = this.scope();
    const proposal = this.proposals()[proposalId];
    if (!scope || !proposal || proposal.busy || !this.canUndo(proposalId)) return;
    this.patchProposal(proposalId, () => ({ busy: 'undo' }));
    try {
      const steps: { target: TalkTargetRef; before: TalkVersion; label: string }[] = [];
      for (const change of savedChanges(proposal)) {
        const versions = await firstValueFrom(this.talkService.versions(scope, change.target));
        const saved = proposal.applied?.find((a) => sameTarget(a.target, change.target));
        const newest = versions[0];
        // Without the saved version (a reopened conversation), the newest edit must read as saved.
        const text = (change.applied_text ?? change.after).trim();
        const ours = saved
          ? newest?.id === saved.version_id
          : newest?.source === 'edit' && newest.text.trim() === text;
        if (ours && versions[1]) {
          steps.push({ target: change.target, before: versions[1], label: change.label });
        } else if (proposal.status !== 'failed') {
          // A text moved on since; a failed apply simply did not save every text.
          this.toastService.show(this.translate('talk.undoUnavailable'), 'warning');
          return;
        }
      }
      if (!steps.length) {
        this.toastService.show(this.translate('talk.undoUnavailable'), 'warning');
        return;
      }
      // Each text goes back on its own: one that cannot is named, and the page shows the rest.
      const restored: TalkTargetRef[] = [];
      const failed: string[] = [];
      for (const { target, before, label } of steps) {
        try {
          await firstValueFrom(this.talkService.restore(scope, before.id));
          restored.push(target);
        } catch {
          failed.push(label);
        }
      }
      if (restored.length) void this.saved(restored);
      if (failed.length) {
        this.toastService.show(
          this.translate(restored.length ? 'talk.undoPartly' : 'talk.undoError', {
            labels: failed.join(', '),
          }),
        );
        return;
      }
      if (this.recentlyApplied() === proposalId) this.recentlyApplied.set(null);
      this.patchProposal(proposalId, () => ({ undone: true }));
      this.announce('talk.editUndone');
    } catch {
      this.toastService.show(this.translate('talk.undoError'));
    } finally {
      this.patchProposal(proposalId, () => ({ busy: null }));
    }
  }

  /** A text moved on since the proposal: send the question that produced it again. */
  askAgain(proposalId: string): void {
    const proposal = this.proposals()[proposalId];
    const question = proposal && this.questionBefore(proposal.messageId);
    if (!question || this.working()) return;
    void this.run(question.text, question.about);
  }

  // ── Citations ──

  /** Opens a cited file at the cited page: its document id is the file's name. */
  openCitation(documentId: string, page: number): void {
    if (!documentId) {
      this.toastService.show(this.translate('talk.documentUnavailable'), 'warning');
      return;
    }
    this.citedFile.set({ name: documentId, page });
  }

  // ── Attachments ──

  /** Uploads files for the next message. */
  attach(files: File[]): void {
    const scope = this.scope();
    if (!scope) return;
    for (const file of files) {
      const name = file.name;
      if (!ATTACHMENT_TYPES.some((type) => name.toLowerCase().endsWith(type))) {
        this.toastService.show(this.translate('talk.attachmentType', { name }), 'warning');
        continue;
      }
      if (file.size > MAX_ATTACHMENT_BYTES) {
        this.toastService.show(this.translate('talk.attachmentSize', { name, size: String(MAX_ATTACHMENT_MB) }), 'warning');
        continue;
      }
      const key = this.nextId++;
      this.attachments.update((list) => [...list, { key, name, id: null }]);
      this.talkService
        .attach(scope, file)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (uploaded) =>
            this.attachments.update((list) =>
              list.map((item) =>
                item.key === key ? { ...item, id: uploaded.attachment_id } : item,
              ),
            ),
          error: (error: HttpErrorResponse) => {
            this.removeAttachment(key);
            this.toastService.show(this.translate(attachmentError(error.status), { name, size: String(MAX_ATTACHMENT_MB) }));
          },
        });
    }
  }

  removeAttachment(key: number): void {
    this.attachments.update((list) => list.filter((item) => item.key !== key));
  }

  // ── Internals ──

  /** Empties the chat: no conversation, focus, quote, files or running turn. */
  private reset(): void {
    this.cancelTurn();
    this.opening.set(null);
    this.conversationId.set(null);
    this.title.set(null);
    this.messages.set([]);
    this.proposals.set({});
    this.context.set(null);
    this.quote.set(null);
    this.attachments.set([]);
    this.stopHighlights();
  }

  /** Ends the flash of an applied edit and the walk-through's highlight, if either is on. */
  private stopHighlights(): void {
    clearTimeout(this.appliedTimer);
    clearTimeout(this.spotlightTimer);
    this.recentlyApplied.set(null);
    this.spotlight.set(null);
  }

  private cancelTurn(): void {
    this.turn?.abort();
    this.turn = null;
    this.working.set(false);
    this.replying.set(false);
  }

  /**
   * Sends one message and streams the reply into the chat. It goes with the focus's target or
   * focus (or `about`, to ask a question again the way it was first asked) and the pending
   * quote and files, which are sent once.
   */
  private async run(
    message: string,
    about?: { target: TalkTargetRef | null; focus: TalkFocus | null },
  ): Promise<void> {
    const scope = this.scope();
    if (!scope) return;
    this.cancelTurn();
    const turn = (this.turn = new AbortController());
    const context = this.context();
    const target = about ? about.target : (context?.target ?? null);
    // A text in focus also goes with its label as a title-only focus. The backend answers about
    // the target and only stores the title, which tells a reopened chat its section and row.
    const focus = about
      ? about.focus
      : (context?.focus ??
        (context?.target ? { title: context.label.slice(0, MAX_FOCUS_TITLE), text: '' } : null));
    const quote = this.quote();
    const files = this.attachments();
    const conversationId = this.conversationId();
    this.quote.set(null);
    this.attachments.set([]);
    this.working.set(true);
    this.replying.set(false);
    this.add({
      role: 'user',
      text: message,
      quote,
      about: { target, focus },
      ...(files.length ? { files: files.map((file) => file.name) } : {}),
    });

    let replyId: number | null = null;
    let done: TalkDone | null = null;
    let failure: { message: string; status: number } | null = null;
    const events = this.talkService.send(
      scope,
      {
        message,
        conversation_id: conversationId,
        target,
        focus,
        quote,
        attachment_ids: files.map((file) => file.id ?? ''),
        lang: this.translationService.language(),
      },
      turn.signal,
    );
    for await (const event of events) {
      if (turn.signal.aborted) break;
      if (event.type === 'status') {
        if (event.conversation_id) this.conversationId.set(event.conversation_id);
        if (event.message === 'proposing') {
          // The model has written an edit; its card comes with done, after it is checked and saved.
          if (replyId === null) {
            replyId = this.add({ role: 'agent', text: '', streaming: true });
            this.replying.set(true);
          }
          this.patch(replyId, (m) => ({ ...m, proposing: true }));
        }
      } else if (event.type === 'delta') {
        if (replyId === null) {
          replyId = this.add({ role: 'agent', text: '', streaming: true });
          this.replying.set(true);
        }
        this.patch(replyId, (m) => ({ ...m, text: m.text + event.text }));
      } else if (event.type === 'done') {
        done = event;
      } else {
        failure = event;
      }
    }
    if (turn.signal.aborted) return;
    this.turn = null;

    if (done) this.finish(done, replyId);
    else this.fail(failure, conversationId, replyId);
    this.working.set(false);
    this.replying.set(false);
  }

  private finish(done: TalkDone, replyId: number | null): void {
    if (done.conversation_id) this.conversationId.set(done.conversation_id);
    if (done.title) this.title.set(done.title);
    const reply: Partial<ChatMessage> = {
      text: done.reply,
      streaming: false,
      proposing: false,
      suggestions: (done.suggestions ?? []).filter((s) => typeof s === 'string' && s.trim()),
      sources: done.sources ?? [],
      citations: done.citations ?? [],
      ...(done.proposal ? { proposalId: done.proposal.id } : {}),
    };
    const id = replyId ?? this.add({ role: 'agent', text: '' });
    this.patch(id, (m) => ({ ...m, ...reply }));
    if (done.proposal) this.addProposal(done.proposal, id);
  }

  /** Nothing was saved. The reply says why: the event's own message when it has one. */
  private fail(
    failure: { message: string; status: number } | null,
    conversationId: string | null,
    replyId: number | null,
  ): void {
    const status = failure?.status ?? 0;
    const gone =
      status === 404 && conversationId !== null && /conversation/i.test(failure?.message ?? '');
    if (gone) this.conversationId.set(null);
    // 401: the portal gives the page a token when it loads and never renews it.
    const text = gone
      ? this.translate('talk.conversationGone')
      : status === 0
        ? this.translate('talk.talkUnavailable')
        : status === 401
          ? this.translate('talk.sessionExpired')
          : failure?.message || this.translate('talk.talkError');
    const reply: Partial<ChatMessage> = {
      text,
      streaming: false,
      proposing: false,
      failed: true,
      ...(gone ? { gone } : {}),
    };
    const id = replyId ?? this.add({ role: 'agent', text: '' });
    this.patch(id, (m) => ({ ...m, ...reply }));
  }

  private applyFailed(proposalId: string, error: HttpErrorResponse): void {
    const raw = error.error?.detail;
    if (error.status === 422 && Array.isArray(raw?.problems)) {
      // The user's wording failed the fact check: nothing was saved; they confirm or keep editing.
      this.patchProposal(proposalId, () => ({ warnings: raw.problems.map(String) }));
      this.announce('talk.editWarnings');
      return;
    }
    const detail = typeof raw === 'string' ? raw : '';
    if (error.status === 400 && detail) {
      this.patchProposal(proposalId, () => ({ problem: { kind: 'error', message: detail } }));
      return;
    }
    if (error.status === 409 && /changed since/i.test(detail)) {
      this.patchProposal(proposalId, () => ({
        problem: { kind: 'changed', message: this.translate('talk.editChanged') },
      }));
      this.announce('talk.editChanged');
      return;
    }
    const resolved = resolvedStatus(error);
    if (resolved) {
      this.patchProposal(proposalId, () => ({ status: resolved }));
    } else if (error.status === 409 && detail) {
      // The backend says why the text cannot change, and nothing was changed.
      this.patchProposal(proposalId, () => ({ problem: { kind: 'error', message: detail } }));
    } else if (error.status >= 500) {
      // Saving stopped part way: the texts saved so far can be undone.
      this.patchProposal(proposalId, () => ({ status: 'failed' }));
      void this.saved([]);
      this.announce('talk.editFailed');
    } else {
      this.patchProposal(proposalId, () => ({
        problem: { kind: 'error', message: this.translate('talk.applyError') },
      }));
    }
  }

  /** Shows a reopened conversation. */
  private show(conversation: TalkConversation): void {
    this.conversationId.set(conversation.id);
    this.title.set(conversation.title || null);
    const messages: ChatMessage[] = [];
    const proposals: Record<string, ProposalView> = {};
    for (const stored of conversation.messages) {
      const id = this.nextId++;
      if (stored.role === 'user') {
        messages.push({
          id,
          role: 'user',
          text: stored.content,
          quote: stored.quote,
          about: {
            target: stored.target,
            focus: stored.focus_title ? { title: stored.focus_title, text: '' } : null,
          },
        });
      } else {
        messages.push({
          id,
          role: 'agent',
          text: stored.content,
          suggestions: stored.suggestions ?? [],
          sources: stored.sources ?? [],
          citations: stored.citations ?? [],
          ...(stored.proposal ? { proposalId: stored.proposal.id } : {}),
        });
        if (stored.proposal) proposals[stored.proposal.id] = proposalView(stored.proposal, id);
      }
    }
    this.messages.set(messages);
    this.proposals.set(proposals);
    this.refocus();
  }

  /** Focuses the chat where its latest question was asked from, and has the page show it. */
  private refocus(): void {
    const asked = [...this.messages()]
      .reverse()
      .find((m) => m.role === 'user' && (m.about?.target || m.about?.focus?.title));
    const context =
      asked && this.focusResolver
        ? this.focusResolver({
            target: asked.about?.target ?? null,
            focusTitle: asked.about?.focus?.title || null,
          })
        : null;
    this.context.set(context);
    this.reveal.set(context);
  }

  private addProposal(proposal: TalkProposal, messageId: number): void {
    this.proposals.update((all) => ({ ...all, [proposal.id]: proposalView(proposal, messageId) }));
  }

  private patchProposal(
    id: string,
    change: (proposal: ProposalView) => Partial<ProposalView>,
  ): void {
    this.proposals.update((all) =>
      all[id] ? { ...all, [id]: { ...all[id], ...change(all[id]) } } : all,
    );
  }

  private flashApplied(proposalId: string): void {
    clearTimeout(this.appliedTimer);
    this.recentlyApplied.set(proposalId);
    this.appliedTimer = setTimeout(() => this.recentlyApplied.set(null), APPLIED_FLASH_MS);
  }

  /** The texts the backend saved: the page reads itself again. False when it could not. */
  private async saved(targets: TalkTargetRef[]): Promise<boolean> {
    try {
      return (await this.onSaved?.(targets)) !== false;
    } catch {
      return false;
    }
  }

  /** The user message a reply answered. */
  private questionBefore(messageId: number): ChatMessage | undefined {
    const messages = this.messages();
    const index = messages.findIndex((m) => m.id === messageId);
    return messages
      .slice(0, index < 0 ? messages.length : index)
      .reverse()
      .find((m) => m.role === 'user');
  }

  private announce(key: string): void {
    this.announcement.set(this.translate(key));
  }

  private add(message: Omit<ChatMessage, 'id'>): number {
    const id = this.nextId++;
    this.messages.update((messages) => [...messages, { ...message, id }]);
    return id;
  }

  private patch(id: number, change: (message: ChatMessage) => ChatMessage): void {
    this.messages.update((messages) => messages.map((m) => (m.id === id ? change(m) : m)));
  }

  private translate(key: string, params?: Record<string, string>): string {
    return this.translationService.translate(key, params);
  }
}

function proposalView(proposal: TalkProposal, messageId: number): ProposalView {
  return {
    ...proposal,
    changes: proposal.changes ?? [],
    messageId,
    index: 0,
    mode: 'changes',
    busy: null,
    problem: null,
    skipped: [],
    edits: {},
    editing: [],
    warnings: null,
  };
}

/** Statuses whose texts were saved, at least in part, so Undo can put them back. */
const SAVED: ProposalStatus[] = ['applied', 'partially_applied', 'failed'];

/** The changes of a saved proposal that were applied (all of them when it does not say). */
function savedChanges(proposal: ProposalView): TalkProposalChange[] {
  return proposal.changes.filter((change) => change.status !== 'skipped');
}

/** Positions of the changes Apply would save. */
export function included(proposal: ProposalView): number[] {
  return proposal.changes.map((_, index) => index).filter((i) => !proposal.skipped.includes(i));
}

/** True when the user's wording for a change differs from the suggestion. */
export function isEdited(proposal: ProposalView, index: number): boolean {
  const text = proposal.edits[index];
  return text !== undefined && text.trim() !== (proposal.changes[index]?.after ?? '').trim();
}

/** The wording a change shows: the user's while pending, else what was saved, else the suggestion. */
export function changeText(proposal: ProposalView, index: number): string {
  const change = proposal.changes[index];
  if (!change) return '';
  if (proposal.status === 'pending' && index in proposal.edits) return proposal.edits[index];
  return change.applied_text ?? change.after;
}

/** The apply request: none when every change goes as proposed, else the chosen ones and wording. */
function applyBody(proposal: ProposalView, acceptWarnings: boolean): TalkApplyBody | null {
  const chosen = included(proposal);
  const reworded = chosen.filter((i) => isEdited(proposal, i));
  if (chosen.length === proposal.changes.length && !reworded.length && !acceptWarnings) return null;
  return {
    changes: chosen.map((index) =>
      isEdited(proposal, index) ? { index, text: proposal.edits[index].trim() } : { index },
    ),
    ...(acceptWarnings ? { accept_warnings: true } : {}),
  };
}

/** The proposal once applied: its status, the saved versions, and what became of each change. */
function appliedView(proposal: ProposalView, result: TalkApplied): Partial<ProposalView> {
  return {
    status: result.status,
    applied: result.changes,
    editing: [],
    warnings: null,
    changes: proposal.changes.map((change, index) => {
      const saved = result.changes.find((c) =>
        c.index === undefined ? sameTarget(c.target, change.target) : c.index === index,
      );
      // "applied" means every change was; only a partial apply leaves changes out.
      if (!saved && result.status === 'partially_applied') return { ...change, status: 'skipped' };
      return {
        ...change,
        status: 'applied',
        ...(saved?.edited ? { applied_text: saved.updated_text } : {}),
      };
    }),
  };
}

function withoutKey(edits: Record<number, string>, index: number): Record<number, string> {
  const rest = { ...edits };
  delete rest[index];
  return rest;
}

/** A 409 for a proposal resolved elsewhere names its status: "This proposal was already applied." */
function resolvedStatus(error: HttpErrorResponse): ProposalStatus | null {
  if (error.status !== 409) return null;
  const detail = typeof error.error?.detail === 'string' ? error.error.detail : '';
  const match = /already (partially_applied|applied|discarded|failed)/i.exec(detail);
  return match ? (match[1].toLowerCase() as ProposalStatus) : null;
}

function attachmentError(status: number): string {
  switch (status) {
    case 400:
      return 'talk.attachmentType';
    case 413:
      return 'talk.attachmentSize';
    case 422:
      return 'talk.attachmentUnreadable';
    default:
      return 'talk.attachmentError';
  }
}
