import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FlaskConical,
  Home,
  Mic,
  Moon,
  Pill,
  Sun,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  AppLanguage,
  ConversationSession,
  DataScope,
  DoseStatus,
  Medicine,
  NavTab,
  ScopedStoreData,
  UserPreferences,
} from './types/voicecare';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { createInitialConversationSession } from './services/ConversationService';
import { applyRefill, setAbsoluteStock } from './services/InventoryService';
import { LANGUAGE_META, STRINGS } from './services/LanguageService';
import { recordDoseAction, syncCourseCompletion } from './services/MedicationService';
import { buildSpokenReportSummary, generateMedicationReport } from './services/ReportService';
import {
  clearAllPersonalData,
  loadPreferences,
  loadScopeData,
  resetDemoStore,
  savePreferences,
  saveScopeData,
} from './services/StorageService';
import { voiceEngine } from './services/VoiceEngine';
import { ReminderProvider, useReminders } from './context/ReminderContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeDashboard } from './components/HomeDashboard';
import { PWAInstallButton } from './components/PWAInstallButton';
import { VoiceCareLogo } from './components/VoiceCareLogo';

const CaregiverView = React.lazy(() =>
  import('./components/CaregiverView').then((m) => ({ default: m.CaregiverView }))
);
const ManualMedicineModal = React.lazy(() =>
  import('./components/ManualMedicineModal').then((m) => ({ default: m.ManualMedicineModal }))
);
const MedicinesView = React.lazy(() =>
  import('./components/MedicinesView').then((m) => ({ default: m.MedicinesView }))
);
const OnboardingFlow = React.lazy(() =>
  import('./components/OnboardingFlow').then((m) => ({ default: m.OnboardingFlow }))
);
const ReportsHistoryView = React.lazy(() =>
  import('./components/ReportsHistoryView').then((m) => ({ default: m.ReportsHistoryView }))
);
const SettingsGuideView = React.lazy(() =>
  import('./components/SettingsGuideView').then((m) => ({ default: m.SettingsGuideView }))
);

const LazyViewFallback: React.FC<{ onReturnHome?: () => void }> = ({ onReturnHome }) => {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setTimedOut(true), 6000);
    return () => window.clearTimeout(id);
  }, []);

  if (!timedOut) {
    return (
      <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
        Loading view…
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4">
      <p className="text-base font-semibold text-slate-900 dark:text-white">
        This view is taking longer than expected on your connection.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[48px] px-5 rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
        >
          Retry Loading
        </button>
        {onReturnHome && (
          <button
            type="button"
            onClick={onReturnHome}
            className="min-h-[48px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Back to Dashboard
          </button>
        )}
      </div>
    </div>
  );
};

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [store, setStore] = useState<ScopedStoreData>(() => {
    const loaded = loadScopeData(prefs.activeScope);
    return { ...loaded, medicines: syncCourseCompletion(loaded.medicines) };
  });
  const [toastMessage, setToastMessage] = useState<string>('');
  const didMountPrefsRef = useRef(false);

  // Sync dark mode and textScale classes on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (prefs.theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');

    root.classList.remove('vc-scale-standard', 'vc-scale-large', 'vc-scale-xlarge');
    root.classList.add(`vc-scale-${prefs.textScale || 'standard'}`);
  }, [prefs.theme, prefs.textScale]);

  // Persist preferences only after user changes (avoid redundant sync write on initial startup)
  useEffect(() => {
    if (!didMountPrefsRef.current) {
      didMountPrefsRef.current = true;
      return;
    }
    savePreferences(prefs);
  }, [prefs]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(''), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const updatePrefs = useCallback((patch: Partial<UserPreferences>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const persistStore = useCallback(
    (next: ScopedStoreData, scopeOverride?: DataScope) => {
      const targetScope = scopeOverride ?? prefs.activeScope;
      setStore(next);
      saveScopeData(targetScope, next);
    },
    [prefs.activeScope]
  );

  const handleLogDose = useCallback(
    (
      slot: { medicineId: string; date: string; scheduledTime: string },
      status: 'taken' | 'skipped'
    ) => {
      const result = recordDoseAction(store.medicines, store.doses, slot, status);
      if (result.changed) {
        persistStore({
          ...store,
          medicines: result.medicines,
          doses: result.doses,
        });
        showToast(
          status === 'taken'
            ? 'Dose confirmed taken and stock updated.'
            : 'Dose marked as skipped.'
        );
      } else if (result.duplicateBlocked) {
        showToast('This scheduled dose was already logged.');
      }
      return { changed: result.changed, duplicateBlocked: result.duplicateBlocked };
    },
    [persistStore, showToast, store]
  );

  return (
    <ReminderProvider
      prefs={prefs}
      store={store}
      onLogDose={handleLogDose}
      onPersistStore={persistStore}
      onShowToast={showToast}
    >
      <VoiceCareShell
        prefs={prefs}
        store={store}
        toastMessage={toastMessage}
        setStore={setStore}
        setPrefs={setPrefs}
        updatePrefs={updatePrefs}
        persistStore={persistStore}
        handleLogDose={handleLogDose}
        showToast={showToast}
      />
    </ReminderProvider>
  );
}

interface VoiceCareShellProps {
  prefs: UserPreferences;
  store: ScopedStoreData;
  toastMessage: string;
  setStore: React.Dispatch<React.SetStateAction<ScopedStoreData>>;
  setPrefs: React.Dispatch<React.SetStateAction<UserPreferences>>;
  updatePrefs: (patch: Partial<UserPreferences>) => void;
  persistStore: (next: ScopedStoreData, scopeOverride?: DataScope) => void;
  handleLogDose: (
    slot: { medicineId: string; date: string; scheduledTime: string },
    status: 'taken' | 'skipped'
  ) => { changed: boolean; duplicateBlocked: boolean };
  showToast: (msg: string) => void;
}

function VoiceCareShell({
  prefs,
  store,
  toastMessage,
  setStore,
  setPrefs,
  updatePrefs,
  persistStore,
  handleLogDose,
  showToast,
}: VoiceCareShellProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [manualModalOpen, setManualModalOpen] = useState<boolean>(false);
  const [editingMedicine, setEditingMedicine] = useState<Medicine | null>(null);
  const [autoListenSignal, setAutoListenSignal] = useState<number>(0);
  const [conversationSession, setConversationSession] = useState<ConversationSession>(() =>
    createInitialConversationSession()
  );

  const isOnline = useOnlineStatus();
  const t = STRINGS[prefs.language];
  const {
    snoozeActiveReminder,
    dismissActiveReminder,
    triggerCompleteReminderNow,
    resetTransientReminderState,
  } = useReminders();

  const handleSwitchScope = useCallback(
    (newScope: DataScope) => {
      resetTransientReminderState();
      setConversationSession(createInitialConversationSession());
      const loaded = loadScopeData(newScope);
      const synced = { ...loaded, medicines: syncCourseCompletion(loaded.medicines) };
      setPrefs((prev) => ({ ...prev, activeScope: newScope }));
      setStore(synced);
      showToast(
        newScope === 'demo'
          ? 'Switched to Demo Mode (fictional data, isolated from personal records).'
          : 'Switched to Personal Mode.'
      );
    },
    [resetTransientReminderState, setPrefs, setStore, showToast]
  );

  const handleSaveMedicine = useCallback(
    (med: Medicine, isEdit = false) => {
      setStore((prevStore) => {
        if (!isEdit && prevStore.medicines.some((m) => m.id === med.id)) {
          return prevStore;
        }
        const nextMedicines = isEdit
          ? prevStore.medicines.map((m) => (m.id === med.id ? med : m))
          : [...prevStore.medicines, med];
        const nextStore = { ...prevStore, medicines: nextMedicines };
        saveScopeData(prefs.activeScope, nextStore);
        return nextStore;
      });
      setManualModalOpen(false);
      setEditingMedicine(null);
      showToast(isEdit ? `Updated ${med.name}.` : `Saved ${med.name} to your schedule.`);
    },
    [prefs.activeScope, setStore, showToast]
  );

  const handleCorrectDose = useCallback(
    (
      slot: { medicineId: string; date: string; scheduledTime: string },
      newStatus: DoseStatus
    ) => {
      const result = recordDoseAction(store.medicines, store.doses, slot, newStatus, {
        allowCorrection: true,
      });
      if (result.changed) {
        persistStore({
          ...store,
          medicines: result.medicines,
          doses: result.doses,
        });
        showToast('Dose record updated and stock reconciled.');
      }
    },
    [persistStore, showToast, store]
  );

  const handleRefillStock = useCallback(
    (medicineId: string, amount: number) => {
      const nextMedicines = store.medicines.map((m) =>
        m.id === medicineId ? applyRefill(m, amount) : m
      );
      persistStore({ ...store, medicines: nextMedicines });
      showToast(`Added +${amount} to medicine stock.`);
    },
    [persistStore, showToast, store]
  );

  const handleUpdateStock = useCallback(
    (medicineId: string, newStock: number) => {
      const nextMedicines = store.medicines.map((m) =>
        m.id === medicineId ? setAbsoluteStock(m, newStock) : m
      );
      persistStore({ ...store, medicines: nextMedicines });
      showToast(`Updated medicine stock to ${newStock}.`);
    },
    [persistStore, showToast, store]
  );

  const handleUpdateMedicineStatus = useCallback(
    (medicineId: string, status: Medicine['status']) => {
      const nextMedicines = store.medicines.map((m) =>
        m.id === medicineId ? { ...m, status } : m
      );
      persistStore({ ...store, medicines: nextMedicines });
      showToast(`Medicine marked as ${status}.`);
    },
    [persistStore, showToast, store]
  );

  const handleDeleteMedicine = useCallback(
    (medicineId: string) => {
      const nextMedicines = store.medicines.filter((m) => m.id !== medicineId);
      const nextDoses = store.doses.filter((d) => d.medicineId !== medicineId);
      persistStore({ ...store, medicines: nextMedicines, doses: nextDoses });
      showToast('Medicine removed.');
    },
    [persistStore, showToast, store]
  );

  const handleGlobalVoiceTap = useCallback(() => {
    setActiveTab('home');
    setAutoListenSignal((n) => n + 1);
  }, []);

  const handleResetDemoData = useCallback(() => {
    const fresh = resetDemoStore();
    resetTransientReminderState();
    if (prefs.activeScope === 'demo') {
      setStore(fresh);
      setConversationSession(createInitialConversationSession());
    }
    showToast('Demo data reset to initial fictional prescription records.');
  }, [prefs.activeScope, resetTransientReminderState, setStore, showToast]);

  const handleClearPersonalData = useCallback(() => {
    const empty = clearAllPersonalData();
    resetTransientReminderState();
    if (prefs.activeScope === 'personal') {
      setStore(empty);
      setConversationSession(createInitialConversationSession());
    }
    showToast('All personal medication data has been deleted from this device.');
  }, [prefs.activeScope, resetTransientReminderState, setStore, showToast]);

  const handleSpeakDailyReport = useCallback(() => {
    const report = generateMedicationReport(store.medicines, store.doses, { period: 'weekly' });
    const summary = buildSpokenReportSummary(report, prefs.language);
    voiceEngine.speak(summary, prefs.language, {
      localeOverride: prefs.speechLocaleOverride,
      volume: prefs.speechVolume ?? 0.95,
      rate: prefs.speechRate ?? 0.92,
    });
    showToast(summary);
  }, [
    prefs.language,
    prefs.speechLocaleOverride,
    prefs.speechRate,
    prefs.speechVolume,
    showToast,
    store.doses,
    store.medicines,
  ]);

  // Optional onboarding flow if explicitly reopened from Settings
  if (!prefs.onboardingCompleted) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center bg-[#F8FAFC] dark:bg-slate-950 text-sm text-slate-600 dark:text-slate-300">
            Loading VoiceCare…
          </div>
        }
      >
        <OnboardingFlow
          language={prefs.language}
          onSelectLanguage={(lang) => updatePrefs({ language: lang })}
          onComplete={(chosenScope) => {
            const loaded = loadScopeData(chosenScope);
            setStore({ ...loaded, medicines: syncCourseCompletion(loaded.medicines) });
            updatePrefs({ onboardingCompleted: true, activeScope: chosenScope });
          }}
        />
      </Suspense>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'medicines', label: t.nav.medicines, icon: Pill },
    { id: 'reports', label: t.nav.reports, icon: BarChart3 },
    { id: 'caregiver', label: t.nav.caregiver, icon: Users },
    { id: 'settings', label: t.nav.settings, icon: BookOpen },
  ];

  return (
    <div className="min-h-screen min-h-dvh overflow-x-hidden bg-[#F8FAFC] dark:bg-slate-950 text-[#0F172A] dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar Navigation */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-5 justify-between no-print">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2">
            <VoiceCareLogo size={42} />
            <div className="min-w-0">
              <div className="text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                VoiceCare
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Voice-first medication care
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleGlobalVoiceTap}
            className="w-full min-h-[52px] px-4 rounded-xl bg-[#0D9488] text-white font-semibold flex items-center justify-center gap-2 hover:bg-teal-700 transition-colors"
          >
            <Mic className="w-5 h-5 shrink-0" />
            <span>
              {prefs.language === 'hi'
                ? 'बोलकर बात करें'
                : prefs.language === 'hinglish'
                ? 'Bolkar Baat Karein'
                : 'Speak to VoiceCare'}
            </span>
          </button>

          <nav aria-label="Main navigation" className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[52px] px-4 rounded-xl flex items-center gap-3 text-base font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-50 dark:bg-teal-950/60 text-[#0D9488] dark:text-teal-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          {/* Quick Scope Toggle */}
          <button
            type="button"
            onClick={() =>
              handleSwitchScope(prefs.activeScope === 'demo' ? 'personal' : 'demo')
            }
            className={`w-full min-h-[48px] px-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between gap-2 transition-colors ${
              prefs.activeScope === 'demo'
                ? 'border-[#0D9488] bg-teal-50 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-[#0D9488]" />
              <span>{prefs.activeScope === 'demo' ? 'Demo Mode' : 'Personal Mode'}</span>
            </span>
            <span className="text-xs text-[#0D9488]">Switch</span>
          </button>

          {/* Language & Theme Compact Row */}
          <div className="flex items-center gap-2">
            <select
              aria-label="Select language"
              value={prefs.language}
              onChange={(e) =>
                updatePrefs({
                  language: e.target.value as AppLanguage,
                  speechLocaleOverride: undefined,
                })
              }
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
            >
              <option value="en">{LANGUAGE_META.en.nativeLabel}</option>
              <option value="hi">{LANGUAGE_META.hi.nativeLabel}</option>
              <option value="hinglish">{LANGUAGE_META.hinglish.nativeLabel}</option>
            </select>

            <button
              type="button"
              onClick={() =>
                updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
              }
              aria-label="Toggle light or dark theme"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {prefs.theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>

          <PWAInstallButton compact />
        </div>
      </aside>

      {/* Mobile Compact Header (≤56px) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 pt-safe no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <VoiceCareLogo size={32} />
          <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            VoiceCare
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleGlobalVoiceTap}
            aria-label="Tap to speak to VoiceCare"
            className="min-h-[40px] px-3 rounded-lg bg-[#0D9488] text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-teal-700"
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>{prefs.language === 'hi' ? 'बोलें' : 'Speak'}</span>
          </button>

          <select
            aria-label="Language"
            value={prefs.language}
            onChange={(e) =>
              updatePrefs({
                language: e.target.value as AppLanguage,
                speechLocaleOverride: undefined,
              })
            }
            className="min-h-[40px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-white"
          >
            <option value="en">EN</option>
            <option value="hi">हिन्दी</option>
            <option value="hinglish">Hinglish</option>
          </select>

          <button
            type="button"
            onClick={() =>
              updatePrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })
            }
            aria-label="Toggle theme"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            {prefs.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-68 pb-24 lg:pb-10">
        {!isOnline && (
          <div className="bg-amber-600 text-white px-4 py-2 text-sm font-medium flex items-center justify-center gap-2 no-print">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Offline Mode — Manual tracking works locally; browser speech recognition may require
              internet.
            </span>
          </div>
        )}

        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {activeTab === 'home' && (
            <HomeDashboard
              language={prefs.language}
              scope={prefs.activeScope}
              speakResponses={prefs.speakResponses}
              isOnline={isOnline}
              speechLocaleOverride={prefs.speechLocaleOverride}
              recognitionLocale={prefs.recognitionLocale}
              autoResumeListening={prefs.autoResumeListening}
              speechVolume={prefs.speechVolume}
              speechRate={prefs.speechRate}
              autoListenSignal={autoListenSignal}
              medicines={store.medicines}
              doses={store.doses}
              conversationSession={conversationSession}
              onConversationSessionChange={setConversationSession}
              onRecognitionLocaleChange={(loc) => updatePrefs({ recognitionLocale: loc })}
              onSaveMedicine={(med) => handleSaveMedicine(med, false)}
              onLogDose={handleLogDose}
              onUpdateStock={handleUpdateStock}
              onRefillStock={handleRefillStock}
              onSnoozeReminder={snoozeActiveReminder}
              onDismissReminder={dismissActiveReminder}
              onNavigate={setActiveTab}
              onChangeLanguage={(lang) =>
                updatePrefs({ language: lang, speechLocaleOverride: undefined })
              }
              onOpenManualAdd={() => {
                setEditingMedicine(null);
                setManualModalOpen(true);
              }}
              onTriggerDemoReminder={triggerCompleteReminderNow}
              onSwitchScope={handleSwitchScope}
              onResetDemoData={handleResetDemoData}
              onSpeakDailyReport={handleSpeakDailyReport}
            />
          )}

          {activeTab !== 'home' && (
            <ErrorBoundary
              key={activeTab}
              compact
              fallbackTitle="This section could not load right now"
            >
              <Suspense fallback={<LazyViewFallback onReturnHome={() => setActiveTab('home')} />}>
                {activeTab === 'medicines' && (
                  <MedicinesView
                    language={prefs.language}
                    medicines={store.medicines}
                    onOpenAdd={() => {
                      setEditingMedicine(null);
                      setManualModalOpen(true);
                    }}
                    onEditMedicine={(med) => {
                      setEditingMedicine(med);
                      setManualModalOpen(true);
                    }}
                    onRefillMedicine={handleRefillStock}
                    onUpdateStatus={handleUpdateMedicineStatus}
                    onDeleteMedicine={handleDeleteMedicine}
                  />
                )}

                {activeTab === 'reports' && (
                  <ReportsHistoryView
                    language={prefs.language}
                    medicines={store.medicines}
                    doses={store.doses}
                    speechLocaleOverride={prefs.speechLocaleOverride}
                    onCorrectDose={handleCorrectDose}
                  />
                )}

                {activeTab === 'caregiver' && (
                  <CaregiverView
                    language={prefs.language}
                    medicines={store.medicines}
                    doses={store.doses}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsGuideView
                    prefs={prefs}
                    isOnline={isOnline}
                    onUpdatePrefs={updatePrefs}
                    onResetDemoData={handleResetDemoData}
                    onClearPersonalData={handleClearPersonalData}
                    onRerunOnboarding={() => updatePrefs({ onboardingCompleted: false })}
                  />
                )}
              </Suspense>
            </ErrorBoundary>
          )}
        </div>
      </main>

      {/* Mobile Bottom Navigation (5 tabs, safe-area compliant) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 pb-safe no-print"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                  active
                    ? 'text-[#0D9488] dark:text-teal-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] leading-tight truncate max-w-full">
                  {item.label.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Live Toast Feedback */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-md z-40 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-lg no-print"
        >
          {toastMessage}
        </div>
      )}

      {/* Manual Add / Edit Medicine Modal */}
      {manualModalOpen && (
        <Suspense fallback={null}>
          <ManualMedicineModal
            language={prefs.language}
            existingMedicine={editingMedicine}
            onSave={handleSaveMedicine}
            onClose={() => {
              setManualModalOpen(false);
              setEditingMedicine(null);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
