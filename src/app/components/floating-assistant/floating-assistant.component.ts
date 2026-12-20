import { aiIcon, aiName, aiProvider, aiLoaderIcon } from '../../ai-brand';
import {
  Component,
  HostListener,
  Input,
  Output,
  EventEmitter,
  inject,
  OnInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  ChangeDetectorRef,
  PLATFORM_ID,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TranslationService } from '../../services/translation.service';
import { ThemeService } from '../../services/theme.service';
import { CvRecruitmentApiService, ChatContextDto } from '../../services/cv-recruitment-api.service';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { AssistantFocusService } from '../../services/assistant-focus.service';
import { MarkdownPipe } from '../../pipes/markdown.pipe';
import { STARTER_PROMPTS } from './assistant-prompts';
import { Subscription } from 'rxjs';

export interface ChatFocus {
  title: string;
  text: string;
}

export interface AssistantChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  quote?: string;
  isStreaming?: boolean;
  suggestions?: string[];
  html?: SafeHtml | string;
  _pending?: string;
  _revealing?: boolean;
  _done?: boolean;
}

@Component({
  selector: 'app-floating-assistant',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <!-- ========================================================================= -->
    <!-- STATE 1: COLLAPSED BAR (Search/Ask Bar fixed at the bottom of the screen) -->
    <!-- ========================================================================= -->
    <div *ngIf="!isExpanded"
         [attr.dir]="isArabic ? 'rtl' : 'ltr'"
         [class.ast-light]="isLight"
         [style.left.px]="frame.left" [style.right.px]="frame.right" [style.bottom.px]="frame.bottom + 20"
         class="ast fixed z-40 flex justify-center pointer-events-none">

      <div (click)="openAssistant()"
           class="floating-bar group relative w-[90%] max-w-[720px] pointer-events-auto h-[52px] rounded-full flex flex-row items-center justify-between px-3 cursor-pointer shadow-[0_10px_30px_rgba(0,0,0,0.45)] hover:shadow-[0_12px_35px_rgba(0,0,0,0.55)] transition-all overflow-hidden">

        <!-- Rotating Conic Glow Gradient (Clockwise Train Effect) -->
        <div class="rotating-border-train pointer-events-none"></div>

        <!-- Solid Background Inside 1px Thin Border -->
        <div class="absolute inset-[1px] rounded-full bg-[var(--ast-surface)] z-0"></div>

        <!-- Placeholder Text -->
        <div class="text-xs text-[var(--ast-muted)] px-4 select-none relative z-10 flex-grow text-start">
          {{ isArabic ? 'اسأل أي شيء...' : 'Ask me anything' }}
        </div>

        <!-- Action Side: [Mic] + [Send] -->
        <div class="flex items-center gap-2 relative z-10" (click)="$event.stopPropagation()">
          <button *ngIf="speechSupported" type="button"
                  (click)="openWithVoice()"
                  class="p-2 rounded-full text-[var(--ast-muted)] hover:text-[var(--ast-text)] hover:bg-[var(--ast-hover)] transition-all cursor-pointer"
                  [attr.aria-label]="isArabic ? 'إدخال صوتي' : 'Voice input'">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="2" width="6" height="12" rx="3"></rect>
              <path d="M19 10v1a7 7 0 0 1-14 0v-1"></path>
              <line x1="12" y1="18" x2="12" y2="22"></line>
            </svg>
          </button>

          <button type="button"
                  (click)="openAssistant()"
                  class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full ast-send text-xs font-medium transition-all cursor-pointer active:scale-95">
            <span>{{ t('assistant.send') }}</span>
            <svg class="w-3.5 h-3.5" [style.transform]="isArabic ? 'scaleX(-1)' : 'none'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </div>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- STATE 2: EXPANDED MODAL (Centered Popup in the middle of the screen)       -->
    <!-- ========================================================================= -->
    <div *ngIf="isExpanded && !isSplit"
         [style.top.px]="frame.top" [style.left.px]="frame.left" [style.right.px]="frame.right" [style.bottom.px]="frame.bottom"
         class="fixed z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]"
         (click)="closeAssistant()">

      <div [attr.dir]="isArabic ? 'rtl' : 'ltr'"
           (click)="$event.stopPropagation()"
           [class.ast-light]="isLight"
           class="ast expanded-card assistant-glow relative w-full max-w-[1000px] h-[80vh] rounded-2xl border border-[var(--ast-border)] p-6 md:p-8 flex flex-col justify-between shadow-[0_25px_70px_rgba(0,0,0,0.7)]">
        <ng-container *ngTemplateOutlet="panelContent"></ng-container>
      </div>
    </div>

    <!-- ========================================================================= -->
    <!-- STATE 3: SPLIT PANEL (docked at the inline end: right in EN, left in AR)   -->
    <!-- ========================================================================= -->
    <div *ngIf="isExpanded && isSplit"
         [attr.dir]="isArabic ? 'rtl' : 'ltr'"
         [class.ast-light]="isLight"
         [style.top.px]="splitTop" [style.bottom.px]="frame.bottom + 16"
         [style.right.px]="isArabic ? null : frame.right + 16" [style.left.px]="isArabic ? frame.left + 16 : null"
         class="ast expanded-card assistant-glow fixed z-50 w-[var(--assistant-split-w)] max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--ast-border)] p-5 flex flex-col justify-between shadow-[0_25px_70px_rgba(0,0,0,0.5)] animate-[fadeIn_0.2s_ease-out]">
      <ng-container *ngTemplateOutlet="panelContent"></ng-container>
    </div>

    <!-- Floating "Ask Gemini" button over selected text -->
    <button *ngIf="selectionAsk" type="button" class="selection-ask"
            [style.top.px]="selectionAsk.top" [style.left.px]="selectionAsk.left"
            (click)="askAboutSelection()">
      <img [src]="aiIcon" [alt]="aiName" class="w-3.5 h-3.5 object-contain" />
      <span>{{ isArabic ? 'اسأل ' + aiName : 'Ask ' + aiName }}</span>
    </button>

    <ng-template #panelContent>
      <!-- Header Bar: Split Panel + New Session | AI Logo | Close (X) -->
      <div class="flex items-center justify-between w-full shrink-0">
        <div class="flex items-center gap-1">
          <button type="button"
                  (click)="toggleSplit()"
                  class="p-1.5 text-[var(--ast-muted)] hover:text-[var(--ast-text)] transition-colors rounded-md hover:bg-[var(--ast-hover)] cursor-pointer"
                  [title]="isSplit ? (isArabic ? 'نافذة منبثقة' : 'Popup') : (isArabic ? 'عرض جانبي' : 'Split view')">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect width="18" height="18" x="3" y="3" rx="2" ry="2"></rect>
              <line x1="15" x2="15" y1="3" y2="21"></line>
            </svg>
          </button>
          <button type="button"
                  (click)="startNewSession()"
                  class="flex items-center gap-1.5 px-2 py-1.5 text-xs text-[var(--ast-muted)] hover:text-[var(--ast-text)] transition-colors rounded-md hover:bg-[var(--ast-hover)] cursor-pointer"
                  [title]="isArabic ? 'محادثة جديدة' : 'New session'">
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>
            </svg>
            <span>{{ isArabic ? 'محادثة جديدة' : 'New session' }}</span>
          </button>
        </div>

        <!-- Center: AI Brand Icon (Gemini / Copilot) -->
        <div class="flex items-center justify-center">
          <img [src]="aiIcon" [alt]="aiName" class="w-6 h-6 object-contain" />
        </div>

        <!-- Close Button -->
        <button type="button"
                (click)="closeAssistant()"
                class="p-1.5 text-[var(--ast-muted)] hover:text-[var(--ast-text)] transition-colors rounded-md hover:bg-[var(--ast-hover)] cursor-pointer"
                [attr.aria-label]="isArabic ? 'إغلاق' : 'Close'">
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <!-- Focused Section Banner (when opened via a section's Gemini icon) -->
      <div *ngIf="focus && !focusIsSelection" class="mt-3 shrink-0 self-stretch flex items-center gap-2 ps-3 pe-1 py-1.5 rounded-lg border border-[var(--ast-border)] bg-[var(--ast-chip)] text-[11px] text-[var(--ast-muted)]">
        <img [src]="aiIcon" alt="" class="w-3.5 h-3.5 object-contain shrink-0" />
        <span class="shrink-0">{{ isArabic ? 'التركيز على:' : 'Focused on:' }}</span>
        <span class="truncate text-[var(--ast-text)] font-medium" [title]="focus.title">{{ focus.title }}</span>
        <button type="button" (click)="clearFocus()"
                class="ms-auto shrink-0 p-1 rounded-full hover:bg-[var(--ast-hover)] hover:text-[var(--ast-text)] cursor-pointer"
                [attr.aria-label]="isArabic ? 'إلغاء التركيز' : 'Clear focus'">
          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>

      <!-- Chat Conversation Messages Area -->
      <div #chatContainer [class]="isSplit ? 'px-1' : 'px-6 md:px-12'" class="flex-grow overflow-y-auto my-4 space-y-6 flex flex-col justify-start custom-scrollbar">
        <ng-container *ngFor="let msg of messages">
          <!-- User Message -->
          <div *ngIf="msg.sender === 'user'" class="flex justify-end w-full">
            <div class="bg-[var(--ast-bubble)] text-[var(--ast-text)] rounded-xl rtl:rounded-tl-xs ltr:rounded-tr-xs px-4 py-2.5 max-w-[80%] shadow-sm">
              <div *ngIf="msg.quote" class="mb-1.5 ps-2 border-s-2 border-[var(--ast-muted)] text-[11px] md:text-xs text-[var(--ast-muted)] leading-relaxed line-clamp-3" [title]="msg.quote">
                {{ msg.quote }}
              </div>
              <div class="text-xs md:text-sm text-[var(--ast-text)] leading-relaxed">
                {{ msg.text }}
              </div>
            </div>
          </div>

          <!-- Assistant Message -->
          <div *ngIf="msg.sender === 'assistant'" class="w-full max-w-[85%] text-start ps-4 md:ps-8">
            <div *ngIf="msg.isStreaming && !msg.text" class="typing-dots" role="status" [attr.aria-label]="isArabic ? 'جارٍ الكتابة' : 'Typing'">
              <img *ngIf="isCopilot" class="mark" [src]="aiLoader" alt="" /><ng-container *ngIf="!isCopilot"><span></span><span></span><span></span></ng-container>
            </div>
            <div *ngIf="!msg.isStreaming || msg.text" class="chat-markdown text-xs md:text-sm text-[var(--ast-text)] leading-relaxed select-text">
              <span *ngIf="msg.id === 'greeting' && focus && !focusIsSelection; else msgBody">{{ isArabic ? 'مرحباً! كيف يمكنني مساعدتك في «' + focus.title + '»؟' : 'Hello! How can I help you with “' + focus.title + '”?' }}</span>
              <ng-template #msgBody><span [innerHTML]="msg.html"></span></ng-template><span *ngIf="msg.isStreaming" class="inline-block w-1.5 h-3.5 bg-blue-400 ms-1 animate-pulse align-middle"></span>
            </div>

            <!-- Starter / Follow-up Suggestion Chips -->
            <div *ngIf="!msg.isStreaming && msg === messages[messages.length - 1] && suggestionsFor(msg).length"
                 class="flex flex-col items-start gap-2 mt-3">
              <button *ngFor="let s of suggestionsFor(msg); let i = index" type="button"
                      (click)="sendSuggestion(s)"
                      [style.animation-delay.ms]="i * 70"
                      class="suggestion-chip flex items-center gap-2 text-start px-3.5 py-2 rounded-xl bg-[var(--ast-chip)] hover:bg-[var(--ast-chip-hover)] border border-[var(--ast-border)] text-xs md:text-sm text-[var(--ast-text)] transition-all cursor-pointer active:scale-[0.98]">
                <svg class="w-3.5 h-3.5 shrink-0 text-[var(--ast-muted)]" [style.transform]="isArabic ? 'scaleX(-1)' : 'none'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="9 10 4 15 9 20"></polyline>
                  <path d="M20 4v7a4 4 0 0 1-4 4H4"></path>
                </svg>
                <span class="line-clamp-2" [title]="s">{{ s }}</span>
              </button>
            </div>
          </div>
        </ng-container>
      </div>

      <!-- Bottom Controls Section -->
      <div class="w-full flex flex-col gap-4 shrink-0">
        <!-- Selected text quote chip -->
        <div *ngIf="focus && focusIsSelection" class="self-start flex items-center gap-1.5 max-w-full ps-3 pe-1 py-1 rounded-full border border-[var(--ast-border)] bg-[var(--ast-chip)] text-[11px] text-[var(--ast-muted)]">
          <svg class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 6.1H3"/><path d="M21 12.1H3"/><path d="M15.1 18H3"/></svg>
          <span class="truncate text-[var(--ast-text)] font-medium" [title]="focus.text">“{{ focus.text }}”</span>
          <button type="button" (click)="clearFocus()"
                  class="shrink-0 p-1 rounded-full hover:bg-[var(--ast-hover)] hover:text-[var(--ast-text)] cursor-pointer"
                  [attr.aria-label]="isArabic ? 'إلغاء التركيز' : 'Clear focus'">
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>

        <div #inputRow [class.voice-row-active]="isListening"
             class="voice-row pt-3 border-t border-[var(--ast-border)] flex items-center justify-between gap-2 w-full">

          <input #chatInput *ngIf="!isListening" type="text"
                 [(ngModel)]="chatText"
                 (keyup.enter)="onSendMessage()"
                 [placeholder]="isArabic ? 'اسأل أي شيء...' : 'Ask me anything...'"
                 class="flex-grow min-w-0 bg-transparent border-none outline-none text-xs md:text-sm text-[var(--ast-text)] placeholder:text-[var(--ast-muted)] px-2 text-start" />

          <div *ngIf="isListening" class="voice-strip flex-grow min-w-0 flex items-center gap-3 px-2">
            <div #voiceBars class="voice-bars shrink-0" aria-hidden="true">
              <span *ngFor="let b of voiceBarSlots" class="voice-bar"></span>
            </div>
            <div #voiceText class="voice-text flex-grow min-w-0 text-xs md:text-sm text-start" aria-live="polite">
              <span *ngIf="!voiceWords.length" class="voice-shimmer">{{ isArabic ? 'جارٍ الاستماع...' : 'Listening...' }}</span>
              <span *ngFor="let w of voiceWords; trackBy: trackByIndex" class="voice-word" [class.voice-interim]="w.interim">{{ w.text }}</span>
              <span *ngIf="voiceWords.length" class="voice-caret"></span>
            </div>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <button *ngIf="speechSupported" type="button"
                    (click)="toggleVoice()"
                    [ngClass]="isListening ? 'voice-mic-live' : 'bg-[var(--ast-chip)] hover:bg-[var(--ast-chip-hover)] text-[var(--ast-text)]'"
                    [attr.aria-pressed]="isListening"
                    [attr.aria-label]="isListening ? (isArabic ? 'إيقاف الاستماع' : 'Stop listening') : (isArabic ? 'إدخال صوتي' : 'Voice input')"
                    [title]="isListening ? (isArabic ? 'إيقاف الاستماع' : 'Stop listening') : (isArabic ? 'إدخال صوتي' : 'Voice input')"
                    class="p-2.5 rounded-full transition-all cursor-pointer active:scale-95">
              <svg *ngIf="isListening" class="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <rect x="7" y="7" width="10" height="10" rx="2"></rect>
              </svg>
              <svg *ngIf="!isListening" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="9" y="2" width="6" height="12" rx="3"></rect>
                <path d="M19 10v1a7 7 0 0 1-14 0v-1"></path>
                <line x1="12" y1="18" x2="12" y2="22"></line>
              </svg>
            </button>

            <button type="button"
                    (click)="onSendMessage()"
                    class="flex items-center gap-1.5 px-4 py-2.5 rounded-full ast-send text-xs md:text-sm font-medium transition-all cursor-pointer active:scale-95 shadow-xs">
              <svg class="w-3.5 h-3.5" [style.transform]="isArabic ? 'scaleX(-1)' : 'none'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="22" y1="2" x2="11" y2="13"></line>
                <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
              </svg>
              <span>{{ t('assistant.send') }}</span>
            </button>
          </div>
        </div>
      </div>
    </ng-template>
  `,
  styles: [`
    :host {
      display: contents;
    }

    /* Rotating thin border (Clockwise Train Effect) */
    .rotating-border-train {
      position: absolute;
      top: 50%;
      left: 50%;
      width: 1400px;
      height: 1400px;
      margin-top: -700px;
      margin-left: -700px;
      background: conic-gradient(
        from 0deg,
        rgba(99, 102, 241, 0) 0deg,
        rgba(99, 102, 241, 0.9) 60deg,
        rgba(6, 182, 212, 1) 120deg,
        rgba(16, 185, 129, 1) 180deg,
        rgba(245, 158, 11, 1) 240deg,
        rgba(236, 72, 153, 0.9) 300deg,
        rgba(99, 102, 241, 0) 360deg
      );
      animation: rotateBorderClockwise 4s linear infinite;
      z-index: -1;
    }

    @keyframes rotateBorderClockwise {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }

    /* Component colour tokens; .ast-light is bound from ThemeService */
    .ast {
      --ast-surface: #27262c;
      --ast-card: #2a2930;
      --ast-bubble: #34323c;
      --ast-text: #e6e5f0;
      --ast-strong: #ffffff;
      --ast-muted: #9b99a8;
      --ast-border: rgba(255, 255, 255, 0.1);
      --ast-hover: rgba(255, 255, 255, 0.06);
      --ast-chip: #373541;
      --ast-chip-hover: #454251;
      --ast-send: #484555;
      --ast-send-text: #ffffff;
      --ast-scroll: rgba(255, 255, 255, 0.16);
      --ast-scroll-hover: rgba(255, 255, 255, 0.32);
    }

    .ast.ast-light {
      --ast-surface: #ffffff;
      --ast-card: #ffffff;
      --ast-bubble: #f1f5f9;
      --ast-text: #1e293b;
      --ast-strong: #0f172a;
      --ast-muted: #64748b;
      --ast-border: #e2e8f0;
      --ast-hover: rgba(15, 23, 42, 0.05);
      --ast-chip: #f1f5f9;
      --ast-chip-hover: #e2e8f0;
      --ast-send: linear-gradient(to right, #2c3e50, #5c6a78);
      --ast-send-text: #ffffff;
      --ast-scroll: rgba(0, 0, 0, 0.16);
      --ast-scroll-hover: rgba(0, 0, 0, 0.32);
    }

    .ast-send {
      background: var(--ast-send);
      color: var(--ast-send-text);
    }

    .ast-send:hover {
      filter: brightness(1.12);
    }

    .voice-row { position: relative; }
    .voice-row-active::before {
      content: '';
      position: absolute;
      top: -1px; left: 0; right: 0;
      height: 2px;
      background: linear-gradient(90deg, transparent, #6366f1, #06b6d4, #10b981, #f59e0b, #ec4899, transparent);
      background-size: 200% 100%;
      animation: voiceSweep 2s linear infinite;
      opacity: calc(0.45 + var(--voice-level, 0));
    }
    .voice-strip { animation: voiceStripIn 0.22s ease-out both; }
    .voice-bars { display: flex; align-items: center; gap: 2px; height: 26px; }
    .voice-bar {
      width: 3px;
      height: 3px;
      border-radius: 999px;
      background: linear-gradient(180deg, #6366f1, #06b6d4 50%, #10b981);
    }
    .voice-text {
      max-height: 2.9em;
      line-height: 1.45;
      overflow: hidden;
      color: var(--ast-text);
    }
    .voice-word {
      display: inline-block;
      margin-inline-end: 0.28em;
      animation: voiceWordIn 0.3s ease-out both;
    }
    .voice-interim { color: var(--ast-muted); }
    .voice-caret {
      display: inline-block;
      width: 2px;
      height: 1.05em;
      vertical-align: -0.18em;
      border-radius: 1px;
      background: #06b6d4;
      animation: voiceCaret 1s steps(1) infinite;
    }
    .voice-shimmer {
      background: linear-gradient(90deg, var(--ast-muted) 20%, var(--ast-strong) 50%, var(--ast-muted) 80%);
      background-size: 200% 100%;
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      animation: voiceShimmer 1.6s linear infinite;
    }
    .voice-mic-live {
      position: relative;
      background: #ef4444;
      color: #ffffff;
    }
    .voice-mic-live::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      box-shadow: 0 0 0 2px rgba(239, 68, 68, 0.6), 0 0 18px rgba(239, 68, 68, 0.45);
      transform: scale(calc(1 + var(--voice-level, 0) * 0.9));
      opacity: calc(0.35 + var(--voice-level, 0));
      transition: transform 80ms linear;
      pointer-events: none;
    }
    @keyframes voiceSweep { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @keyframes voiceShimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
    @keyframes voiceStripIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
    @keyframes voiceWordIn { from { opacity: 0; transform: translateY(5px); filter: blur(4px); } to { opacity: 1; transform: none; filter: none; } }
    @keyframes voiceCaret { 50% { opacity: 0; } }

    .typing-dots { display: inline-flex; align-items: flex-end; gap: 5px; height: 20px; padding: 2px 0; }
    .typing-dots span {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: linear-gradient(135deg, #6366f1, #06b6d4);
      animation: typingWave 1.2s ease-in-out infinite;
    }
    .typing-dots span:nth-child(2) { animation-delay: 0.15s; background: linear-gradient(135deg, #06b6d4, #10b981); }
    .typing-dots span:nth-child(3) { animation-delay: 0.3s; background: linear-gradient(135deg, #10b981, #f59e0b); }
    .typing-dots .mark { height: 24px; width: auto; align-self: center; object-fit: contain; }
    @keyframes typingWave {
      0%, 60%, 100% { transform: translateY(0); opacity: 0.45; }
      30% { transform: translateY(-8px); opacity: 1; }
    }

    .suggestion-chip { animation: voiceStripIn 0.3s ease-out both; }

    .ast-light .floating-bar {
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
    }

    .assistant-glow {
      background-color: var(--ast-card);
      background-image:
        radial-gradient(ellipse 55% 35% at 50% 55%, rgba(255, 255, 255, 0.10), transparent 70%),
        radial-gradient(ellipse 55% 40% at 15% 45%, rgba(16, 185, 129, 0.22), transparent 70%),
        radial-gradient(ellipse 55% 40% at 85% 35%, rgba(139, 92, 246, 0.25), transparent 70%),
        radial-gradient(ellipse 50% 35% at 65% 75%, rgba(6, 182, 212, 0.14), transparent 70%);
    }

    .ast-light.assistant-glow {
      box-shadow: 0 20px 45px rgba(15, 23, 42, 0.15);
      background-image:
        radial-gradient(ellipse 55% 40% at 15% 45%, rgba(16, 185, 129, 0.14), transparent 70%),
        radial-gradient(ellipse 55% 40% at 85% 35%, rgba(139, 92, 246, 0.16), transparent 70%),
        radial-gradient(ellipse 50% 35% at 65% 75%, rgba(6, 182, 212, 0.12), transparent 70%);
    }

    .custom-scrollbar {
      scrollbar-width: thin;
      scrollbar-color: var(--ast-scroll) transparent;
    }

    .custom-scrollbar::-webkit-scrollbar { width: 5px; height: 5px; }
    .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
    .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--ast-scroll); border-radius: 9999px; }
    .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: var(--ast-scroll-hover); }

    :host ::ng-deep .chat-markdown p { margin-block: 0.4rem; }
    :host ::ng-deep .chat-markdown ul { list-style: disc; padding-inline-start: 1.25rem; margin-block: 0.5rem; }
    :host ::ng-deep .chat-markdown ol { list-style: decimal; padding-inline-start: 1.25rem; margin-block: 0.5rem; }
    :host ::ng-deep .chat-markdown li { margin-block: 0.15rem; }
    :host ::ng-deep .chat-markdown h1,
    :host ::ng-deep .chat-markdown h2,
    :host ::ng-deep .chat-markdown h3,
    :host ::ng-deep .chat-markdown h4 { font-weight: 600; margin-block: 0.6rem 0.3rem; }
    :host ::ng-deep .chat-markdown strong { font-weight: 600; color: var(--ast-strong); }
  `]
})
export class FloatingAssistantComponent implements OnInit, OnDestroy {
  readonly aiIcon = aiIcon();
  readonly aiLoader = aiLoaderIcon();
  readonly aiName = aiName();
  readonly isCopilot = aiProvider() === 'copilot';

  private platformId = inject(PLATFORM_ID);
  public translationService = inject(TranslationService);
  private cdr = inject(ChangeDetectorRef);
  private host = inject(ElementRef);
  private themeService = inject(ThemeService);
  private focusService = inject(AssistantFocusService);
  private api = inject(CvRecruitmentApiService);
  private dataService = inject(RecruitmentDataService);
  private router = inject(Router);
  private sanitizer = inject(DomSanitizer);
  private markdownPipe = new MarkdownPipe();
  private readonly sessionId = `cvrec-${Date.now()}`;

  @Input() activeTab = 'cv-extraction';
  @Output() messageSent = new EventEmitter<string>();

  @ViewChild('chatContainer') private chatContainer?: ElementRef;
  @ViewChild('inputRow') private inputRow?: ElementRef<HTMLElement>;
  @ViewChild('chatInput') private chatInput?: ElementRef<HTMLInputElement>;
  @ViewChild('voiceBars') private voiceBars?: ElementRef<HTMLElement>;
  @ViewChild('voiceText') private voiceText?: ElementRef<HTMLElement>;

  isExpanded = false;
  isSplit = false;
  splitTop = 16;
  frame = { top: 0, left: 0, right: 0, bottom: 0 };
  private rootObserver?: ResizeObserver;
  private splitContent?: HTMLElement;
  private focusSub?: Subscription;
  private destroyed = false;

  focus: ChatFocus | null = null;
  focusIsSelection = false;
  selectionAsk: { text: string; top: number; left: number } | null = null;

  chatText = '';
  messages: AssistantChatMessage[] = [];

  private SpeechRecognitionCtor = typeof window !== 'undefined'
    ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
    : undefined;
  speechSupported = !!this.SpeechRecognitionCtor;
  isListening = false;
  private recognition?: any;
  voiceWords: { text: string; interim: boolean }[] = [];
  voiceBarSlots = Array.from({ length: 20 });
  private audioCtx?: AudioContext;
  private micStream?: MediaStream;
  private analyser?: AnalyserNode;
  private freq?: Uint8Array<ArrayBuffer>;
  private barLevels = new Array(20).fill(0);
  private rafId = 0;

  ngOnInit() {
    this.messages = [];
    if (isPlatformBrowser(this.platformId)) {
      window.addEventListener('scroll', this.onAnyScroll, true);
      window.addEventListener('click', this.onClickCapture, true);
      window.addEventListener('keydown', this.onKeydown);
      document.addEventListener('mouseup', this.onSelectionEnd);
      document.addEventListener('keyup', this.onSelectionEnd);
      document.addEventListener('mousedown', this.onSelectionStart);
      const root = this.agentRoot();
      if (root && typeof ResizeObserver !== 'undefined') {
        this.rootObserver = new ResizeObserver(() => this.updateFrame());
        this.rootObserver.observe(root);
      }
      this.updateFrame();
    }
    this.focusSub = this.focusService.focusRequested$.subscribe(req => {
      this.startNewSession();
      this.openFocused({ title: req.title, text: req.text });
    });
    this.pushGreeting();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.setSplit(false);
    this.focusService.clearFocusBlur();
    this.focusSub?.unsubscribe();
    if (isPlatformBrowser(this.platformId)) {
      window.removeEventListener('scroll', this.onAnyScroll, true);
      window.removeEventListener('click', this.onClickCapture, true);
      window.removeEventListener('keydown', this.onKeydown);
      document.removeEventListener('mouseup', this.onSelectionEnd);
      document.removeEventListener('keyup', this.onSelectionEnd);
      document.removeEventListener('mousedown', this.onSelectionStart);
    }
    this.rootObserver?.disconnect();
    this.recognition?.abort();
    this.stopMeter();
  }

  private pushGreeting() {
    const greeting = this.isArabic
      ? 'مرحباً! كيف يمكنني مساعدتك في استقطاب السير الذاتية اليوم؟'
      : 'Hello! How can I help you with CV recruitment today?';
    this.messages.push({
      id: 'greeting',
      sender: 'assistant',
      text: greeting,
      html: this.renderMarkdown(greeting),
      isStreaming: false,
    });
  }

  startNewSession() {
    this.clearFocus();
    this.recognition?.abort();
    this.chatText = '';
    this.messages = [];
    this.pushGreeting();
  }

  suggestionsFor(msg: AssistantChatMessage): string[] {
    if (msg.id !== 'greeting') return msg.suggestions ?? [];
    const prompts = STARTER_PROMPTS[this.activeTab] ?? STARTER_PROMPTS['general'];
    return prompts.map(p => (this.isArabic ? p.ar : p.en));
  }

  sendSuggestion(text: string) {
    this.chatText = text;
    this.onSendMessage();
  }

  t(key: string): string {
    return this.translationService.t(key);
  }

  get isLight(): boolean {
    return this.themeService.theme() === 'light';
  }

  get isArabic(): boolean {
    return this.translationService.isRtl();
  }

  openAssistant() {
    if (!this.isExpanded) {
      this.setSplit(this.messages.some(m => m.sender === 'user'));
    }
    this.isExpanded = true;
    setTimeout(() => this.scrollToBottom(), 100);
  }

  openWithVoice() {
    this.openAssistant();
    setTimeout(() => {
      if (this.speechSupported && !this.isListening) {
        this.toggleVoice();
      }
    }, 150);
  }

  openFocused(focus: ChatFocus) {
    this.focus = focus;
    this.focusIsSelection = false;
    this.isExpanded = true;
    this.setSplit(true);
    this.cdr.detectChanges();
    setTimeout(() => this.scrollToBottom(), 100);
  }

  openWithSelection(text: string) {
    this.clearFocus();
    this.focus = { title: 'Selected text', text: text.slice(0, 8000) };
    this.focusIsSelection = true;
    this.chatText = '';
    this.isExpanded = true;
    this.setSplit(true);
    this.cdr.detectChanges();
    this.chatInput?.nativeElement.focus();
    setTimeout(() => this.scrollToBottom(), 100);
  }

  askAboutSelection() {
    const text = this.selectionAsk?.text;
    this.selectionAsk = null;
    window.getSelection()?.removeAllRanges();
    if (!text) return;
    this.startNewSession();
    this.openWithSelection(text);
  }

  clearFocus() {
    this.focusService.clearFocusBlur();
    if (!this.focus) return;
    this.focus = null;
    this.focusIsSelection = false;
    this.cdr.markForCheck();
  }

  closeAssistant() {
    this.isExpanded = false;
    this.setSplit(false);
    this.clearFocus();
  }

  private onClickCapture = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (this.focusService.isFocused && target.closest('.focus-dim')) {
      e.preventDefault();
      e.stopPropagation();
      this.clearFocus();
    }
  };

  private onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.focusService.isFocused) {
      this.clearFocus();
    }
    if (e.key === 'Escape' && this.selectionAsk) {
      this.selectionAsk = null;
      this.cdr.detectChanges();
    }
  };

  private onSelectionEnd = () => setTimeout(() => {
    const sel = window.getSelection();
    const text = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    const anchor = sel?.anchorNode instanceof Element ? sel.anchorNode : sel?.anchorNode?.parentElement;
    const root = this.agentRoot();
    if (text.length < 2 || !anchor || (root && !root.contains(anchor))
        || anchor.closest('app-floating-assistant, input, textarea')) {
      if (this.selectionAsk) {
        this.selectionAsk = null;
        this.cdr.detectChanges();
      }
      return;
    }
    const rect = sel!.getRangeAt(0).getBoundingClientRect();
    const above = rect.top > 48;
    this.selectionAsk = {
      text,
      top: above ? rect.top - 40 : rect.bottom + 8,
      left: Math.min(Math.max(rect.left + rect.width / 2, 60), window.innerWidth - 60),
    };
    this.cdr.detectChanges();
  });

  private onSelectionStart = (e: Event) => {
    if (!(e.target as HTMLElement).closest?.('.selection-ask') && this.selectionAsk) {
      this.selectionAsk = null;
      this.cdr.detectChanges();
    }
  };

  toggleSplit() {
    this.setSplit(!this.isSplit);
    setTimeout(() => this.scrollToBottom(), 100);
  }

  private setSplit(on: boolean) {
    this.isSplit = on;
    if (!isPlatformBrowser(this.platformId)) return;
    const hostEl = this.host.nativeElement as HTMLElement;
    const target =
      hostEl.closest<HTMLElement>('.app-content')
      ?? this.agentRoot()?.querySelector<HTMLElement>('.app-content')
      ?? this.agentRoot()
      ?? document.body;
    if (this.splitContent && this.splitContent !== target) {
      this.splitContent.classList.remove('assistant-split');
    }
    this.splitContent = target;
    this.splitContent.classList.toggle('assistant-split', on);
    if (!on) {
      this.splitContent = undefined;
    } else {
      this.updateFrame();
    }
  }

  private onAnyScroll = () => this.updateFrame();

  private agentRoot(): HTMLElement | null {
    return (this.host.nativeElement as HTMLElement).closest('cv-recruitment-root');
  }

  @HostListener('window:resize')
  updateFrame() {
    if (!isPlatformBrowser(this.platformId)) return;
    const root = this.agentRoot();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = root?.getBoundingClientRect();
    const frame = r
      ? {
          top: Math.max(0, Math.round(r.top)),
          left: Math.max(0, Math.round(r.left)),
          right: Math.max(0, Math.round(vw - r.right)),
          bottom: Math.max(0, Math.round(vh - r.bottom)),
        }
      : { top: 0, left: 0, right: 0, bottom: 0 };

    const headerBottom = (root ?? document).querySelector('app-workspace-header')?.getBoundingClientRect().bottom ?? 0;
    const splitTop = Math.max(frame.top + 16, Math.round(headerBottom) + 8);

    const available = vw - frame.left - frame.right;
    root?.style.setProperty('--assistant-split-w', `${Math.round(Math.min(560, Math.max(320, available * 0.36)))}px`);

    const f = this.frame;
    if (f.top !== frame.top || f.left !== frame.left || f.right !== frame.right || f.bottom !== frame.bottom || splitTop !== this.splitTop) {
      this.frame = frame;
      this.splitTop = splitTop;
      this.cdr.markForCheck();
    }
  }

  toggleVoice() {
    if (this.isListening) {
      this.recognition?.stop();
      return;
    }
    const rec = new this.SpeechRecognitionCtor();
    rec.lang = this.isArabic ? 'ar-SA' : 'en-US';
    rec.interimResults = true;
    rec.continuous = true;
    const base = this.chatText ? this.chatText.trimEnd() + ' ' : '';
    const words = (s: string, interim: boolean) => s.split(/\s+/).filter(Boolean).map(text => ({ text, interim }));
    rec.onresult = (e: any) => {
      let final = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) final += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      this.chatText = base + final + interim;
      this.voiceWords = [...words(base, false), ...words(final, false), ...words(interim, true)];
      this.cdr.markForCheck();
      requestAnimationFrame(() => {
        const el = this.voiceText?.nativeElement;
        if (el) el.scrollTop = el.scrollHeight;
      });
    };
    rec.onend = rec.onerror = () => {
      this.isListening = false;
      this.recognition = undefined;
      this.voiceWords = [];
      this.stopMeter();
      if (!this.destroyed) this.cdr.markForCheck();
    };
    this.recognition = rec;
    this.isListening = true;
    this.voiceWords = words(base, false);
    rec.start();
    this.startMeter();
  }

  trackByIndex = (i: number) => i;

  private async startMeter() {
    this.rafId = requestAnimationFrame(this.drawBars);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!this.isListening) { stream.getTracks().forEach(t => t.stop()); return; }
      this.micStream = stream;
      this.audioCtx = new AudioContext();
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.7;
      this.freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.audioCtx.createMediaStreamSource(stream).connect(this.analyser);
    } catch { /* idle wave only */ }
  }

  private stopMeter() {
    cancelAnimationFrame(this.rafId);
    this.micStream?.getTracks().forEach(t => t.stop());
    this.audioCtx?.close();
    this.micStream = this.audioCtx = this.analyser = this.freq = undefined;
    this.barLevels.fill(0);
    this.inputRow?.nativeElement.style.removeProperty('--voice-level');
  }

  private drawBars = () => {
    const bars = this.voiceBars?.nativeElement.children;
    const n = this.barLevels.length;
    const half = (n - 1) / 2;
    const t = performance.now() / 1000;
    if (this.analyser && this.freq) this.analyser.getByteFrequencyData(this.freq);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(i - half) / half;
      const bin = this.freq ? this.freq[Math.floor(d * this.freq.length * 0.6)] / 255 : 0;
      const idle = 0.12 + 0.08 * Math.sin(t * 4 + i * 0.7);
      const target = Math.max(idle, bin * (1.15 - d * 0.6));
      this.barLevels[i] += (target - this.barLevels[i]) * 0.35;
      sum += this.barLevels[i];
      const bar = bars?.[i] as HTMLElement | undefined;
      if (bar) bar.style.height = `${Math.max(3, Math.min(1, this.barLevels[i]) * 26).toFixed(1)}px`;
    }
    this.inputRow?.nativeElement.style.setProperty('--voice-level', Math.min(1, sum / n).toFixed(3));
    this.rafId = requestAnimationFrame(this.drawBars);
  };

  onSendMessage() {
    this.recognition?.abort();
    if (!this.chatText.trim()) return;
    const userText = this.chatText.trim();
    this.chatText = '';
    if (this.chatInput) this.chatInput.nativeElement.value = '';

    // First question docks the chat beside the workspace in split view
    if (!this.isSplit && !this.messages.some(m => m.sender === 'user')) {
      this.setSplit(true);
      setTimeout(() => this.scrollToBottom(), 100);
    }

    const quote = this.focusIsSelection ? this.focus?.text : undefined;
    if (quote) this.clearFocus();

    this.messages.push({
      id: Date.now().toString(),
      sender: 'user',
      text: userText,
      quote,
    });

    this.messageSent.emit(userText);
    this.scrollToBottom();
    void this.sendBackendReply(userText, quote);
  }

  private buildChatContext(quote?: string): ChatContextDto {
    const url = this.router.url || '';
    const batchMatch = url.match(/\/cv-extraction\/([^/?]+)/);
    const jobMatch = url.match(/\/local-hiring\/([^/?]+)/);
    const appMatch = url.match(/\/applicant\/([^/?]+)/);
    const candMatch = url.match(/\/onboarding\/([^/?]+)/);
    const cvIdParam = new URLSearchParams(url.split('?')[1] || '').get('cvId') || undefined;

    const tab: ChatContextDto['active_tab'] =
      this.activeTab === 'local-hiring'
        ? 'local-hiring'
        : this.activeTab === 'onboarding'
          ? 'onboarding'
          : this.activeTab === 'cv-extraction'
            ? 'cv-extraction'
            : 'home';

    return {
      active_tab: tab,
      batch_id: batchMatch?.[1],
      cv_id: cvIdParam,
      job_id: jobMatch?.[1],
      applicant_id: appMatch?.[1],
      candidate_id: candMatch?.[1],
      focus: this.focus
        ? { title: this.focus.title, text: this.focus.text, kind: this.activeTab }
        : undefined,
      quote: quote || undefined,
      language: this.isArabic ? 'ar' : 'en',
    };
  }

  private async sendBackendReply(userText: string, quote?: string) {
    const assistantMsg: AssistantChatMessage = {
      id: (Date.now() + 1).toString(),
      sender: 'assistant',
      text: '',
      html: '',
      isStreaming: true,
    };
    this.messages.push(assistantMsg);

    try {
      const res = await firstValueFrom(
        this.api.sendChat({
          message: userText,
          session_id: this.sessionId,
          context: this.buildChatContext(quote),
        })
      );
      if (this.destroyed) return;

      assistantMsg._pending = res.reply;
      assistantMsg._done = true;
      assistantMsg.suggestions = res.suggestions || [];
      this.startReveal(assistantMsg);

      if (res.intent === 'action' && res.action_type) {
        if (['confirm_cv_profile', 'approve_applicant', 'push_to_oracle'].includes(res.action_type)) {
          void this.dataService.refreshAll();
        } else if (res.action_type === 'navigate' && res.action_payload?.['route']) {
          void this.router.navigateByUrl(res.action_payload['route']);
        }
      }
    } catch {
      if (this.destroyed) return;
      assistantMsg._pending = this.isArabic
        ? 'تعذر الاتصال بالخادم حالياً. يرجى المحاولة مرة أخرى.'
        : 'Could not reach the backend service right now. Please try again.';
      assistantMsg._done = true;
      this.startReveal(assistantMsg);
    }
  }

  private renderMarkdown(text: string): string {
    try {
      return this.markdownPipe.transform(text);
    } catch {
      return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
  }

  private flushMarkdownNow(msg: AssistantChatMessage) {
    if (this.destroyed) return;
    msg.html = this.sanitizer.bypassSecurityTrustHtml(this.renderMarkdown(msg.text));
    this.cdr.detectChanges();
  }

  private startReveal(msg: AssistantChatMessage) {
    if (msg._revealing) return;
    msg._revealing = true;
    const tick = () => {
      if (this.destroyed) return;
      const pending = msg._pending ?? '';
      if (pending) {
        const n = Math.max(3, Math.ceil(pending.length / 12));
        msg.text += pending.slice(0, n);
        msg._pending = pending.slice(n);
      }
      if (!msg._pending) {
        msg._revealing = false;
        if (msg._done) msg.isStreaming = false;
      }
      this.flushMarkdownNow(msg);
      this.scrollToBottom();
      if (msg._revealing) setTimeout(tick, 30);
    };
    setTimeout(tick, 30);
  }

  private scrollToBottom() {
    try {
      if (this.chatContainer) {
        this.chatContainer.nativeElement.scrollTop = this.chatContainer.nativeElement.scrollHeight;
      }
    } catch { /* ignore */ }
  }
}
