import { ChangeDetectionStrategy, Component, HostListener, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { errorDetail } from '../../services/http-error';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { BatchShares, BatchShareRole, TalentDeskApiService } from '../../services/talentdesk-api.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { avatarHue, initials, memberName, sameEmail } from '../../utils/team';
import { TEAM_STYLES } from '../hiring-team/team-styles';

const ROLES: BatchShareRole[] = ['editor', 'viewer'];

/**
 * Who may open a General Hiring batch: its owner, and the teammates it is shared with as editors or viewers. Opened by
 * the owner or an admin. Admins open every batch, so they are not offered. Each change is saved at once.
 */
@Component({
  selector: 'app-batch-share',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="back" (click)="closed.emit()" data-batch-share>
      <div class="box" role="dialog" aria-modal="true" [attr.aria-label]="tr('batchShare.title')" (click)="$event.stopPropagation()">
        <div class="head">
          <div class="min-w-0">
            <h3>{{ tr('batchShare.title') }}</h3>
            <p>{{ tr('batchShare.hint') }}</p>
          </div>
          <button type="button" class="x" (click)="closed.emit()" [attr.aria-label]="tr('batchShare.close')">
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div class="body">
          @if (list(); as l) {
            <section>
              <h4>{{ tr('batchShare.people') }}</h4>
              <ul>
                <li class="row" data-share-owner>
                  @if (l.owner.email || l.owner.name) {
                    <span class="tm-av" [attr.data-hue]="hue(l.owner.email || l.owner.name)">{{ letters(ownerName()) }}</span>
                    <span class="who"><span class="name">{{ ownerName() }}</span><span class="mail">{{ l.owner.email }}</span></span>
                  } @else {
                    <span class="who"><span class="mail">{{ tr('batchShare.noOwner') }}</span></span>
                  }
                  <span class="owner-word">{{ tr('batchShare.owner') }}</span>
                </li>
                @for (s of l.shares; track s.email) {
                  <li class="row" [attr.data-share]="s.email">
                    <span class="tm-av" [attr.data-hue]="hue(s.email)">{{ letters(s.name || s.email) }}</span>
                    <span class="who"><span class="name">{{ s.name || s.email }}</span><span class="mail">{{ s.email }}</span></span>
                    <select [ngModel]="s.role" (ngModelChange)="share(s.email, $event)" [disabled]="busy()"
                      [attr.aria-label]="tr('batchShare.roleOf', { name: s.name || s.email })">
                      @for (r of roles; track r) {
                        <option [value]="r">{{ tr('batchShare.role.' + r) }}</option>
                      }
                    </select>
                    <button type="button" class="x is-danger" (click)="remove(s.email)" [disabled]="busy()"
                      [attr.aria-label]="tr('batchShare.remove', { name: s.name || s.email })" [title]="tr('batchShare.remove', { name: s.name || s.email })" data-share-remove>
                      <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                  </li>
                }
              </ul>
            </section>

            <section>
              <div class="add-head">
                <h4>{{ tr('batchShare.add') }}</h4>
                <span class="seg" role="group" [attr.aria-label]="tr('batchShare.addAs')">
                  @for (r of roles; track r) {
                    <button type="button" [class.is-on]="role() === r" [attr.aria-pressed]="role() === r" (click)="role.set(r)" [attr.data-share-as]="r">{{ tr('batchShare.role.' + r) }}</button>
                  }
                </span>
              </div>
              <p class="note">{{ tr('batchShare.roleHint.' + role()) }}</p>
              <input type="search" [ngModel]="query()" (ngModelChange)="query.set($event ?? '')" [placeholder]="tr('team.search')" [attr.aria-label]="tr('team.search')" data-share-search />
              <ul class="options">
                @for (m of candidates(); track m.email) {
                  <li>
                    <button type="button" class="row option" [disabled]="busy()" (click)="share(m.email, role())" data-share-option>
                      <span class="tm-av" [attr.data-hue]="hue(m.email)">{{ letters(m.name || m.email) }}</span>
                      <span class="who"><span class="name">{{ m.name || m.email }}</span><span class="mail">{{ m.email }}</span></span>
                      <span class="plus" aria-hidden="true">+</span>
                    </button>
                  </li>
                } @empty {
                  <li class="note pad">{{ tr(query().trim() ? 'team.noResults' : 'batchShare.noOne') }}</li>
                }
              </ul>
            </section>
          } @else {
            <p class="note pad">{{ tr(failed() ? 'batchShare.failed' : 'batchShare.loading') }}</p>
          }
        </div>
        <p class="foot">{{ tr('batchShare.admins') }}</p>
      </div>
    </div>
  `,
  styles: [
    TEAM_STYLES,
    `
      .back { position: fixed; inset: 0; z-index: 70; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.7); backdrop-filter: blur(4px); }
      .box { display: flex; flex-direction: column; width: 100%; max-width: 480px; max-height: min(640px, 100%); border-radius: 16px; border: 1px solid var(--border-card); background: var(--bg-card); box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4); overflow: hidden; }
      .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 16px 20px; border-bottom: 1px solid var(--border-divider); }
      h3 { font-size: 15px; font-weight: 600; color: var(--text-primary); }
      h4 { font-size: 12px; font-weight: 600; color: var(--text-primary); }
      .head p, .note, .foot { font-size: 11.5px; line-height: 1.5; color: var(--text-muted); }
      .head p { margin-top: 2px; }
      .body { display: flex; flex-direction: column; gap: 18px; padding: 16px 20px; overflow-y: auto; }
      .pad { padding: 10px 6px; }
      .foot { padding: 10px 20px; border-top: 1px solid var(--border-divider); }
      ul { margin-top: 6px; }
      .row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 6px; border-radius: 8px; text-align: start; }
      .who { display: flex; flex: 1; flex-direction: column; min-width: 0; line-height: 1.35; }
      .name, .mail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .name { font-size: 12.5px; font-weight: 500; color: var(--text-primary); }
      .mail { font-size: 11px; color: var(--text-muted); }
      .owner-word { padding-inline: 8px; font-size: 11.5px; color: var(--text-secondary); }
      select, input { border-radius: 8px; border: 1px solid var(--border-card); background: var(--bg-card); color: var(--text-primary); font-size: 12px; }
      select { padding: 5px 8px; cursor: pointer; }
      input { width: 100%; margin-top: 8px; padding: 8px 12px; }
      select:focus, input:focus { outline: none; border-color: var(--td-accent-ink); }
      .x { flex-shrink: 0; padding: 6px; border-radius: 8px; color: var(--text-muted); cursor: pointer; }
      .x svg { width: 14px; height: 14px; }
      .x:hover { background: var(--bg-hover); color: var(--text-primary); }
      .x.is-danger:hover { color: var(--td-c4); }
      .add-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
      .seg { display: inline-flex; padding: 2px; border-radius: 8px; border: 1px solid var(--border-card); }
      .seg button { padding: 3px 10px; border-radius: 6px; font-size: 11.5px; color: var(--text-secondary); cursor: pointer; }
      .seg button.is-on { background: color-mix(in srgb, var(--td-accent) 18%, transparent); color: var(--text-primary); }
      .options { max-height: 220px; overflow-y: auto; }
      .option { cursor: pointer; }
      .option:hover, .option:focus-visible { background: var(--bg-hover); outline: none; }
      .plus { padding-inline: 8px; color: var(--td-accent-ink); }
      button:disabled, select:disabled { opacity: 0.55; cursor: default; }
    `,
  ],
})
export class BatchShareComponent implements OnInit {
  private readonly api = inject(TalentDeskApiService);
  private readonly data = inject(RecruitmentDataService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslationService);

  readonly batchId = input.required<string>();
  readonly closed = output<void>();

  protected readonly roles = ROLES;
  protected readonly list = signal<BatchShares | null>(null);
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);
  protected readonly role = signal<BatchShareRole>('viewer');
  protected readonly query = signal('');

  /** The team's members the batch can still be shared with: not its owner, not an admin, not there yet. */
  protected readonly candidates = computed(() => {
    const l = this.list();
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (this.data.hiringTeam()?.members || []).filter(
      (m) =>
        !m.isAdmin &&
        !m.builtIn &&
        !sameEmail(m.email, l?.owner.email) &&
        !l?.shares.some((s) => sameEmail(s.email, m.email)) &&
        words.every((w) => `${m.name} ${m.email}`.toLowerCase().includes(w)),
    );
  });

  protected readonly ownerName = computed(() => {
    const owner = this.list()?.owner;
    if (!owner) return '';
    return owner.name || memberName(this.data.hiringTeam(), owner.email);
  });

  async ngOnInit() {
    try {
      this.list.set(await firstValueFrom(this.api.getBatchShares(this.batchId())));
    } catch {
      this.failed.set(true);
    }
  }

  @HostListener('document:keydown.escape')
  protected onEscape() {
    this.closed.emit();
  }

  protected tr(key: string, params?: Record<string, string>): string {
    return this.i18n.translate(key, params);
  }

  protected hue(email: string): number {
    return avatarHue(email);
  }

  protected letters(name: string): string {
    return initials(name);
  }

  protected share(email: string, role: BatchShareRole) {
    return this.save(this.api.shareBatch(this.batchId(), email, role));
  }

  protected remove(email: string) {
    return this.save(this.api.unshareBatch(this.batchId(), email));
  }

  private async save(request: ReturnType<TalentDeskApiService['shareBatch']>) {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      this.list.set(await firstValueFrom(request));
    } catch (err) {
      this.toast.show(errorDetail(err), 'error');
      const held = this.list();
      if (held) this.list.set({ ...held, shares: held.shares.map((s) => ({ ...s })) }); // the select goes back
    } finally {
      this.busy.set(false);
    }
  }
}
