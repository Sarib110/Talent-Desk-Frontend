import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  inject,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import DOMPurify from 'dompurify';

/** One sheet of a workbook as Excel shows it, with the sheet tabs under it: claims' ExcelPreviewComponent (itself
 *  Best Combination's), value for value. */
@Component({
  selector: 'app-excel-preview',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="excel-host" [dir]="ts.isRtl() ? 'rtl' : 'ltr'">
      <div class="excel-scroll-area">
        <div *ngIf="!safeHtml" class="excel-empty">{{ 'fileViewer.noData' | translate }}</div>
        <!-- The sheet in its own direction, whatever the page's language: an English sheet is not mirrored. -->
        <div *ngIf="safeHtml" class="excel-content" dir="auto" [innerHTML]="safeHtml"></div>
      </div>

      <div class="sheet-tab-bar" *ngIf="sheets.length > 1">
        <button class="tab-new-btn" disabled>
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
          </svg>
        </button>
        <div class="tab-scroll">
          <button *ngFor="let s of sheets; let i = index"
                  class="sheet-tab"
                  [class.active]="i === activeIndex"
                  (click)="selectSheet(i)">{{ s }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display:flex; flex-direction:column; height:100%; }
    .excel-host { display:flex; flex-direction:column; height:100%; background:#fff; font-family:Calibri,'Segoe UI',Arial,sans-serif; font-size:12px; color:#000; }
    .excel-scroll-area { flex:1; overflow:auto; position:relative; }
    .excel-empty { color:#999; padding:24px; font-size:12px; text-align: center; }

    /* Logical padding for RTL */
    .excel-content { padding-inline-start: 12px; }

    .excel-content ::ng-deep table { border-collapse:collapse; table-layout:fixed; font-family:Calibri,'Segoe UI',Arial,sans-serif; font-size:12px; background:#fff; }
    .excel-content ::ng-deep .hdr-corner,
    .excel-content ::ng-deep .hdr-col,
    .excel-content ::ng-deep .hdr-row { background:#f2f2f2; color:#595959; font-size:11px; font-weight:400; text-align:center; border:1px solid #d0d0d0; padding:2px 4px; white-space:nowrap; user-select:none; }

    /* Logical properties for sticky headers so they stick to the right in RTL */
    .excel-content ::ng-deep .hdr-corner { position:sticky; top:0; inset-inline-start:0; z-index:4; width:46px; min-width:46px; }
    .excel-content ::ng-deep .hdr-col { position:sticky; top:0; z-index:2; }
    .excel-content ::ng-deep .hdr-row { position:sticky; inset-inline-start:0; z-index:1; width:46px; min-width:46px; }

    .excel-content ::ng-deep .data-cell { border:1px solid #d9d9d9; padding:2px 6px; overflow:hidden; white-space:nowrap; vertical-align:bottom; font-family:Calibri,'Segoe UI',Arial,sans-serif; font-size:12px; color:#000; background:#fff; }

    .sheet-tab-bar { display:flex; align-items:stretch; background:#f2f2f2; border-top:1px solid #d0d0d0; height:26px; flex-shrink:0; overflow:hidden; }

    /* Logical borders for RTL */
    .tab-new-btn { flex-shrink:0; width:28px; display:flex; align-items:center; justify-content:center; color:#595959; border:none; border-inline-end:1px solid #d0d0d0; background:transparent; cursor:default; opacity:0.5; }
    .tab-scroll { display:flex; align-items:stretch; overflow-x:auto; flex:1; scrollbar-width:none; }
    .tab-scroll::-webkit-scrollbar { display:none; }
    .sheet-tab { flex-shrink:0; padding:0 14px; font-size:11px; font-family:Calibri,'Segoe UI',Arial,sans-serif; color:#595959; background:#d9d9d9; border:none; border-inline-end:1px solid #bfbfbf; border-top:2px solid transparent; cursor:pointer; white-space:nowrap; transition:background 0.1s; }
    .sheet-tab:hover { background:#e8e8e8; }
    .sheet-tab.active { background:#fff; color:#000; border-top-color:#217346; font-weight:600; }
  `],
})
export class ExcelPreviewComponent implements OnChanges {
  @Input() html: string = '';
  @Input() sheets: string[] = [];
  @Input() activeIndex: number = 0;
  @Output() sheetChange = new EventEmitter<number>();

  public ts = inject(TranslationService);
  private sanitizer = inject(DomSanitizer);
  private cdr = inject(ChangeDetectorRef);

  safeHtml: SafeHtml | null = null;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['html']) {
      this.safeHtml = this.html ? this.sanitizer.bypassSecurityTrustHtml(DOMPurify.sanitize(this.html)) : null;
    }
  }

  selectSheet(i: number) {
    if (i === this.activeIndex) return;
    this.sheetChange.emit(i);
    this.cdr.markForCheck();
  }
}
