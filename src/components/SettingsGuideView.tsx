import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Globe,
  Info,
  Lock,
  Mic,
  MicOff,
  Moon,
  Play,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Sun,
  Trash2,
  Type,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  AppLanguage,
  BrowserLanguageOption,
  DataScope,
  RecognitionLocaleOption,
  RepeatIntervalMinutes,
  SnoozeDurationMinutes,
  TextScale,
  UserPreferences,
} from '../types/voicecare';
import {
  detectSupportedIndianVoices,
  LANGUAGE_META,
  STRINGS,
} from '../services/LanguageService';
import { exportScopeDataAsJson } from '../services/StorageService';
import {
  getVoiceCapabilities,
  resolveRecognitionLocale,
  voiceEngine,
} from '../services/VoiceEngine';
import { useReminders } from '../context/ReminderContext';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsGuideViewProps {
  prefs: UserPreferences;
  isOnline: boolean;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onResetDemoData: () => void;
  onClearPersonalData: () => void;
  onRerunOnboarding: () => void;
}

interface CommandGroup {
  groupTitle: Record<AppLanguage, string>;
  items: Array<{
    title: Record<AppLanguage, string>;
    phrase: Record<AppLanguage, string>;
  }>;
}

const VOICE_COMMAND_GROUPS: CommandGroup[] = [
  {
    groupTitle: {
      en: 'Adding & Updating Medicines',
      hi: 'दवाइयाँ जोड़ना और बदलना',
      hinglish: 'Dawaiyan Add aur Update Karna',
    },
    items: [
      {
        title: {
          en: 'Add a new medicine',
          hi: 'नई दवाई जोड़ें',
          hinglish: 'Nayi dawai add karein',
        },
        phrase: {
          en: 'Add Metformin 500mg 1 tablet at 8 AM after food stock 30',
          hi: 'मुझे एक दवाई जोड़नी है',
          hinglish: 'Mujhe ek dawai add karni hai',
        },
      },
      {
        title: {
          en: 'Answer follow-up stock count',
          hi: 'स्टॉक की संख्या बताएं',
          hinglish: 'Stock ki ginti batayein',
        },
        phrase: {
          en: 'Four tablets left',
          hi: 'चार टैबलेट बाकी हैं',
          hinglish: '4 tablet baaki hain',
        },
      },
    ],
  },
  {
    groupTitle: {
      en: 'Daily Doses',
      hi: 'रोज़ की खुराक',
      hinglish: 'Roz ki Doses',
    },
    items: [
      {
        title: {
          en: 'Confirm dose taken',
          hi: 'दवाई लेने की पुष्टि करें',
          hinglish: 'Dawai lene ki confirmation dein',
        },
        phrase: {
          en: 'I took my medicine',
          hi: 'मैंने दवाई ले ली',
          hinglish: 'Maine dawai le li',
        },
      },
      {
        title: {
          en: 'Skip a scheduled dose',
          hi: 'खुराक छोड़ें',
          hinglish: 'Dose skip karein',
        },
        phrase: {
          en: 'Skip my dose',
          hi: 'मैंने दवाई छोड़ दी',
          hinglish: 'Maine dawai skip ki',
        },
      },
      {
        title: {
          en: "Check today's schedule",
          hi: 'आज की बाकी दवाइयाँ देखें',
          hinglish: 'Aaj ka schedule poochhein',
        },
        phrase: {
          en: 'What medicines are due today?',
          hi: 'आज मेरी कौनसी दवाई बाकी है?',
          hinglish: 'Aaj meri kaunsi dawai baaki hai?',
        },
      },
    ],
  },
  {
    groupTitle: {
      en: 'Stock & Refills',
      hi: 'स्टॉक और रिफिल',
      hinglish: 'Stock aur Refill',
    },
    items: [
      {
        title: {
          en: 'Check remaining days of stock',
          hi: 'बचा हुआ स्टॉक जाँचें',
          hinglish: 'Bacha hua stock check karein',
        },
        phrase: {
          en: 'How many days left in my stock?',
          hi: 'मेरी दवाई कितने दिन और चलेगी?',
          hinglish: 'Meri dawai kitne din aur chalegi?',
        },
      },
      {
        title: {
          en: 'Update exact stock count',
          hi: 'सही स्टॉक संख्या सेट करें',
          hinglish: 'Exact stock update karein',
        },
        phrase: {
          en: 'Change Metformin stock to 4',
          hi: 'Metformin का स्टॉक 4 कर दें',
          hinglish: 'Metformin ka stock 4 kar do',
        },
      },
      {
        title: {
          en: 'Add refill stock',
          hi: 'नया स्टॉक जोड़ें (रिफिल)',
          hinglish: 'Naya refill stock jodein',
        },
        phrase: {
          en: 'Refill Amlodipine 30 tablets',
          hi: 'Amlodipine में 30 गोलियाँ रिफिल करें',
          hinglish: 'Amlodipine mein 30 goli add karo',
        },
      },
    ],
  },
  {
    groupTitle: {
      en: 'Reports & Navigation',
      hi: 'रिपोर्ट और नेविगेशन',
      hinglish: 'Reports aur Navigation',
    },
    items: [
      {
        title: {
          en: 'Hear weekly adherence summary',
          hi: 'साप्ताहिक रिपोर्ट सुनें',
          hinglish: 'Weekly report sunein',
        },
        phrase: {
          en: 'Weekly medication report',
          hi: 'इस हफ्ते मेरी कितनी खुराक मिस हुई?',
          hinglish: 'Is hafte meri kitni doses miss hui?',
        },
      },
      {
        title: {
          en: 'Switch screens or language',
          hi: 'स्क्रीन या भाषा बदलें',
          hinglish: 'Page ya bhasha badlein',
        },
        phrase: {
          en: 'Open history',
          hi: 'इतिहास खोलें',
          hinglish: 'History kholo',
        },
      },
      {
        title: {
          en: 'Snooze or dismiss a reminder',
          hi: 'रिमाइंडर स्नूज़ या बंद करें',
          hinglish: 'Reminder snooze ya dismiss karein',
        },
        phrase: {
          en: 'Remind me after 10 minutes',
          hi: '10 मिनट बाद याद दिलाना',
          hinglish: 'Baad mein yaad dilana',
        },
      },
    ],
  },
];

export const SettingsGuideView: React.FC<SettingsGuideViewProps> = ({
  prefs,
  isOnline,
  onUpdatePrefs,
  onResetDemoData,
  onClearPersonalData,
  onRerunOnboarding,
}) => {
  const [browserIndianVoices, setBrowserIndianVoices] = useState<BrowserLanguageOption[]>([]);
  const [confirmDeletePersonal, setConfirmDeletePersonal] = useState<boolean>(false);
  const [exportMessage, setExportMessage] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(!prefs.simpleMode);
  const [micTestState, setMicTestState] = useState<'idle' | 'testing' | 'passed' | 'error'>('idle');
  const [micTestPermission, setMicTestPermission] = useState<string>('');
  const [micTestInterim, setMicTestInterim] = useState<string>('');
  const [micTestTranscript, setMicTestTranscript] = useState<string>('');
  const [micTestError, setMicTestError] = useState<string>('');
  const [audioStatusMsg, setAudioStatusMsg] = useState<string>('');
  const {
    audioStatus,
    notifPermission,
    scheduledDemoCountdownSec,
    diagnostics,
    enableReminderAudio,
    requestNotificationPermission,
    triggerTestPopup,
    triggerTestSound,
    triggerTestVoice,
    triggerCompleteReminderNow,
    scheduleDemoReminderIn30Seconds,
    cancelScheduledDemoReminder,
  } = useReminders();
  const audioUnlocked = audioStatus === 'ready';
  const caps = useMemo(() => getVoiceCapabilities(), []);
  const isMountedRef = useRef(true);
  const lang = prefs.language;
  const t = STRINGS[lang];
  const activeRecLocale = resolveRecognitionLocale(prefs.language, prefs.recognitionLocale);

  useEffect(() => {
    isMountedRef.current = true;
    const loadVoices = () => {
      if (isMountedRef.current) {
        setBrowserIndianVoices(detectSupportedIndianVoices());
      }
    };
    loadVoices();
    const synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    if (synth && typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
    }
    return () => {
      isMountedRef.current = false;
      if (synth && typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', loadVoices);
      }
      voiceEngine.abortListening();
    };
  }, []);

  const handleRunMicTest = async () => {
    if (micTestState === 'testing') {
      voiceEngine.stopListening();
      setMicTestState('idle');
      return;
    }

    setMicTestError('');
    setMicTestTranscript('');
    setMicTestInterim('');
    setMicTestPermission('');
    setMicTestState('testing');

    const perm = await voiceEngine.requestMicrophoneAccess();
    if (!isMountedRef.current) return;
    if (!perm.granted) {
      setMicTestPermission('Denied / Unavailable');
      setMicTestError(
        perm.error || 'Microphone access was denied. Enable browser microphone permission to test.'
      );
      setMicTestState('error');
      return;
    }

    setMicTestPermission('Granted');
    const started = voiceEngine.startListening(
      prefs.language,
      {
        onInterimTranscript: (text) => setMicTestInterim(text),
        onFinalTranscript: (text, conf) => {
          setMicTestInterim('');
          const confNote = conf > 0 ? ` (confidence ${Math.round(conf * 100)}%)` : '';
          setMicTestTranscript(`${text}${confNote}`);
          setMicTestState('passed');
        },
        onError: (_code, msg) => {
          setMicTestInterim('');
          setMicTestError(msg);
          setMicTestState('error');
        },
        onEnd: () => {
          setMicTestInterim('');
          setMicTestState((prev) => (prev === 'testing' ? 'idle' : prev));
        },
      },
      activeRecLocale
    );

    if (!started) {
      setMicTestState('error');
    }
  };

  const handleExport = (scope: DataScope) => {
    const json = exportScopeDataAsJson(scope);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `voicecare-${scope}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setExportMessage(
      lang === 'hi'
        ? `${scope === 'demo' ? 'डेमो' : 'व्यक्तिगत'} दवा रिकॉर्ड JSON के रूप में डाउनलोड हो गए।`
        : lang === 'hinglish'
        ? `${scope === 'demo' ? 'Demo' : 'Personal'} medication records JSON mein download ho gaye.`
        : `Exported ${scope} medication records as JSON.`
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {t.nav.settings}
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-400">
          {lang === 'hi'
            ? 'भाषा, अक्षरों का आकार, आसान मोड और बोलने के उदाहरण।'
            : lang === 'hinglish'
            ? 'Bhasha, text size, Simple Mode aur bolne ke aasaan examples.'
            : 'Language, text size, Simple Mode, and interactive voice command examples.'}
        </p>
      </div>

      {/* BASIC SETTINGS */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex items-center gap-2.5">
          <Sliders className="w-6 h-6 text-[#0D9488]" />
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {lang === 'hi'
              ? 'सामान्य सेटिंग्स'
              : lang === 'hinglish'
              ? 'Basic Settings'
              : 'Basic Settings'}
          </h2>
        </div>

        {/* Language */}
        <div className="space-y-2.5">
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
            <Globe className="w-4 h-4 text-[#0D9488]" />
            <span>
              {lang === 'hi'
                ? 'ऐप और आवाज़ की भाषा'
                : lang === 'hinglish'
                ? 'App aur Voice ki Bhasha'
                : 'Language'}
            </span>
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(['en', 'hi', 'hinglish'] as AppLanguage[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onUpdatePrefs({ language: code, speechLocaleOverride: undefined })}
                className={`min-h-[56px] px-4 rounded-xl border text-left transition-colors ${
                  prefs.language === code
                    ? 'border-[#0D9488] bg-teal-50 dark:bg-teal-950/50 text-slate-900 dark:text-white font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div>{LANGUAGE_META[code].nativeLabel}</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {LANGUAGE_META[code].label}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Text Size */}
        <div className="space-y-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <span className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
            <Type className="w-4 h-4 text-[#0D9488]" />
            <span>
              {lang === 'hi'
                ? 'अक्षरों का आकार'
                : lang === 'hinglish'
                ? 'Text Size (Padhne ki Aasaani)'
                : 'Text Size'}
            </span>
          </span>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                { id: 'standard', label: { en: 'Standard (18px)', hi: 'सामान्य', hinglish: 'Standard' } },
                { id: 'large', label: { en: 'Large (20px)', hi: 'बड़ा', hinglish: 'Large' } },
                { id: 'xlarge', label: { en: 'Extra Large (22px)', hi: 'सबसे बड़ा', hinglish: 'Extra Large' } },
              ] as Array<{ id: TextScale; label: Record<AppLanguage, string> }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdatePrefs({ textScale: opt.id })}
                className={`min-h-[56px] px-3 rounded-xl border font-semibold text-center transition-colors ${
                  prefs.textScale === opt.id
                    ? 'border-[#0D9488] bg-teal-50 dark:bg-teal-950/50 text-slate-900 dark:text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label[lang]}
              </button>
            ))}
          </div>
        </div>

        {/* Simple Mode + Spoken Feedback + Chime + Theme */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'आसान मोड (बुज़ुर्गों के अनुकूल)'
                  : lang === 'hinglish'
                  ? 'Simple Mode (Elderly-Friendly)'
                  : 'Simple Mode'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'कम विकल्प, बड़े बटन और साफ़ निर्देश'
                  : lang === 'hinglish'
                  ? 'Kam bheed, bade buttons aur aasaan layout'
                  : 'Cleaner screen with large buttons and minimal clutter'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.simpleMode}
              onChange={(e) => onUpdatePrefs({ simpleMode: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>

          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'उत्तर बोलकर सुनाएँ'
                  : lang === 'hinglish'
                  ? 'Jawab Bolkar Sunayein'
                  : 'Voice Responses'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'पुष्टि और निर्देश आवाज़ में सुनाए जाएँगे'
                  : lang === 'hinglish'
                  ? 'Confirmations aur jawab bolkar sunaye jayenge'
                  : 'Speak confirmations and follow-up questions aloud'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.speakResponses}
              onChange={(e) => onUpdatePrefs({ speakResponses: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>

          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <span className="font-semibold text-slate-900 dark:text-white">
              {lang === 'hi'
                ? 'रिमाइंडर घंटी ध्वनि'
                : lang === 'hinglish'
                ? 'Reminder Chime Sound'
                : 'Reminder Sound'}
            </span>
            <input
              type="checkbox"
              checked={prefs.reminderSound}
              onChange={(e) => onUpdatePrefs({ reminderSound: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>

          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'जवाब के बाद माइक फिर सुनना शुरू करे'
                  : lang === 'hinglish'
                  ? 'Jawab ke baad Mic Auto-Resume'
                  : 'Auto-Resume Listening in Conversations'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'फॉलो-अप सवाल बोलने के बाद ब्राउज़र अनुमति होने पर माइक अपने-आप सुनता है'
                  : 'Resumes microphone after VoiceCare asks a follow-up question when browser allows'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.autoResumeListening !== false}
              onChange={(e) => onUpdatePrefs({ autoResumeListening: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>

          <button
            type="button"
            onClick={() => onUpdatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
            className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-3 text-slate-900 dark:text-white font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <span>
              {lang === 'hi'
                ? `थीम: ${prefs.theme === 'dark' ? 'डार्क' : 'लाइट'}`
                : `Theme: ${prefs.theme === 'dark' ? 'Dark' : 'Light'}`}
            </span>
            {prefs.theme === 'dark' ? (
              <Moon className="w-5 h-5 text-[#0D9488]" />
            ) : (
              <Sun className="w-5 h-5 text-[#D97706]" />
            )}
          </button>
        </div>

        {/* Speech Recognition Locale & Interactive Microphone Test */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'स्पीच पहचान भाषा और माइक्रोफ़ोन जाँच'
                  : 'Speech Recognition Language & Microphone Test'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Browser speech recognition accuracy depends on microphone hardware, browser
                support, and network connection; VoiceCare does not guarantee every accent.
              </p>
            </div>
            <select
              aria-label="Recognition language"
              value={prefs.recognitionLocale || 'auto'}
              onChange={(e) =>
                onUpdatePrefs({ recognitionLocale: e.target.value as RecognitionLocaleOption })
              }
              className="min-h-[48px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value="auto">
                Auto ({LANGUAGE_META[prefs.language].recognitionLang})
              </option>
              <option value="en-IN">English (India · en-IN)</option>
              <option value="hi-IN">Hindi (India · hi-IN)</option>
            </select>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-slate-700 dark:text-slate-300">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Test Locale: {activeRecLocale}
                </span>
                {micTestPermission && (
                  <span className="ml-2 text-xs text-slate-500 dark:text-slate-400">
                    · Mic permission: {micTestPermission}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleRunMicTest}
                disabled={!caps.recognitionSupported && !caps.mediaDevicesSupported}
                className={`min-h-[48px] px-4 rounded-xl font-semibold text-sm inline-flex items-center gap-2 transition-colors ${
                  micTestState === 'testing'
                    ? 'bg-[#DC2626] text-white'
                    : 'bg-[#0D9488] text-white hover:bg-teal-700 disabled:bg-slate-300 dark:disabled:bg-slate-700'
                }`}
              >
                {micTestState === 'testing' ? (
                  <>
                    <MicOff className="w-4 h-4" />
                    <span>Stop Mic Test</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    <span>Test Microphone</span>
                  </>
                )}
              </button>
            </div>

            {micTestState === 'testing' && (
              <p className="text-sm text-[#0D9488] font-medium">
                Listening in {activeRecLocale}… Say something like &ldquo;Metformin 500mg&rdquo;
                or &ldquo;हाँ, सही है&rdquo;.
                {micTestInterim ? ` Hearing: "${micTestInterim}"` : ''}
              </p>
            )}

            {micTestTranscript && (
              <div className="text-sm text-[#15803D] dark:text-emerald-400 font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Recognized: &ldquo;{micTestTranscript}&rdquo;</span>
              </div>
            )}

            {micTestError && (
              <p className="text-sm text-[#DC2626] dark:text-red-400">{micTestError}</p>
            )}
          </div>
        </div>
      </section>

      {/* SMART REMINDER & DISTANCE-AWARE AUDIO SETTINGS */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <BellRing className="w-6 h-6 text-[#0D9488] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'स्मार्ट रिमाइंडर और आवाज़ अलर्ट सेटिंग्स'
                  : lang === 'hinglish'
                  ? 'Smart Reminder & Voice Alert Settings'
                  : 'Smart Reminder & Audio Alert Settings'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {lang === 'hi'
                  ? 'जब ऐप खुला हो तब घंटी के बाद बोलकर अलर्ट सुनाई देगा। ब्राउज़र बंद होने पर या फ़ोन साइलेंट/DND होने पर अलर्ट की गारंटी नहीं होती।'
                  : 'Plays a chime followed by spoken alerts while the app is open, where browser permissions allow. Does not override device silent mode, Do Not Disturb, or closed-browser restrictions.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              const res = await enableReminderAudio();
              setAudioStatusMsg(
                res.unlocked
                  ? lang === 'hi'
                    ? 'रिमाइंडर ऑडियो इस सत्र के लिए चालू हो गया है।'
                    : 'Reminder audio enabled for this browser session.'
                  : res.reason || 'Could not enable browser audio.'
              );
            }}
            className={`min-h-[52px] px-4 rounded-xl font-semibold text-sm inline-flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors ${
              audioUnlocked
                ? 'bg-[#15803D] text-white'
                : 'bg-[#0D9488] text-white hover:bg-teal-700'
            }`}
          >
            <Volume2 className="w-4 h-4" />
            <span>
              {audioUnlocked
                ? lang === 'hi'
                  ? 'ऑडियो सक्रिय है'
                  : 'Reminder Audio Enabled'
                : lang === 'hi'
                ? 'रिमाइंडर ऑडियो चालू करें'
                : 'Enable Reminder Audio'}
            </span>
          </button>
        </div>

        {audioStatusMsg && (
          <p className="text-sm font-medium text-[#0D9488] dark:text-teal-400 bg-teal-50/70 dark:bg-teal-950/30 rounded-xl px-4 py-2.5">
            {audioStatusMsg}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'hi' ? 'रिमाइंडर में बोलकर अलर्ट सुनाएँ' : 'Spoken Reminder Voice Alerts'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'घंटी बजने के बाद दवाई का नाम और खुराक बोलकर सुनाई देगी'
                  : 'Speaks the medication alert aloud right after the reminder chime'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.spokenReminderEnabled !== false}
              onChange={(e) => onUpdatePrefs({ spokenReminderEnabled: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>

          <label className="min-h-[64px] p-4 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-[#0D9488]" />
                <span>
                  {lang === 'hi'
                    ? 'लॉक-स्क्रीन पर दवाई का नाम छिपाएँ'
                    : 'Hide Medicine Details on Lock-Screen Notifications'}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'hi'
                  ? 'गोपनीयता के लिए नोटिफिकेशन में केवल सामान्य अलर्ट दिखेगा (डिफ़ॉल्ट चालू)'
                  : 'Privacy default: system notifications show a generic reminder until unlocked'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={prefs.privacyHideLockscreenDetails !== false}
              onChange={(e) => onUpdatePrefs({ privacyHideLockscreenDetails: e.target.checked })}
              className="w-6 h-6 accent-[#0D9488] shrink-0"
            />
          </label>
        </div>

        {/* Volume & Speech Speed */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="space-y-2">
            <div className="flex justify-between text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>{lang === 'hi' ? 'घंटी की आवाज़' : 'Chime Volume'}</span>
              <span className="tabular-nums text-[#0D9488]">
                {Math.round((prefs.chimeVolume ?? 0.85) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="1"
              step="0.05"
              value={prefs.chimeVolume ?? 0.85}
              onChange={(e) => onUpdatePrefs({ chimeVolume: Number(e.target.value) })}
              className="w-full accent-[#0D9488] cursor-pointer"
            />
          </label>

          <label className="space-y-2">
            <div className="flex justify-between text-sm font-semibold text-slate-800 dark:text-slate-200">
              <span>{lang === 'hi' ? 'बोलने की आवाज़' : 'Speech Volume'}</span>
              <span className="tabular-nums text-[#0D9488]">
                {Math.round((prefs.speechVolume ?? 0.95) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.2"
              max="1"
              step="0.05"
              value={prefs.speechVolume ?? 0.95}
              onChange={(e) => onUpdatePrefs({ speechVolume: Number(e.target.value) })}
              className="w-full accent-[#0D9488] cursor-pointer"
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'hi' ? 'बोलने की गति' : 'Speech Clarity Speed'}
            </span>
            <select
              value={String(prefs.speechRate ?? 0.92)}
              onChange={(e) => onUpdatePrefs({ speechRate: Number(e.target.value) })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value="0.8">Slow &amp; Clear (0.8x)</option>
              <option value="0.92">Normal Elderly-Friendly (0.92x)</option>
              <option value="1.05">Slightly Faster (1.05x)</option>
            </select>
          </label>
        </div>

        {/* Repeat & Snooze Configuration */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <label className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'hi' ? 'दोहराव अंतराल' : 'Repeat Interval'}
            </span>
            <select
              value={prefs.reminderRepeatIntervalMinutes ?? 5}
              onChange={(e) =>
                onUpdatePrefs({
                  reminderRepeatIntervalMinutes: Number(e.target.value) as RepeatIntervalMinutes,
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value={2}>Every 2 minutes</option>
              <option value={5}>Every 5 minutes</option>
              <option value={10}>Every 10 minutes</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'hi' ? 'अधिकतम दोहराव' : 'Maximum Repeat Alerts'}
            </span>
            <select
              value={prefs.reminderMaxRepeats ?? 3}
              onChange={(e) => onUpdatePrefs({ reminderMaxRepeats: Number(e.target.value) })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value={0}>No repeats (Alert once)</option>
              <option value={2}>Up to 2 repeats</option>
              <option value={3}>Up to 3 repeats</option>
              <option value={5}>Up to 5 repeats</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
              {lang === 'hi' ? 'स्नूज़ अवधि' : 'Default Snooze Duration'}
            </span>
            <select
              value={prefs.snoozeDurationMinutes ?? 10}
              onChange={(e) =>
                onUpdatePrefs({
                  snoozeDurationMinutes: Number(e.target.value) as SnoozeDurationMinutes,
                })
              }
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
            </select>
          </label>
        </div>

        {/* Mandatory Reminder Testing & Permission Controls */}
        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Reminder Testing &amp; Browser Permissions
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={notifPermission === 'unsupported'}
              onClick={() => void requestNotificationPermission()}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <BellRing className="w-4 h-4 text-[#0D9488]" />
              <span>
                {notifPermission === 'granted'
                  ? 'Browser Notifications: Enabled'
                  : notifPermission === 'denied'
                  ? 'Browser Notifications: Blocked in Browser'
                  : notifPermission === 'unsupported'
                  ? 'Browser Notifications: Unsupported'
                  : 'Enable Browser Notifications'}
              </span>
            </button>

            <button
              type="button"
              onClick={triggerTestPopup}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <BellRing className="w-4 h-4 text-[#0D9488]" />
              <span>Test Popup</span>
            </button>

            <button
              type="button"
              onClick={() => void triggerTestSound()}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Volume2 className="w-4 h-4 text-[#0D9488]" />
              <span>Test Notification Sound</span>
            </button>

            <button
              type="button"
              onClick={triggerTestVoice}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Volume2 className="w-4 h-4 text-[#0D9488]" />
              <span>Test Spoken Reminder</span>
            </button>

            <button
              type="button"
              onClick={triggerCompleteReminderNow}
              className="min-h-[48px] px-4 rounded-xl bg-[#0D9488] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-teal-700"
            >
              <Play className="w-4 h-4" />
              <span>Test Complete Reminder Now</span>
            </button>

            {scheduledDemoCountdownSec !== null ? (
              <button
                type="button"
                onClick={cancelScheduledDemoReminder}
                className="min-h-[48px] px-4 rounded-xl border border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm font-semibold inline-flex items-center gap-2"
              >
                <Clock className="w-4 h-4" />
                <span>Triggering in {scheduledDemoCountdownSec}s (Tap to Cancel)</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={scheduleDemoReminderIn30Seconds}
                className="min-h-[48px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] text-sm font-semibold inline-flex items-center gap-2 hover:bg-teal-50 dark:hover:bg-teal-950/50"
              >
                <Clock className="w-4 h-4" />
                <span>Schedule Demo Reminder in 30 Seconds</span>
              </button>
            )}
          </div>
        </div>

        {/* Honest Browser Limitations */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 p-4 flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300">
          <Info className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
          <p>
            <strong>How browser reminders work:</strong> VoiceCare checks schedules every 5 seconds
            and triggers popups, chimes, and spoken alerts while the app is open and browser audio
            is permitted. Reminders are not guaranteed when the browser is closed, the phone is
            locked/suspended by the OS, or silent/Do Not Disturb mode is active—even if installed as
            a PWA. Reliable closed-app alarms require native mobile local notifications or a push
            notification backend.
          </p>
        </div>

        {/* Development-Only Diagnostics (Zero PHI) */}
        {import.meta.env.DEV && (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Dev Reminder Diagnostics (Session-Only · No PHI Persisted)
            </div>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div>
                <dt className="text-slate-500">Current local time</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.currentLocalTime}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Next scheduled reminder</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.nextScheduledReminderLabel}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Scheduler running</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.schedulerRunning ? 'Active (5s poll)' : 'Stopped'} · Queue:{' '}
                  {diagnostics.queueLength}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last schedule check</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                  {diagnostics.lastCheckAt ?? 'Not yet run'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last triggered reminder ID</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                  {diagnostics.lastTriggeredReminderId ?? 'None'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Notification permission</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.notificationPermission}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Audio activation status</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.audioStatus}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Speech synthesis</dt>
                <dd className="font-mono font-semibold text-slate-900 dark:text-white">
                  {diagnostics.speechSynthesisAvailable
                    ? `Available (${diagnostics.speechVoiceCount} voices)`
                    : 'Unavailable'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Last reminder error</dt>
                <dd className="font-mono font-semibold text-[#DC2626] dark:text-red-400 truncate">
                  {diagnostics.lastError ?? 'None'}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </section>

      {/* INTERACTIVE VOICE COMMAND CARDS (Grouped by Purpose, with Listen Option) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <Mic className="w-6 h-6 text-[#0D9488]" />
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'hi'
                ? 'आप क्या बोल सकते हैं (उदाहरण सुनें)'
                : lang === 'hinglish'
                ? 'Voice Commands Guide (Examples Sunein)'
                : 'Interactive Voice Command Guide'}
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {lang === 'hi'
              ? 'किसी भी उदाहरण को सुनने के लिए "सुनें" दबाएँ। सभी कमांड लिखकर भी चलाए जा सकते हैं।'
              : lang === 'hinglish'
              ? 'Kisi bhi command ko sunne ke liye "Hear" dabayein. Sabhi commands type karke bhi chalaye ja sakte hain.'
              : 'Tap Hear on any card to listen to an example phrase. All commands work by voice or typing.'}
          </p>
        </div>

        <div className="space-y-6">
          {VOICE_COMMAND_GROUPS.map((group) => (
            <div key={group.groupTitle.en} className="space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {group.groupTitle[lang]}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {group.items.map((item) => {
                  const sampleText = item.phrase[lang];
                  return (
                    <div
                      key={item.title.en}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                          {item.title[lang]}
                        </div>
                        <div className="text-base font-medium text-slate-900 dark:text-white mt-0.5">
                          &ldquo;{sampleText}&rdquo;
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          voiceEngine.speak(sampleText, lang, {
                            localeOverride: prefs.speechLocaleOverride,
                            volume: prefs.speechVolume ?? 0.95,
                            rate: prefs.speechRate ?? 0.92,
                          })
                        }
                        aria-label={`Hear "${sampleText}"`}
                        className="min-h-[48px] px-3.5 rounded-xl border border-[#0D9488] text-[#0D9488] text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-teal-50 dark:hover:bg-teal-950/50 shrink-0 whitespace-nowrap"
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>{lang === 'hi' ? 'सुनें' : lang === 'hinglish' ? 'Sunein' : 'Hear'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ADVANCED SETTINGS (Collapsible so elderly Simple Mode stays calm) */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          aria-expanded={showAdvanced}
          className="w-full min-h-[64px] px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
        >
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {lang === 'hi'
                ? 'उन्नत सेटिंग्स (ब्राउज़र, बैकअप और डेटा)'
                : lang === 'hinglish'
                ? 'Advanced Settings (Browser, PWA & Data)'
                : 'Advanced Settings'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {lang === 'hi'
                ? 'ब्राउज़र क्षमताएँ, ऐप इंस्टॉल, डेटा निर्यात और रीसेट विकल्प'
                : lang === 'hinglish'
                ? 'Browser speech details, PWA install, JSON export aur reset controls'
                : 'Browser speech capabilities, PWA install, JSON backup, privacy, and data reset'}
            </p>
          </div>
          {showAdvanced ? (
            <ChevronUp className="w-6 h-6 text-slate-500 shrink-0" />
          ) : (
            <ChevronDown className="w-6 h-6 text-slate-500 shrink-0" />
          )}
        </button>

        {showAdvanced && (
          <div className="px-6 pb-6 pt-2 space-y-6 border-t border-slate-200 dark:border-slate-800">
            {/* Supported Recognition vs Browser Synthesis Voices */}
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {lang === 'hi'
                  ? 'बोलने और सुनने की भाषा क्षमताएँ'
                  : 'Voice Recognition vs. Browser Speech Voices'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                {lang === 'hi'
                  ? 'VoiceCare कमांड पहचान केवल English (en-IN), हिन्दी (hi-IN), और Hinglish के लिए समर्थित है। नीचे इस ब्राउज़र में पाए गए पढ़कर सुनाने वाले (Text-to-Speech) स्वर दिखाए गए हैं।'
                  : 'Command recognition is officially supported for English (en-IN), Hindi (hi-IN), and Hinglish. Read-aloud voices detected on this browser are listed separately below.'}
              </p>

              {browserIndianVoices.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  {lang === 'hi'
                    ? 'इस ब्राउज़र में केवल डिफ़ॉल्ट आवाज़ें मिलीं। असमर्थित क्षेत्रीय भाषाओं का दावा नहीं किया जाता।'
                    : 'Only default browser speech voices were detected on this device. VoiceCare does not claim unsupported regional recognition.'}
                </p>
              ) : (
                <div className="space-y-2">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                    {lang === 'hi'
                      ? 'वैकल्पिक ब्राउज़र पढ़कर सुनाने की भाषा चुनें:'
                      : 'Optional browser read-aloud voice locale override:'}
                  </label>
                  <select
                    value={prefs.speechLocaleOverride || ''}
                    onChange={(e) =>
                      onUpdatePrefs({
                        speechLocaleOverride: e.target.value || undefined,
                      })
                    }
                    className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
                  >
                    <option value="">
                      Auto ({LANGUAGE_META[prefs.language].recognitionLang})
                    </option>
                    {browserIndianVoices.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.nativeLabel} — {opt.label} ({opt.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* Browser Capabilities & PWA Install */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {isOnline ? (
                    <Wifi className="w-5 h-5 text-[#15803D]" />
                  ) : (
                    <WifiOff className="w-5 h-5 text-[#D97706]" />
                  )}
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {lang === 'hi'
                      ? 'PWA, ऑफ़लाइन और ब्राउज़र स्थिति'
                      : 'PWA, Offline & Browser Capabilities'}
                  </h3>
                </div>
                <PWAInstallButton compact />
              </div>

              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <dt className="text-slate-500 dark:text-slate-400">
                    {lang === 'hi' ? 'इंटरनेट स्थिति' : 'Connectivity'}
                  </dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {isOnline
                      ? lang === 'hi'
                        ? 'ऑनलाइन (मैनुअल और ब्राउज़र आवाज़ उपलब्ध)'
                        : 'Online (manual & browser voice available)'
                      : lang === 'hi'
                      ? 'ऑफ़लाइन (मैनुअल ट्रैकिंग स्थानीय रूप से चालू)'
                      : 'Offline (manual tracking works locally)'}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <dt className="text-slate-500 dark:text-slate-400">Web Speech Recognition</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {caps.recognitionSupported
                      ? lang === 'hi'
                        ? 'इस ब्राउज़र में समर्थित (इंटरनेट आवश्यक हो सकता है)'
                        : 'Supported in this browser (may require internet)'
                      : lang === 'hi'
                      ? 'समर्थित नहीं — मैनुअल बॉक्स का उपयोग करें'
                      : 'Not supported — use manual command input'}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <dt className="text-slate-500 dark:text-slate-400">Speech Synthesis</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {caps.synthesisSupported
                      ? lang === 'hi'
                        ? 'समर्थित'
                        : 'Supported'
                      : lang === 'hi'
                      ? 'समर्थित नहीं'
                      : 'Not supported'}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <dt className="text-slate-500 dark:text-slate-400">Secure Context (HTTPS / localhost)</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {caps.secureContext
                      ? lang === 'hi'
                        ? 'हाँ (माइक्रोफ़ोन अनुमत)'
                        : 'Yes (microphone allowed)'
                      : 'No (HTTPS or localhost required)'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Privacy, Export & Reset */}
            <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-[#0D9488]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {lang === 'hi' ? 'डेटा, गोपनीयता और सुरक्षा' : 'Data, Privacy & Medical Safety'}
                </h3>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">{t.disclaimer}</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">{t.reminderLimitation}</p>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleExport(prefs.activeScope)}
                  className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-5 h-5 text-[#0D9488]" />
                  <span>
                    {lang === 'hi'
                      ? 'JSON बैकअप डाउनलोड करें'
                      : `Export ${prefs.activeScope === 'demo' ? 'Demo' : 'Personal'} JSON`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onResetDemoData}
                  className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-5 h-5 text-[#0D9488]" />
                  <span>{t.actions.resetDemo}</span>
                </button>

                <button
                  type="button"
                  onClick={onRerunOnboarding}
                  className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {lang === 'hi' ? 'स्वागत गाइड फिर से देखें' : 'Reopen Onboarding'}
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmDeletePersonal(true)}
                  className="min-h-[52px] px-4 rounded-xl border border-red-300 dark:border-red-800 text-[#DC2626] dark:text-red-400 font-semibold inline-flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="w-5 h-5" />
                  <span>
                    {lang === 'hi' ? 'व्यक्तिगत डेटा हटाएँ' : 'Delete All Personal Data'}
                  </span>
                </button>
              </div>

              {exportMessage && (
                <p className="text-sm font-medium text-[#15803D] dark:text-emerald-400">
                  {exportMessage}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Delete All Personal Data Confirmation */}
      {confirmDeletePersonal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="delete-all-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="space-y-2">
              <h3
                id="delete-all-title"
                className="text-xl font-bold text-slate-900 dark:text-white"
              >
                {lang === 'hi' ? 'सभी व्यक्तिगत डेटा हटाएँ?' : 'Delete All Personal Data?'}
              </h3>
              <p className="text-base text-slate-600 dark:text-slate-300">
                {lang === 'hi'
                  ? 'इससे इस ब्राउज़र से आपकी सभी व्यक्तिगत दवाइयाँ और खुराक रिकॉर्ड हट जाएँगे। डेमो डेटा सुरक्षित रहेगा।'
                  : 'This permanently removes all medicines and dose logs stored in Personal Mode on this browser. Demo Mode data is unaffected.'}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  onClearPersonalData();
                  setConfirmDeletePersonal(false);
                }}
                className="flex-1 min-h-[52px] rounded-xl bg-[#DC2626] text-white font-semibold hover:bg-red-700"
              >
                {lang === 'hi' ? 'सब हटाएँ' : 'Delete Everything'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeletePersonal(false)}
                className="min-h-[52px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold"
              >
                {t.voice.cancel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
