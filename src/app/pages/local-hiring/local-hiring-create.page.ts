import { Component, OnDestroy, OnInit, inject, signal, effect, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { TalentDeskApiService } from '../../services/talentdesk-api.service';
import {
  JobAnnouncementDraft,
  JobRequiredDocument,
  JobRequirementRule,
  RecruitmentDataService,
} from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { AccessService } from '../../services/access.service';
import { WorkspaceHeaderService } from '../../services/workspace-header.service';
import { BandActionsDirective } from '../../layout/workspace-header/band-actions.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { UI } from '../../components/ui';

/** The job read from an uploaded announcement, corrected before it is created. */
@Component({
  selector: 'app-local-hiring-create-page',
  standalone: true,
  imports: [FormsModule, TranslatePipe, BandActionsDirective, ...UI],
  templateUrl: './local-hiring-create.page.html',
  styles: [`
    .page { display: grid; gap: 16px; align-items: start; }
    @media (min-width: 1000px) {
      .page { grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr); }
      .page.is-wide { grid-template-columns: minmax(0, 860px); }
      .left { position: sticky; top: 16px; }
    }
    .paper-head { padding: 16px 20px; font-size: 15px; font-weight: 600; color: var(--td-ink); }
    .tray { display: flex; align-items: center; justify-content: center; min-height: 240px; padding: 24px; background: var(--td-tray); color: var(--td-t2); }
    .tray img { max-width: 100%; max-height: 640px; object-fit: contain; background: #fff; box-shadow: var(--td-shadow-sm); }
    .fields, .editor { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr)); gap: 14px; }
    .fields { margin-top: 12px; }
    .whole { grid-column: 1 / -1; }
    .tag { width: 170px; }
    .lines { margin-top: 8px; }
    .line { display: flex; align-items: center; gap: 12px; padding-block: 11px; }
    .line > div { flex: 1; }
    .line + .line { border-top: 1px solid var(--td-hair); }
    .line.is-unclear { margin-inline: -12px; padding-inline: 12px; border: 0; border-radius: 10px; background: var(--td-warn-tint); }
    .title { font-size: 14px; font-weight: 600; color: var(--td-ink); overflow-wrap: anywhere; }
    .editor { margin-block: 8px; padding: 16px; border-radius: 10px; background: var(--td-sub); box-shadow: inset 0 0 0 1px var(--td-line); }
  `],
})
export class LocalHiringCreatePage implements OnInit, OnDestroy {
  private router = inject(Router);
  private api = inject(TalentDeskApiService);
  private dataService = inject(RecruitmentDataService);
  private readonly access = inject(AccessService);

  /** Only an admin creates jobs: anyone else who opens this address goes back to the list. */
  private readonly adminsOnly = effect(() => {
    if (this.access.known() && !this.access.isAdmin()) void this.router.navigate(['/local-hiring']);
  });
  private toastService = inject(ToastService);
  private readonly headerService = inject(WorkspaceHeaderService);
  private sanitizer = inject(DomSanitizer);
  translationService = inject(TranslationService);

  draft: JobAnnouncementDraft = {
    titleEn: '',
    titleAr: '',
    campaignTitle: '',
    campaignTitleAr: '',
    companyName: '',
    companyNameAr: '',
    referenceCode: '',
    applicationPeriod: '',
    applicationPeriodAr: '',
    requirementTags: [],
    requirementTagsAr: [],
    requirements: [],
    requiredDocuments: [],
  };

  /** The requirement or document being changed. */
  protected readonly openRow = signal<string | null>(null);
  protected readonly requirementKinds: JobRequirementRule['category'][] = ['age', 'nationality', 'education', 'gpa', 'experience', 'gender', 'validity', 'other'];
  protected readonly documentKinds = ['civil_id', 'passport', 'certificate', 'transcript', 'other'];

  private readonly header = effect(() => {
    this.translationService.language();
    const t = (key: string) => this.translationService.translate(key);
    const override = { crumbs: [{ label: t('workspace.tabs.localHiring'), link: ['/local-hiring'] }], title: t('newJob.heading'), subtitle: t('newJob.subtitle') };
    untracked(() => this.headerService.setOverride(override));
  });

  newTag = '';
  private rawPreviewObjectUrl: string | null = null;
  previewObjectUrl = signal<SafeUrl | null>(null);
  isLoadingPreview = signal(false);
  isSaving = signal(false);

  async ngOnInit() {
    const pending = this.dataService.pendingJobDraft();
    if (pending) {
      this.draft = {
        ...pending,
        requirementTags: [...(pending.requirementTags || [])],
        requirementTagsAr: [...(pending.requirementTagsAr || pending.requirementTags || [])],
        requirements: (pending.requirements || []).map((r) => ({ ...r })),
        requiredDocuments: (pending.requiredDocuments || []).map((d) => ({ ...d })),
      };
      if (pending.announcementImageUri) {
        this.isLoadingPreview.set(true);
        try {
          const url = this.api.getAnnouncementPreviewUrl(
            pending.announcementImageUri,
            pending.announcementMimeType || 'image/png'
          );
          const blob = await firstValueFrom(this.api.fetchBlob(url));
          if (blob && blob.size > 0) {
            this.rawPreviewObjectUrl = URL.createObjectURL(blob);
            this.previewObjectUrl.set(this.sanitizer.bypassSecurityTrustUrl(this.rawPreviewObjectUrl));
          }
        } catch {
          // Ignore preview failure
        } finally {
          this.isLoadingPreview.set(false);
        }
      }
    }
  }

  ngOnDestroy() {
    this.headerService.clearOverride();
    if (this.rawPreviewObjectUrl) URL.revokeObjectURL(this.rawPreviewObjectUrl);
  }

  get isAr(): boolean {
    return this.translationService.language() === 'ar';
  }

  get activeTags(): string[] {
    return this.isAr ? (this.draft.requirementTagsAr || []) : this.draft.requirementTags;
  }

  addTag() {
    const val = this.newTag.trim();
    if (!val) return;
    if (this.isAr) {
      this.draft.requirementTagsAr = [...(this.draft.requirementTagsAr || []), val];
    } else {
      this.draft.requirementTags = [...this.draft.requirementTags, val];
    }
    this.newTag = '';
  }

  removeTag(idx: number) {
    if (this.isAr) {
      this.draft.requirementTagsAr = (this.draft.requirementTagsAr || []).filter((_, i) => i !== idx);
    } else {
      this.draft.requirementTags = this.draft.requirementTags.filter((_, i) => i !== idx);
    }
  }

  addRequirement() {
    const next: JobRequirementRule = {
      id: `req-${Date.now()}`,
      label: '',
      labelAr: '',
      category: 'other',
      rule: '',
      ruleAr: '',
      required: true,
    };
    this.draft.requirements = [...this.draft.requirements, next];
    this.openRow.set(next.id);
  }

  removeRequirement(idx: number) {
    this.draft.requirements = this.draft.requirements.filter((_, i) => i !== idx);
  }

  addDocument() {
    const next: JobRequiredDocument = {
      id: `doc-${Date.now()}`,
      title: '',
      titleAr: '',
      docType: 'other',
      description: '',
      descriptionAr: '',
      required: true,
    };
    this.draft.requiredDocuments = [...this.draft.requiredDocuments, next];
    this.openRow.set(next.id);
  }

  removeDocument(idx: number) {
    this.draft.requiredDocuments = this.draft.requiredDocuments.filter((_, i) => i !== idx);
  }

  cancel() {
    this.dataService.pendingJobDraft.set(null);
    this.router.navigate(['/local-hiring']);
  }

  async submit() {
    const activeTitle = this.isAr ? this.draft.titleAr : this.draft.titleEn;
    if (!activeTitle.trim() && !this.draft.titleEn.trim() && !this.draft.titleAr.trim()) {
      this.toastService.show(
        this.isAr ? 'يرجى إدخال المسمى الوظيفي' : 'Please enter a job title',
        'error'
      );
      return;
    }

    const lang = this.translationService.language();
    const payload: JobAnnouncementDraft = {
      ...this.draft,
      sourceLanguage: lang,
      titleEn: this.draft.titleEn.trim() || this.draft.titleAr.trim(),
      titleAr: this.draft.titleAr.trim() || this.draft.titleEn.trim(),
      campaignTitle: (this.draft.campaignTitle || '').trim() || this.draft.titleEn.trim() || this.draft.titleAr.trim(),
      campaignTitleAr: (this.draft.campaignTitleAr || '').trim() || this.draft.titleAr.trim() || this.draft.titleEn.trim(),
      requirements: this.draft.requirements.filter((r) => r.label.trim() || (r.labelAr || '').trim() || r.rule.trim() || (r.ruleAr || '').trim()),
      requiredDocuments: this.draft.requiredDocuments.filter((d) => d.title.trim() || (d.titleAr || '').trim()),
    };

    this.isSaving.set(true);
    try {
      const created = await this.dataService.createJobAnnouncement(payload);
      this.toastService.show(
        this.translationService.language() === 'ar'
          ? 'تم إنشاء الإعلان الوظيفي بنجاح'
          : `Job announcement "${created.subtitle}" created`,
        'success'
      );
      this.router.navigate(['/local-hiring', created.id]);
    } catch {
      this.toastService.show(
        this.translationService.language() === 'ar' ? 'فشل إنشاء الإعلان الوظيفي' : 'Failed to create job announcement',
        'error'
      );
    } finally {
      this.isSaving.set(false);
    }
  }
}
