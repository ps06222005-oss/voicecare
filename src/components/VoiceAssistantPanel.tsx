import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Check,
  CheckCircle2,
  Edit3,
  Globe,
  Keyboard,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AppLanguage,
  ConversationSession,
  DisambiguationCandidate,
  DoseRecord,
  DraftMedicine,
  MealInstruction,
  Medicine,
  NavTab,
  RecognitionLocaleOption,
  StockUnit,
  VoiceAssistantState,
  VoiceDiagnosticSnapshot,
} from '../types/voicecare';
import {
  buildDraftReadbackText,
  createInitialConversationSession,
  getMissingFieldPrompt,
  handleConversationTurn,
  resolveDisambiguatedCandidate,
} from '../services/ConversationService';
import { normalizeVoiceTranscript } from '../services/IntentParser';
import { formatMealInstruction, formatStockUnit, formatTime12h, STRINGS } from '../services/LanguageService';
import { createMedicineFromDraft, validateMedicineDraft } from '../services/MedicationService';
import { getVoiceCapabilities, resolveRecognitionLocale, voiceEngine } from '../services/VoiceEngine';

interface VoiceAssistantPanelProps {
  language: AppLanguage;
  speakResponses: boolean;
  isOnline: boolean;
  medicines: Medicine[];
  doses: DoseRecord[];
  speechLocaleOverride?: string;
  recognitionLocale?: RecognitionLocaleOption;
  autoResumeListening?: boolean;
  speechVolume?: number;
  speechRate?: number;
  autoListenSignal?: number;
  session: ConversationSession;
  onSessionChange: (nextSession: ConversationSession) => void;
  onRecognitionLocaleChange?: (locale: RecognitionLocaleOption) => void;
  onSaveMedicine: (medicine: Medicine) => void;
  onLogDose: (
    slot: { medicineId: string; date: string; scheduledTime: string },
    status: 'taken' | 'skipped'
  ) => { changed: boolean; duplicateBlocked: boolean };
  onUpdateStock: (medicineId: string, newStock: number) => void;
  onRefillStock: (medicineId: string, amount: number) => void;
  onSnoozeReminder?: (customMinutes?: number) => void;
  onDismissReminder?: () => void;
  onNavigate: (tab: NavTab) => void;
  onChangeLanguage: (lang: AppLanguage) => void;
  onOpenManualAdd: () => void;
}

const SAMPLE_PROMPTS: Record<AppLanguage, string[]> = {
  en: [
    'Add Metformin 500mg 1 tablet at 8 AM after food stock 30',
    'I took my medicine',
    'What medicines are due today?',
    'How many days left in my stock?',
    'Weekly medication report',
    'Change language to Hindi',
  ],
  hi: [
    'मुझे एक दवाई जोड़नी है',
    'मैंने दवाई ले ली',
    'आज मेरी कौनसी दवाई बाकी है?',
    'इस हफ्ते मेरी कितनी खुराक मिस हुई?',
    'मेरी दवाई कितने दिन और चलेगी?',
    'इतिहास खोलें',
  ],
  hinglish: [
    'Mujhe ek dawai add karni hai',
    'Dolo 650mg 1 tablet 9 AM after food stock 15 add karo',
    'Maine dawai le li',
    'Aaj meri kaunsi dawai baaki hai?',
    'Is hafte meri kitni doses miss hui?',
    'Meri dawai kitne din aur chalegi?',
  ],
};

function getRestStateForSession(session: ConversationSession): VoiceAssistantState {
  if (session.pendingConfirmation) return 'waiting_for_confirmation';
  if (session.collectedFields || session.selectedMedicineId || session.expectedField) {
    return 'waiting_for_answer';
  }
  return 'ready';
}

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  language,
  speakResponses,
  isOnline,
  medicines,
  doses,
  speechLocaleOverride,
  recognitionLocale = 'auto',
  autoResumeListening = true,
  speechVolume = 0.95,
  speechRate = 0.92,
  autoListenSignal = 0,
  session,
  onSessionChange,
  onRecognitionLocaleChange,
  onSaveMedicine,
  onLogDose,
  onUpdateStock,
  onRefillStock,
  onSnoozeReminder,
  onDismissReminder,
  onNavigate,
  onChangeLanguage,
  onOpenManualAdd,
}) => {
  const [liveInterim, setLiveInterim] = useState<string>('');
  const [manualInput, setManualInput] = useState<string>('');
  const [showManualBox, setShowManualBox] = useState<boolean>(false);
  const [isEditingTranscript, setIsEditingTranscript] = useState<boolean>(false);
  const [editedTranscript, setEditedTranscript] = useState<string>('');
  const [newTimeInput, setNewTimeInput] = useState<string>('08:00');
  const [showEditFields, setShowEditFields] = useState<boolean>(false);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const [diagnostics, setDiagnostics] = useState<VoiceDiagnosticSnapshot | null>(null);

  const caps = useMemo(() => getVoiceCapabilities(), []);
  const t = STRINGS[language];
  const effectiveRecLocale = resolveRecognitionLocale(language, recognitionLocale);

  // Guard refs to avoid stale React closures inside Web Speech callbacks and prevent duplicate mutations
  const latestRef = useRef({
    session,
    medicines,
    doses,
    language,
    speakResponses,
    speechLocaleOverride,
    recognitionLocale,
    autoResumeListening,
    speechVolume,
    speechRate,
  });
  latestRef.current = {
    session,
    medicines,
    doses,
    language,
    speakResponses,
    speechLocaleOverride,
    recognitionLocale,
    autoResumeListening,
    speechVolume,
    speechRate,
  };

  const handledTokensRef = useRef<Set<string>>(new Set());
  const userActivatedMicRef = useRef<boolean>(false);
  const startListeningRef = useRef<(silentAutoResume?: boolean) => void>(() => {});
  const lastAutoListenSignalRef = useRef<number>(autoListenSignal);

  const updateSession = (next: ConversationSession) => {
    latestRef.current.session = next;
    onSessionChange(next);
  };

  useEffect(() => {
    return () => {
      voiceEngine.abortListening();
    };
  }, []);

  useEffect(() => {
    if (autoListenSignal > 0 && autoListenSignal !== lastAutoListenSignalRef.current) {
      lastAutoListenSignalRef.current = autoListenSignal;
      if (latestRef.current.session.conversationStatus !== 'listening') {
        if (latestRef.current.session.conversationStatus === 'speaking') {
          voiceEngine.stopSpeaking();
        }
        userActivatedMicRef.current = true;
        startListeningRef.current(false);
      }
    }
  }, [autoListenSignal]);

  const speakResponseText = (
    text: string,
    targetLang: AppLanguage,
    nextRestStatus: VoiceAssistantState,
    allowAutoResume: boolean
  ) => {
    const {
      speakResponses: shouldSpeak,
      speechLocaleOverride: ttsLocale,
      autoResumeListening: canResume,
      speechVolume: vol,
      speechRate: rate,
    } = latestRef.current;

    if (!shouldSpeak || !text.trim()) return;

    const shouldScheduleResume =
      allowAutoResume &&
      canResume &&
      userActivatedMicRef.current &&
      caps.recognitionSupported &&
      (nextRestStatus === 'waiting_for_answer' || nextRestStatus === 'waiting_for_confirmation');

    voiceEngine.speak(text, targetLang, {
      localeOverride: ttsLocale,
      volume: vol,
      rate,
      onStart: () => {
        updateSession({
          ...latestRef.current.session,
          conversationStatus: 'speaking',
        });
      },
      onEnd: () => {
        const current = latestRef.current.session;
        if (current.conversationStatus === 'speaking') {
          updateSession({
            ...current,
            conversationStatus: getRestStateForSession(current),
          });
        }
      },
      autoResume: shouldScheduleResume
        ? () => {
            startListeningRef.current(true);
          }
        : undefined,
    });
  };

  const applyConversationResult = (
    rawTranscript: string,
    result: ReturnType<typeof handleConversationTurn>,
    confidence?: number
  ) => {
    const { nextSession, effects, parsedIntent } = result;
    const prevPendingToken = latestRef.current.session.pendingConfirmation?.confirmationToken;
    let actionSummary = 'State updated';
    let finalSession = nextSession;

    if (effects.saveMedicine) {
      if (prevPendingToken && handledTokensRef.current.has(prevPendingToken)) {
        actionSummary = 'Blocked duplicate medicine save';
      } else {
        if (prevPendingToken) handledTokensRef.current.add(prevPendingToken);
        onSaveMedicine(effects.saveMedicine);
        actionSummary = `Saved medicine: ${effects.saveMedicine.name}`;
      }
    }

    if (effects.updateMedicineStock) {
      if (prevPendingToken && handledTokensRef.current.has(prevPendingToken)) {
        actionSummary = 'Blocked duplicate stock update';
      } else {
        if (prevPendingToken) handledTokensRef.current.add(prevPendingToken);
        onUpdateStock(effects.updateMedicineStock.medicineId, effects.updateMedicineStock.newStock);
        actionSummary = `Updated stock -> ${effects.updateMedicineStock.newStock}`;
      }
    }

    if (effects.refillMedicineStock) {
      if (prevPendingToken && handledTokensRef.current.has(prevPendingToken)) {
        actionSummary = 'Blocked duplicate stock refill';
      } else {
        if (prevPendingToken) handledTokensRef.current.add(prevPendingToken);
        onRefillStock(
          effects.refillMedicineStock.medicineId,
          effects.refillMedicineStock.addedAmount
        );
        actionSummary = `Refilled stock +${effects.refillMedicineStock.addedAmount}`;
      }
    }

    if (effects.logDose) {
      const logRes = onLogDose(effects.logDose.slot, effects.logDose.status);
      if (logRes.duplicateBlocked) {
        const dupMsg =
          latestRef.current.language === 'hi'
            ? 'यह खुराक पहले ही दर्ज की जा चुकी है।'
            : latestRef.current.language === 'hinglish'
            ? 'Yeh dose pehle hi record ho chuki hai.'
            : 'That scheduled dose was already logged earlier.';
        finalSession = {
          ...finalSession,
          assistantMessage: dupMsg,
          pendingStatusOutcome: null,
        };
        actionSummary = 'Blocked duplicate dose log';
      } else {
        actionSummary = `Logged dose as ${effects.logDose.status}`;
      }
    }

    if (effects.snoozeReminder) {
      onSnoozeReminder?.(effects.snoozeReminder.minutes);
      actionSummary = `Snoozed reminder (${effects.snoozeReminder.minutes ?? 'default'}m)`;
    }

    if (effects.dismissReminder) {
      onDismissReminder?.();
      actionSummary = 'Dismissed active reminder';
    }

    if (effects.navigateTo) {
      onNavigate(effects.navigateTo);
      actionSummary = `Navigated to ${effects.navigateTo}`;
    }

    if (effects.changeLanguage) {
      latestRef.current.language = effects.changeLanguage;
      onChangeLanguage(effects.changeLanguage);
      actionSummary = `Changed language to ${effects.changeLanguage}`;
    }

    if (!finalSession.pendingConfirmation || finalSession.pendingConfirmation.type !== 'save_medicine') {
      setShowEditFields(false);
    }

    updateSession(finalSession);

    if (import.meta.env.DEV) {
      const { normalized } = normalizeVoiceTranscript(rawTranscript);
      setDiagnostics({
        rawTranscript,
        normalizedTranscript: parsedIntent?.normalizedText || normalized,
        recognitionLocale: resolveRecognitionLocale(
          latestRef.current.language,
          latestRef.current.recognitionLocale
        ),
        recognitionConfidence: typeof confidence === 'number' ? Number(confidence.toFixed(2)) : null,
        detectedIntent: parsedIntent?.intent ?? 'CONTEXTUAL',
        expectedField: finalSession.expectedField,
        extractedValues: (parsedIntent?.entities ?? {}) as Record<string, unknown>,
        pendingConfirmation: finalSession.pendingConfirmation?.type ?? null,
        lastActionResult: actionSummary,
        lastError: finalSession.errorMessage || null,
        timestamp: new Date().toLocaleTimeString(),
      });
    }

    if (effects.speakText) {
      const speakLang = effects.speakLanguage ?? latestRef.current.language;
      const shouldAutoResume =
        finalSession.conversationStatus === 'waiting_for_answer' ||
        finalSession.conversationStatus === 'waiting_for_confirmation';
      speakResponseText(
        effects.speakText,
        speakLang,
        finalSession.conversationStatus,
        shouldAutoResume
      );
    }
  };

  const processCommandText = (
    rawCommand: string,
    recognitionConfidence?: number,
    options?: { fromVoice?: boolean; alternatives?: string[] }
  ) => {
    const text = rawCommand.trim();
    if (!text) return;

    if (!options?.fromVoice) {
      userActivatedMicRef.current = false;
    }

    setLiveInterim('');
    setIsEditingTranscript(false);

    const { session: currentSession, medicines: currentMeds, doses: currentDoses, language: lang } =
      latestRef.current;

    updateSession({
      ...currentSession,
      lastTranscript: text,
      errorMessage: '',
      conversationStatus: 'processing',
    });

    const turnResult = handleConversationTurn(currentSession, text, {
      language: lang,
      medicines: currentMeds,
      doses: currentDoses,
      recognitionConfidence,
      alternatives: options?.alternatives,
    });

    applyConversationResult(text, turnResult, recognitionConfidence);
  };

  const startListeningNow = (silentAutoResume = false) => {
    const { language: lang, recognitionLocale: recLoc } = latestRef.current;
    const localeToUse = resolveRecognitionLocale(lang, recLoc);

    setLiveInterim('');
    setIsEditingTranscript(false);

    const started = voiceEngine.startListening(
      lang,
      {
        onStart: () => {
          updateSession({
            ...latestRef.current.session,
            errorMessage: '',
            conversationStatus: 'listening',
          });
        },
        onInterimTranscript: (interim) => {
          setLiveInterim(interim);
        },
        onFinalTranscript: (finalText, confidence, alternatives) => {
          setLiveInterim('');
          processCommandText(finalText, confidence, { fromVoice: true, alternatives });
        },
        onError: (code, userMsg) => {
          setLiveInterim('');
          // On background auto-resume (e.g., iOS Safari blocking start without tap), fail quietly back to awaiting state
          if (silentAutoResume && (code === 'not-allowed' || code === 'service-not-allowed' || code === 'start-failed')) {
            const current = latestRef.current.session;
            updateSession({
              ...current,
              conversationStatus: getRestStateForSession(current),
            });
            return;
          }

          // Preserve all conversation context on speech errors!
          const current = latestRef.current.session;
          updateSession({
            ...current,
            errorMessage: userMsg,
            conversationStatus: 'error',
          });

          if (import.meta.env.DEV) {
            setDiagnostics((prev) => ({
              rawTranscript: prev?.rawTranscript ?? '',
              normalizedTranscript: prev?.normalizedTranscript ?? '',
              recognitionLocale: localeToUse,
              recognitionConfidence: prev?.recognitionConfidence ?? null,
              detectedIntent: prev?.detectedIntent ?? 'NONE',
              expectedField: current.expectedField,
              extractedValues: prev?.extractedValues ?? {},
              pendingConfirmation: current.pendingConfirmation?.type ?? null,
              lastActionResult: `Speech error (${code}) — context preserved`,
              lastError: `${code}: ${userMsg}`,
              timestamp: new Date().toLocaleTimeString(),
            }));
          }
        },
        onEnd: () => {
          setLiveInterim('');
          const current = latestRef.current.session;
          if (current.conversationStatus === 'listening') {
            updateSession({
              ...current,
              conversationStatus: getRestStateForSession(current),
            });
          }
        },
      },
      localeToUse
    );

    if (!started && !silentAutoResume) {
      setShowManualBox(true);
    }
  };

  startListeningRef.current = startListeningNow;

  const handleMicToggle = () => {
    if (session.conversationStatus === 'listening') {
      userActivatedMicRef.current = false;
      voiceEngine.stopListening();
      return;
    }

    if (session.conversationStatus === 'speaking') {
      voiceEngine.stopSpeaking();
    }

    userActivatedMicRef.current = true;
    startListeningNow(false);
  };

  const resetWorkflow = () => {
    userActivatedMicRef.current = false;
    voiceEngine.abortListening();
    voiceEngine.stopSpeaking();
    setShowEditFields(false);
    setLiveInterim('');
    setIsEditingTranscript(false);
    updateSession(createInitialConversationSession());
  };

  const updateSafetyDraft = (nextDraft: DraftMedicine) => {
    const { session: current, language: lang } = latestRef.current;
    const check = validateMedicineDraft(nextDraft);
    const readback = check.valid
      ? buildDraftReadbackText(nextDraft, lang)
      : getMissingFieldPrompt(check.missingFields[0], lang);

    updateSession({
      ...current,
      collectedFields: nextDraft,
      missingFields: check.missingFields,
      expectedField: check.valid ? 'confirmation' : check.missingFields[0],
      currentQuestion: readback,
      assistantMessage: readback,
      conversationStatus: check.valid ? 'waiting_for_confirmation' : 'waiting_for_answer',
      pendingConfirmation:
        check.valid && current.pendingConfirmation?.type === 'save_medicine'
          ? {
              ...current.pendingConfirmation,
              draft: nextDraft,
              summaryText: readback,
            }
          : current.pendingConfirmation,
    });
  };

  const handleConfirmPendingButton = () => {
    const pending = session.pendingConfirmation;
    if (!pending) return;

    if (pending.confirmationToken && handledTokensRef.current.has(pending.confirmationToken)) {
      return;
    }

    const lang = latestRef.current.language;

    if (pending.type === 'save_medicine') {
      const check = validateMedicineDraft(pending.draft);
      if (!check.valid) {
        const nextMissing = check.missingFields[0];
        const prompt = getMissingFieldPrompt(nextMissing, lang);
        updateSession({
          ...session,
          expectedField: nextMissing,
          missingFields: check.missingFields,
          currentQuestion: prompt,
          assistantMessage: prompt,
          conversationStatus: 'waiting_for_answer',
        });
        return;
      }

      if (pending.confirmationToken) handledTokensRef.current.add(pending.confirmationToken);
      const newMed = createMedicineFromDraft(pending.draft);
      onSaveMedicine(newMed);

      const msg =
        lang === 'hi'
          ? `${newMed.name} सफलतापूर्वक सहेज ली गई है।`
          : lang === 'hinglish'
          ? `${newMed.name} save ho gayi hai aur schedule ban gaya hai.`
          : `${newMed.name} has been confirmed and added to your schedule.`;

      setShowEditFields(false);
      updateSession({
        ...createInitialConversationSession(),
        lastTranscript: session.lastTranscript,
        assistantMessage: msg,
        conversationStatus: 'ready',
        pendingStatusOutcome: 'success',
      });
      speakResponseText(msg, lang, 'ready', false);
      return;
    }

    // For confirm_stock_answer, update_stock, refill_stock -> run deterministic "Yes" confirmation turn
    processCommandText('Yes', 1);
  };

  const handleDisambiguateButton = (
    action: 'take' | 'skip' | 'refill' | 'update_stock',
    cand: DisambiguationCandidate
  ) => {
    const turnResult = resolveDisambiguatedCandidate(
      latestRef.current.session,
      action,
      cand,
      {
        language: latestRef.current.language,
        medicines: latestRef.current.medicines,
        doses: latestRef.current.doses,
      },
      cand.label
    );
    applyConversationResult(cand.label, turnResult, 1);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    const text = manualInput.trim();
    setManualInput('');
    processCommandText(text, 1, { fromVoice: false });
  };

  const handleApplyTranscriptCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editedTranscript.trim()) return;
    const fixed = editedTranscript.trim();
    setIsEditingTranscript(false);
    processCommandText(fixed, 1, { fromVoice: false });
  };

  const activeDraft: DraftMedicine | null =
    session.pendingConfirmation?.type === 'save_medicine'
      ? session.pendingConfirmation.draft
      : session.collectedFields;
  const draftValidation = activeDraft ? validateMedicineDraft(activeDraft) : null;
  const status = session.conversationStatus;
  const isSuccessBanner = status === 'ready' && session.pendingStatusOutcome === 'success';
  const displayedTranscript = liveInterim || session.lastTranscript;

  const stateLabelMap: Record<VoiceAssistantState, string> = {
    ready: t.voice.ready,
    listening: t.voice.listening,
    processing: t.voice.processing,
    waiting_for_answer: t.voice.waitingForAnswer,
    waiting_for_confirmation: t.voice.waitingForConfirmation,
    speaking: t.voice.speaking,
    error: t.voice.error,
  };

  return (
    <section
      aria-label="VoiceCare Voice Assistant"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-5"
    >
      {/* Top status bar + explicit recognition locale selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">{t.voice.title}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {stateLabelMap[status]}
            {!isOnline && ' · Offline (manual input active)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Explicit speech recognition locale selector (en-IN / hi-IN) */}
          <label className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-sm text-slate-800 dark:text-slate-200">
            <Globe className="w-4 h-4 text-[#0D9488] shrink-0" />
            <span className="sr-only">Speech recognition language</span>
            <select
              aria-label="Speech recognition language"
              value={recognitionLocale}
              onChange={(e) => onRecognitionLocaleChange?.(e.target.value as RecognitionLocaleOption)}
              className="bg-transparent font-medium focus:outline-none cursor-pointer"
            >
              <option value="auto">
                Mic: Auto ({effectiveRecLocale})
              </option>
              <option value="en-IN">Mic: English (en-IN)</option>
              <option value="hi-IN">Mic: हिन्दी (hi-IN)</option>
            </select>
          </label>

          {status === 'speaking' && (
            <button
              type="button"
              onClick={() => {
                voiceEngine.stopSpeaking();
                updateSession({
                  ...session,
                  conversationStatus: getRestStateForSession(session),
                });
              }}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <VolumeX className="w-4 h-4" />
              <span>{t.voice.stopVoice}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowManualBox((v) => !v)}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Keyboard className="w-4 h-4 text-[#0D9488]" />
            <span>{showManualBox ? t.voice.hideTyping : t.voice.typeCommand}</span>
          </button>

          {import.meta.env.DEV && (
            <button
              type="button"
              onClick={() => setShowDiagnostics((v) => !v)}
              aria-expanded={showDiagnostics}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Bug className="w-4 h-4 text-[#0D9488]" />
              <span>Diagnostics</span>
            </button>
          )}
        </div>
      </div>

      {/* Central Microphone Trigger + Real-time Waveform */}
      <div className="flex flex-col items-center text-center py-2 space-y-4">
        <button
          type="button"
          onClick={handleMicToggle}
          aria-pressed={status === 'listening'}
          aria-label={status === 'listening' ? t.voice.stopListening : t.voice.tapToSpeak}
          className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center transition-transform active:scale-95 focus-visible:outline-4 ${
            status === 'listening'
              ? 'bg-[#DC2626] text-white ring-8 ring-red-100 dark:ring-red-950/60'
              : status === 'processing'
              ? 'bg-slate-700 text-white'
              : 'bg-[#0D9488] hover:bg-teal-700 text-white ring-8 ring-teal-50 dark:ring-teal-950/50'
          }`}
        >
          {status === 'listening' ? (
            <MicOff className="w-10 h-10 sm:w-12 sm:h-12" />
          ) : status === 'processing' ? (
            <Loader2 className="w-10 h-10 animate-spin" />
          ) : (
            <Mic className="w-10 h-10 sm:w-12 sm:h-12" />
          )}
        </button>

        {status === 'listening' && (
          <div className="flex items-center justify-center gap-1.5 h-10" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
              <span
                key={bar}
                className="w-1.5 h-8 rounded-full bg-[#0D9488] animate-vc-wave"
                style={{ animationDelay: `${bar * 0.11}s` }}
              />
            ))}
          </div>
        )}

        <p className="text-base text-slate-600 dark:text-slate-300 max-w-xl">
          {status === 'listening'
            ? t.voice.listening
            : session.currentQuestion
            ? session.currentQuestion
            : t.voice.idleHint}
        </p>

        {!caps.recognitionSupported && (
          <p className="text-sm text-[#D97706] dark:text-amber-400 max-w-lg">
            Browser Speech Recognition is unavailable in this browser. Use the manual command box
            below or open VoiceCare in Chrome / Android Chrome.
          </p>
        )}
      </div>

      {/* Live / Recognized Transcript with inline Edit & Re-run correction + Assistant Response */}
      {(displayedTranscript || session.assistantMessage || session.errorMessage) && (
        <div className="space-y-3 border-t border-slate-200 dark:border-slate-800 pt-4">
          {displayedTranscript && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-base text-slate-600 dark:text-slate-300">
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {liveInterim ? 'Hearing: ' : `${t.voice.youSaid} `}
                  </span>
                  <span className={liveInterim ? 'italic text-slate-500 dark:text-slate-400' : ''}>
                    &ldquo;{displayedTranscript}&rdquo;
                  </span>
                </div>
                {!liveInterim && status !== 'listening' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditedTranscript(session.lastTranscript);
                      setIsEditingTranscript((v) => !v);
                    }}
                    className="min-h-[38px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#0D9488]" />
                    <span>{isEditingTranscript ? 'Close' : 'Correct transcript'}</span>
                  </button>
                )}
              </div>

              {isEditingTranscript && (
                <form
                  onSubmit={handleApplyTranscriptCorrection}
                  className="flex flex-col sm:flex-row gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={editedTranscript}
                    onChange={(e) => setEditedTranscript(e.target.value)}
                    aria-label="Edit recognized transcript"
                    className="flex-1 min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    className="min-h-[48px] px-4 rounded-xl bg-[#0D9488] text-white font-semibold text-sm hover:bg-teal-700"
                  >
                    Re-run Command
                  </button>
                </form>
              )}
            </div>
          )}

          {session.assistantMessage && (
            <div
              className={`rounded-xl p-4 flex items-start justify-between gap-3 ${
                isSuccessBanner
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-950 dark:text-emerald-100 border border-emerald-200 dark:border-emerald-900'
                  : status === 'error'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100 border border-amber-200 dark:border-amber-900'
                  : 'bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700'
              }`}
            >
              <div className="flex items-start gap-3">
                {isSuccessBanner ? (
                  <CheckCircle2 className="w-6 h-6 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                ) : status === 'error' ? (
                  <AlertCircle className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" />
                ) : (
                  <Volume2 className="w-6 h-6 text-[#0D9488] shrink-0 mt-0.5" />
                )}
                <p className="text-base font-medium leading-relaxed">{session.assistantMessage}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  speakResponseText(
                    session.assistantMessage,
                    language,
                    getRestStateForSession(session),
                    false
                  )
                }
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#0D9488] hover:bg-white/70 dark:hover:bg-slate-800 shrink-0"
                aria-label="Replay voice response"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>
          )}

          {session.errorMessage && (
            <div className="rounded-xl p-4 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-base">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-6 h-6 text-[#DC2626] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{session.errorMessage}</p>
                  {(session.collectedFields || session.pendingConfirmation || session.selectedMedicineId) && (
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Your current progress is saved — tap Retry Mic or type below to continue.
                    </p>
                  )}
                </div>
              </div>
              {caps.recognitionSupported && (
                <button
                  type="button"
                  onClick={handleMicToggle}
                  className="min-h-[44px] px-4 rounded-xl bg-[#DC2626] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-red-700 shrink-0 self-start sm:self-center"
                >
                  <Mic className="w-4 h-4" />
                  <span>{language === 'hi' ? 'फिर कोशिश करें' : 'Retry Mic'}</span>
                </button>
              )}
            </div>
          )}

          {/* Contextual Suggested Quick-Reply Chips during active follow-ups */}
          {(() => {
            const suggestions: string[] =
              session.pendingConfirmation?.type === 'save_medicine'
                ? language === 'hi'
                  ? ['हाँ, सेव कर दो', 'रद्द करें']
                  : language === 'hinglish'
                  ? ['Haan ji, kar do', 'Cancel']
                  : ['Yes, save it', 'Cancel']
                : session.pendingConfirmation
                ? language === 'hi'
                  ? ['हाँ, सही है', 'नहीं']
                  : language === 'hinglish'
                  ? ['Haan sahi hai', 'Nahi']
                  : ['Yes, confirm', 'No']
                : session.expectedField === 'quantityPerDose'
                ? ['1 tablet', '2 tablets', 'Half tablet']
                : session.expectedField === 'scheduledTimes'
                ? ['8:00 AM', '9:00 PM', '8 AM and 8 PM']
                : session.expectedField === 'availableStock'
                ? language === 'hi'
                  ? ['4 गोली', '10 गोली', '30 गोली']
                  : ['4 tablets', '10 tablets', '30 tablets']
                : [];

            if (suggestions.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {language === 'hi' ? 'त्वरित उत्तर:' : 'Quick replies:'}
                </span>
                {suggestions.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => processCommandText(chip, 1, { fromVoice: false })}
                    className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-[#0D9488] hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* Pending Confirmation: Stock Verification / Update Stock / Refill Stock */}
      {session.pendingConfirmation &&
        (session.pendingConfirmation.type === 'confirm_stock_answer' ||
          session.pendingConfirmation.type === 'update_stock' ||
          session.pendingConfirmation.type === 'refill_stock') && (
          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-base font-semibold text-slate-900 dark:text-white">
              {session.pendingConfirmation.summaryText}
            </p>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleConfirmPendingButton}
                className="min-h-[52px] px-5 rounded-xl bg-[#0D9488] text-white font-semibold inline-flex items-center gap-2 hover:bg-teal-700 transition-colors"
              >
                <Check className="w-5 h-5" />
                <span>{t.voice.confirmUpdate}</span>
              </button>

              {session.pendingConfirmation.type === 'confirm_stock_answer' && (
                <button
                  type="button"
                  onClick={() => processCommandText('No', 1)}
                  className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Change Number
                </button>
              )}

              <button
                type="button"
                onClick={resetWorkflow}
                className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.voice.cancel}
              </button>
            </div>
          </div>
        )}

      {/* Disambiguation Picker */}
      {session.pendingConfirmation?.type === 'disambiguate' && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
          <p className="text-base font-semibold text-slate-900 dark:text-white">
            Select the exact medicine to confirm:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {session.pendingConfirmation.candidates.map((cand) => (
              <button
                key={cand.id}
                type="button"
                onClick={() =>
                  handleDisambiguateButton(
                    (session.pendingConfirmation as Extract<typeof session.pendingConfirmation, { type: 'disambiguate' }>).action,
                    cand
                  )
                }
                className="min-h-[60px] px-4 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 hover:border-[#0D9488] text-left transition-colors"
              >
                <div className="font-semibold text-slate-900 dark:text-white">{cand.label}</div>
                <div className="text-sm text-slate-600 dark:text-slate-400">{cand.sublabel}</div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={resetWorkflow}
            className="min-h-[48px] px-4 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t.voice.cancel}
          </button>
        </div>
      )}

      {/* Safety Confirmation Card for Add Medicine */}
      {activeDraft && (
        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {t.voice.safetyCardTitle}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {t.voice.safetyCardSubtitle}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowEditFields((v) => !v)}
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Edit3 className="w-4 h-4" />
                <span>{showEditFields ? t.voice.summaryView : t.voice.editFields}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  speakResponseText(
                    buildDraftReadbackText(activeDraft, language),
                    language,
                    getRestStateForSession(session),
                    false
                  )
                }
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-medium text-[#0D9488] inline-flex items-center gap-1.5 hover:bg-teal-50 dark:hover:bg-teal-950/50"
              >
                <Volume2 className="w-4 h-4" />
                <span>{t.voice.readBack}</span>
              </button>
            </div>
          </div>

          {!showEditFields ? (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-base py-2">
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Medicine Name *</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {activeDraft.name || (
                    <span className="text-[#D97706]">Missing — please speak or edit</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Prescribed Strength</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {activeDraft.strength || 'Not specified'}
                </dd>
              </div>
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Quantity per Dose *</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {activeDraft.quantityPerDose !== null ? (
                    `${activeDraft.quantityPerDose} ${formatStockUnit(activeDraft.stockUnit, language)}`
                  ) : (
                    <span className="text-[#D97706]">Missing — please specify</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Exact Scheduled Times *</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {activeDraft.scheduledTimes.length > 0 ? (
                    activeDraft.scheduledTimes.map((tm) => formatTime12h(tm, language)).join(', ')
                  ) : (
                    <span className="text-[#D97706]">Missing — exact clock time required</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Available Stock *</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {activeDraft.availableStock !== null ? (
                    `${activeDraft.availableStock} ${formatStockUnit(activeDraft.stockUnit, language)}`
                  ) : (
                    <span className="text-[#D97706]">Missing — please specify stock</span>
                  )}
                </dd>
              </div>
              <div className="flex justify-between sm:block border-b border-slate-100 dark:border-slate-800 pb-2">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Meal Instruction</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {formatMealInstruction(activeDraft.mealInstruction, language)}
                </dd>
              </div>
              <div className="flex justify-between sm:block">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Duration</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {activeDraft.durationDays
                    ? `${activeDraft.durationDays} days`
                    : 'Ongoing / Not specified'}
                </dd>
              </div>
              <div className="flex justify-between sm:block">
                <dt className="text-sm text-slate-500 dark:text-slate-400">Start Date</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {activeDraft.startDate}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Medicine Name *
                </span>
                <input
                  type="text"
                  value={activeDraft.name}
                  onChange={(e) => updateSafetyDraft({ ...activeDraft, name: e.target.value })}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  placeholder="e.g. Metformin"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Prescribed Strength (optional)
                </span>
                <input
                  type="text"
                  value={activeDraft.strength}
                  onChange={(e) => updateSafetyDraft({ ...activeDraft, strength: e.target.value })}
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  placeholder="e.g. 500mg"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Quantity per Dose *
                </span>
                <input
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={activeDraft.quantityPerDose ?? ''}
                  onChange={(e) =>
                    updateSafetyDraft({
                      ...activeDraft,
                      quantityPerDose: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Unit</span>
                <select
                  value={activeDraft.stockUnit}
                  onChange={(e) =>
                    updateSafetyDraft({ ...activeDraft, stockUnit: e.target.value as StockUnit })
                  }
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="tablets">Tablets</option>
                  <option value="capsules">Capsules</option>
                  <option value="ml">ml</option>
                  <option value="drops">Drops</option>
                  <option value="sachets">Sachets</option>
                  <option value="puffs">Puffs</option>
                  <option value="units">Units</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Available Stock *
                </span>
                <input
                  type="number"
                  min="0"
                  value={activeDraft.availableStock ?? ''}
                  onChange={(e) =>
                    updateSafetyDraft({
                      ...activeDraft,
                      availableStock: e.target.value !== '' ? Number(e.target.value) : null,
                    })
                  }
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                {activeDraft.availableStock !== null &&
                  (!Number.isFinite(activeDraft.availableStock) || activeDraft.availableStock < 0) && (
                    <span className="block text-xs text-[#DC2626] dark:text-red-400">
                      Available stock must be 0 or greater.
                    </span>
                  )}
              </label>

              <label className="space-y-1">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Meal Instruction
                </span>
                <select
                  value={activeDraft.mealInstruction}
                  onChange={(e) =>
                    updateSafetyDraft({
                      ...activeDraft,
                      mealInstruction: e.target.value as MealInstruction,
                    })
                  }
                  className="w-full min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Not specified</option>
                  <option value="before_food">Before food</option>
                  <option value="after_food">After food</option>
                  <option value="with_food">With food</option>
                  <option value="anytime">Anytime</option>
                </select>
              </label>

              <div className="sm:col-span-2 space-y-2">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Exact Scheduled Times *
                </span>
                <div className="flex flex-wrap gap-2">
                  {activeDraft.scheduledTimes.map((tm) => (
                    <span
                      key={tm}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-medium tabular-nums"
                    >
                      {formatTime12h(tm, language)}
                      <button
                        type="button"
                        onClick={() =>
                          updateSafetyDraft({
                            ...activeDraft,
                            scheduledTimes: activeDraft.scheduledTimes.filter((tItem) => tItem !== tm),
                          })
                        }
                        aria-label={`Remove ${tm}`}
                        className="text-slate-500 hover:text-red-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="time"
                    value={newTimeInput}
                    onChange={(e) => setNewTimeInput(e.target.value)}
                    className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newTimeInput) return;
                      const next = Array.from(
                        new Set([...activeDraft.scheduledTimes, newTimeInput])
                      ).sort();
                      updateSafetyDraft({ ...activeDraft, scheduledTimes: next });
                    }}
                    className="min-h-[48px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] font-semibold inline-flex items-center gap-1 hover:bg-teal-50 dark:hover:bg-teal-950/50"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Time</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              type="button"
              disabled={
                !draftValidation?.valid || session.pendingConfirmation?.type !== 'save_medicine'
              }
              onClick={handleConfirmPendingButton}
              className="flex-1 min-h-[56px] px-5 rounded-xl bg-[#0D9488] disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-700 transition-colors"
            >
              <Check className="w-5 h-5" />
              <span>{t.voice.confirmSave}</span>
            </button>
            <button
              type="button"
              onClick={resetWorkflow}
              className="min-h-[56px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              {t.voice.cancel}
            </button>
          </div>
        </div>
      )}

      {/* Manual Command Input Fallback (honest fallback for unsupported browsers / offline) */}
      {(showManualBox || !caps.recognitionSupported || !isOnline) && (
        <form
          onSubmit={handleManualSubmit}
          className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2"
        >
          <label
            htmlFor="manual-voice-command"
            className="block text-sm font-medium text-slate-600 dark:text-slate-400"
          >
            {t.voice.manualFallbackLabel}
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="manual-voice-command"
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder={t.voice.typeCommandPlaceholder}
              className="flex-1 min-h-[56px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="min-h-[56px] px-6 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800 dark:hover:bg-white transition-colors whitespace-nowrap"
            >
              <Send className="w-5 h-5" />
              <span>{t.voice.sendCommand}</span>
            </button>
          </div>
        </form>
      )}

      {/* Development-Only Ephemeral Voice Diagnostics Panel (never rendered in production, never persisted) */}
      {import.meta.env.DEV && showDiagnostics && (
        <div
          aria-label="Development Voice Diagnostics"
          className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-4 space-y-2 text-xs font-mono text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950/60 p-4 rounded-xl"
        >
          <div className="flex items-center justify-between font-sans font-bold text-slate-900 dark:text-white">
            <span>Voice Diagnostics (Dev-Only · Ephemeral in Memory)</span>
            <span className="text-[11px] font-normal text-slate-500">
              {diagnostics?.timestamp ?? 'Waiting for turn'}
            </span>
          </div>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
            <div>
              <dt className="text-slate-500">Raw Transcript:</dt>
              <dd className="break-words">{diagnostics?.rawTranscript || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Normalized Transcript:</dt>
              <dd className="break-words">{diagnostics?.normalizedTranscript || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Recognition Locale / Confidence:</dt>
              <dd>
                {diagnostics?.recognitionLocale || effectiveRecLocale} (
                {diagnostics?.recognitionConfidence ?? 'manual/n/a'})
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Detected Intent:</dt>
              <dd>{diagnostics?.detectedIntent || session.activeIntent || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Current Expected Field:</dt>
              <dd>{session.expectedField ?? 'null'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Pending Confirmation:</dt>
              <dd>{session.pendingConfirmation?.type ?? 'null'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Extracted Values:</dt>
              <dd className="break-all">
                {diagnostics ? JSON.stringify(diagnostics.extractedValues) : '{}'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Last Action Result:</dt>
              <dd>{diagnostics?.lastActionResult || '—'}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Speech Error:</dt>
              <dd className="text-red-600 dark:text-red-400">
                {diagnostics?.lastError || session.errorMessage || 'None'}
              </dd>
            </div>
          </dl>
        </div>
      )}

      {/* Quick spoken phrase reference */}
      <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-sm text-slate-600 dark:text-slate-400">
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {t.voice.trySaying}{' '}
          </span>
          {SAMPLE_PROMPTS[language].slice(0, 3).map((phrase, idx) => (
            <React.Fragment key={phrase}>
              {idx > 0 && (
                <span className="mx-1.5" aria-hidden="true">
                  ·
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowManualBox(true);
                  setManualInput(phrase);
                }}
                className="text-[#0D9488] hover:underline text-left font-medium"
              >
                &ldquo;{phrase}&rdquo;
              </button>
            </React.Fragment>
          ))}
        </div>
        <button
          type="button"
          onClick={onOpenManualAdd}
          className="text-sm font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0D9488] whitespace-nowrap shrink-0 text-left sm:text-right"
        >
          {t.voice.openManualForm}
        </button>
      </div>
    </section>
  );
};
