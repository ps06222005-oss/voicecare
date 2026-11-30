import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, CheckCircle2, Mic, ShieldCheck, Volume2 } from 'lucide-react';
import { AppLanguage, DataScope } from '../types/voicecare';
import { LANGUAGE_META, STRINGS } from '../services/LanguageService';
import {
  isBrowserNotificationSupported,
  requestBrowserNotificationPermission,
} from '../services/ReminderService';
import { getVoiceCapabilities, voiceEngine } from '../services/VoiceEngine';
import { VoiceCareLogo } from './VoiceCareLogo';

interface OnboardingFlowProps {
  language: AppLanguage;
  onSelectLanguage: (lang: AppLanguage) => void;
  onComplete: (scope: DataScope) => void;
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  language,
  onSelectLanguage,
  onComplete,
}) => {
  const [step, setStep] = useState<number>(1);
  const [micStatus, setMicStatus] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [micMessage, setMicMessage] = useState<string>('');
  const [notifStatus, setNotifStatus] = useState<'idle' | 'granted' | 'denied' | 'unsupported'>(
    isBrowserNotificationSupported() ? 'idle' : 'unsupported'
  );
  const caps = useMemo(() => getVoiceCapabilities(), []);
  const isMountedRef = useRef(true);
  const t = STRINGS[language];

  const speakStepInstruction = (currentStep: number, lang: AppLanguage) => {
    const scripts: Record<number, Record<AppLanguage, string>> = {
      1: {
        en: 'Welcome to VoiceCare. Your voice, your medicines, your care. Choose your preferred language to begin.',
        hi: 'वॉइसकेयर में आपका स्वागत है। आपकी आवाज़, आपकी दवाइयाँ, आपकी देखभाल। शुरू करने के लिए अपनी पसंदीदा भाषा चुनें।',
        hinglish:
          'VoiceCare mein aapka swagat hai. Aapki aawaz, aapki dawaiyan, aapki care. Shuru karne ke liye apni pasandida bhasha chunein.',
      },
      2: {
        en: 'VoiceCare uses your microphone only when you tap Speak. Tap Allow Microphone to grant access, or continue with manual entry.',
        hi: 'वॉइसकेयर आपके माइक्रोफ़ोन का उपयोग केवल तब करता है जब आप बोलें बटन दबाते हैं। अनुमति देने के लिए बटन दबाएँ।',
        hinglish:
          'VoiceCare aapka microphone sirf tab use karta hai jab aap Speak button dabate hain. Allow Microphone par tap karein.',
      },
      3: {
        en: 'You can optionally allow browser reminders while VoiceCare is open, or skip directly to your dashboard.',
        hi: 'आप चाहें तो ब्राउज़र रिमाइंडर की अनुमति दे सकते हैं, या सीधे डैशबोर्ड पर जा सकते हैं।',
        hinglish:
          'Aap chahein toh browser reminders allow kar sakte hain, ya seedhe dashboard par ja sakte hain.',
      },
    };
    voiceEngine.speak(scripts[currentStep]?.[lang] || '', lang);
  };

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      voiceEngine.stopSpeaking();
    };
  }, []);

  const handleRequestMic = async () => {
    const res = await voiceEngine.requestMicrophoneAccess();
    if (!isMountedRef.current) return;
    if (res.granted) {
      setMicStatus('granted');
      setMicMessage(
        language === 'hi'
          ? 'माइक्रोफ़ोन तैयार है।'
          : language === 'hinglish'
          ? 'Microphone ready hai.'
          : 'Microphone access granted.'
      );
    } else {
      setMicStatus('denied');
      setMicMessage(
        res.error ||
          'Microphone permission was not granted. You can still use VoiceCare with manual input.'
      );
    }
  };

  const handleRequestNotifications = async () => {
    const perm = await requestBrowserNotificationPermission();
    if (!isMountedRef.current) return;
    if (perm === 'granted') setNotifStatus('granted');
    else if (perm === 'unsupported') setNotifStatus('unsupported');
    else setNotifStatus('denied');
  };

  return (
    <div className="min-h-screen min-h-dvh bg-[#F8FAFC] dark:bg-slate-950 flex flex-col justify-between p-4 sm:p-8">
      <header className="max-w-2xl w-full mx-auto flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <VoiceCareLogo size={44} />
          <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            VoiceCare
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            voiceEngine.stopSpeaking();
            onComplete('personal');
          }}
          className="min-h-[48px] px-4 rounded-xl text-base font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          {language === 'hi' ? 'छोड़ें' : 'Skip'}
        </button>
      </header>

      <main className="max-w-2xl w-full mx-auto my-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <span className="tabular-nums font-medium">Step {step} of 3</span>
          <button
            type="button"
            onClick={() => speakStepInstruction(step, language)}
            className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl text-[#0D9488] font-medium hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors"
          >
            <Volume2 className="w-5 h-5" />
            <span>{language === 'hi' ? 'निर्देश सुनें' : 'Listen to instructions'}</span>
          </button>
        </div>

        {step === 1 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
                {language === 'hi'
                  ? 'VoiceCare में आपका स्वागत है'
                  : language === 'hinglish'
                  ? 'VoiceCare mein aapka swagat hai'
                  : 'Welcome to VoiceCare'}
              </h1>
              <p className="text-lg text-slate-600 dark:text-slate-300">{t.tagline}</p>
              <p className="text-base text-slate-600 dark:text-slate-400">
                {language === 'hi'
                  ? 'बिना लॉगिन के अपनी आवाज़ से दवाइयों का समय, खुराक और स्टॉक संभालें।'
                  : language === 'hinglish'
                  ? 'Bina login ke apni aawaz se dawaiyon ka schedule, doses aur stock manage karein.'
                  : 'Manage your prescribed medicines, confirm doses, and track stock using natural voice — no account or login needed.'}
              </p>
            </div>

            <div className="space-y-3">
              <p className="text-base font-semibold text-slate-900 dark:text-white">
                {language === 'hi'
                  ? 'अपनी भाषा चुनें'
                  : language === 'hinglish'
                  ? 'Apni bhasha chunein'
                  : 'Select your preferred language'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(['en', 'hi', 'hinglish'] as AppLanguage[]).map((code) => {
                  const selected = language === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onSelectLanguage(code)}
                      className={`min-h-[64px] px-4 py-3 rounded-xl border text-left transition-colors ${
                        selected
                          ? 'border-[#0D9488] bg-teal-50 dark:bg-teal-950/50 text-slate-900 dark:text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-semibold text-lg">{LANGUAGE_META[code].nativeLabel}</div>
                      <div className="text-sm text-slate-500 dark:text-slate-400">
                        {LANGUAGE_META[code].label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full min-h-[56px] rounded-xl bg-[#0D9488] text-white text-lg font-semibold hover:bg-teal-700 transition-colors"
            >
              {language === 'hi' ? 'आगे बढ़ें' : 'Continue'}
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {language === 'hi'
                  ? 'माइक्रोफ़ोन की अनुमति'
                  : language === 'hinglish'
                  ? 'Microphone Permission'
                  : 'Allow Microphone for Voice Commands'}
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-300">
                {language === 'hi'
                  ? 'VoiceCare केवल तभी सुनता है जब आप माइक्रोफ़ोन बटन दबाते हैं। आपका दवा डेटा आपके डिवाइस में सुरक्षित रहता है।'
                  : language === 'hinglish'
                  ? 'VoiceCare sirf tab sunta hai jab aap mic button dabate hain. Aapka medication data aapke device par hi save hota hai.'
                  : 'VoiceCare only listens when you tap the Speak button. Your medication records stay stored locally on your device.'}
              </p>
            </div>

            {!caps.recognitionSupported && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 text-base text-amber-900 dark:text-amber-200">
                Your current browser does not expose the Web Speech Recognition API. You can still use
                all features via manual command input and forms, or open VoiceCare in Chrome on
                desktop or Android for full voice control.
              </div>
            )}

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => {
                  void handleRequestMic();
                }}
                disabled={!caps.mediaDevicesSupported}
                className="w-full min-h-[56px] rounded-xl bg-[#0D9488] disabled:bg-slate-400 text-white text-lg font-semibold flex items-center justify-center gap-3 hover:bg-teal-700 transition-colors"
              >
                <Mic className="w-6 h-6" />
                <span>
                  {micStatus === 'granted'
                    ? language === 'hi'
                      ? 'माइक्रोफ़ोन तैयार है'
                      : 'Microphone Ready'
                    : language === 'hi'
                    ? 'माइक्रोफ़ोन की अनुमति दें'
                    : 'Allow Microphone Access'}
                </span>
              </button>

              {micMessage && (
                <p
                  className={`text-base flex items-center gap-2 ${
                    micStatus === 'granted'
                      ? 'text-[#15803D] dark:text-emerald-400'
                      : 'text-[#D97706] dark:text-amber-400'
                  }`}
                >
                  {micStatus === 'granted' && <CheckCircle2 className="w-5 h-5 shrink-0" />}
                  <span>{micMessage}</span>
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="sm:w-1/3 min-h-[56px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {language === 'hi' ? 'पीछे' : 'Back'}
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="sm:w-2/3 min-h-[56px] rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors"
              >
                {language === 'hi' ? 'आगे बढ़ें' : 'Continue'}
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                {language === 'hi'
                  ? 'रिमाइंडर और शुरुआत'
                  : language === 'hinglish'
                  ? 'Reminders aur Shuruat'
                  : 'Optional Reminders & Start'}
              </h2>
              <p className="text-base text-slate-600 dark:text-slate-300">{t.reminderLimitation}</p>
            </div>

            {notifStatus !== 'unsupported' && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 py-4 border-y border-slate-200 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <Bell className="w-6 h-6 text-[#0D9488] mt-0.5 shrink-0" />
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {language === 'hi' ? 'ब्राउज़र नोटिफिकेशन' : 'Browser Notifications'}
                    </div>
                    <div className="text-sm text-slate-600 dark:text-slate-400">
                      {notifStatus === 'granted'
                        ? 'Enabled for active sessions'
                        : notifStatus === 'denied'
                        ? 'Blocked in browser settings (in-app reminder cards will still work)'
                        : 'Optional alert while VoiceCare is open'}
                    </div>
                  </div>
                </div>
                {notifStatus === 'idle' && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleRequestNotifications();
                    }}
                    className="min-h-[52px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/50 transition-colors whitespace-nowrap"
                  >
                    Enable Alerts
                  </button>
                )}
              </div>
            )}

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-start gap-3 text-sm text-slate-700 dark:text-slate-300">
              <ShieldCheck className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
              <p>{t.disclaimer}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  voiceEngine.stopSpeaking();
                  onComplete('demo');
                }}
                className="min-h-[56px] px-5 rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700 transition-colors"
              >
                {language === 'hi'
                  ? 'डेमो मोड से शुरू करें'
                  : language === 'hinglish'
                  ? 'Demo Mode Try Karein'
                  : 'Explore Demo Mode'}
              </button>
              <button
                type="button"
                onClick={() => {
                  voiceEngine.stopSpeaking();
                  onComplete('personal');
                }}
                className="min-h-[56px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {language === 'hi'
                  ? 'मेरा व्यक्तिगत डैशबोर्ड'
                  : language === 'hinglish'
                  ? 'Personal Dashboard Kholein'
                  : 'Open My Dashboard'}
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="max-w-2xl w-full mx-auto text-center text-sm text-slate-500 dark:text-slate-400">
        No sign-in required · Local-first privacy · Works offline for manual tracking
      </footer>
    </div>
  );
};
