import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  PLATFORM_ID,
  SimpleChanges,
  inject,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { BoundingBoxDto } from '../../services/cv-recruitment-api.service';
import { getAgentBaseUrl } from '../../agent-base-url';
import { TranslationService } from '../../services/translation.service';

// Ported from contract-reviewer-frontend's pdf-highlight-viewer; keep the two in sync.
export interface PdfHighlight extends Pick<BoundingBoxDto, 'page' | 'x' | 'y' | 'width' | 'height'> {
  color?: string;
  /** Finding the box belongs to: boxes of different findings are never merged. */
  id?: string;
}

/** Numbered severity marker drawn in the gutter beside the page, level with a finding. */
export interface PdfMarker {
  id: string;
  page: number;
  /** PDF points from the top of the page. */
  y: number;
  num: string;
  label: string;
  color: string;
  active?: boolean;
}

/** Zoom (%) at which a page exactly fits the panel's width; 100% shows pages twice that size. */
export const PDF_FIT_ZOOM = 100;

/** Space kept on each side of the page for the markers. */
// Wide enough for the longest label pill + number ("Graduation year", "Total experience", "Not located …").
const MARKER_GUTTER = 170;
const MARKER_GAP = 26;

interface PageSlot {
  n: number;
  width: number;
  height: number;
  /** This page's render scale (an unusually wide page is shrunk to fit). */
  scale: number;
}

/**
 * Continuous-scroll PDF viewer (pdf.js) that draws the backend's bounding boxes over the pages.
 * Every page gets a placeholder of its real size; only pages near the screen are rendered, and pages
 * far away are released, so long contracts stay light. Boxes are PDF points from the top-left of the
 * displayed page, the same space pdf.js uses, so they only need multiplying by the render scale.
 */
@Component({
  selector: 'app-pdf-highlight-viewer',
  standalone: true,
  imports: [CommonModule],
  styles: [`
    :host { display: block; position: relative; }
    .pdf-marker { inset-inline-end: 100%; height: 20px; padding: 0; background: none; border: 0; }
    .pdf-marker-pill {
      font-size: 10px; font-weight: 500; white-space: nowrap;
      max-width: 120px; overflow: hidden; text-overflow: ellipsis;
      padding: 2px 8px; border-radius: 999px; line-height: 14px;
      color: var(--mk); border: 1px solid color-mix(in srgb, var(--mk) 35%, transparent);
      background: color-mix(in srgb, var(--mk) 16%, transparent);
    }
    .pdf-marker-num {
      width: 20px; height: 20px; border-radius: 999px; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center;
      font-size: 9px; font-weight: 700; background: var(--mk); color: #111;
    }
    .pdf-marker-line { width: 14px; height: 1px; background: rgba(148, 163, 184, 0.45); }
    .pdf-marker:hover .pdf-marker-num, .pdf-marker.is-active .pdf-marker-num {
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--mk) 30%, transparent);
    }
    .pdf-marker.is-active .pdf-marker-line { background: var(--mk); }
  `],
  template: `
    <!-- w-max + mx-auto (not items-center): zoomed pages wider than the panel scroll from their left edge -->
    <!-- Status messages sit outside the marker gutters, centered in the viewer -->
    <div *ngIf="error || loading" class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm font-cairo"
         [ngClass]="error ? 'text-rose-700 dark:text-rose-300' : 'text-[var(--text-muted)]'">
      <span *ngIf="!error" class="w-6 h-6 rounded-full border-2 border-[var(--border)] border-t-cyan-400 animate-spin"></span>
      {{ error || (isArabic ? 'جاري تحميل المستند…' : 'Loading document…') }}
    </div>
    <div class="flex flex-col gap-4 min-w-full w-max" [style.paddingInlineStart.px]="markers.length ? gutter : 0" [style.paddingInlineEnd.px]="markers.length ? endGutter : 0">
      <div *ngFor="let p of pages; trackBy: trackPage"
           class="relative mx-auto bg-white shadow-lg transition-transform duration-200 shrink-0"
           [attr.data-page]="p.n"
           [style.width.px]="p.width" [style.height.px]="p.height"
           [style.transform]="rotation ? 'rotate(' + rotation + 'deg)' : null">
        <!-- dir="ltr": a canvas inherits the page direction, and pdf.js glyph positioning breaks under RTL (Arabic words split apart) -->
        <canvas dir="ltr" class="block absolute inset-0"></canvas>
        <!-- Every other finding: lighter, under the selected one -->
        <div *ngFor="let h of otherOutlinesFor(p.n)"
             class="absolute pointer-events-none rounded-[3px] mix-blend-multiply"
             [style.left.px]="h.x * p.scale - 6"
             [style.top.px]="h.y * p.scale - 3"
             [style.width.px]="h.width * p.scale + 10"
             [style.height.px]="h.height * p.scale + 6"
             [style.background]="(h.color || '#f43f5e') + '1f'"
             [style.borderInlineStart]="'2px solid ' + (h.color || '#f43f5e') + '80'"></div>
        <div *ngFor="let h of highlightsFor(p.n)"
             class="absolute pointer-events-none rounded-[3px] mix-blend-multiply"
             [attr.data-first]="h === firstOutline ? '1' : null"
             [style.left.px]="h.x * p.scale - 6"
             [style.top.px]="h.y * p.scale - 3"
             [style.width.px]="h.width * p.scale + 10"
             [style.height.px]="h.height * p.scale + 6"
             [style.background]="(h.color || '#f43f5e') + '59'"
             [style.borderInlineStart]="'3px solid ' + (h.color || '#f43f5e')"
             [style.boxShadow]="'0 0 0 2px ' + (h.color || '#f43f5e')"></div>
        <!-- Gutter markers: inline-end edge sits just outside the page's inline-start edge -->
        <button *ngFor="let m of markersFor(p.n)" type="button"
                class="pdf-marker absolute flex items-center gap-1.5 cursor-pointer"
                [class.is-active]="m.active"
                [style.top.px]="m.top"
                [style.--mk]="m.color"
                (click)="markerClick.emit(m.id)"
                [title]="m.label + ' ' + m.num">
          <span class="pdf-marker-pill">{{ m.label }}</span>
          <span class="pdf-marker-num">{{ m.num }}</span>
          <span class="pdf-marker-line"></span>
        </button>
      </div>
    </div>
  `,
})
export class PdfHighlightViewerComponent implements OnChanges, OnDestroy {
  /** Raw PDF bytes. */
  @Input() src: ArrayBuffer | null = null;
  /** 1-based page to scroll to (set by the page's toolbar / clause & finding navigation). */
  @Input() page = 1;
  /** Zoom in percent; PDF_FIT_ZOOM (100) = the widest page fills the panel, no horizontal scroll. */
  @Input() zoom = 100;
  @Input() rotation = 0;
  @Input() highlights: PdfHighlight[] = [];
  /** Every other finding's boxes, drawn lighter; unlike [highlights], changing them never scrolls. */
  @Input() otherHighlights: PdfHighlight[] = [];
  /** Numbered findings beside the page; when there are any, the page shrinks to leave a gutter for them. */
  @Input() markers: PdfMarker[] = [];
  @Output() markerClick = new EventEmitter<string>();
  @Output() pageCount = new EventEmitter<number>();
  /** The page currently most in view, as the user scrolls. */
  @Output() pageChange = new EventEmitter<number>();
  /** Ctrl + wheel / trackpad pinch over the document: the new zoom (%) to apply. */
  @Output() zoomRequest = new EventEmitter<number>();
  /** Highest zoom that still fits the panel width (above 100% the page grows into the empty gutter opposite the markers). */
  @Output() maxZoomChange = new EventEmitter<number>();
  maxZoom = PDF_FIT_ZOOM;
  /** Gutter left on the side without markers; shrinks as a zoom above 100% uses it. */
  endGutter = 0;

  private host = inject(ElementRef<HTMLElement>);
  private cdr = inject(ChangeDetectorRef);
  private translationService = inject(TranslationService);

  get isArabic(): boolean {
    return this.translationService.isRtl();
  }
  private isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private doc: PDFDocumentProxy | null = null;
  private baseSizes: { w: number; h: number }[] = [];
  private renders = new Map<number, RenderTask | null>();
  private visibility = new Map<number, number>();
  private observer?: IntersectionObserver;
  private resizeObserver?: ResizeObserver;
  private layoutWidth = 0;
  private loadToken = 0;
  /** Last page reported to the parent; echoing it back as [page] must not scroll. */
  private reportedPage = 0;

  pages: PageSlot[] = [];
  scale = 1;
  /** Highlights merged into one outline per page (a clause is one box, not one per line). */
  private outlines = new Map<number, PdfHighlight[]>();
  firstOutline: PdfHighlight | null = null;
  private zoomTimer: any;
  private dprQuery?: MediaQueryList;
  loading = false;
  error: string | null = null;

  trackPage = (_: number, p: PageSlot) => p.n;

  highlightsFor(n: number): PdfHighlight[] {
    return this.outlines.get(n) ?? [];
  }

  private otherOutlines = new Map<number, PdfHighlight[]>();

  otherOutlinesFor(n: number): PdfHighlight[] {
    return this.otherOutlines.get(n) ?? [];
  }

  readonly gutter = MARKER_GUTTER;
  private placedMarkers = new Map<number, (PdfMarker & { top: number })[]>();

  markersFor(n: number): (PdfMarker & { top: number })[] {
    return this.placedMarkers.get(n) ?? [];
  }

  /** Screen position of each marker for the current scale; close ones are pushed down so they never overlap. */
  private placeMarkers(): void {
    this.placedMarkers.clear();
    const sorted = [...(this.markers || [])].sort((a, b) => a.page - b.page || a.y - b.y);
    for (const m of sorted) {
      const list = this.placedMarkers.get(m.page) ?? [];
      const prev = list[list.length - 1];
      const top = Math.max(m.y * (this.pages[m.page - 1]?.scale ?? this.scale) - 4, prev ? prev.top + MARKER_GAP : 0);
      list.push({ ...m, top });
      this.placedMarkers.set(m.page, list);
    }
  }

  /** Union of each highlight's line boxes per page and finding (or colour), so a clause is one box, not one per line. */
  private static merge(list: PdfHighlight[], into: Map<number, PdfHighlight[]>): PdfHighlight | null {
    const groups = new Map<string, PdfHighlight>();
    for (const h of list || []) {
      const key = `${h.page}|${h.id ?? h.color ?? ''}`;
      const g = groups.get(key);
      if (!g) {
        groups.set(key, { ...h });
        continue;
      }
      const x2 = Math.max(g.x + g.width, h.x + h.width);
      const y2 = Math.max(g.y + g.height, h.y + h.height);
      g.x = Math.min(g.x, h.x);
      g.y = Math.min(g.y, h.y);
      g.width = x2 - g.x;
      g.height = y2 - g.y;
    }
    into.clear();
    for (const g of groups.values()) {
      into.set(g.page, [...(into.get(g.page) ?? []), g]);
    }
    return groups.values().next().value ?? null;
  }

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (!this.isBrowser) return;
    if (changes['highlights']) this.firstOutline = PdfHighlightViewerComponent.merge(this.highlights, this.outlines);
    if (changes['otherHighlights']) PdfHighlightViewerComponent.merge(this.otherHighlights, this.otherOutlines);
    if (changes['markers']) {
      const had = !!changes['markers'].previousValue?.length;
      // The gutter appears or disappears: the page width changes.
      if (had !== !!this.markers?.length && this.doc) this.relayoutKeepingPosition();
      else this.placeMarkers();
    }
    if (changes['src']) {
      await this.load();
      return;
    }
    if ((changes['zoom'] || changes['rotation']) && this.doc) {
      // Debounced: a pinch sends many steps; re-render once, sharp, at the final size, keeping the spot in view.
      clearTimeout(this.zoomTimer);
      this.zoomTimer = setTimeout(() => this.relayoutKeepingPosition(), 120);
      return;
    }
    if (changes['highlights'] || (changes['page'] && this.page !== this.reportedPage)) {
      this.scrollToTarget();
    }
  }

  // Page number follows the scroll (capture: the scrolling element is an ancestor container, not the window).
  private scrollFrame = 0;
  private onScroll = () => {
    if (this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      this.reportPage();
    });
  };

  /** Ctrl + wheel / trackpad pinch zooms the document itself (re-rendered sharp) instead of the browser page. */
  private onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey || !this.doc) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.01);
    this.zoomRequest.emit(Math.round(Math.min(this.maxZoom, Math.max(PDF_FIT_ZOOM / 4, (this.zoom || 100) * factor))));
  };

  /** Browser zoom / moving to another screen changes the pixel density: redraw for it. */
  private watchPixelRatio(): void {
    this.dprQuery?.removeEventListener('change', this.onPixelRatioChange);
    this.dprQuery = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    this.dprQuery.addEventListener('change', this.onPixelRatioChange);
  }

  private onPixelRatioChange = () => {
    this.watchPixelRatio();
    this.relayoutKeepingPosition();
  };

  ngOnDestroy(): void {
    clearTimeout(this.zoomTimer);
    this.host.nativeElement.removeEventListener('wheel', this.onWheel);
    this.dprQuery?.removeEventListener('change', this.onPixelRatioChange);
    window.removeEventListener('scroll', this.onScroll, true);
    cancelAnimationFrame(this.scrollFrame);
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.renders.forEach(t => t?.cancel());
    this.doc?.destroy();
  }

  private async load(): Promise<void> {
    const token = ++this.loadToken;
    this.observer?.disconnect();
    this.renders.forEach(t => t?.cancel());
    this.renders.clear();
    await this.doc?.destroy();
    this.doc = null;
    this.pages = [];
    this.error = null;
    if (!this.src) return;
    this.loading = true;
    this.cdr.markForCheck();
    try {
      const pdfjs = await import('pdfjs-dist');
      // Worker is copied next to the app's assets by angular.json (works standalone and embedded).
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(`${getAgentBaseUrl()}pdf.worker.min.mjs`, window.location.href).toString();
      // pdf.js transfers the buffer to its worker, so hand it a copy.
      const doc = await pdfjs.getDocument({ data: new Uint8Array(this.src.slice(0)) }).promise;
      const sizes: { w: number; h: number }[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
        sizes.push({ w: vp.width, h: vp.height });
      }
      if (token !== this.loadToken) {
        doc.destroy();
        return;
      }
      this.doc = doc;
      this.baseSizes = sizes;
      this.pageCount.emit(doc.numPages);
      this.watchWidth();
      this.layout();
      this.scrollToTarget();
    } catch (err) {
      console.error('[pdf-highlight-viewer] failed to load PDF', err);
      this.error = this.isArabic ? 'تعذر عرض هذا المستند.' : 'Could not display this document.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  /** Size every page placeholder for the current width/zoom and (re)start lazy rendering. */
  private layout(): void {
    if (!this.doc || !this.baseSizes.length) return;
    const g = this.markers?.length ? MARKER_GUTTER : 0;
    const room = (this.host.nativeElement.clientWidth || 800) - 16;
    // 100% = the page fills everything right of the marker gutter (no empty mirror gutter on the other side).
    const available = Math.max(320, room - g);
    // Up to 3x the fit size: on small screens the page is tiny at 100%; past 100% the panel scrolls sideways.
    const max = PDF_FIT_ZOOM * 3;
    if (max !== this.maxZoom) {
      this.maxZoom = max;
      queueMicrotask(() => this.maxZoomChange.emit(max)); // after this render: the page shows the zoom too
    }
    this.layoutWidth = this.host.nativeElement.clientWidth;
    // A page turned 90°/270° is as wide as it is tall; never wider than the panel, so no horizontal scroll.
    const sideways = Math.abs(this.rotation || 0) % 180 === 90;
    const widths = this.baseSizes.map(s => (sideways ? s.h : s.w));
    // Fit the typical page, not the widest: a few wide/landscape pages would shrink every other page.
    const typical = [...widths].sort((a, b) => a - b)[Math.floor(widths.length / 2)];
    this.scale = (available / typical) * (Math.min(this.zoom || PDF_FIT_ZOOM, max) / PDF_FIT_ZOOM);
    this.endGutter = 0;
    // At fit (<=100%) an unusually wide page shrinks to the panel; zoomed in, pages keep their size and scroll sideways.
    const limit = (this.zoom || PDF_FIT_ZOOM) > PDF_FIT_ZOOM ? Infinity : Math.max(320, room - g);
    this.renders.forEach(t => t?.cancel());
    this.renders.clear();
    this.pages = this.baseSizes.map((s, i) => {
      const sc = Math.min(this.scale, limit / widths[i]);
      return { n: i + 1, width: s.w * sc, height: s.h * sc, scale: sc };
    });
    this.placeMarkers();
    this.cdr.detectChanges();
    this.observe();
  }

  private observe(): void {
    this.observer?.disconnect();
    this.visibility.clear();
    this.observer = new IntersectionObserver(entries => {
      for (const e of entries) {
        const n = Number((e.target as HTMLElement).dataset['page']);
        if (e.isIntersecting) {
          this.renderPage(n);
          this.visibility.set(n, e.intersectionRect.height);
        } else {
          this.releasePage(n);
          this.visibility.delete(n);
        }
      }
      this.reportPage();
    }, { rootMargin: '1000px 0px', threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] });
    this.host.nativeElement.querySelectorAll('[data-page]').forEach((el: Element) => this.observer!.observe(el));
  }

  /** Report the page showing the most, so the toolbar's page number follows the scroll. */
  private reportPage(): void {
    let best = 0;
    let bestVisible = 0;
    const viewportH = window.innerHeight;
    this.visibility.forEach((_h, n) => {
      const r = this.pageEl(n)?.getBoundingClientRect();
      if (!r) return;
      const shown = Math.max(0, Math.min(r.bottom, viewportH) - Math.max(r.top, 0));
      if (shown > bestVisible) {
        bestVisible = shown;
        best = n;
      }
    });
    if (best && best !== this.reportedPage) {
      this.reportedPage = best;
      this.pageChange.emit(best);
    }
  }

  private pageEl(n: number): HTMLElement | null {
    return this.host.nativeElement.querySelector(`[data-page="${n}"]`);
  }

  private async renderPage(n: number): Promise<void> {
    if (!this.doc || this.renders.has(n)) return;
    this.renders.set(n, null);
    try {
      const page = await this.doc.getPage(n);
      const canvas = this.pageEl(n)?.querySelector('canvas');
      if (!canvas || !this.renders.has(n)) return;
      const viewport = page.getViewport({ scale: this.pages[n - 1]?.scale ?? this.scale });
      const dpr = this.pixelRatio(viewport.width, viewport.height);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const task = page.render({
        canvasContext: ctx,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      this.renders.set(n, task);
      await task.promise;
    } catch (err: any) {
      if (err?.name !== 'RenderingCancelledException') {
        console.error('[pdf-highlight-viewer] render failed', err);
      }
    }
  }

  /**
   * Canvas pixels per CSS pixel: the screen's density times any pinch zoom, capped so one page stays
   * under ~32M pixels (browsers refuse larger canvases and render them blank).
   */
  private pixelRatio(cssWidth: number, cssHeight: number): number {
    const wanted = (window.devicePixelRatio || 1) * (window.visualViewport?.scale || 1);
    const cap = Math.sqrt(32_000_000 / Math.max(1, cssWidth * cssHeight));
    return Math.max(1, Math.min(wanted, cap));
  }

  /** Re-render at the new size while keeping the same spot of the same page in view. */
  private relayoutKeepingPosition(): void {
    if (!this.doc) return;
    const scroller = this.scrollParent();
    const n = this.reportedPage || 1;
    const before = this.pageEl(n)?.getBoundingClientRect();
    const top = scroller?.getBoundingClientRect().top ?? 0;
    const frac = before ? (top - before.top) / Math.max(1, before.height) : 0;
    this.layout();
    const after = this.pageEl(n)?.getBoundingClientRect();
    if (scroller && after) {
      scroller.scrollTop += (after.top - top) + frac * after.height;
    }
  }

  private scrollParent(): HTMLElement | null {
    let el = this.host.nativeElement.parentElement as HTMLElement | null;
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
    return el;
  }

  /** Free a far-away page's canvas memory; it re-renders when scrolled near again. */
  private releasePage(n: number): void {
    if (!this.renders.has(n)) return;
    this.renders.get(n)?.cancel();
    this.renders.delete(n);
    const canvas = this.pageEl(n)?.querySelector('canvas');
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  /** Bring the first highlight (or the requested page) into view. */
  private scrollToTarget(): void {
    setTimeout(() => {
      this.cdr.detectChanges(); // zoneless: the pages / highlight may not be drawn yet when this runs
      const first = this.host.nativeElement.querySelector('[data-first="1"]') as HTMLElement | null;
      const target = first ?? this.pageEl(this.page || 1);
      if (target) this.reveal(target, first ? 'center' : 'start');
    });
  }

  /** Scrolls only the viewer's own scroll box to an element: scrollIntoView would also move the page and every
   *  scrolling panel around the viewer. */
  private reveal(el: HTMLElement, block: 'center' | 'start'): void {
    const scroller = this.scrollParent();
    if (!scroller) {
      el.scrollIntoView({ behavior: 'smooth', block });
      return;
    }
    const box = scroller.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    let top = rect.top - box.top + scroller.scrollTop;
    let left = scroller.scrollLeft;
    if (block === 'center') {
      top -= (scroller.clientHeight - rect.height) / 2;
      if (scroller.scrollWidth > scroller.clientWidth) {
        left = rect.left - box.left + scroller.scrollLeft - (scroller.clientWidth - rect.width) / 2;
      }
    }
    scroller.scrollTo({ top: Math.max(0, top), left: Math.max(0, left), behavior: 'smooth' });
  }

  /** Re-layout when the viewer's width changes (split panel opened/closed, window resized). */
  private watchWidth(): void {
    if (this.resizeObserver || typeof ResizeObserver === 'undefined') return;
    window.addEventListener('scroll', this.onScroll, true);
    this.host.nativeElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.watchPixelRatio();
    let timer: any;
    this.resizeObserver = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (Math.abs(this.host.nativeElement.clientWidth - this.layoutWidth) > 24) {
          // Chat docked / floated, panel toggled, window resized: stay on the same spot of the same page.
          this.relayoutKeepingPosition();
        }
      }, 150);
    });
    this.resizeObserver.observe(this.host.nativeElement);
  }
}
