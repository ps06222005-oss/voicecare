import {
  DoseRecord,
  DoseStatus,
  DraftMedicine,
  Medicine,
  ScheduledDoseSlot,
  ScheduleSlotState,
} from '../types/voicecare';
import { deductStockForDose, reverseStockDeduction } from './InventoryService';

export function toLocalDateISO(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDoseId(medicineId: string, date: string, scheduledTime: string): string {
  return `${medicineId}_${date}_${scheduledTime}`;
}

/**
 * Returns remaining days in a medicine's course, or null if ongoing (durationDays is null).
 */
export function getRemainingCourseDays(medicine: Medicine, todayDate: Date = new Date()): number | null {
  if (medicine.durationDays === null || medicine.durationDays <= 0) return null;
  const start = new Date(`${medicine.startDate}T00:00:00`);
  const today = new Date(`${toLocalDateISO(todayDate)}T00:00:00`);
  const elapsedDays = Math.floor((today.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  if (elapsedDays < 0) return medicine.durationDays;
  return Math.max(0, medicine.durationDays - elapsedDays);
}

/**
 * Checks if a medicine is scheduled to be active on a given YYYY-MM-DD date.
 * Archived, completed, and paused medicines are excluded from scheduling.
 */
export function isMedicineScheduledOnDate(medicine: Medicine, dateISO: string): boolean {
  if (medicine.status !== 'active') return false;
  if (dateISO < medicine.startDate) return false;
  if (medicine.durationDays !== null && medicine.durationDays > 0) {
    const start = new Date(`${medicine.startDate}T00:00:00`);
    const target = new Date(`${dateISO}T00:00:00`);
    const diffDays = Math.floor((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays >= medicine.durationDays) return false;
  }
  return medicine.scheduledTimes.length > 0;
}

/**
 * Normalizes 24h ("08:00") or 12h ("8:00 AM", "9:30 pm") time strings to "HH:mm".
 */
export function normalizeTime24h(rawTime: string): string {
  const trimmed = rawTime.trim();
  const m12 = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = Number(m12[2] ?? '0');
    const period = m12[3].toLowerCase();
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    return `${String(Math.min(23, Math.max(0, h))).padStart(2, '0')}:${String(Math.min(59, Math.max(0, min))).padStart(2, '0')}`;
  }
  const m24 = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (m24) {
    const h = Math.min(23, Math.max(0, Number(m24[1])));
    const min = Math.min(59, Math.max(0, Number(m24[2])));
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  return trimmed;
}

/**
 * Converts "HH:mm" (or 12h time like "8:00 AM") to minutes since midnight.
 */
export function timeToMinutes(timeStr: string): number {
  const normalized = normalizeTime24h(timeStr);
  const [h, m] = normalized.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/**
 * Generates deterministic sorted schedule slots for a specific date.
 * Never interprets an unconfirmed past dose as "definitely missed" — marks it "unconfirmed".
 */
export function getScheduleSlotsForDate(
  medicines: Medicine[],
  doses: DoseRecord[],
  dateISO: string,
  now: Date = new Date()
): ScheduledDoseSlot[] {
  const todayISO = toLocalDateISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const doseMap = new Map<string, DoseRecord>();
  for (const d of doses) {
    doseMap.set(d.id, d);
  }

  const slots: ScheduledDoseSlot[] = [];

  for (const med of medicines) {
    if (!isMedicineScheduledOnDate(med, dateISO)) continue;
    const uniqueTimes = Array.from(new Set(med.scheduledTimes)).sort();

    for (const scheduledTime of uniqueTimes) {
      const id = buildDoseId(med.id, dateISO, scheduledTime);
      const record = doseMap.get(id) ?? null;

      let state: ScheduleSlotState;
      if (record && record.status === 'taken') {
        state = 'taken';
      } else if (record && record.status === 'skipped') {
        state = 'skipped';
      } else if (dateISO < todayISO) {
        state = 'unconfirmed';
      } else if (dateISO > todayISO) {
        state = 'upcoming';
      } else {
        const slotMin = timeToMinutes(scheduledTime);
        if (nowMinutes >= slotMin - 15 && nowMinutes <= slotMin + 60) {
          state = 'due';
        } else if (nowMinutes > slotMin + 60) {
          state = 'unconfirmed';
        } else {
          state = 'upcoming';
        }
      }

      slots.push({
        id,
        medicine: med,
        date: dateISO,
        scheduledTime,
        state,
        record,
      });
    }
  }

  return slots.sort((a, b) => {
    const diff = timeToMinutes(a.scheduledTime) - timeToMinutes(b.scheduledTime);
    if (diff !== 0) return diff;
    return a.medicine.name.localeCompare(b.medicine.name);
  });
}

/**
 * Finds the next actionable scheduled slot for today (due first, then earliest upcoming, then unconfirmed).
 */
export function getNextActionableSlot(slots: ScheduledDoseSlot[]): ScheduledDoseSlot | null {
  const due = slots.find((s) => s.state === 'due');
  if (due) return due;
  const upcoming = slots.find((s) => s.state === 'upcoming');
  if (upcoming) return upcoming;
  const unconfirmed = slots.find((s) => s.state === 'unconfirmed');
  if (unconfirmed) return unconfirmed;
  return null;
}

/**
 * Logs or updates a dose confirmation while preventing duplicate logging and keeping stock accurate.
 */
export function recordDoseAction(
  medicines: Medicine[],
  doses: DoseRecord[],
  slot: { medicineId: string; date: string; scheduledTime: string },
  newStatus: DoseStatus,
  options?: { allowCorrection?: boolean; snoozeMinutes?: number; now?: Date }
): {
  medicines: Medicine[];
  doses: DoseRecord[];
  changed: boolean;
  duplicateBlocked: boolean;
  record: DoseRecord | null;
} {
  const now = options?.now ?? new Date();
  const id = buildDoseId(slot.medicineId, slot.date, slot.scheduledTime);
  const existingIdx = doses.findIndex((d) => d.id === id);
  const existing = existingIdx >= 0 ? doses[existingIdx] : null;

  // Prevent duplicate logging of the same confirmed status
  if (existing && existing.status === newStatus && newStatus !== 'snoozed') {
    return {
      medicines,
      doses,
      changed: false,
      duplicateBlocked: true,
      record: existing,
    };
  }

  // Require explicit correction flag when overwriting an already confirmed taken/skipped dose
  if (
    existing &&
    (existing.status === 'taken' || existing.status === 'skipped') &&
    !options?.allowCorrection
  ) {
    return {
      medicines,
      doses,
      changed: false,
      duplicateBlocked: true,
      record: existing,
    };
  }

  const medIdx = medicines.findIndex((m) => m.id === slot.medicineId);
  if (medIdx < 0) {
    return { medicines, doses, changed: false, duplicateBlocked: false, record: null };
  }

  let med = medicines[medIdx];
  let record: DoseRecord = existing
    ? { ...existing }
    : {
        id,
        medicineId: slot.medicineId,
        date: slot.date,
        scheduledTime: slot.scheduledTime,
        status: 'unconfirmed',
        confirmedAt: null,
        snoozedUntil: null,
        stockDeducted: false,
      };

  // If reversing a previously taken dose, restore stock first
  if (record.status === 'taken' && newStatus !== 'taken' && record.stockDeducted) {
    const rev = reverseStockDeduction(med, record);
    med = rev.updatedMedicine;
    record = rev.updatedDose;
  }

  record.status = newStatus;
  if (newStatus === 'taken' || newStatus === 'skipped') {
    record.confirmedAt = now.toISOString();
    record.snoozedUntil = null;
  } else if (newStatus === 'snoozed') {
    const snoozeMs = (options?.snoozeMinutes ?? 10) * 60 * 1000;
    record.snoozedUntil = new Date(now.getTime() + snoozeMs).toISOString();
  } else {
    record.confirmedAt = null;
    record.snoozedUntil = null;
  }

  // Deduct stock ONLY when confirmed taken and not already deducted
  if (newStatus === 'taken' && !record.stockDeducted) {
    const ded = deductStockForDose(med, record);
    med = ded.updatedMedicine;
    record = ded.updatedDose;
  }

  const nextMedicines = [...medicines];
  nextMedicines[medIdx] = med;

  const nextDoses = [...doses];
  if (existingIdx >= 0) {
    nextDoses[existingIdx] = record;
  } else {
    nextDoses.push(record);
  }

  return {
    medicines: nextMedicines,
    doses: nextDoses,
    changed: true,
    duplicateBlocked: false,
    record,
  };
}

/**
 * Validates that a confirmed draft medicine has all required user-provided fields.
 * Never auto-invents timings or dosage.
 */
export function validateMedicineDraft(draft: DraftMedicine): {
  valid: boolean;
  missingFields: Array<'name' | 'quantityPerDose' | 'scheduledTimes' | 'availableStock'>;
} {
  const missing: Array<'name' | 'quantityPerDose' | 'scheduledTimes' | 'availableStock'> = [];
  if (!draft.name.trim()) missing.push('name');
  if (
    draft.quantityPerDose === null ||
    typeof draft.quantityPerDose !== 'number' ||
    !Number.isFinite(draft.quantityPerDose) ||
    draft.quantityPerDose <= 0
  ) {
    missing.push('quantityPerDose');
  }
  if (!draft.scheduledTimes || draft.scheduledTimes.length === 0) missing.push('scheduledTimes');
  if (
    draft.availableStock === null ||
    typeof draft.availableStock !== 'number' ||
    !Number.isFinite(draft.availableStock) ||
    draft.availableStock < 0
  ) {
    missing.push('availableStock');
  }
  return {
    valid: missing.length === 0,
    missingFields: missing,
  };
}

export function createMedicineFromDraft(draft: DraftMedicine): Medicine {
  const times = Array.from(new Set(draft.scheduledTimes)).sort();
  const inferredFreq =
    draft.frequency ||
    (times.length === 1
      ? 'once_daily'
      : times.length === 2
      ? 'twice_daily'
      : times.length === 3
      ? 'thrice_daily'
      : 'custom');

  return {
    id: `med_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: draft.name.trim(),
    strength: draft.strength.trim(),
    quantityPerDose: draft.quantityPerDose ?? 1,
    stockUnit: draft.stockUnit || 'tablets',
    frequency: inferredFreq,
    scheduledTimes: times,
    mealInstruction: draft.mealInstruction,
    startDate: draft.startDate || toLocalDateISO(),
    durationDays: draft.durationDays,
    availableStock: draft.availableStock ?? 0,
    notes: draft.notes.trim(),
    status: 'active',
    createdAt: new Date().toISOString(),
  };
}

export function createEmptyDraft(): DraftMedicine {
  return {
    name: '',
    strength: '',
    quantityPerDose: null,
    stockUnit: 'tablets',
    frequency: '',
    scheduledTimes: [],
    mealInstruction: '',
    startDate: toLocalDateISO(),
    durationDays: null,
    availableStock: null,
    notes: '',
  };
}

/**
 * Refreshes medicine completion status if durationDays has elapsed.
 */
export function syncCourseCompletion(medicines: Medicine[], now: Date = new Date()): Medicine[] {
  return medicines.map((med) => {
    if (med.status !== 'active' || med.durationDays === null) return med;
    const remaining = getRemainingCourseDays(med, now);
    if (remaining !== null && remaining === 0) {
      return { ...med, status: 'completed' };
    }
    return med;
  });
}
