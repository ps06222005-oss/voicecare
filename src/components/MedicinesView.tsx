import React, { useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Edit3,
  PackagePlus,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { AppLanguage, Medicine } from '../types/voicecare';
import { calculateDaysRemaining, getStockHealth } from '../services/InventoryService';
import {
  formatMealInstruction,
  formatStockUnit,
  formatTime12h,
  STRINGS,
} from '../services/LanguageService';
import { getRemainingCourseDays } from '../services/MedicationService';

interface MedicinesViewProps {
  language: AppLanguage;
  medicines: Medicine[];
  onOpenAdd: () => void;
  onEditMedicine: (medicine: Medicine) => void;
  onRefillMedicine: (medicineId: string, addedAmount: number) => void;
  onUpdateStatus: (medicineId: string, status: Medicine['status']) => void;
  onDeleteMedicine: (medicineId: string) => void;
}

export const MedicinesView: React.FC<MedicinesViewProps> = ({
  language,
  medicines,
  onOpenAdd,
  onEditMedicine,
  onRefillMedicine,
  onUpdateStatus,
  onDeleteMedicine,
}) => {
  const [filter, setFilter] = useState<'active' | 'completed' | 'archived'>('active');
  const [refillTarget, setRefillTarget] = useState<Medicine | null>(null);
  const [refillQty, setRefillQty] = useState<string>('30');
  const [confirmAction, setConfirmAction] = useState<{
    type: 'delete' | 'archive';
    medicine: Medicine;
  } | null>(null);

  const t = STRINGS[language];
  const filtered = medicines.filter((m) => m.status === filter);

  const handleRefillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refillTarget) return;
    const amt = Number(refillQty);
    if (Number.isFinite(amt) && amt > 0) {
      onRefillMedicine(refillTarget.id, amt);
      setRefillTarget(null);
      setRefillQty('30');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            {t.nav.medicines}
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400">
            Manage prescribed schedules, remaining course duration, and medicine stock.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAdd}
          className="min-h-[56px] px-5 rounded-xl bg-[#0D9488] text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-700 transition-colors whitespace-nowrap"
        >
          <Plus className="w-5 h-5" />
          <span>{t.actions.addMedicine}</span>
        </button>
      </div>

      {/* Segmented Status Filter */}
      <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
        {(['active', 'completed', 'archived'] as const).map((tab) => {
          const count = medicines.filter((m) => m.status === tab).length;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`min-h-[44px] px-4 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                filter === tab
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)} ({count})
            </button>
          );
        })}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-3">
          <p className="text-lg font-semibold text-slate-900 dark:text-white">
            No {filter} medicines
          </p>
          <p className="text-base text-slate-600 dark:text-slate-400">
            {filter === 'active'
              ? 'Add a prescribed medicine using Voice Assistant or the Add Medicine button.'
              : `Medicines marked ${filter} will appear here.`}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((med) => {
            const health = getStockHealth(med);
            const daysLeft = calculateDaysRemaining(med);
            const remainingCourse = getRemainingCourseDays(med);

            return (
              <article
                key={med.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between space-y-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                        {med.name}{' '}
                        {med.strength && (
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            {med.strength}
                          </span>
                        )}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                        <span className="tabular-nums font-medium">
                          {med.quantityPerDose} {formatStockUnit(med.stockUnit, language)} per dose
                        </span>
                        {med.mealInstruction && (
                          <>
                            {' · '}
                            <span>{formatMealInstruction(med.mealInstruction, language)}</span>
                          </>
                        )}
                      </p>
                    </div>

                    {/* Explicit icon + text stock health status (never color alone) */}
                    <div
                      className={`inline-flex items-center gap-1.5 text-sm font-semibold shrink-0 ${
                        health === 'out_of_stock'
                          ? 'text-[#DC2626] dark:text-red-400'
                          : health === 'refill_soon'
                          ? 'text-[#D97706] dark:text-amber-400'
                          : 'text-[#15803D] dark:text-emerald-400'
                      }`}
                    >
                      {health === 'sufficient' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{t.status[health]}</span>
                    </div>
                  </div>

                  <dl className="grid grid-cols-2 gap-4 py-3 border-y border-slate-200 dark:border-slate-800 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Scheduled Times</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {med.scheduledTimes.map((tm) => formatTime12h(tm, language)).join(', ')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Available Stock</dt>
                      <dd className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {med.availableStock} {formatStockUnit(med.stockUnit, language)}
                        {daysLeft !== null && (
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            {' '}
                            (~{daysLeft}d)
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Start Date</dt>
                      <dd className="font-medium text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {med.startDate}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Course Duration</dt>
                      <dd className="font-medium text-slate-900 dark:text-white tabular-nums mt-0.5">
                        {med.durationDays === null
                          ? 'Ongoing'
                          : `${med.durationDays} days (${remainingCourse ?? 0}d left)`}
                      </dd>
                    </div>
                  </dl>

                  {med.notes && (
                    <p className="text-sm text-slate-600 dark:text-slate-400">Note: {med.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {med.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRefillTarget(med);
                        setRefillQty('30');
                      }}
                      className="min-h-[48px] px-4 rounded-xl bg-[#0D9488] text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-teal-700 transition-colors whitespace-nowrap"
                    >
                      <PackagePlus className="w-4 h-4" />
                      <span>{t.actions.refill}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onEditMedicine(med)}
                    className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>{t.actions.edit}</span>
                  </button>

                  {med.status === 'active' ? (
                    <button
                      type="button"
                      onClick={() => setConfirmAction({ type: 'archive', medicine: med })}
                      className="min-h-[48px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Archive className="w-4 h-4" />
                      <span>{t.actions.archive}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onUpdateStatus(med.id, 'active')}
                      className="min-h-[48px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Restore Active</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfirmAction({ type: 'delete', medicine: med })}
                    className="min-h-[48px] px-3 rounded-xl text-[#DC2626] dark:text-red-400 text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>{t.actions.delete}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Refill Modal */}
      {refillTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="refill-modal-title"
        >
          <form
            onSubmit={handleRefillSubmit}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5"
          >
            <div>
              <h3 id="refill-modal-title" className="text-xl font-bold text-slate-900 dark:text-white">
                Refill {refillTarget.name}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Current stock: {refillTarget.availableStock} {refillTarget.stockUnit}. Consult your
                doctor or pharmacist before refilling or changing any prescription.
              </p>
            </div>

            <label className="block space-y-1.5">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Quantity to Add ({refillTarget.stockUnit})
              </span>
              <input
                type="number"
                min="1"
                required
                value={refillQty}
                onChange={(e) => setRefillQty(e.target.value)}
                className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white tabular-nums"
              />
            </label>

            <div className="flex gap-3">
              <button
                type="submit"
                className="flex-1 min-h-[52px] rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700"
              >
                Add Stock
              </button>
              <button
                type="button"
                onClick={() => setRefillTarget(null)}
                className="min-h-[52px] px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog for Delete / Archive */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-action-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="space-y-2">
              <h3
                id="confirm-action-title"
                className="text-xl font-bold text-slate-900 dark:text-white"
              >
                {confirmAction.type === 'delete' ? 'Delete Medicine?' : 'Archive Medicine?'}
              </h3>
              <p className="text-base text-slate-600 dark:text-slate-300">
                {confirmAction.type === 'delete'
                  ? `Are you sure you want to permanently remove "${confirmAction.medicine.name}" from this list?`
                  : `Archiving "${confirmAction.medicine.name}" removes it from daily schedules while keeping past history intact.`}
              </p>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  if (confirmAction.type === 'delete') {
                    onDeleteMedicine(confirmAction.medicine.id);
                  } else {
                    onUpdateStatus(confirmAction.medicine.id, 'archived');
                  }
                  setConfirmAction(null);
                }}
                className={`flex-1 min-h-[52px] rounded-xl text-white font-semibold ${
                  confirmAction.type === 'delete'
                    ? 'bg-[#DC2626] hover:bg-red-700'
                    : 'bg-slate-900 dark:bg-slate-100 dark:text-slate-900 hover:bg-slate-800'
                }`}
              >
                {confirmAction.type === 'delete' ? 'Confirm Delete' : 'Confirm Archive'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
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
