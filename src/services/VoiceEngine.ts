import { AppLanguage, RecognitionLocaleOption } from '../types/voicecare';
import { LANGUAGE_META } from './LanguageService';

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      length?: number;
      [altIndex: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onspeechend?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export interface VoiceCapabilities {
  recognitionSupported: boolean;
  synthesisSupported: boolean;
  mediaDevicesSupported: boolean;
  secureContext: boolean;
}

export function getVoiceCapabilities(): VoiceCapabilities {
  if (typeof window === 'undefined') {
    return {
      recognitionSupported: false,
      synthesisSupported: false,
      mediaDevicesSupported: false,
      secureContext: false,
    };
  }
  try {
    return {
      recognitionSupported: getSpeechRecognitionCtor() !== null,
      synthesisSupported: 'speechSynthesis' in window,
      mediaDevicesSupported: Boolean(
        typeof navigator !== 'undefined' &&
          navigator.mediaDevices &&
          typeof navigator.mediaDevices.getUserMedia === 'function'
      ),
      secureContext: Boolean(window.isSecureContext),
    };
  } catch {
    return {
      recognitionSupported: false,
      synthesisSupported: false,
      mediaDevicesSupported: false,
      secureContext: false,
    };
  }
}

export function resolveRecognitionLocale(
  language: AppLanguage,
  recognitionLocale?: RecognitionLocaleOption | string
): string {
  if (recognitionLocale && recognitionLocale !== 'auto') {
    return recognitionLocale;
  }
  return LANGUAGE_META[language].recognitionLang;
}

export interface ListenCallbacks {
  onStart?: () => void;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript?: (text: string, confidence: number, alternatives?: string[]) => void;
  onError?: (code: string, userMessage: string) => void;
  onEnd?: () => void;
}

const TTS_POST_SPEAK_COOLDOWN_MS = 450;

/**
 * VoiceEngine manages real browser SpeechRecognition and SpeechSynthesis.
 * Guarantees:
 * - At most one active recognition session (tracked via monotonic activeSessionId).
 * - Each final transcript is processed at most once per session.
 * - SpeechSynthesis audio never feeds back into SpeechRecognition (speaking lock + cooldown).
 * - Graceful stop preserves already-heard interim words when browser cuts off prematurely.
 * - Never fabricates transcripts or promises accent-universal recognition.
 */
export class VoiceEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private activeSessionId = 0;
  private isListeningFlag = false;
  private isSpeakingFlag = false;
  private speakingCooldownUntil = 0;
  private finalDispatchedForSession = false;
  private latestInterimText = '';
  private latestInterimConfidence = 0;
  private gracefulStopTimer: ReturnType<typeof setTimeout> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;

  private cachedVoices: SpeechSynthesisVoice[] = [];
  private voicesListenerBound = false;
  private voicesChangedHandler: (() => void) | null = null;
  private manuallyCancelledSpeech = false;

  constructor() {
    // Lazily attach speechSynthesis listeners when voice output or diagnostics are requested
  }

  private initVoicesListener(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (this.voicesListenerBound) return;
    this.voicesListenerBound = true;

    const refresh = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (list.length > 0) {
          this.cachedVoices = list;
        }
      } catch {
        // Ignore voice lookup errors
      }
    };
    this.voicesChangedHandler = refresh;

    refresh();
    try {
      if (typeof window.speechSynthesis.addEventListener === 'function') {
        window.speechSynthesis.addEventListener('voiceschanged', refresh);
      } else if ('onvoiceschanged' in window.speechSynthesis) {
        window.speechSynthesis.onvoiceschanged = refresh;
      }
    } catch {
      // Some restricted mobile WebViews disallow voiceschanged listeners
    }
  }

  public disposeVoicesListener(): void {
    if (!this.voicesListenerBound || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      if (
        this.voicesChangedHandler &&
        typeof window.speechSynthesis.removeEventListener === 'function'
      ) {
        window.speechSynthesis.removeEventListener('voiceschanged', this.voicesChangedHandler);
      } else if (
        'onvoiceschanged' in window.speechSynthesis &&
        window.speechSynthesis.onvoiceschanged === this.voicesChangedHandler
      ) {
        window.speechSynthesis.onvoiceschanged = null;
      }
    } catch {
      // Ignore cleanup errors
    }
    this.voicesChangedHandler = null;
    this.voicesListenerBound = false;
  }

  public getCachedVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    this.initVoicesListener();
    try {
      const live = window.speechSynthesis.getVoices();
      if (live.length > 0) {
        this.cachedVoices = live;
      }
    } catch {
      // Fallback to cachedVoices
    }
    return this.cachedVoices;
  }

  public getSpeechSynthesisStatus(): {
    available: boolean;
    voiceCount: number;
    hasHindiVoice: boolean;
    hasIndianEnglishVoice: boolean;
  } {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return {
        available: false,
        voiceCount: 0,
        hasHindiVoice: false,
        hasIndianEnglishVoice: false,
      };
    }
    const voices = this.getCachedVoices();
    return {
      available: true,
      voiceCount: voices.length,
      hasHindiVoice: voices.some((v) => v.lang.toLowerCase().startsWith('hi')),
      hasIndianEnglishVoice: voices.some(
        (v) => v.lang.toLowerCase().replace('_', '-') === 'en-in'
      ),
    };
  }

  public isListening(): boolean {
    return this.isListeningFlag;
  }

  public isSpeaking(): boolean {
    return this.isSpeakingFlag;
  }

  /**
   * Explicitly requests microphone permission via user gesture and releases audio tracks immediately.
   */
  public async requestMicrophoneAccess(): Promise<{ granted: boolean; error?: string }> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return {
        granted: false,
        error: 'Microphone API is unavailable in this browser or requires HTTPS / localhost.',
      };
    }
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      return { granted: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Microphone access denied.';
      return { granted: false, error: msg };
    } finally {
      if (stream) {
        try {
          stream.getTracks().forEach((t) => t.stop());
        } catch {
          // Ignore track stop errors
        }
      }
    }
  }

  /**
   * Opt-in, non-blocking microphone permission watcher with guaranteed listener cleanup.
   * Never invoked on startup; safely no-ops on iOS Safari / Firefox where Permissions API omits 'microphone'.
   */
  public watchMicrophonePermission(
    onStateChange: (state: PermissionState | 'unsupported') => void
  ): () => void {
    if (
      typeof navigator === 'undefined' ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== 'function'
    ) {
      return () => {};
    }

    let disposed = false;
    let statusObj: PermissionStatus | null = null;
    const handleChange = () => {
      if (!disposed && statusObj) {
        onStateChange(statusObj.state);
      }
    };

    const detach = () => {
      if (!statusObj) return;
      try {
        if (typeof statusObj.removeEventListener === 'function') {
          statusObj.removeEventListener('change', handleChange);
        } else if (statusObj.onchange === handleChange) {
          statusObj.onchange = null;
        }
      } catch {
        // Ignore cleanup errors
      }
      statusObj = null;
    };

    Promise.resolve()
      .then(() => navigator.permissions.query({ name: 'microphone' as PermissionName }))
      .then((perm) => {
        if (disposed) return;
        statusObj = perm;
        onStateChange(perm.state);
        if (typeof perm.addEventListener === 'function') {
          perm.addEventListener('change', handleChange);
        } else {
          perm.onchange = handleChange;
        }
      })
      .catch(() => {
        // Unsupported on iOS Safari / Firefox — do not log console errors
      });

    return () => {
      disposed = true;
      detach();
    };
  }

  public clearScheduledResume(): void {
    if (this.resumeTimer) {
      clearTimeout(this.resumeTimer);
      this.resumeTimer = null;
    }
  }

  public stopSpeaking(): void {
    this.clearScheduledResume();
    this.manuallyCancelledSpeech = true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors
      }
    }
    if (this.isSpeakingFlag) {
      this.speakingCooldownUntil = Date.now() + TTS_POST_SPEAK_COOLDOWN_MS;
    }
    this.isSpeakingFlag = false;
  }

  /**
   * Speaks text aloud while aborting any active recognition to prevent recursive audio loops.
   * Supports optional safe auto-resume callback after a short post-TTS echo cooldown.
   */
  public speak(
    text: string,
    language: AppLanguage,
    options?: {
      localeOverride?: string;
      volume?: number;
      rate?: number;
      onStart?: () => void;
      onEnd?: () => void;
      onError?: (reason: string) => void;
      autoResume?: () => void;
    }
  ): void {
    this.clearScheduledResume();
    this.initVoicesListener();

    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      if (typeof window !== 'undefined' && !('speechSynthesis' in window)) {
        options?.onError?.('Speech synthesis is unavailable in this browser.');
      }
      options?.onEnd?.();
      return;
    }

    // Abort recognition first so TTS never feeds back into the microphone
    if (this.isListeningFlag || this.recognition) {
      this.abortListening();
    }

    try {
      this.manuallyCancelledSpeech = true;
      window.speechSynthesis.cancel();
      this.manuallyCancelledSpeech = false;

      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = options?.localeOverride || LANGUAGE_META[language].synthesisLang;
      utterance.lang = targetLang;
      const safeRate =
        typeof options?.rate === 'number' && Number.isFinite(options.rate)
          ? Math.min(1.5, Math.max(0.6, options.rate))
          : 0.92;
      const safeVol =
        typeof options?.volume === 'number' && Number.isFinite(options.volume)
          ? Math.min(1.0, Math.max(0.1, options.volume))
          : 0.95;
      utterance.rate = safeRate;
      utterance.volume = safeVol;
      utterance.pitch = 1.0;

      const voices = this.getCachedVoices();
      if (voices.length > 0) {
        const normalizedTarget = targetLang.toLowerCase().replace('_', '-');
        const exact = voices.find(
          (v) => v.lang.toLowerCase().replace('_', '-') === normalizedTarget
        );
        const prefix = voices.find((v) =>
          v.lang.toLowerCase().startsWith(normalizedTarget.split('-')[0])
        );
        if (exact) utterance.voice = exact;
        else if (prefix) utterance.voice = prefix;
      }

      let finished = false;
      utterance.onstart = () => {
        this.isSpeakingFlag = true;
        options?.onStart?.();
      };

      const finish = (errored?: string) => {
        if (finished) return;
        finished = true;
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        this.isSpeakingFlag = false;
        this.speakingCooldownUntil = Date.now() + TTS_POST_SPEAK_COOLDOWN_MS;
        if (errored && !this.manuallyCancelledSpeech) {
          options?.onError?.(errored);
        }
        options?.onEnd?.();

        if (options?.autoResume && !errored) {
          this.clearScheduledResume();
          this.resumeTimer = setTimeout(() => {
            this.resumeTimer = null;
            if (!this.isSpeakingFlag && !this.isListeningFlag) {
              options.autoResume?.();
            }
          }, TTS_POST_SPEAK_COOLDOWN_MS);
        }
      };

      utterance.onend = () => finish();
      utterance.onerror = (ev: SpeechSynthesisErrorEvent) => {
        const errType = ev?.error || 'speech-error';
        if (errType === 'interrupted' || errType === 'canceled' || this.manuallyCancelledSpeech) {
          finish();
        } else {
          finish(`Speech synthesis error: ${errType}`);
        }
      };

      this.isSpeakingFlag = true;
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      this.isSpeakingFlag = false;
      options?.onError?.(
        err instanceof Error ? err.message : 'Browser could not start speech output.'
      );
      options?.onEnd?.();
    }
  }

  /**
   * Starts real browser SpeechRecognition. Never produces fake transcripts.
   */
  public startListening(
    language: AppLanguage,
    callbacks: ListenCallbacks,
    localeOverride?: string
  ): boolean {
    this.clearScheduledResume();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      callbacks.onError?.(
        'unsupported',
        'Voice recognition is not supported in this browser. Please use the manual input box below or Chrome on desktop/Android.'
      );
      return false;
    }

    // Cancel any ongoing speech synchronously while keeping recognition.start() inside user gesture stack
    if (this.isSpeakingFlag) {
      this.stopSpeaking();
      // Reset cooldown slightly when user explicitly clicks mic; still ignore immediate TTS echo in onresult if any
      this.speakingCooldownUntil = Date.now() + 120;
    }

    // Abort any older session cleanly before opening a new one
    this.abortListening();

    const sessionId = ++this.activeSessionId;

    try {
      const recognition = new Ctor();
      recognition.lang = resolveRecognitionLocale(language, localeOverride);
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      this.finalDispatchedForSession = false;
      this.latestInterimText = '';
      this.latestInterimConfidence = 0;

      const dispatchFinalOnce = (
        rawTranscript: string,
        confidence: number,
        alternatives?: string[]
      ) => {
        if (sessionId !== this.activeSessionId) return;
        if (this.finalDispatchedForSession) return;
        const cleaned = rawTranscript.trim();
        if (!cleaned) return;
        this.finalDispatchedForSession = true;
        this.latestInterimText = '';
        callbacks.onFinalTranscript?.(cleaned, confidence, alternatives);
      };

      recognition.onstart = () => {
        if (sessionId !== this.activeSessionId) return;
        this.isListeningFlag = true;
        callbacks.onStart?.();
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (sessionId !== this.activeSessionId) return;
        if (this.isSpeakingFlag || Date.now() < this.speakingCooldownUntil) {
          return;
        }

        const finalSegments: string[] = [];
        const interimSegments: string[] = [];
        const collectedAlternatives = new Set<string>();
        let confSum = 0;
        let confCount = 0;
        let interimConf = 0;

        // Read across 0..results.length-1 so repeated/re-indexed Android results never duplicate
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (!res) continue;
          const primaryAlt = res[0];
          const text = (primaryAlt?.transcript || '').trim();
          if (!text) continue;

          if (res.isFinal) {
            finalSegments.push(text);
            if (typeof primaryAlt?.confidence === 'number' && primaryAlt.confidence > 0) {
              confSum += primaryAlt.confidence;
              confCount++;
            }
            const altCount = typeof res.length === 'number' ? res.length : 3;
            for (let a = 1; a < altCount; a++) {
              const altText = (res[a]?.transcript || '').trim();
              if (altText && altText.toLowerCase() !== text.toLowerCase()) {
                collectedAlternatives.add(altText);
              }
            }
          } else {
            interimSegments.push(text);
            if (typeof primaryAlt?.confidence === 'number' && primaryAlt.confidence > 0) {
              interimConf = primaryAlt.confidence;
            }
          }
        }

        const combinedFinal = finalSegments.join(' ').trim();
        const combinedInterim = interimSegments.join(' ').trim();
        const combinedPreview = [combinedFinal, combinedInterim].filter(Boolean).join(' ').trim();

        if (combinedInterim) {
          this.latestInterimText = combinedPreview;
          this.latestInterimConfidence = interimConf || 0.78;
          callbacks.onInterimTranscript?.(combinedPreview);
        } else if (combinedFinal) {
          this.latestInterimText = combinedFinal;
          callbacks.onInterimTranscript?.(combinedFinal);
        }

        if (combinedFinal && !combinedInterim) {
          const avgConf = confCount > 0 ? confSum / confCount : 0.85;
          const alts = Array.from(collectedAlternatives);
          dispatchFinalOnce(combinedFinal, avgConf, alts.length > 0 ? alts : undefined);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        if (sessionId !== this.activeSessionId) return;
        this.clearGracefulStopTimer();
        this.detachRecognitionHandlers(recognition);
        this.isListeningFlag = false;
        this.recognition = null;
        const code = event.error || 'unknown';

        if (code === 'aborted') {
          if (!this.finalDispatchedForSession && this.latestInterimText.trim()) {
            dispatchFinalOnce(this.latestInterimText, this.latestInterimConfidence || 0.75);
          }
          callbacks.onEnd?.();
          return;
        }

        if (code === 'no-speech' && this.latestInterimText.trim() && !this.finalDispatchedForSession) {
          dispatchFinalOnce(this.latestInterimText, this.latestInterimConfidence || 0.75);
          callbacks.onEnd?.();
          return;
        }

        let message = 'Could not capture your voice. Please try again or type your command below.';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          message =
            'Microphone permission was denied. Enable microphone access in browser settings or use manual input below.';
        } else if (code === 'no-speech') {
          message = 'No speech was detected. Tap the microphone and speak clearly.';
        } else if (code === 'network') {
          message =
            'Browser speech recognition requires an active internet connection. You can continue using manual input offline.';
        } else if (code === 'audio-capture') {
          message = 'No microphone was found on this device. You can use manual input below.';
        } else if (code === 'language-not-supported') {
          message =
            'The selected recognition language is not supported by this browser. Try switching between en-IN and hi-IN or use manual input.';
        }
        callbacks.onError?.(code, message);
      };

      recognition.onend = () => {
        if (sessionId !== this.activeSessionId) return;
        this.clearGracefulStopTimer();
        this.detachRecognitionHandlers(recognition);
        this.isListeningFlag = false;
        this.recognition = null;

        // If the browser ended right after emitting interim speech without an isFinal frame,
        // promote the captured interim transcript once instead of silently discarding user speech.
        if (!this.finalDispatchedForSession && this.latestInterimText.trim()) {
          dispatchFinalOnce(this.latestInterimText, this.latestInterimConfidence || 0.75);
        }

        callbacks.onEnd?.();
      };

      this.recognition = recognition;
      recognition.start();
      return true;
    } catch {
      if (sessionId === this.activeSessionId) {
        this.isListeningFlag = false;
        this.recognition = null;
      }
      callbacks.onError?.(
        'start-failed',
        'Could not start voice recognition. Please try again or use manual input.'
      );
      return false;
    }
  }

  private clearGracefulStopTimer(): void {
    if (this.gracefulStopTimer) {
      clearTimeout(this.gracefulStopTimer);
      this.gracefulStopTimer = null;
    }
  }

  /**
   * Graceful stop: lets browser flush final transcript via onresult/onend
   * instead of dropping spoken words when user taps "Stop Listening".
   */
  public stopListening(): void {
    this.clearScheduledResume();
    if (!this.recognition) {
      this.isListeningFlag = false;
      return;
    }

    const activeRec = this.recognition;
    const stopSessionId = this.activeSessionId;

    try {
      activeRec.stop();
    } catch {
      this.abortListening();
      return;
    }

    this.clearGracefulStopTimer();
    this.gracefulStopTimer = setTimeout(() => {
      if (stopSessionId === this.activeSessionId && this.recognition === activeRec) {
        this.abortListening();
      }
    }, 500);
  }

  private detachRecognitionHandlers(rec: SpeechRecognitionLike): void {
    try {
      rec.onstart = null;
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      if ('onspeechend' in rec) {
        rec.onspeechend = null;
      }
    } catch {
      // Ignore handler cleanup errors
    }
  }

  /**
   * Immediate hard cancel (used on unmount, starting TTS, or opening a new session).
   */
  public abortListening(): void {
    this.clearScheduledResume();
    this.clearGracefulStopTimer();
    this.activeSessionId++;
    if (this.recognition) {
      const rec = this.recognition;
      this.recognition = null;
      this.detachRecognitionHandlers(rec);
      try {
        rec.abort();
      } catch {
        try {
          rec.stop();
        } catch {
          // Ignore abort/stop errors
        }
      }
    }
    this.isListeningFlag = false;
    this.latestInterimText = '';
  }
}

export const voiceEngine = new VoiceEngine();
