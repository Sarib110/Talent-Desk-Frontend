import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { RecruitmentDataService } from '../../services/recruitment-data.service';
import { BatchShares, TalentDeskApiService } from '../../services/talentdesk-api.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';
import { BatchShareComponent } from './batch-share.component';

const member = (email: string, isAdmin = false) => ({ email, name: email.split('@')[0], isAdmin });

describe('sharing a batch', () => {
  it('offers the members without access and saves the role picked', async () => {
    const start: BatchShares = { owner: { email: 'owner@x.com', name: 'Owner' }, shares: [{ email: 'nora@x.com', name: 'Nora', role: 'editor', sharedAt: null }] };
    const calls: unknown[] = [];
    const api = {
      getBatchShares: () => of(start),
      shareBatch: (...args: unknown[]) => {
        calls.push(args);
        return of({ ...start, shares: [...start.shares, { email: 'huda@x.com', name: 'Huda', role: 'viewer', sharedAt: null }] });
      },
      unshareBatch: () => of(start),
    };
    TestBed.configureTestingModule({
      imports: [BatchShareComponent],
      providers: [
        { provide: TalentDeskApiService, useValue: api },
        { provide: ToastService, useValue: { show: () => undefined } },
        { provide: TranslationService, useValue: { translate: (key: string) => key } },
        { provide: RecruitmentDataService, useValue: { hiringTeam: signal({ members: [member('owner@x.com'), member('nora@x.com'), member('huda@x.com'), member('boss@x.com', true)] }) } },
      ],
    });
    const fixture = TestBed.createComponent(BatchShareComponent);
    fixture.componentRef.setInput('batchId', 'b1');
    await fixture.whenStable();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const options = () => Array.from(root.querySelectorAll<HTMLButtonElement>('[data-share-option]'));
    expect(options().map((o) => o.querySelector('.mail')?.textContent)).toEqual(['huda@x.com']);

    options()[0].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(calls).toEqual([['b1', 'huda@x.com', 'viewer']]);
    expect(options()).toHaveLength(0);
    expect(root.querySelector('[data-share="huda@x.com"]')).not.toBeNull();
  });
});
