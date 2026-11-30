import { AppLanguage, DoseRecord, Medicine, StockHealth, StockUnit } from '../types/voicecare';

const DISCRETE_UNITS: StockUnit[] = [
  'tablets',
  'capsules',
  'drops',
  'sachets',
  'puffs',
  'units',
];

export interface StockValidationResult {
  valid: boolean;
  reason?: 'negative' | 'fractional_discrete' | 'too_large' | 'unit_mismatch' | 'invalid_number';
  message?: string;
}

/**
 * Validates that a stock quantity is appropriate for the selected inventory unit.
 */
export function validateStockQuantityForUnit(
  value: number,
  unit: StockUnit,
  options?: { spokenUnit?: StockUnit; lang?: AppLanguage; enforceExactUnit?: boolean }
): StockValidationResult {
  const lang = options?.lang ?? 'en';

  if (!Number.isFinite(value)) {
    return {
      valid: false,
      reason: 'invalid_number',
      message:
        lang === 'hi'
          ? 'कृपया स्टॉक की सही संख्या बताएं।'
          : lang === 'hinglish'
          ? 'Please stock ki sahi sankhya batayein.'
          : 'Please provide a valid stock number.',
    };
  }

  if (value < 0) {
    return {
      valid: false,
      reason: 'negative',
      message:
        lang === 'hi'
          ? 'स्टॉक की संख्या शून्य से कम नहीं हो सकती।'
          : lang === 'hinglish'
          ? 'Stock zero se kam nahi ho sakta.'
          : 'Stock quantity cannot be negative.',
    };
  }

  if (value > 5000) {
    return {
      valid: false,
      reason: 'too_large',
      message:
        lang === 'hi'
          ? 'यह संख्या स्टॉक के लिए बहुत बड़ी लगती है। कृपया सही संख्या जाँचें।'
          : lang === 'hinglish'
          ? 'Yeh sankhya stock ke liye bahut badi lag rahi hai. Please dobara check karein.'
          : 'That stock count looks unusually high. Please double-check the quantity on the pack.',
    };
  }

  if (DISCRETE_UNITS.includes(unit) && !Number.isInteger(value)) {
    return {
      valid: false,
      reason: 'fractional_discrete',
      message:
        lang === 'hi'
          ? `${unit} के लिए कृपया पूरी संख्या बोलें (जैसे 4 या 10)।`
          : lang === 'hinglish'
          ? `${unit} ke liye poori sankhya bolein (jaise 4 ya 10).`
          : `Please provide a whole number for ${unit} (for example, 4 or 10).`,
    };
  }

  if (
    options?.enforceExactUnit &&
    options?.spokenUnit &&
    options.spokenUnit !== unit
  ) {
    return {
      valid: false,
      reason: 'unit_mismatch',
      message:
        lang === 'hi'
          ? `आपने "${options.spokenUnit}" कहा, जबकि यह दवाई "${unit}" में दर्ज है। कृपया "${unit}" में संख्या बताएं।`
          : lang === 'hinglish'
          ? `Aapne "${options.spokenUnit}" kaha, jabki yeh dawai "${unit}" mein save hai. Please "${unit}" mein sankhya batayein.`
          : `You mentioned "${options.spokenUnit}", but this medicine is tracked in "${unit}". Please confirm the count in ${unit}.`,
    };
  }

  return { valid: true };
}

/**
 * Calculates daily consumption from confirmed dose quantity and confirmed scheduled times.
 */
export function getDailyConsumption(medicine: Medicine): number {
  if (!medicine.scheduledTimes || medicine.scheduledTimes.length === 0) return 0;
  if (medicine.quantityPerDose <= 0) return 0;
  return medicine.quantityPerDose * medicine.scheduledTimes.length;
}

/**
 * Calculates estimated full days of remaining supply strictly from confirmed schedule and stock.
 */
export function calculateDaysRemaining(medicine: Medicine): number | null {
  const daily = getDailyConsumption(medicine);
  if (daily <= 0) return null;
  if (medicine.availableStock <= 0) return 0;
  return Math.floor(medicine.availableStock / daily);
}

/**
 * Classifies medicine stock into sufficient, refill_soon, or out_of_stock.
 */
export function getStockHealth(medicine: Medicine): StockHealth {
  if (medicine.availableStock <= 0 || medicine.availableStock < medicine.quantityPerDose) {
    return 'out_of_stock';
  }
  const daysLeft = calculateDaysRemaining(medicine);
  if (daysLeft !== null && daysLeft <= 5) {
    return 'refill_soon';
  }
  if (medicine.availableStock <= medicine.quantityPerDose * 5) {
    return 'refill_soon';
  }
  return 'sufficient';
}

/**
 * Deducts confirmed quantityPerDose ONLY if not already deducted for this dose record.
 * Prevents duplicate deductions and guarantees inventory never drops below 0.
 */
export function deductStockForDose(
  medicine: Medicine,
  doseRecord: DoseRecord
): { updatedMedicine: Medicine; updatedDose: DoseRecord; deducted: boolean } {
  if (doseRecord.stockDeducted || doseRecord.status !== 'taken') {
    return {
      updatedMedicine: medicine,
      updatedDose: doseRecord,
      deducted: false,
    };
  }

  const nextStock = Math.max(0, Number((medicine.availableStock - medicine.quantityPerDose).toFixed(2)));
  return {
    updatedMedicine: {
      ...medicine,
      availableStock: nextStock,
    },
    updatedDose: {
      ...doseRecord,
      stockDeducted: true,
    },
    deducted: true,
  };
}

/**
 * Restores stock when a previously confirmed 'taken' dose is corrected to skipped/unconfirmed.
 */
export function reverseStockDeduction(
  medicine: Medicine,
  doseRecord: DoseRecord
): { updatedMedicine: Medicine; updatedDose: DoseRecord; reversed: boolean } {
  if (!doseRecord.stockDeducted) {
    return {
      updatedMedicine: medicine,
      updatedDose: doseRecord,
      reversed: false,
    };
  }

  const restoredStock = Number((medicine.availableStock + medicine.quantityPerDose).toFixed(2));
  return {
    updatedMedicine: {
      ...medicine,
      availableStock: restoredStock,
    },
    updatedDose: {
      ...doseRecord,
      stockDeducted: false,
    },
    reversed: true,
  };
}

/**
 * Adds refill stock (must be positive). Strictly additive, never replaces stock.
 */
export function applyRefill(medicine: Medicine, addedQuantity: number): Medicine {
  if (!Number.isFinite(addedQuantity) || addedQuantity <= 0) {
    return medicine;
  }
  return {
    ...medicine,
    availableStock: Number((medicine.availableStock + addedQuantity).toFixed(2)),
  };
}

/**
 * Sets absolute stock quantity (non-negative). Strictly distinct from applyRefill.
 */
export function setAbsoluteStock(medicine: Medicine, newStock: number): Medicine {
  if (!Number.isFinite(newStock) || newStock < 0) {
    return medicine;
  }
  return {
    ...medicine,
    availableStock: Number(newStock.toFixed(2)),
  };
}
