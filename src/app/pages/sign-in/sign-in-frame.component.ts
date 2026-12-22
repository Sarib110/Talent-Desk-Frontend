import { Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { UI } from '../../components/ui';
import { ThemeService } from '../../services/theme.service';
import { TranslationService } from '../../services/translation.service';

/** The frame of the pages before the app: the form on one side, the product on the petrol side. */
@Component({
  selector: 'app-sign-in-frame',
  imports: [TranslatePipe, ...UI],
  templateUrl: './sign-in-frame.component.html',
  styleUrl: './sign-in-frame.component.css',
})
export class SignInFrameComponent {
  protected readonly i18n = inject(TranslationService);
  protected readonly theme = inject(ThemeService);
  protected readonly themeLabel = computed(() => this.i18n.translate(this.theme.theme() === 'dark' ? 'nav.light' : 'nav.dark'));

  /** Sample people for the picture, not real ones. */
  protected readonly people = computed(() => {
    const ar = this.i18n.language() === 'ar';
    return [
      { name: ar ? 'نورة العتيبي' : 'Noura Al-Otaibi', job: ar ? 'مهندسة عمليات' : 'Process Engineer', match: 100, tone: 'good', note: 'home.card.matches' },
      { name: ar ? 'فهد بهبهاني' : 'Fahad Behbehani', job: ar ? 'محلل بيانات' : 'Data Analyst', match: 71, tone: 'wait', note: 'home.card.pending' },
      { name: ar ? 'دانة المطيري' : 'Dana Al-Mutairi', job: ar ? 'محاسبة أولى' : 'Senior Accountant', match: 86, tone: 'wait', note: 'home.card.pending' },
    ];
  });
  protected readonly bars = [38, 62, 48, 80, 57, 92, 70, 44, 66, 84];
  protected readonly lines = Array.from({ length: 22 }, (_, i) => ({
    d: `M-40 ${180 + i * 34}C180 ${40 + i * 38} 380 ${460 + i * 12} 560 ${240 + i * 28}S820 ${20 + i * 40} 1000 ${200 + i * 26}`,
    opacity: 0.05 + i * 0.008,
  }));
}
