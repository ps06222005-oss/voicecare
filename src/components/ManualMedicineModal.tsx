import React, { useState } from 'react';
import { Check, Plus, Volume2, X } from 'lucide-react';
import {
  AppLanguage,
  DraftMedicine,
  MealInstruction,
  Medicine,
  StockUnit,
} from '../types/voicecare';
import {
  formatMealInstruction,
  formatStockUnit,
  formatTime12h,
  STRINGS,
} from '../services/LanguageService';
import {
  createEmptyDraft,
  createMedicineFromDraft,
  validateMedicineDraft,
} from '../services/MedicationService';
import { voiceEngine } from '../services/VoiceEngine';

interface ManualMedicineModalProps {
  language: AppLanguage;
  existingMedicine?: Medicine | null;
  onSave: (medicine: Medicine, isEdit: boolean) => void;
  onClose: () => void;
}

export const ManualMedicineModal: React.FC<ManualMedicineModalProps> = ({
  language,
  existingMedicine,
  onSave,
  onClose,
}) => {
  const isEdit = Boolean(existingMedicine);
  const [draft, setDraft] = useState<DraftMedicine>(() =>
    existingMedicine
      ? {
          name: existingMedicine.name,
          strength: existingMedicine.strength,
          quantityPerDose: existingMedicine.quantityPerDose,
          stockUnit: existingMedicine.stockUnit,
          frequency: existingMedicine.frequency,
          scheduledTimes: [...existingMedicine.scheduledTimes],
          mealInstruction: existingMedicine.mealInstruction,
          startDate: existingMedicine.startDate,
          durationDays: existingMedicine.durationDays,
          availableStock: existingMedicine.availableStock,
          notes: existingMedicine.notes,
        }
      : createEmptyDraft()
  );
  const [timeInput, setTimeInput] = useState<string>('08:00');
  const [step, setStep] = useState<'form' | 'confirm'>('form');
  const [validationError, setValidationError] = useState<string>('');
  const t = STRINGS[language];

  const handleAddTime = () => {
    if (!timeInput) return;
    setDraft((prev) => ({
      ...prev,
      scheduledTimes: Array.from(new Set([...prev.scheduledTimes, timeInput])).sort(),
    }));
  };

  const handleProceedToConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateMedicineDraft(draft);
    if (!check.valid) {
      const labels: Record<string, string> = {
        name: 'Medicine name',
        quantityPerDose: 'Quantity per dose',
        scheduledTimes: 'At least one exact scheduled time',
        availableStock: 'Available stock (0 or greater)',
      };
      setValidationError(
        `Please enter valid required prescription details: ${check.missingFields
          .map((f) => labels[f])
          .join(', ')}.`
      );
      return;
    }
    setValidationError('');
    setStep('confirm');
  };

  const handleConfirmSave = () => {
    if (existingMedicine) {
      const updated: Medicine = {
        ...existingMedicine,
        name: draft.name.trim(),
        strength: draft.strength.trim(),
        quantityPerDose: draft.quantityPerDose ?? existingMedicine.quantityPerDose,
        stockUnit: draft.stockUnit,
        scheduledTimes: Array.from(new Set(draft.scheduledTimes)).sort(),
        mealInstruction: draft.mealInstruction,
        startDate: draft.startDate,
        durationDays: draft.durationDays,
        availableStock: draft.availableStock ?? existingMedicine.availableStock,
        notes: draft.notes.trim(),
      };
      onSave(updated, true);
    } else {
      const created = createMedicineFromDraft(draft);
      onSave(created, false);
    }
  };

  const handleReadBack = () => {
    const times = draft.scheduledTimes.map((tm) => formatTime12h(tm, language)).join(', ');
    const text = `Please confirm: ${draft.name} ${draft.strength}, ${draft.quantityPerDose} ${formatStockUnit(draft.stockUnit, language)} per dose at ${times}, available stock ${draft.availableStock}.`;
    voiceEngine.speak(text, language);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-med-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-8 my-auto space-y-6 max-h-[92vh] max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="manual-med-modal-title"
              className="text-2xl font-bold text-slate-900 dark:text-white"
            >
              {isEdit
                ? 'Edit Medicine Details'
                : step === 'confirm'
                ? 'Confirm Before Saving'
                : t.actions.addMedicine}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Enter only the exact details from your prescription. VoiceCare never guesses timings
              or dosage.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 'form' ? (
          <form onSubmit={handleProceedToConfirm} className="space-y-5">
            {validationError && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-4 text-base text-amber-900 dark:text-amber-200">
                {validationError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Medicine Name *
                </span>
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder="e.g. Metformin"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Prescribed Strength (optional)
                </span>
                <input
                  type="text"
                  value={draft.strength}
                  onChange={(e) => setDraft({ ...draft, strength: e.target.value })}
                  placeholder="e.g. 500mg"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Quantity per Dose *
                </span>
                <input
                  type="number"
                  required
                  min="0.5"
                  step="0.5"
                  value={draft.quantityPerDose ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      quantityPerDose: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="e.g. 1"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Stock Unit *
                </span>
                <select
                  value={draft.stockUnit}
                  onChange={(e) =>
                    setDraft({ ...draft, stockUnit: e.target.value as StockUnit })
                  }
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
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
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                Exact Scheduled Times * (add each prescribed time)
              </span>
              <div className="flex flex-wrap gap-2">
                {draft.scheduledTimes.length === 0 ? (
                  <span className="text-sm text-slate-500 dark:text-slate-400">
                    No times added yet. Pick a time and click Add Time.
                  </span>
                ) : (
                  draft.scheduledTimes.map((tm) => (
                    <span
                      key={tm}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 text-sm font-semibold tabular-nums"
                    >
                      {formatTime12h(tm, language)}
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            scheduledTimes: draft.scheduledTimes.filter((tItem) => tItem !== tm),
                          })
                        }
                        aria-label={`Remove time ${tm}`}
                        className="hover:text-red-600"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </span>
                  ))
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="time"
                  value={timeInput}
                  onChange={(e) => setTimeInput(e.target.value)}
                  className="min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleAddTime}
                  className="min-h-[52px] px-4 rounded-xl border border-[#0D9488] text-[#0D9488] font-semibold inline-flex items-center gap-2 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                >
                  <Plus className="w-5 h-5" />
                  <span>Add Time</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Available Stock *
                </span>
                <input
                  type="number"
                  required
                  min="0"
                  value={draft.availableStock ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      availableStock: e.target.value !== '' ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="e.g. 30"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Meal Instruction (optional)
                </span>
                <select
                  value={draft.mealInstruction}
                  onChange={(e) =>
                    setDraft({ ...draft, mealInstruction: e.target.value as MealInstruction })
                  }
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                >
                  <option value="">Not specified</option>
                  <option value="before_food">Before food</option>
                  <option value="after_food">After food</option>
                  <option value="with_food">With food</option>
                  <option value="anytime">Anytime</option>
                </select>
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Start Date
                </span>
                <input
                  type="date"
                  value={draft.startDate}
                  onChange={(e) => setDraft({ ...draft, startDate: e.target.value })}
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Duration in Days (leave blank if ongoing)
                </span>
                <input
                  type="number"
                  min="1"
                  value={draft.durationDays ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      durationDays: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  placeholder="e.g. 30"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                Prescription Notes (optional)
              </span>
              <textarea
                rows={2}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Any doctor or pharmacist note…"
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            </label>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="submit"
                className="flex-1 min-h-[56px] rounded-xl bg-[#0D9488] text-white font-semibold hover:bg-teal-700 transition-colors"
              >
                Review & Confirm
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[56px] px-6 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {t.voice.cancel}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5">
            <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-base">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Medicine</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {draft.name} {draft.strength}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Dose</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {draft.quantityPerDose} {formatStockUnit(draft.stockUnit, language)}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Scheduled Times</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {draft.scheduledTimes.map((tm) => formatTime12h(tm, language)).join(', ')}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Meal Instruction</dt>
                <dd className="font-semibold text-slate-900 dark:text-white">
                  {formatMealInstruction(draft.mealInstruction, language)}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Available Stock</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {draft.availableStock} {formatStockUnit(draft.stockUnit, language)}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Start Date & Duration</dt>
                <dd className="font-semibold tabular-nums text-slate-900 dark:text-white">
                  {draft.startDate} · {draft.durationDays ? `${draft.durationDays} days` : 'Ongoing'}
                </dd>
              </div>
            </dl>

            <button
              type="button"
              onClick={handleReadBack}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 text-[#0D9488] font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-50 dark:hover:bg-teal-950/40"
            >
              <Volume2 className="w-5 h-5" />
              <span>{t.voice.readBack}</span>
            </button>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={handleConfirmSave}
                className="flex-1 min-h-[56px] rounded-xl bg-[#0D9488] text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-700 transition-colors"
              >
                <Check className="w-5 h-5" />
                <span>{t.voice.confirmSave}</span>
              </button>
              <button
                type="button"
                onClick={() => setStep('form')}
                className="min-h-[56px] px-6 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Back to Edit
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
