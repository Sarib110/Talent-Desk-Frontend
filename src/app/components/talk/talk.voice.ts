import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { TalkService } from '../../services/talk.service';
import { ToastService } from '../../services/toast.service';
import { TranslationService } from '../../services/translation.service';

/** The backend transcribes up to about a minute (Cloud Speech-to-Text, synchronous). */
const MAX_RECORDING_MS = 55_000;
const MIME_TYPE = 'audio/webm;codecs=opus';

/**
 * The microphone button of the Ask Gemini panel and the ask bar at the end of the page: the first
 * press records, the second sends the recording to speech-to-text and hands back its words.
 * Provide it per component, so each button has its own recording.
 */
@Injectable()
export class VoiceInput {
  private readonly talkService = inject(TalkService);
  private readonly toastService = inject(ToastService);
  private readonly translationService = inject(TranslationService);

  readonly state = signal<'idle' | 'starting' | 'recording' | 'transcribing'>('idle');

  private recorder: MediaRecorder | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private destroyed = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.timer);
      if (this.recorder?.state === 'recording') this.recorder.stop();
    });
  }

  async toggle(onText: (text: string) => void): Promise<void> {
    if (this.state() === 'recording') {
      this.recorder?.stop();
      return;
    }
    if (this.state() !== 'idle') return;
    if (
      typeof MediaRecorder === 'undefined' ||
      !MediaRecorder.isTypeSupported(MIME_TYPE) ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      this.warn('talk.voiceUnsupported');
      return;
    }

    this.state.set('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      this.state.set('idle');
      this.warn('talk.voiceDenied');
      return;
    }
    if (this.destroyed) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const chunks: Blob[] = [];
    const recorder = new MediaRecorder(stream, { mimeType: MIME_TYPE });
    recorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    recorder.onstop = () => {
      clearTimeout(this.timer);
      stream.getTracks().forEach((track) => track.stop());
      this.recorder = null;
      if (this.destroyed) return;
      this.transcribe(new Blob(chunks, { type: MIME_TYPE }), onText);
    };
    this.recorder = recorder;
    recorder.start();
    this.state.set('recording');
    this.timer = setTimeout(() => recorder.stop(), MAX_RECORDING_MS);
  }

  private transcribe(audio: Blob, onText: (text: string) => void): void {
    if (!audio.size) {
      this.state.set('idle');
      return;
    }
    this.state.set('transcribing');
    this.talkService.transcribe(audio, this.translationService.language()).subscribe({
      next: (text) => {
        this.state.set('idle');
        if (text.trim()) onText(text.trim());
        else this.warn('talk.voiceEmpty');
      },
      error: () => {
        this.state.set('idle');
        this.toastService.show(this.translationService.translate('talk.voiceError'));
      },
    });
  }

  private warn(key: string): void {
    this.toastService.show(this.translationService.translate(key), 'warning');
  }
}
