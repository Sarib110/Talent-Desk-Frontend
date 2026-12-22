import { Component, OnDestroy, OnInit, inject, signal, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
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
@Component({
  selector: 'app-local-hiring-create-page',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './local-hiring-create.page.html',
  styles: [`
    .surface-card {
      background: var(--bg-card);
      border: 1px solid var(--border-card);
    }
    .field-input {
      background: rgba(255, 255, 255, 0.04);
      border: 1px solid var(--border-card);
      color: var(--text-primary);
    }
    :host-context(.light) .field-input {
      background: #f8fafc;
    }
    .field-input:focus {
      outline: none;
      border-color: #0d7ecc;
    }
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
