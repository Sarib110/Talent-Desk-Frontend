/**
 * Ask Gemini on the CV recruitment pages, as the backend's chat endpoints send it
 * (diyar-united-agents shared/agent_chat; the CV recruitment adapters are hr_agents/cv_recruitment/talk.py
 * for the applicant page, which edits, and page_talk.py for every other page, which answers only).
 * The chat is the claims results page's (claims-agent renewed-results-ui), by way of the Best
 * Combination frontend's port, so all of them look and work the same.
 */

/**
 * Where on a page a chat can be focused: the applicant page's sections, or another page's own
 * (its `data-section` names, page-talk.ts).
 */
export type TalkSection = 'summary' | 'requirements' | 'attachments' | 'form' | (string & {});

/** Which starter prompts a new conversation shows (talk.prompts.ts). */
export type PromptSet =
  | 'general'
  | 'summary'
  | 'requirements'
  | 'requirementRow'
  | 'attachments'
  | 'documentRow'
  | 'form'
  // The pages that answer only (page-talk.ts): the whole page, a section, or one row.
  | 'home'
  | 'homeAgent'
  | 'homeList'
  | 'homeRow'
  | 'batches'
  | 'batchRow'
  | 'batch'
  | 'cvRow'
  | 'cv'
  | 'cvSection'
  | 'cvField'
  | 'jobs'
  | 'jobRow'
  | 'adverts'
  | 'advertRow'
  | 'advert'
  | 'job'
  | 'jobPost'
  | 'applicantRow'
  | 'onboarding'
  | 'candidateRow'
  | 'candidate'
  | 'candidateOracle'
  | 'candidateDocs'
  | 'candidateDocRow';

/**
 * The words that say what a chat is about, as translation keys: Gemini's greeting, the ask bar's
 * placeholder, and on the Conversations tab its way back, its lead and its hint when empty.
 */
export interface TalkWords {
  greeting: string;
  ask: string;
  back: string;
  chatsLead: string;
  noChatsHint: string;
}

export const APPLICANT_WORDS: TalkWords = {
  greeting: 'talk.greeting',
  ask: 'talk.askAboutApplicant',
  back: 'talk.backToResults',
  chatsLead: 'talk.chatsLead',
  noChatsHint: 'talk.noConversationsHint',
};

/** The pages that answer only, by the name of their words in the locale files (talk.pages.<page>). */
export type TalkPage =
  | 'home'
  | 'cvExtraction'
  | 'batch'
  | 'cv'
  | 'localHiring'
  | 'advert'
  | 'job'
  | 'onboarding'
  | 'candidate';

export function pageWords(page: TalkPage): TalkWords {
  const key = `talk.pages.${page}`;
  return {
    greeting: `${key}.greeting`,
    ask: `${key}.ask`,
    back: `${key}.back`,
    chatsLead: `${key}.chatsLead`,
    noChatsHint: `${key}.noChatsHint`,
  };
}

/**
 * The texts the chat can change, as the backend names them: the AI summary; a requirement's
 * result and status, by the requirement's id; a document's status and note, by the attachment's
 * id (seeded rows go by place, "doc-2", as the page names them); and a form value, by its label
 * key, for an applicant uploaded in this workspace (an applicant from KOC keeps Oracle's).
 */
export type TalkTargetKey =
  | 'ai_summary'
  | 'requirement_result'
  | 'requirement_status'
  | 'document_status'
  | 'document_note'
  | 'form_value';

export interface TalkTargetRef {
  key: TalkTargetKey;
  ref: string | null;
}

export const SUMMARY_TARGET: TalkTargetRef = { key: 'ai_summary', ref: null };

/** A requirement's row: the chat opens on its status, and its result is the row's other text. */
export function requirementTarget(ref: string): TalkTargetRef {
  return { key: 'requirement_status', ref };
}

/** A document's row: the chat opens on its note, which every document has; its status needs a file. */
export function documentTarget(ref: string): TalkTargetRef {
  return { key: 'document_note', ref };
}

/** True when the target is one of the row's texts (a requirement's or a document's). */
export function inRow(target: TalkTargetRef, ref: string): boolean {
  return target.ref === ref && target.key !== 'form_value';
}

export function targetId(target: TalkTargetRef): string {
  return target.ref ? `${target.key}:${target.ref}` : target.key;
}

export function sameTarget(a: TalkTargetRef, b: TalkTargetRef): boolean {
  return a.key === b.key && (a.ref ?? '') === (b.ref ?? '');
}

/** A section that is not one editable text: its heading and what the page shows of it. */
export interface TalkFocus {
  title: string;
  text: string;
}

/**
 * What an Ask Gemini conversation is focused on: a section, or one row of it (a requirement or a
 * document). Every message of the conversation sends its `target`, with `label` as a title-only
 * focus that the backend stores but does not answer from, or else its `focus`.
 */
export interface TalkContext {
  section: TalkSection;
  /** The focused row's ref (a requirement's or a document's); none when the whole section is in focus. */
  row?: string;
  /** The focus banner's text, e.g. "Requirement: Minimum GPA 2.00". */
  label: string;
  /** The editable text in focus. */
  target: TalkTargetRef | null;
  /** A section or row that is not one editable text: its heading and the text the page shows. */
  focus: TalkFocus | null;
  prompts: PromptSet;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'agent';
  text: string;
  /** Page text the user selected and asked about. */
  quote?: string | null;
  /** Names of the files sent with a user message. */
  files?: string[];
  /** What a user message was about, so Ask again can send it the same way. */
  about?: { target: TalkTargetRef | null; focus: TalkFocus | null };
  /** A reply that is still arriving. */
  streaming?: boolean;
  /** The turn failed; `text` says why. */
  failed?: boolean;
  /** The conversation was deleted elsewhere; the reply offers to start again. */
  gone?: boolean;
  /** Follow-up questions under the last answer. */
  suggestions?: string[];
  /** Documents the reply cites. */
  sources?: TalkSource[];
  /** The passages the reply cites: file, page and paragraph. */
  citations?: TalkCitation[];
  /** The edit the reply proposes, kept in `TalkState.proposals`. */
  proposalId?: string;
  /** The reply proposes an edit that is still being checked and saved; its card comes with done. */
  proposing?: boolean;
}

/** A file attached in the Ask Gemini panel, sent with the next message. */
export interface PendingAttachment {
  key: number;
  name: string;
  /** The backend's attachment id, null while it uploads. */
  id: string | null;
}

export interface TalkRequest {
  message: string;
  /** Null starts a new conversation. */
  conversation_id: string | null;
  target: TalkTargetRef | null;
  focus: TalkFocus | null;
  /** Page text the user selected; sent once, with the first message after the selection. */
  quote: string | null;
  attachment_ids: string[];
  lang: 'en' | 'ar';
}

/**
 * A document the reply cites inline as "(DOC2 | page 1)": its id is the attachment's (the page opens
 * that attachment's file), `filename` the file's name and `document_type` the attachment's title.
 */
export interface TalkSource {
  ref: string;
  document_id: string;
  filename: string;
  document_type?: string;
}

/** A passage the reply cites, in the order cited. */
export interface TalkCitation extends TalkSource {
  /** Null when the passage has no page. */
  page: number | null;
  /** The passage's own text the statement rests on, as read from the file. */
  paragraph: string;
  /** The words the reply quotes from it. */
  quote: string | null;
}

export type ProposalStatus = 'pending' | 'applied' | 'partially_applied' | 'discarded' | 'failed';

/** One text a proposal rewrites; `label` names it as the page shows it. */
export interface TalkProposalChange {
  target: TalkTargetRef;
  label: string;
  before: string;
  after: string;
  /** Once the proposal is applied: whether this change was, or was left out. */
  status?: 'applied' | 'skipped';
  /** The user's own wording, when they reworded the change before applying it. */
  applied_text?: string;
}

/** New wording the assistant proposes; nothing changes on the page until it is applied. */
export interface TalkProposal {
  id: string;
  status: ProposalStatus;
  explanation: string;
  changes: TalkProposalChange[];
}

export interface TalkAppliedChange {
  /** The change's position in the proposal's `changes`. */
  index: number;
  target: TalkTargetRef;
  label: string;
  /** True when the user's own wording was saved instead of the suggestion. */
  edited: boolean;
  version_id: string;
  previous_text: string;
  updated_text: string;
}

export interface TalkApplied {
  /** "partially_applied" when some changes were left out. */
  status: 'applied' | 'partially_applied';
  /** Only the changes that were applied. */
  changes: TalkAppliedChange[];
}

/** A change to apply, by its position in the proposal, with the user's own wording if they gave it. */
export interface TalkApplyChoice {
  index: number;
  text?: string;
}

/** What Apply saves; with no body, every change as proposed. */
export interface TalkApplyBody {
  changes?: TalkApplyChoice[];
  /** Save the user's wording even though it fails the fact check (after a 422). */
  accept_warnings?: boolean;
}

export interface TalkDone {
  type: 'done';
  message_id: string;
  conversation_id: string;
  title: string | null;
  reply: string;
  suggestions: string[];
  proposal: TalkProposal | null;
  sources: TalkSource[];
  citations?: TalkCitation[];
}

/** One server-sent event of a turn. */
export type TalkEvent =
  | { type: 'status'; message: string; conversation_id?: string }
  | { type: 'delta'; text: string }
  | TalkDone
  | { type: 'error'; message: string; status: number };

/** A conversation in the Conversations list, latest first. */
export interface TalkConversationSummary {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  /** How many messages the user sent. */
  question_count: number;
  /** The start of the last answer. */
  preview: string;
}

export type TalkStoredMessage =
  | {
      id: string;
      role: 'user';
      content: string;
      created_at: string;
      target: TalkTargetRef | null;
      quote: string | null;
      focus_title: string | null;
      attachment_ids: string[];
    }
  | {
      id: string;
      role: 'assistant';
      content: string;
      created_at: string;
      suggestions: string[];
      sources: TalkSource[];
      citations?: TalkCitation[];
      proposal: TalkProposal | null;
    };

/** A reopened conversation, oldest message first. */
export interface TalkConversation {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages: TalkStoredMessage[];
}

export interface TalkAttachment {
  attachment_id: string;
  filename: string;
  pages: number;
  characters: number;
  scan_status: string;
}

export interface TalkVersion {
  id: string;
  text: string;
  source: 'original' | 'edit' | 'restore';
  created_by: string | null;
  created_at: string;
}

export interface TalkRestore {
  target: TalkTargetRef;
  version_id: string;
  restored_from: string;
  previous_text: string;
  updated_text: string;
}
