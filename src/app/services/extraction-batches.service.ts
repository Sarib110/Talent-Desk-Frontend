import { Injectable, inject, computed } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { RecruitmentDataService, CvBatchRecord, BatchCvRecord } from './recruitment-data.service';
import { TalentDeskApiService } from './talentdesk-api.service';

export interface ExtractionBatch {
  id: string;
  batchCode: string;
  batchName: string;
  position: string;
  /** Each position of the batch on its own (a General Hiring batch can have several). */
  positions: string[];
  department: string;
  specialization: string;
  employmentType: string;
  location: string;
  createdAt: string;
  createdBy: string;
  cvs: number;
  status: 'Completed' | 'Processing' | 'Needs Review';
  successRate: number | null;
  avgConfidence: number | null;
  myRole?: CvBatchRecord['myRole'];
}

export interface CreateBatchInput {
  batchName: string;
  position: string;
  department: string;
  specialization: string;
  employmentType: string;
  location: string;
  batchCode: string;
  cvFiles?: string[];
  /** Real files to upload into the new batch (cvFiles may also list sample names). */
  files?: File[];
}

@Injectable({ providedIn: 'root' })
export class ExtractionBatchesService {
  private dataService = inject(RecruitmentDataService);
  private api = inject(TalentDeskApiService);
  private readonly baseLength = 12;

  readonly batches = computed<ExtractionBatch[]>(() =>
    this.dataService.cvBatches().map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      batchName: b.batchName,
      position: b.position,
      positions: b.positionNames?.length
        ? b.positionNames
        : b.positions?.length
          ? b.positions.map((p) => p.designation)
          : b.position ? [b.position] : [],
      department: b.department,
      specialization: b.specialization,
      employmentType: b.employmentType,
      location: b.location,
      createdAt: b.createdAt,
      createdBy: b.createdBy,
      cvs: b.cvsList.length,
      status: b.status,
      successRate: b.successRate,
      avgConfidence: b.avgConfidence,
      myRole: b.myRole,
    }))
  );

  getById(id: string): ExtractionBatch | undefined {
    return this.batches().find((b) => b.id === id);
  }

  getRecordById(id: string): CvBatchRecord | undefined {
    return this.dataService.cvBatches().find((b) => b.id === id);
  }

  nextBatchCode(): string {
    return `EXT-${1043 + Math.max(0, this.dataService.cvBatches().length - this.baseLength)}`;
  }

  async createBatch(input: CreateBatchInput): Promise<ExtractionBatch> {
    const created = await firstValueFrom(
      this.api.createBatch({
        batch_name: input.batchName.trim(),
        position: input.position.trim(),
        department: input.department.trim() || 'General Operations',
        specialization: input.specialization.trim() || input.position.trim(),
        employment_type: input.employmentType || 'Full-time',
        location: input.location.trim() || 'Kuwait City',
        batch_code: input.batchCode.trim(),
      })
    );

    const newRecord: CvBatchRecord = {
      ...created,
      cvsList: created.cvsList || [],
    };
    this.dataService.cvBatches.update((prev) => [newRecord, ...prev]);

    return {
      ...newRecord,
      positions: newRecord.position ? [newRecord.position] : [],
      cvs: newRecord.cvsList.length,
    };
  }

  /** Upload CVs into a batch (backend converts, OCRs and extracts each one), then refresh that batch. Returns how many were processed. */
  async uploadCvs(batchId: string, files: File[]): Promise<number> {
    const res = await firstValueFrom(this.api.uploadBatchCvs(batchId, files));
    await this.dataService.loadBatchDetail(batchId);
    return res?.uploaded?.length ?? 0;
  }
}
