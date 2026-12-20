import { Pipe, PipeTransform, inject, Injectable } from '@angular/core';
import { DatePipe } from '@angular/common';
import { TranslationService } from '../services/translation.service';

const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

@Injectable({
  providedIn: 'root'
})
@Pipe({
  name: 'localizedDate',
  standalone: true,
  pure: false
})
export class LocalizedDatePipe implements PipeTransform {
  private translationService = inject(TranslationService);
  private datePipe = new DatePipe('en-US');

  /**
   * The date as "2 November 2026" in the page's language; with a `format` ('yyyy-MM-dd',
   * 'HH:mm'), in that format, with Arabic digits in Arabic, as the claims pages show it.
   */
  transform(value: string | Date | null | undefined, format?: string): string {
    if (!value) return '';
    
    const date = typeof value === 'string' ? new Date(value) : value;

    // Check if valid date
    if (isNaN(date.getTime())) return String(value);

    if (format) {
      const text = this.datePipe.transform(date, format) ?? '';
      return this.translationService.isRtl()
        ? text.replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)])
        : text;
    }

    if (this.translationService.isRtl()) {
      return new Intl.DateTimeFormat('ar-EG', {
        day: 'numeric', month: 'long', year: 'numeric'
      }).format(date);
    } else {
      return new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric'
      }).format(date);
    }
  }
}
