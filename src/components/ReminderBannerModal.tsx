import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BellRing,
  Check,
  Clock,
  Mic,
  MicOff,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import {
  ActiveReminder,
  AppLanguage,
  AudioActivationStatus,
  RecognitionLocaleOption,
} from '../types/voicecare';
import { parseVoiceCommand } from '../services/IntentParser';
import {
  formatMealInstruction,
  formatStockUnit,
  formatTime12h,
  STRINGS,
} from '../services/LanguageService';
import {
  getVoiceCapabilities,
  resolveRecognitionLocale,
  voiceEngine,
} from '../services/VoiceEngine';

interface ReminderBannerModalProps {
  reminder: ActiveReminder;
  queueCount?: number;
  language: AppLanguage;
  recognitionLocale?: RecognitionLocaleOption;
  snoozeDurationMinutes?: number;
  maxRepeats?: number;
  isSpeakingReminder?: boolean;
  audioStatus?: AudioActivationStatus;
  audioError?: string | null;
  onEnableAudio?: () => void;
  onMarkTaken: () => void;
  onSnooze: (customMinutes?: number) => void;
  onSkip: () => void;
  onDismiss: () => void;
  onSpeakReminder: () => void;
}

export const ReminderBannerModal: React.FC<ReminderBannerModalProps> = ({
  reminder,
  queueCount = 1,
  language,
  recognitionLocale = 'auto',
  snoozeDurationMinutes = 10,
  maxRepeats = 3,
  isSpeakingReminder = false,
  audioStatus = 'ready',
  audioError = null,
  onEnableAudio,
  onMarkTaken,
  onSnooze,
  onSkip,
  onDismiss,
  onSpeakReminder,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const caps = useMemo(() => getVoiceCapabilities(), []);
  const t = STRINGS[language];
  const med = reminder.medicine;
  const activeLocale = resolveRecognitionLocale(language, recognitionLocale);

  useEffect(() => {
    return () => {
      voiceEngine.abortListening();
    };
  }, []);

  const stopAudioAndRun = (fn: () => void) => {
    voiceEngine.stopListening();
    voiceEngine.stopSpeaking();
    fn();
  };

  const handleVoiceConfirmToggle = () => {
    if (isListening) {
      voiceEngine.stopListening();
      setIsListening(false);
      return;
    }
    // Pause any active reminder speech first so TTS is not captured as user input
    voiceEngine.stopSpeaking();
    setVoiceFeedback('');

    voiceEngine.startListening(
      language,
      {
        onStart: () => setIsListening(true),
        onInterimTranscript: (interim) =>
          setVoiceFeedback(
            language === 'hi'
              ? `सुन रहे हैं: "${interim}"`
              : language === 'hinglish'
              ? `Sun rahe hain: "${interim}"`
              : `Hearing: "${interim}"`
          ),
        onFinalTranscript: (finalText, confidence, alternatives) => {
          setIsListening(false);
          if (confidence > 0 && confidence < 0.45) {
            setVoiceFeedback(
              language === 'hi'
                ? `आवाज़ स्पष्ट नहीं थी ("${finalText}")। कृपया साफ़ बोलें या नीचे बटन दबाएँ।`
                : `Unclear audio ("${finalText}"). Please speak clearly or tap Taken / Snooze / Dismiss.`
            );
            return;
          }

          const parsed = parseVoiceCommand(finalText, {
            expectedField: 'confirmation',
            hasPendingConfirmation: true,
            alternatives,
          });
          const lower = finalText.toLowerCase();

          if (parsed.intent === 'SNOOZE_REMINDER') {
            stopAudioAndRun(() => onSnooze(parsed.entities.snoozeMinutes));
          } else if (
            parsed.intent === 'LOG_TAKEN' ||
            parsed.intent === 'CONFIRM' ||
            /\b(taken|took|le\s*li|kha\s*li|khaa\s*li)\b/i.test(lower)
          ) {
            stopAudioAndRun(onMarkTaken);
          } else if (
            parsed.intent === 'LOG_SKIPPED' ||
            /\b(skip|skipped|chhod)\b/i.test(lower)
          ) {
            stopAudioAndRun(onSkip);
          } else if (
            parsed.intent === 'DISMISS_REMINDER' ||
            parsed.intent === 'CANCEL' ||
            parsed.intent === 'REJECT'
          ) {
            stopAudioAndRun(onDismiss);
          } else {
            setVoiceFeedback(
              language === 'hi'
                ? `"${finalText}" सुना। "मैंने दवाई ले ली", "10 मिनट बाद", "छोड़ें", या "बंद करें" बोलें।`
                : language === 'hinglish'
                ? `"${finalText}" suna. "Dawai le li", "10 minute baad", "Skip", ya "Dismiss" bolein.`
                : `Heard "${finalText}". Say "I took it", "Snooze 10 minutes", "Skip", or "Dismiss".`
            );
          }
        },
        onError: (_code, msg) => {
          setIsListening(false);
          setVoiceFeedback(msg);
        },
        onEnd: () => setIsListening(false),
      },
      activeLocale
    );
  };

  const headline =
    language === 'hi'
      ? 'दवाई लेने का समय हो गया है!'
      : language === 'hinglish'
      ? 'Dawai lene ka samay ho gaya hai!'
      : 'Time to take your medicine!';

  const instructionCopy =
    language === 'hi'
      ? 'आपकी निर्धारित दवाई का समय हो गया है। कृपया अपना डॉक्टर द्वारा बताया गया पर्चा देखें।'
      : language === 'hinglish'
      ? 'Aapki scheduled dawai ka samay ho gaya hai. Kripya apni prescription check karein.'
      : 'Your scheduled medication reminder is due. Please check your prescription details below.';

  const attemptIndex = (reminder.repeatAttempt ?? 0) + 1;
  const maxTotalAlerts = maxRepeats + 1;

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      data-testid="global-reminder-popup"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border-2 border-[#0D9488] p-5 sm:p-8 space-y-5 my-auto shadow-2xl max-h-[92vh] max-h-[92dvh] overflow-y-auto">
        {/* Header Eyebrow + Status Badges + Dismiss X */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-teal-50 dark:bg-teal-950/60 flex items-center justify-center text-[#0D9488] shrink-0">
              <BellRing className="w-8 h-8" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0D9488]">
                <span>VoiceCare • Medicine Reminder</span>
                <span className="px-2 py-0.5 rounded bg-teal-100 dark:bg-teal-950 text-teal-900 dark:text-teal-200 normal-case tracking-normal">
                  Due now
                </span>
                {queueCount > 1 && (
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 normal-case tracking-normal">
                    1 of {queueCount} due
                  </span>
                )}
                {(reminder.repeatAttempt ?? 0) > 0 && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 normal-case tracking-normal">
                    Repeat {attemptIndex}/{maxTotalAlerts}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
                  {med.name} {med.strength}
                </span>
                {reminder.isDemoReminder && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                    {language === 'hi' ? 'काल्पनिक डेमो दवाई' : 'Fictional demo medicine'}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => stopAudioAndRun(onDismiss)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Dismiss reminder without marking taken"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Large Elderly-Friendly Headline & Prescription Note */}
        <div className="space-y-1.5">
          <h2
            id="reminder-modal-title"
            className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-tight"
          >
            {headline}
          </h2>
          <p className="text-base text-slate-600 dark:text-slate-300">{instructionCopy}</p>
        </div>

        {/* Live Audio / Spoken Playback & Autoplay Prompt */}
        {isSpeakingReminder && (
          <div className="flex items-center gap-2.5 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 px-4 py-2.5 text-sm font-semibold text-[#0D9488] dark:text-teal-300">
            <Volume2 className="w-4 h-4 shrink-0 animate-pulse" />
            <span>
              {language === 'hi' ? 'बोलकर रिमाइंडर चल रहा है' : 'Spoken reminder playing'}
            </span>
          </div>
        )}

        {(audioStatus === 'blocked' || audioError) && !reminder.testOnlyPopup && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-4 py-2.5 text-sm text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {audioError || 'Browser paused audio until tapped. Enable sound for chimes.'}
              </span>
            </span>
            {onEnableAudio && (
              <button
                type="button"
                onClick={onEnableAudio}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
              >
                Enable Reminder Audio
              </button>
            )}
          </div>
        )}

        {/* Confirmed Medicine Details */}
        <div className="space-y-2 text-base sm:text-lg text-slate-700 dark:text-slate-200 border-y border-slate-200 dark:border-slate-800 py-4">
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'hi' ? 'निर्धारित समय' : 'Scheduled time'}
            </span>
            <span className="font-semibold tabular-nums">
              {formatTime12h(reminder.scheduledTime, language)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'hi' ? 'निर्धारित खुराक' : 'Prescribed dose'}
            </span>
            <span className="font-semibold tabular-nums">
              {med.quantityPerDose} {formatStockUnit(med.stockUnit, language)}
            </span>
          </div>
          {med.mealInstruction && (
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-500 dark:text-slate-400">
                {language === 'hi' ? 'भोजन निर्देश' : 'Meal note'}
              </span>
              <span className="font-semibold">
                {formatMealInstruction(med.mealInstruction, language)}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500 dark:text-slate-400">
              {language === 'hi' ? 'उपलब्ध स्टॉक' : 'Available stock'}
            </span>
            <span className="font-semibold tabular-nums">
              {med.availableStock} {formatStockUnit(med.stockUnit, language)}
            </span>
          </div>
        </div>

        {/* Interactive Touch & Voice Controls */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => stopAudioAndRun(onMarkTaken)}
            className="w-full min-h-[56px] rounded-xl bg-[#15803D] text-white text-lg font-semibold flex items-center justify-center gap-2 hover:bg-green-800 transition-colors"
          >
            <Check className="w-6 h-6" />
            <span>{language === 'hi' ? 'दवाई ले ली (Taken)' : 'Taken'}</span>
          </button>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => stopAudioAndRun(() => onSnooze())}
              className="min-h-[56px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Clock className="w-5 h-5 text-[#D97706]" />
              <span>
                {language === 'hi'
                  ? `स्नूज़ (${snoozeDurationMinutes}m)`
                  : `Snooze (${snoozeDurationMinutes}m)`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => stopAudioAndRun(onDismiss)}
              className="min-h-[56px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <X className="w-5 h-5 text-slate-500" />
              <span>{language === 'hi' ? 'बंद करें (Dismiss)' : 'Dismiss'}</span>
            </button>
          </div>

          {caps.recognitionSupported && (
            <button
              type="button"
              onClick={handleVoiceConfirmToggle}
              className={`w-full min-h-[52px] rounded-xl text-white text-base font-semibold flex items-center justify-center gap-2 transition-colors ${
                isListening
                  ? 'bg-[#DC2626] hover:bg-red-700'
                  : 'bg-[#0D9488] hover:bg-teal-700'
              }`}
            >
              {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span>
                {isListening
                  ? language === 'hi'
                    ? 'सुन रहे हैं… ("ले ली", "स्नूज़", या "बंद करें")'
                    : language === 'hinglish'
                    ? 'Sun rahe hain… ("Le li", "Snooze", ya "Dismiss")'
                    : 'Listening… Say "Taken", "Snooze", or "Dismiss"'
                  : language === 'hi'
                  ? 'अपनी आवाज़ से जवाब दें'
                  : 'Respond using your voice'}
              </span>
            </button>
          )}

          {voiceFeedback && (
            <p className="text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 rounded-xl px-3.5 py-2.5">
              {voiceFeedback}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => stopAudioAndRun(onSkip)}
              className="min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 text-sm font-medium flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              <SkipForward className="w-4 h-4 text-slate-500" />
              <span>{t.actions.skip}</span>
            </button>

            <button
              type="button"
              onClick={onSpeakReminder}
              className="min-h-[48px] rounded-xl text-[#0D9488] text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
            >
              <Volume2 className="w-4 h-4" />
              <span>{language === 'hi' ? 'फिर से सुनें' : 'Replay Alert'}</span>
            </button>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Safety note: Dismiss stops alerts without marking Taken. Never take an extra or double dose
          without asking your doctor or pharmacist.
        </p>
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
