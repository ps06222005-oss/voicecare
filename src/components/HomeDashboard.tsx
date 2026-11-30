import React from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  FlaskConical,
  Package,
  Plus,
  RotateCcw,
  SkipForward,
  Volume2,
} from 'lucide-react';
import {
  AppLanguage,
  ConversationSession,
  DataScope,
  DoseRecord,
  Medicine,
  NavTab,
  RecognitionLocaleOption,
  ScheduledDoseSlot,
} from '../types/voicecare';
import { calculateDaysRemaining, getStockHealth } from '../services/InventoryService';
import {
  formatMealInstruction,
  formatStockUnit,
  formatTime12h,
  getGreeting,
  STRINGS,
} from '../services/LanguageService';
import {
  getNextActionableSlot,
  getScheduleSlotsForDate,
  toLocalDateISO,
} from '../services/MedicationService';
import { VoiceAssistantPanel } from './VoiceAssistantPanel';

interface HomeDashboardProps {
  language: AppLanguage;
  scope: DataScope;
  speakResponses: boolean;
  isOnline: boolean;
  speechLocaleOverride?: string;
  recognitionLocale?: RecognitionLocaleOption;
  autoResumeListening?: boolean;
  speechVolume?: number;
  speechRate?: number;
  autoListenSignal?: number;
  medicines: Medicine[];
  doses: DoseRecord[];
  conversationSession: ConversationSession;
  onConversationSessionChange: (session: ConversationSession) => void;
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
  onTriggerDemoReminder: () => void;
  onSwitchScope: (scope: DataScope) => void;
  onResetDemoData: () => void;
  onSpeakDailyReport: () => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  language,
  scope,
  speakResponses,
  isOnline,
  speechLocaleOverride,
  recognitionLocale,
  autoResumeListening,
  speechVolume,
  speechRate,
  autoListenSignal,
  medicines,
  doses,
  conversationSession,
  onConversationSessionChange,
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
  onTriggerDemoReminder,
  onSwitchScope,
  onResetDemoData,
  onSpeakDailyReport,
}) => {
  const t = STRINGS[language];
  const todayISO = toLocalDateISO();
  const todaySlots = getScheduleSlotsForDate(medicines, doses, todayISO);
  const nextSlot = getNextActionableSlot(todaySlots);

  const takenCount = todaySlots.filter((s) => s.state === 'taken').length;
  const skippedCount = todaySlots.filter((s) => s.state === 'skipped').length;
  const unconfirmedCount = todaySlots.filter((s) => s.state === 'unconfirmed').length;
  const dueOrUpcomingCount = todaySlots.filter(
    (s) => s.state === 'due' || s.state === 'upcoming'
  ).length;
  const progressPct =
    todaySlots.length > 0 ? Math.round((takenCount / todaySlots.length) * 100) : 0;

  const activeMedicines = medicines.filter((m) => m.status === 'active');
  const lowStockMeds = activeMedicines.filter((m) => getStockHealth(m) !== 'sufficient');

  const renderSlotStatus = (slot: ScheduledDoseSlot) => {
    switch (slot.state) {
      case 'taken':
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#15803D] dark:text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{t.status.taken}</span>
          </span>
        );
      case 'due':
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D9488] dark:text-teal-400">
            <BellRing className="w-4 h-4 shrink-0" />
            <span>{t.status.due}</span>
          </span>
        );
      case 'skipped':
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 dark:text-slate-400">
            <SkipForward className="w-4 h-4 shrink-0" />
            <span>{t.status.skipped}</span>
          </span>
        );
      case 'unconfirmed':
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#D97706] dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t.status.unconfirmed}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400">
            <Clock className="w-4 h-4 shrink-0" />
            <span>{t.status.upcoming}</span>
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting + Quick Actions Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400 tabular-nums">
            {new Date().toLocaleDateString('en-IN', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            {' · '}
            {scope === 'demo' ? 'Demo Mode (Fictional Data)' : 'Personal Records'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {getGreeting(language)}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenManualAdd}
            className="min-h-[52px] px-4 rounded-xl bg-[#0D9488] text-white font-semibold inline-flex items-center gap-2 hover:bg-teal-700 transition-colors whitespace-nowrap"
          >
            <Plus className="w-5 h-5" />
            <span>{t.actions.addMedicine}</span>
          </button>

          <button
            type="button"
            onClick={onTriggerDemoReminder}
            disabled={activeMedicines.length === 0}
            className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <BellRing className="w-5 h-5 text-[#0D9488]" />
            <span>{t.actions.demoReminder}</span>
          </button>

          <button
            type="button"
            onClick={onSpeakDailyReport}
            className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-5 h-5 text-[#0D9488]" />
            <span>{language === 'hi' ? 'रिपोर्ट सुनें' : 'Speak Report'}</span>
          </button>
        </div>
      </div>

      {/* Demo Mode Controls Bar */}
      {scope === 'demo' ? (
        <section
          aria-label="Demo Mode Information"
          className="rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
              <FlaskConical className="w-5 h-5 text-[#0D9488] shrink-0" />
              <span>Demo Mode Active — Fictional Medication Data</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Demo records stay strictly separate from your personal records. Try speaking a new
              medicine, triggering a Demo Reminder, confirming a dose, checking updated stock, and
              asking for a weekly report.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetDemoData}
              className="min-h-[48px] px-4 rounded-xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-teal-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 text-[#0D9488]" />
              <span>{t.actions.resetDemo}</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchScope('personal')}
              className="min-h-[48px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-white whitespace-nowrap"
            >
              Switch to Personal
            </button>
          </div>
        </section>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm">
          <span className="text-slate-600 dark:text-slate-300">
            Want to test the full 2-minute workflow with sample fictional medicines first?
          </span>
          <button
            type="button"
            onClick={() => onSwitchScope('demo')}
            className="min-h-[44px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] font-semibold inline-flex items-center gap-2 hover:bg-teal-50 dark:hover:bg-teal-950/40 whitespace-nowrap"
          >
            <FlaskConical className="w-4 h-4" />
            <span>Open Demo Mode</span>
          </button>
        </div>
      )}

      {/* Primary Focal Anchor: Live Voice Assistant */}
      <VoiceAssistantPanel
        language={language}
        speakResponses={speakResponses}
        isOnline={isOnline}
        medicines={medicines}
        doses={doses}
        speechLocaleOverride={speechLocaleOverride}
        recognitionLocale={recognitionLocale}
        autoResumeListening={autoResumeListening}
        speechVolume={speechVolume}
        speechRate={speechRate}
        autoListenSignal={autoListenSignal}
        session={conversationSession}
        onSessionChange={onConversationSessionChange}
        onRecognitionLocaleChange={onRecognitionLocaleChange}
        onSaveMedicine={onSaveMedicine}
        onLogDose={onLogDose}
        onUpdateStock={onUpdateStock}
        onRefillStock={onRefillStock}
        onSnoozeReminder={onSnoozeReminder}
        onDismissReminder={onDismissReminder}
        onNavigate={onNavigate}
        onChangeLanguage={onChangeLanguage}
        onOpenManualAdd={onOpenManualAdd}
      />

      {/* Empty State for brand-new Personal Mode users */}
      {activeMedicines.length === 0 ? (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-teal-50 dark:bg-teal-950/50 flex items-center justify-center text-[#0D9488]">
            <Package className="w-7 h-7" />
          </div>
          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
              {language === 'hi'
                ? 'अभी कोई दवाई नहीं जोड़ी गई है'
                : language === 'hinglish'
                ? 'Abhi koi dawai add nahi hui hai'
                : 'No medicines scheduled yet'}
            </h2>
            <p className="text-base text-slate-600 dark:text-slate-400">
              Tap the microphone above and say &ldquo;Add a medicine&rdquo;, add your first
              prescription manually, or try Demo Mode with fictional sample medicines.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenManualAdd}
              className="min-h-[56px] px-6 rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700 transition-colors"
            >
              {t.actions.addMedicine}
            </button>
            <button
              type="button"
              onClick={() => onSwitchScope('demo')}
              className="min-h-[56px] px-6 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
            >
              Try Demo Mode
            </button>
          </div>
        </section>
      ) : (
        <>
          {/* 2-Column Overview Grid: Next Scheduled Medicine + Daily Progress & Stock Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Next Scheduled Medicine */}
            <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#0D9488]">
                  {language === 'hi' ? 'अगली निर्धारित दवाई' : 'Next Scheduled Medicine'}
                </p>
                {nextSlot ? (
                  <>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
                        {nextSlot.medicine.name}{' '}
                        <span className="font-normal text-slate-600 dark:text-slate-400">
                          {nextSlot.medicine.strength}
                        </span>
                      </h2>
                      <span className="text-xl font-bold tabular-nums text-[#0D9488]">
                        {formatTime12h(nextSlot.scheduledTime, language)}
                      </span>
                    </div>
                    <p className="text-base text-slate-600 dark:text-slate-300">
                      <span className="tabular-nums font-medium">
                        {nextSlot.medicine.quantityPerDose}{' '}
                        {formatStockUnit(nextSlot.medicine.stockUnit, language)}
                      </span>
                      {nextSlot.medicine.mealInstruction && (
                        <>
                          {' · '}
                          <span>
                            {formatMealInstruction(nextSlot.medicine.mealInstruction, language)}
                          </span>
                        </>
                      )}
                      {' · '}
                      <span className="tabular-nums">
                        Stock: {nextSlot.medicine.availableStock}{' '}
                        {formatStockUnit(nextSlot.medicine.stockUnit, language)}
                      </span>
                    </p>
                  </>
                ) : (
                  <div className="py-4 space-y-1">
                    <h2 className="text-2xl font-bold text-[#15803D] dark:text-emerald-400">
                      {language === 'hi'
                        ? 'आज की सभी खुराक पूरी हो गईं'
                        : 'All doses logged for today'}
                    </h2>
                    <p className="text-base text-slate-600 dark:text-slate-400">
                      Every scheduled dose for today has been confirmed or skipped.
                    </p>
                  </div>
                )}
              </div>

              {nextSlot && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      onLogDose(
                        {
                          medicineId: nextSlot.medicine.id,
                          date: nextSlot.date,
                          scheduledTime: nextSlot.scheduledTime,
                        },
                        'taken'
                      )
                    }
                    className="min-h-[56px] px-5 rounded-xl bg-[#15803D] text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-green-800 transition-colors"
                  >
                    <Check className="w-5 h-5" />
                    <span>{t.actions.markTaken}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onLogDose(
                        {
                          medicineId: nextSlot.medicine.id,
                          date: nextSlot.date,
                          scheduledTime: nextSlot.scheduledTime,
                        },
                        'skipped'
                      )
                    }
                    className="min-h-[56px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <SkipForward className="w-5 h-5 text-slate-500" />
                    <span>{t.actions.skip}</span>
                  </button>
                </div>
              )}
            </section>

            {/* Daily Progress & Low-Stock Summary */}
            <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {language === 'hi' ? 'आज की प्रगति' : "Today's Progress"}
                  </h2>
                  <span className="text-2xl font-bold tabular-nums text-[#0D9488]">
                    {takenCount}/{todaySlots.length}
                  </span>
                </div>

                <div
                  className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={progressPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full bg-[#0D9488] rounded-full transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>
                    <strong className="text-[#15803D] dark:text-emerald-400">{takenCount}</strong>{' '}
                    taken
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-slate-900 dark:text-white">{dueOrUpcomingCount}</strong>{' '}
                    due/upcoming
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    <strong className="text-[#D97706] dark:text-amber-400">
                      {unconfirmedCount}
                    </strong>{' '}
                    unconfirmed
                  </span>
                  {skippedCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        <strong>{skippedCount}</strong> skipped
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {language === 'hi' ? 'कम स्टॉक वाली दवाइयाँ' : 'Low-Stock Medicines'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('medicines')}
                    className="text-sm font-semibold text-[#0D9488] hover:underline"
                  >
                    Manage all
                  </button>
                </div>

                {lowStockMeds.length === 0 ? (
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    All active medicines currently have sufficient stock.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {lowStockMeds.map((med) => {
                      const daysLeft = calculateDaysRemaining(med);
                      const health = getStockHealth(med);
                      return (
                        <li
                          key={med.id}
                          className="flex items-center justify-between gap-3 text-sm"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 dark:text-white truncate block">
                              {med.name}
                            </span>
                            <span
                              className={`tabular-nums ${
                                health === 'out_of_stock'
                                  ? 'text-[#DC2626] dark:text-red-400 font-semibold'
                                  : 'text-[#D97706] dark:text-amber-400'
                              }`}
                            >
                              {med.availableStock} {med.stockUnit} left
                              {daysLeft !== null ? ` (~${daysLeft} days)` : ''}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate('medicines')}
                            className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            Refill
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Today's Complete Medication Schedule */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                  {language === 'hi' ? 'आज की दवाइयों की सूची' : "Today's Medication Schedule"}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Unconfirmed doses are never treated as definitely missed. Tap Taken or speak
                  &ldquo;I took my medicine&rdquo;.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="text-sm font-semibold text-[#0D9488] hover:underline whitespace-nowrap"
              >
                View full history →
              </button>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {todaySlots.map((slot) => {
                const isActionable = slot.state !== 'taken' && slot.state !== 'skipped';
                return (
                  <div
                    key={slot.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <div className="min-w-[84px] pt-0.5 text-base font-bold tabular-nums text-slate-900 dark:text-white">
                        {formatTime12h(slot.scheduledTime, language)}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold text-lg text-slate-900 dark:text-white">
                          {slot.medicine.name}{' '}
                          {slot.medicine.strength && (
                            <span className="font-normal text-slate-500 dark:text-slate-400">
                              {slot.medicine.strength}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
                          <span className="tabular-nums">
                            {slot.medicine.quantityPerDose}{' '}
                            {formatStockUnit(slot.medicine.stockUnit, language)}
                          </span>
                          {slot.medicine.mealInstruction && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {formatMealInstruction(slot.medicine.mealInstruction, language)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          {renderSlotStatus(slot)}
                        </div>
                      </div>
                    </div>

                    {isActionable ? (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onLogDose(
                              {
                                medicineId: slot.medicine.id,
                                date: slot.date,
                                scheduledTime: slot.scheduledTime,
                              },
                              'taken'
                            )
                          }
                          className="min-h-[52px] px-5 rounded-xl bg-[#15803D] text-white font-semibold inline-flex items-center gap-2 hover:bg-green-800 transition-colors whitespace-nowrap"
                        >
                          <Check className="w-5 h-5" />
                          <span>{t.actions.markTaken}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onLogDose(
                              {
                                medicineId: slot.medicine.id,
                                date: slot.date,
                                scheduledTime: slot.scheduledTime,
                              },
                              'skipped'
                            )
                          }
                          className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                        >
                          {t.actions.skip}
                        </button>
                      </div>
                    ) : (
                      <div className="text-sm text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {slot.record?.confirmedAt
                          ? `Logged ${new Date(slot.record.confirmedAt).toLocaleTimeString('en-IN', {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}`
                          : ''}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}

      {/* Honest Safety & Browser Limitation Notice */}
      <footer className="text-sm text-slate-500 dark:text-slate-400 space-y-1 pt-2">
        <p>{t.disclaimer}</p>
        <p>{t.reminderLimitation}</p>
      </footer>
    </div>
  );
};
