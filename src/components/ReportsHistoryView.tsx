import React, { useMemo, useState } from 'react';
import { Printer, Volume2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppLanguage,
  DoseRecord,
  DoseStatus,
  Medicine,
  ScheduledDoseSlot,
} from '../types/voicecare';
import { calculateDaysRemaining } from '../services/InventoryService';
import { formatStockUnit, formatTime12h, STRINGS } from '../services/LanguageService';
import { buildSpokenReportSummary, generateMedicationReport } from '../services/ReportService';
import { voiceEngine } from '../services/VoiceEngine';

interface ReportsHistoryViewProps {
  language: AppLanguage;
  medicines: Medicine[];
  doses: DoseRecord[];
  speechLocaleOverride?: string;
  onCorrectDose: (
    slot: { medicineId: string; date: string; scheduledTime: string },
    newStatus: DoseStatus
  ) => void;
}

export const ReportsHistoryView: React.FC<ReportsHistoryViewProps> = ({
  language,
  medicines,
  doses,
  speechLocaleOverride,
  onCorrectDose,
}) => {
  const [period, setPeriod] = useState<'weekly' | 'monthly'>('weekly');
  const [medicineFilterId, setMedicineFilterId] = useState<string>('all');
  const [correctionTarget, setCorrectionTarget] = useState<ScheduledDoseSlot | null>(null);
  const [selectedCorrectionStatus, setSelectedCorrectionStatus] = useState<DoseStatus>('taken');

  const t = STRINGS[language];

  const report = useMemo(
    () =>
      generateMedicationReport(medicines, doses, {
        period,
        medicineFilterId,
      }),
    [medicines, doses, period, medicineFilterId]
  );

  const spokenSummary = useMemo(
    () => buildSpokenReportSummary(report, language),
    [report, language]
  );

  const handleReadReport = () => {
    voiceEngine.speak(spokenSummary, language, { localeOverride: speechLocaleOverride });
  };

  const handlePrint = () => {
    window.print();
  };

  const activeMeds = medicines.filter((m) => m.status === 'active');

  return (
    <div className="space-y-6 print-container">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {language === 'hi' ? 'इतिहास और रिपोर्ट' : 'Medication History & Reports'}
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Deterministic calculations strictly from your confirmed medication records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <button
            type="button"
            onClick={handleReadReport}
            className="min-h-[52px] px-4 rounded-xl bg-[#0D9488] text-white font-semibold inline-flex items-center gap-2 hover:bg-teal-700 transition-colors whitespace-nowrap"
          >
            <Volume2 className="w-5 h-5" />
            <span>{language === 'hi' ? 'रिपोर्ट सुनें' : 'Read Report Aloud'}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold inline-flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Printer className="w-5 h-5 text-[#0D9488]" />
            <span>Print Summary</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setPeriod('weekly')}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors ${
              period === 'weekly'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => setPeriod('monthly')}
            className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors ${
              period === 'monthly'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Last 30 Days
          </button>
        </div>

        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
          <span>Medicine:</span>
          <select
            value={medicineFilterId}
            onChange={(e) => setMedicineFilterId(e.target.value)}
            className="min-h-[48px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-medium"
          >
            <option value="all">All Medicines</option>
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.strength}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Spoken Summary Text Card */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <p className="text-lg font-medium text-slate-900 dark:text-white">{spokenSummary}</p>

        {/* 4-column KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-sm text-slate-500 dark:text-slate-400">Confirmed Taken</div>
            <div className="text-3xl font-bold tabular-nums text-[#15803D] dark:text-emerald-400 mt-1">
              {report.takenCount}
            </div>
          </div>
          <div>
            <div className="text-sm text-slate-500 dark:text-slate-400">Skipped</div>
            <div className="text-3xl font-bold tabular-nums text-slate-700 dark:text-slate-200 mt-1">
              {report.skippedCount}
            </div>
          </div>
          <div>
            <div className="text-sm text-slate-500 dark:text-slate-400">Not Confirmed</div>
            <div className="text-3xl font-bold tabular-nums text-[#D97706] dark:text-amber-400 mt-1">
              {report.unconfirmedCount}
            </div>
          </div>
          <div>
            <div className="text-sm text-slate-500 dark:text-slate-400">Confirmed Rate</div>
            <div className="text-3xl font-bold tabular-nums text-[#0D9488] mt-1">
              {report.adherenceRatePercent !== null ? `${report.adherenceRatePercent}%` : '—'}
            </div>
          </div>
        </div>
      </section>

      {/* Recharts BarChart */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {period === 'weekly' ? 'Weekly Dose Overview' : 'Monthly Dose Overview'}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Daily counts of taken, skipped, and unconfirmed scheduled doses.
          </p>
        </div>

        {report.totalScheduledPastOrCurrent === 0 && report.upcomingCount === 0 ? (
          <p className="text-base text-slate-500 dark:text-slate-400 py-8 text-center">
            No scheduled medication data recorded in this timeframe yet.
          </p>
        ) : (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={report.dailySeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#CBD5E1" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="taken" name="Taken" stackId="a" fill="#15803D" radius={[0, 0, 0, 0]} />
                <Bar dataKey="skipped" name="Skipped" stackId="a" fill="#64748B" />
                <Bar
                  dataKey="unconfirmed"
                  name="Not confirmed"
                  stackId="a"
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Remaining Supply Overview */}
      {activeMeds.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Remaining Medicine Supply
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {activeMeds.map((med) => {
              const days = calculateDaysRemaining(med);
              return (
                <div
                  key={med.id}
                  className="py-3 flex flex-wrap items-center justify-between gap-3 text-base"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {med.name} {med.strength}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {' · '}
                      {med.scheduledTimes.length}× daily
                    </span>
                  </div>
                  <div className="tabular-nums font-semibold text-slate-900 dark:text-white">
                    {med.availableStock} {formatStockUnit(med.stockUnit, language)}
                    {days !== null && (
                      <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
                        {' '}
                        (~{days} days left)
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Daily Medication History Log with Correction Option */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Detailed Dose History
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            You can correct any logged entry with explicit confirmation. Stock automatically
            adjusts when correcting a taken dose.
          </p>
        </div>

        {report.slots.length === 0 ? (
          <p className="text-base text-slate-500 dark:text-slate-400 py-4">
            No dose entries in this timeframe.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm sm:text-base">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-sm">
                  <th className="py-3 pr-4 font-semibold">Date</th>
                  <th className="py-3 pr-4 font-semibold">Time</th>
                  <th className="py-3 pr-4 font-semibold">Medicine</th>
                  <th className="py-3 pr-4 font-semibold">Status</th>
                  <th className="py-3 text-right font-semibold no-print">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.slots.slice(0, 40).map((slot) => (
                  <tr key={slot.id}>
                    <td className="py-3 pr-4 tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {slot.date}
                    </td>
                    <td className="py-3 pr-4 tabular-nums font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {formatTime12h(slot.scheduledTime, language)}
                    </td>
                    <td className="py-3 pr-4 text-slate-900 dark:text-white">
                      {slot.medicine.name}{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        {slot.medicine.strength}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-semibold whitespace-nowrap">
                      <span
                        className={
                          slot.state === 'taken'
                            ? 'text-[#15803D] dark:text-emerald-400'
                            : slot.state === 'unconfirmed'
                            ? 'text-[#D97706] dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }
                      >
                        {t.status[slot.state]}
                      </span>
                    </td>
                    <td className="py-3 text-right no-print">
                      <button
                        type="button"
                        onClick={() => {
                          setCorrectionTarget(slot);
                          setSelectedCorrectionStatus(slot.state === 'taken' ? 'skipped' : 'taken');
                        }}
                        className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        Correct
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dose Correction Confirmation Modal */}
      {correctionTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="correct-dose-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div>
              <h3 id="correct-dose-title" className="text-xl font-bold text-slate-900 dark:text-white">
                Confirm Dose Correction
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                {correctionTarget.medicine.name} · {correctionTarget.date} at{' '}
                {formatTime12h(correctionTarget.scheduledTime, language)}
              </p>
            </div>

            <div className="space-y-2">
              {(['taken', 'skipped', 'unconfirmed'] as DoseStatus[]).map((st) => (
                <label
                  key={st}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="dose-correction"
                    checked={selectedCorrectionStatus === st}
                    onChange={() => setSelectedCorrectionStatus(st)}
                    className="w-5 h-5 accent-[#0D9488]"
                  />
                  <span className="font-medium text-slate-900 dark:text-white">
                    {st === 'taken'
                      ? 'Mark as Taken (deducts stock if not yet deducted)'
                      : st === 'skipped'
                      ? 'Mark as Skipped (restores stock if previously taken)'
                      : 'Reset to Not Confirmed (restores stock if previously taken)'}
                  </span>
                </label>
              ))}
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  onCorrectDose(
                    {
                      medicineId: correctionTarget.medicine.id,
                      date: correctionTarget.date,
                      scheduledTime: correctionTarget.scheduledTime,
                    },
                    selectedCorrectionStatus
                  );
                  setCorrectionTarget(null);
                }}
                className="flex-1 min-h-[52px] rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
              >
                Save Correction
              </button>
              <button
                type="button"
                onClick={() => setCorrectionTarget(null)}
                className="min-h-[52px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
