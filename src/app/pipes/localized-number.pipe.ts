import { Pipe, PipeTransform, inject, Injectable } from '@angular/core';
import { TranslationService } from '../services/translation.service';

@Injectable({
  providedIn: 'root'
})
@Pipe({
  name: 'localizedNumber',
  standalone: true,
  pure: false
})
export class LocalizedNumberPipe implements PipeTransform {
  private translationService = inject(TranslationService);

  private arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

  transform(value: number | string | null | undefined): string {
    if (value === null || value === undefined) return '';
    
    // First cast to string
    let strValue = String(value);

    // If RTL, replace digits with Arabic numerals
    if (this.translationService.isRtl()) {
      return strValue.replace(/\d/g, (digit) => this.arabicDigits[parseInt(digit, 10)]);
    }

    // Otherwise, return as is
    return strValue;
  }
}
