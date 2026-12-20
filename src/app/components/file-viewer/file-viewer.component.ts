import {
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { firstValueFrom } from 'rxjs';
import DOMPurify from 'dompurify';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { ToastService } from '../../services/toast.service';
import { CvRecruitmentApiService } from '../../services/cv-recruitment-api.service';
import { errorDetailAsync } from '../../services/http-error';
import { extensionFor, saveBlob } from '../../services/file-save';
import { ExcelPreviewComponent } from './excel-preview.component';

type Shown = 'pdf' | 'image' | 'text' | 'word' | 'excel' | null;

/** Images every browser draws itself; other images (HEIC, TIFF...) are shown as the server's PDF of them. */
const BROWSER_IMAGE = /\.(png|jpe?g|jfif|gif|webp|bmp|svg|avif|ico)$/i;
const BROWSER_IMAGE_MIME = /^image\/(png|jpeg|gif|webp|bmp|svg\+xml|avif|x-icon|vnd\.microsoft\.icon)$/i;

/**
 * One file in a viewer, as claims' (and Best Combination's) file viewer shows it, without the side bar of files: a
 * PDF in the browser's viewer, an image, a text file, a Word file or an Excel sheet (with its sheet tabs) as the
 * backend's HTML, and any other kind as the server's PDF of it. A file that cannot be shown offers its download.
 * With `custom`, the page shows the file itself in the viewer's body (projected content).
 */
@Component({
  selector: 'app-file-viewer',
  standalone: true,
  imports: [CommonModule, TranslatePipe, ExcelPreviewComponent],
  template: `
    <div class="fixed inset-0 z-[110] flex items-center justify-center p-6 animate-fadeIn"
         [dir]="translationService.isRtl() ? 'rtl' : 'ltr'"
         translate="no">
      <div class="absolute inset-0 bg-black/40 backdrop-blur-sm" (click)="close()"></div>

      <div class="relative w-full max-w-5xl z-10 drop-shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
        <div class="w-full flex flex-col bg-transparent">

          <div class="flex items-end px-0">
            <div class="relative cursor-default z-20">
              <div class="tab-header text-white px-6 flex items-center justify-between gap-6 py-4 rounded-t-2xl min-w-[320px] max-w-[80vw] bg-[var(--fv-header-from)] shadow-2xl">

                <div class="flex items-center gap-3 overflow-hidden">
                  <div class="flex-shrink-0 w-8 h-8 rounded-md flex items-center justify-center" [ngClass]="iconBg()">
                    <svg *ngIf="isPdf()" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" class="text-red-300">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 1.5L18.5 9H13V3.5zM8.5 17h-1v-5h1.9c1.1 0 1.8.6 1.8 1.6 0 1-.7 1.6-1.8 1.6H8.5v1.8zm0-2.7h.8c.5 0 .8-.3.8-.8s-.3-.8-.8-.8H8.5v1.6zm4.3 2.7h-1.6v-5h1.6c1.6 0 2.6 1 2.6 2.5s-1 2.5-2.6 2.5zm0-4h-.6v3h.6c1 0 1.6-.6 1.6-1.5S13.8 13 12.8 13zm4.7 4h-1v-5h2.8v.9H17.5v1.2h1.5v.9H17.5V17z"/>
                    </svg>
                    <svg *ngIf="isImage()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-blue-300">
                      <rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/>
                      <polyline points="21 15 16 10 5 21"/>
                    </svg>
                    <svg *ngIf="isExcel()" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" class="text-green-300">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm-1 1.5L18.5 9H13V3.5zM7 13h2l1.5 2.5L12 13h2l-2.5 4 2.5 4h-2l-1.5-2.5L9 21H7l2.5-4L7 13z"/>
                    </svg>
                    <svg *ngIf="isOther()" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-white/50">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                      <polyline points="14 2 14 8 20 8"/>
                    </svg>
                  </div>
                  <div class="flex flex-col min-w-0">
                    <span class="text-[14px] font-medium tracking-tight truncate whitespace-nowrap" [title]="title || fileName">{{ title || fileName || ('fileViewer.title' | translate) }}</span>
                    <span *ngIf="title && fileName && fileName !== title" class="text-white/40 text-[10px] mt-0.5 truncate" [title]="fileName">{{ fileName }}</span>
                  </div>
                </div>

                <div class="flex items-center gap-3 flex-shrink-0">
                  <button (click)="downloadFile()" [disabled]="downloading()"
                    class="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-white/70 text-[11px] border border-white/20 hover:text-white hover:bg-white/5 hover:border-white/40 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-white/70 disabled:hover:border-white/20">
                    <ng-container *ngIf="!downloading()">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                        <polyline points="7 10 12 15 17 10"/>
                        <line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      <span class="whitespace-nowrap">{{ 'fileViewer.download' | translate }}</span>
                    </ng-container>
                    <ng-container *ngIf="downloading()">
                      <svg class="animate-spin w-[11px] h-[11px]" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                      </svg>
                      <span class="whitespace-nowrap">{{ 'fileViewer.downloading' | translate }}</span>
                    </ng-container>
                  </button>
                  <button (click)="close()" class="text-white/40 hover:text-white hover:bg-white/10 rounded-full transition-colors p-1.5"
                    [attr.aria-label]="translationService.isRtl() ? 'إغلاق' : 'Close'">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
                    </svg>
                  </button>
                </div>

              </div>

              <div class="corner-filler absolute bottom-0 w-4 h-4 z-10 bg-[var(--fv-header-from)]"
                   [style.mask-image]="maskImage()"
                   [style.-webkit-mask-image]="maskImage()"></div>
            </div>
          </div>

          <div class="flex-1 rounded-b-2xl overflow-hidden shadow-2xl from-[var(--fv-header-from)] to-[var(--fv-header-to)]"
               [class.bg-gradient-to-r]="!translationService.isRtl()"
               [class.bg-gradient-to-l]="translationService.isRtl()"
               [ngClass]="translationService.isRtl() ? 'rounded-tl-2xl' : 'rounded-tr-2xl'">
            <div class="flex h-[70vh] relative">
              <div class="flex-1 flex flex-col overflow-hidden relative z-0">

                <!-- The page shows the file itself (a PDF with its highlights, for example). -->
                <ng-content *ngIf="custom"></ng-content>

                <ng-container *ngIf="!custom">
                  <!-- 1. LOADER -->
                  <div *ngIf="loading()" class="flex items-center justify-center flex-1 text-sm absolute inset-0 z-10 backdrop-blur-[2px] flex-col gap-3"
                    [ngClass]="excel() ? 'bg-black/40 text-white/80' : 'bg-black/10 text-white/40'">
                    <svg class="animate-spin w-8 h-8" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                      <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                  </div>

                  <!-- 2. NO PREVIEW -->
                  <div *ngIf="!loading() && shown() === null" class="flex items-center justify-center flex-1 text-white/50 text-sm flex-col gap-5">
                    <svg width="50" height="50" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="opacity-30">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                      <polyline points="14 2 14 8 20 8"/>
                    </svg>
                    <p class="px-6 text-center">{{ previewError() || ('fileViewer.noPreviewAvailable' | translate) }}</p>
                    <button (click)="downloadFile()"
                      class="px-5 py-2.5 rounded-full border border-white/20 bg-white/5 hover:bg-white/10 transition-colors text-xs text-white flex items-center gap-2">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                      </svg>
                      {{ 'fileViewer.download' | translate }}
                    </button>
                  </div>

                  <!-- 3. THE FILE -->
                  <iframe *ngIf="shown() === 'pdf' && safeUrl()"
                    [src]="safeUrl()"
                    class="w-full h-full border-0 rounded-br-2xl">
                  </iframe>
                  <img *ngIf="shown() === 'image' && safeUrl()"
                    [src]="safeUrl()"
                    (error)="onImageError()"
                    class="w-full h-full object-contain p-6"
                    [alt]="title || fileName" />

                  <div *ngIf="shown() === 'text'" class="flex-1 overflow-y-auto custom-scrollbar p-6">
                    <pre class="text-white/80 text-[13px] leading-relaxed whitespace-pre-wrap font-mono ltr-force">{{ text() }}</pre>
                  </div>

                  <!-- Word and Excel files come as HTML from the backend, as in claims and Best Combination. -->
                  <div *ngIf="shown() === 'word'" class="flex-1 overflow-y-auto custom-scrollbar p-6">
                    <div class="word-preview text-white/85 text-[13px] leading-relaxed" dir="auto" [innerHTML]="wordHtml()"></div>
                  </div>

                  <app-excel-preview
                    *ngIf="shown() === 'excel' && excel() as sheet"
                    [html]="sheet.html"
                    [sheets]="sheet.sheets"
                    [activeIndex]="sheet.activeIndex"
                    (sheetChange)="onSheetChange($event)"
                    class="flex-1 overflow-hidden rounded-br-2xl">
                  </app-excel-preview>
                </ng-container>

              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { --fv-header-from: #21262c; --fv-header-to: #2a282c; }
    :host-context(.light) { --fv-header-from: #40506a; --fv-header-to: #838087; }

    .animate-fadeIn { animation: fadeIn 0.4s cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes fadeIn { from { opacity: 0; transform: scale(0.98); } to { opacity: 1; transform: scale(1); } }
    .custom-scrollbar::-webkit-scrollbar { width: 4px; }
    .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }

    .corner-filler { right: -1rem; }
    :host-context([dir="rtl"]) .corner-filler { right: auto; left: -1rem; }

    .ltr-force { direction: ltr !important; display: inline-block; }
    /* A Word file as Best Combination's viewer styles it; ::ng-deep, as the HTML is set as innerHTML. */
    .word-preview ::ng-deep :is(h1,h2,h3,h4,h5,h6) { font-weight: 600; margin: 0.75em 0 0.4em; }
    .word-preview ::ng-deep h1 { font-size: 1.25em; }
    .word-preview ::ng-deep h2 { font-size: 1.1em; }
    .word-preview ::ng-deep p { margin: 0.4em 0; }
    .word-preview ::ng-deep :is(ul, ol) { padding-inline-start: 1.5em; margin: 0.4em 0; }
    .word-preview ::ng-deep table { border-collapse: collapse; width: 100%; margin: 0.5em 0; }
    .word-preview ::ng-deep :is(td, th) { border: 1px solid rgba(255,255,255,0.15); padding: 4px 8px; vertical-align: top; }
    /* Each paragraph in its own direction: English text in the Arabic page keeps its dates and stops in place. */
    .word-preview ::ng-deep :is(p, h1, h2, h3, h4, h5, h6, li) { unicode-bidi: plaintext; text-align: start; }
  `],
})
export class FileViewerComponent implements OnChanges {
  /** The document's name in the header (e.g. "Civil ID"); the file's name shows under it. */
  @Input() title = '';
  @Input() fileName = '';
  @Input() mimeType = '';
  /** The file as it was received. */
  @Input() fileUrl = '';
  /** The file as it downloads, with its name; the file URL when not given. */
  @Input() downloadUrl = '';
  /** The server's PDF of the file, for the kinds a browser cannot show (HEIC, TIFF, RTF...). */
  @Input() pdfUrl = '';
  /** Word and Excel files as HTML (the backend's document preview). */
  @Input() htmlUrl = '';
  /** The page shows the file itself in the body (projected content). */
  @Input() custom = false;
  @Output() closed = new EventEmitter<void>();

  translationService = inject(TranslationService);
  private api = inject(CvRecruitmentApiService);
  private toast = inject(ToastService);
  private sanitizer = inject(DomSanitizer);

  loading = signal(true);
  downloading = signal(false);
  shown = signal<Shown>(null);
  previewError = signal('');
  safeUrl = signal<SafeResourceUrl | null>(null);
  text = signal('');
  wordHtml = signal<SafeHtml | null>(null);
  excel = signal<{ html: string; sheets: string[]; activeIndex: number } | null>(null);

  private objectUrl: string | null = null;
  private sheetCache = new Map<number, string>();
  private run = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['fileUrl'] || changes['htmlUrl'] || changes['pdfUrl'] || changes['custom'] || changes['fileName']) {
      void this.load();
    }
  }

  @HostListener('document:keydown.escape')
  close() {
    this.closed.emit();
  }

  private name(): string {
    return (this.fileName || '').toLowerCase();
  }

  private mime(): string {
    return (this.mimeType || '').toLowerCase();
  }

  isPdf(): boolean {
    return this.mime().includes('pdf') || this.name().endsWith('.pdf');
  }

  /** Any image, whether the browser draws it (PNG, JPEG...) or not (HEIC, TIFF...). */
  isImage(): boolean {
    return this.mime().startsWith('image/') || /\.(png|jpe?g|jfif|gif|webp|bmp|svg|avif|ico|heic|heif|tiff?)$/i.test(this.name());
  }

  private isBrowserImage(): boolean {
    return BROWSER_IMAGE_MIME.test(this.mime()) || BROWSER_IMAGE.test(this.name());
  }

  /** A workbook, or a CSV file, shown as a sheet. */
  isExcel(): boolean {
    const m = this.mime();
    return m.includes('spreadsheet') || m.includes('excel') || m.includes('xlsx') || m.includes('text/csv')
      || /\.(xlsx|xlsm|xls|ods|csv)$/i.test(this.name());
  }

  isWord(): boolean {
    const m = this.mime();
    return m.includes('msword') || m.includes('wordprocessingml') || m.includes('opendocument.text') || m.includes('rtf')
      || /\.(docx|docm|doc|odt|rtf)$/i.test(this.name());
  }

  private isText(): boolean {
    return this.mime().includes('text/plain') || this.name().endsWith('.txt');
  }

  isOther(): boolean {
    return !this.isPdf() && !this.isImage() && !this.isExcel();
  }

  iconBg(): string {
    if (this.isPdf()) return 'bg-red-500/10';
    if (this.isImage()) return 'bg-blue-500/10';
    if (this.isExcel()) return 'bg-green-500/10';
    return 'bg-white/5';
  }

  maskImage(): string {
    return this.translationService.isRtl()
      ? 'radial-gradient(circle at 0% 0%, transparent 16px, black 16px)'
      : 'radial-gradient(circle at 100% 0%, transparent 16px, black 16px)';
  }

  private revoke() {
    if (this.objectUrl) URL.revokeObjectURL(this.objectUrl);
    this.objectUrl = null;
  }

  private reset() {
    this.revoke();
    this.shown.set(null);
    this.previewError.set('');
    this.safeUrl.set(null);
    this.text.set('');
    this.wordHtml.set(null);
    this.excel.set(null);
    this.sheetCache.clear();
  }

  /** Shows the file: its own kind first, then the server's PDF of it, else the download. */
  private async load() {
    const run = ++this.run;
    this.reset();
    if (this.custom) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    let triedPdf = false;
    try {
      if ((this.isExcel() || this.isWord()) && this.htmlUrl) {
        await this.loadHtml(0, run);
      } else if (this.isPdf()) {
        await this.showBlob(this.fileUrl, 'pdf', run);
      } else if (this.isBrowserImage()) {
        await this.showBlob(this.fileUrl, 'image', run);
      } else if (this.isText()) {
        const blob = await firstValueFrom(this.api.fetchBlob(this.fileUrl));
        if (run !== this.run) return;
        this.text.set(await blob.text());
        this.shown.set('text');
      } else if (this.pdfUrl) {
        triedPdf = true;
        await this.showBlob(this.pdfUrl, 'pdf', run);
      }
    } catch (err) {
      if (run !== this.run) return;
      // The file's own kind could not be shown: the server's PDF of it, when there is one not yet tried.
      if (!this.isPdf() && this.pdfUrl && !triedPdf) {
        try {
          await this.showBlob(this.pdfUrl, 'pdf', run);
        } catch (pdfErr) {
          if (run === this.run) this.previewError.set((await errorDetailAsync(pdfErr)) || this.translationService.translate('fileViewer.previewError'));
        }
      } else {
        this.previewError.set((await errorDetailAsync(err)) || this.translationService.translate('fileViewer.previewError'));
      }
    } finally {
      if (run === this.run) this.loading.set(false);
    }
  }

  private async showBlob(url: string, as: 'pdf' | 'image', run: number) {
    const blob = await firstValueFrom(this.api.fetchBlob(url));
    if (run !== this.run) return;
    if (!blob || !blob.size) throw new Error('empty');
    const typed = as === 'pdf' && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob;
    this.revoke();
    this.objectUrl = URL.createObjectURL(typed);
    this.safeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.objectUrl));
    this.shown.set(as);
  }

  /** An image the browser could not draw after all: the server's PDF of it. */
  async onImageError() {
    if (!this.pdfUrl || this.shown() !== 'image') {
      this.shown.set(null);
      return;
    }
    const run = ++this.run;
    this.loading.set(true);
    try {
      await this.showBlob(this.pdfUrl, 'pdf', run);
    } catch (err) {
      if (run === this.run) {
        this.shown.set(null);
        this.previewError.set((await errorDetailAsync(err)) || this.translationService.translate('fileViewer.previewError'));
      }
    } finally {
      if (run === this.run) this.loading.set(false);
    }
  }

  /** An Excel sheet ({sheets, html}) or a Word file ({html}) from the backend. */
  private async loadHtml(sheet: number, run: number) {
    const res = await firstValueFrom(this.api.getFilePreviewHtml(this.htmlUrl, sheet));
    if (run !== this.run) return;
    if (res.sheets) {
      const index = res.sheetIndex ?? sheet;
      this.sheetCache.set(index, res.html);
      this.excel.set({ html: res.html, sheets: res.sheets, activeIndex: index });
      this.shown.set('excel');
    } else {
      this.wordHtml.set(this.sanitizer.bypassSecurityTrustHtml(DOMPurify.sanitize(res.html || '')));
      this.shown.set('word');
    }
  }

  /** Another sheet of the workbook: from those already fetched, else fetched under the spinner. */
  async onSheetChange(sheetIndex: number) {
    const current = this.excel();
    if (!current || sheetIndex === current.activeIndex) return;
    const cached = this.sheetCache.get(sheetIndex);
    if (cached !== undefined) {
      this.excel.set({ ...current, html: cached, activeIndex: sheetIndex });
      return;
    }
    this.excel.set({ ...current, activeIndex: sheetIndex });
    const run = ++this.run;
    this.loading.set(true);
    try {
      await this.loadHtml(sheetIndex, run);
    } catch (err) {
      if (run === this.run) {
        this.shown.set(null);
        this.previewError.set((await errorDetailAsync(err)) || this.translationService.translate('fileViewer.previewError'));
      }
    } finally {
      if (run === this.run) this.loading.set(false);
    }
  }

  /** Saves the file, as it was received, straight to the browser's downloads. */
  async downloadFile() {
    if (this.downloading()) return;
    this.downloading.set(true);
    try {
      const blob = await firstValueFrom(this.api.fetchBlob(this.downloadUrl || this.fileUrl));
      // A file named without an extension (Oracle's often are) gets its kind's, so it opens on the computer.
      const name = (this.fileName || this.title || 'document').replace(/[\\/:*?"<>|]+/g, '-').trim();
      const ext = extensionFor(blob.type);
      saveBlob(blob, /\.[a-z0-9]{1,5}$/i.test(name) || ext === 'bin' ? name : `${name}.${ext}`);
    } catch (err) {
      this.toast.show(
        (await errorDetailAsync(err)) || (this.translationService.isRtl() ? 'تعذر تنزيل الملف' : 'Could not download the file'),
        'error'
      );
    } finally {
      this.downloading.set(false);
    }
  }
}
