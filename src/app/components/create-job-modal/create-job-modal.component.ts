import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { firstValueFrom } from 'rxjs';
import { CvRecruitmentApiService } from '../../services/cv-recruitment-api.service';
import { JobAnnouncementDraft } from '../../services/recruitment-data.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';

@Component({
  selector: 'app-create-job-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './create-job-modal.component.html',
})
export class CreateJobModalComponent {
  private api = inject(CvRecruitmentApiService);
  private toastService = inject(ToastService);
  translationService = inject(TranslationService);

  @Input() isOpen = false;
  @Output() close = new EventEmitter<void>();
  @Output() extracted = new EventEmitter<JobAnnouncementDraft>();

  selectedFile = signal<File | null>(null);
  previewUrl = signal<string | null>(null);
  isDragging = signal(false);
  isExtracting = signal(false);

  onDragOver(evt: DragEvent) {
    evt.preventDefault();
    this.isDragging.set(true);
  }

  onDragLeave(evt: DragEvent) {
    evt.preventDefault();
    this.isDragging.set(false);
  }

  onDrop(evt: DragEvent) {
    evt.preventDefault();
    this.isDragging.set(false);
    const file = evt.dataTransfer?.files?.[0];
    if (file) this.pickFile(file);
  }

  onFileSelected(evt: Event) {
    const input = evt.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.pickFile(file);
    input.value = '';
  }

  private pickFile(file: File) {
    this.selectedFile.set(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => this.previewUrl.set(reader.result as string);
      reader.readAsDataURL(file);
    } else {
      this.previewUrl.set(null);
    }
  }

  clearFile() {
    this.selectedFile.set(null);
    this.previewUrl.set(null);
  }

  onCancel() {
    if (this.isExtracting()) return;
    this.clearFile();
    this.close.emit();
  }

  async onExtract() {
    const file = this.selectedFile();
    if (!file || this.isExtracting()) return;

    this.isExtracting.set(true);
    try {
      const draft = await firstValueFrom(this.api.extractJobAnnouncement(file));
      this.clearFile();
      this.extracted.emit(draft);
    } catch {
      this.toastService.show(
        this.translationService.language() === 'ar'
          ? 'تعذر تحليل إعلان الوظيفة. يرجى المحاولة مرة أخرى.'
          : 'Could not extract job announcement details. Please try again.',
        'error'
      );
    } finally {
      this.isExtracting.set(false);
    }
  }
}
