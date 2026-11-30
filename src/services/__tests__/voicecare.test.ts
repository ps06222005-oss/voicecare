import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyFollowUpToDraft,
  extractExplicitTimes,
  extractStockResponse,
  parseVoiceCommand,
} from '../IntentParser';
import {
  createInitialConversationSession,
  handleConversationTurn,
} from '../ConversationService';
import { getVoiceCapabilities, resolveRecognitionLocale, VoiceEngine } from '../VoiceEngine';
import {
  applyRefill,
  calculateDaysRemaining,
  deductStockForDose,
  getStockHealth,
} from '../InventoryService';
import {
  createEmptyDraft,
  createMedicineFromDraft,
  getScheduleSlotsForDate,
  recordDoseAction,
  validateMedicineDraft,
} from '../MedicationService';
import {
  buildSpokenReportSummary,
  generateCaregiverSummaryText,
  generateMedicationReport,
} from '../ReportService';
import {
  buildLockscreenNotificationContent,
  buildReminderSpokenText,
  collectDueRemindersQueue,
  computeSnoozeUntil,
  createDemoReminder,
  createScheduledDemoTrigger,
  findDueReminderSlot,
  getNextUpcomingScheduleInfo,
  shouldTriggerRepeatAlert,
} from '../ReminderService';
import { defaultIntentProvider } from '../IntentProvider';
import {
  clearAllPersonalData,
  DEFAULT_PREFERENCES,
  loadPreferences,
  loadScopeData,
  resetDemoStore,
  saveScopeData,
} from '../StorageService';
import { playReminderChime } from '../ReminderService';
import { ActiveReminder, DoseRecord, Medicine } from '../../types/voicecare';

// Minimal in-memory localStorage polyfill for Node Vitest environment
function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: mockStorage },
    writable: true,
    configurable: true,
  });
}

describe('VoiceCare IntentParser (English, Hindi & Hinglish)', () => {
  it('classifies core English, Hindi, and Hinglish commands deterministically', () => {
    expect(parseVoiceCommand('Add a medicine.').intent).toBe('ADD_MEDICINE');
    expect(parseVoiceCommand('Mujhe ek dawai add karni hai.').intent).toBe('ADD_MEDICINE');
    expect(parseVoiceCommand('मुझे एक दवाई जोड़नी है').intent).toBe('ADD_MEDICINE');

    expect(parseVoiceCommand('Maine dawai le li.').intent).toBe('LOG_TAKEN');
    expect(parseVoiceCommand('I took my Metformin').intent).toBe('LOG_TAKEN');
    expect(parseVoiceCommand('मैंने दवाई ले ली').intent).toBe('LOG_TAKEN');

    expect(parseVoiceCommand('Skip my dose').intent).toBe('LOG_SKIPPED');
    expect(parseVoiceCommand('Maine dawai skip ki').intent).toBe('LOG_SKIPPED');

    expect(parseVoiceCommand('Aaj meri kaunsi dawai baaki hai?').intent).toBe('CHECK_SCHEDULE');
    expect(parseVoiceCommand('What medicines are due today?').intent).toBe('CHECK_SCHEDULE');

    expect(parseVoiceCommand('Is hafte meri kitni doses miss hui?').intent).toBe('GET_REPORT');
    expect(parseVoiceCommand('Weekly medication report').intent).toBe('GET_REPORT');

    expect(parseVoiceCommand('Meri dawai kitne din aur chalegi?').intent).toBe('CHECK_STOCK');
    expect(parseVoiceCommand('Refill Metformin 30 tablets').intent).toBe('REFILL_STOCK');

    const nav = parseVoiceCommand('Open history.');
    expect(nav.intent).toBe('NAVIGATE');
    expect(nav.entities.targetTab).toBe('reports');

    const lang = parseVoiceCommand('Change language to Hindi.');
    expect(lang.intent).toBe('CHANGE_LANGUAGE');
    expect(lang.entities.targetLanguage).toBe('hi');

    expect(parseVoiceCommand('Haan').intent).toBe('CONFIRM');
    expect(parseVoiceCommand('हाँ').intent).toBe('CONFIRM');
    expect(parseVoiceCommand('Cancel').intent).toBe('CANCEL');
    expect(parseVoiceCommand('Something unrelated xyz').intent).toBe('UNKNOWN');
  });

  it('preserves full drug names in LOG_TAKEN, LOG_SKIPPED, CHECK_STOCK, and REFILL_STOCK queries', () => {
    expect(parseVoiceCommand('I took my Metformin').entities.medicineQuery).toBe('Metformin');
    expect(parseVoiceCommand('I took Amlodipine').entities.medicineQuery).toBe('Amlodipine');
    expect(parseVoiceCommand('Mark Aspirin taken').entities.medicineQuery).toBe('Aspirin');
    expect(parseVoiceCommand('Skip Amlodipine').entities.medicineQuery).toBe('Amlodipine');
    expect(parseVoiceCommand('Check stock of Metformin').entities.medicineQuery).toBe('Metformin');
    const refill = parseVoiceCommand('Refill Metformin 30 tablets');
    expect(refill.entities.medicineQuery).toBe('Metformin');
    expect(refill.entities.refillAmount).toBe(30);
  });

  it('extracts only explicitly stated fields and NEVER invents timings for vague mentions', () => {
    const vague = parseVoiceCommand('Add Metformin 500mg morning');
    expect(vague.intent).toBe('ADD_MEDICINE');
    expect(vague.entities.name).toBe('Metformin');
    expect(vague.entities.strength).toBe('500mg');
    // Crucial safety guarantee: "morning" without a clock hour must NOT invent 08:00
    expect(vague.entities.scheduledTimes).toBeUndefined();
    expect(vague.entities.ambiguousTimeMention).toBe('morning');
    expect(vague.entities.mealInstruction).toBeUndefined();
    expect(vague.entities.durationDays).toBeUndefined();
  });

  it('extracts complete explicit English and Hinglish clock times accurately', () => {
    expect(extractExplicitTimes('at 8 AM and 8:30 PM').times).toEqual(['08:00', '20:30']);
    expect(extractExplicitTimes('subah 8 baje aur raat 9 baje').times).toEqual(['08:00', '21:00']);
    expect(extractExplicitTimes('सुबह 7 बजे और रात 10 बजे').times).toEqual(['07:00', '22:00']);

    const full = parseVoiceCommand(
      'Add Metformin 500mg 1 tablet at 8 AM after food for 15 days stock 30'
    );
    expect(full.entities.name).toBe('Metformin');
    expect(full.entities.strength).toBe('500mg');
    expect(full.entities.quantityPerDose).toBe(1);
    expect(full.entities.scheduledTimes).toEqual(['08:00']);
    expect(full.entities.mealInstruction).toBe('after_food');
    expect(full.entities.durationDays).toBe(15);
    expect(full.entities.availableStock).toBe(30);
  });

  it('applies multi-turn follow-up responses and field corrections during confirmation', () => {
    let draft = createEmptyDraft();
    draft = applyFollowUpToDraft(draft, 'Amlodipine', 'name').updatedDraft;
    draft = applyFollowUpToDraft(draft, '1 tablet', 'quantityPerDose').updatedDraft;
    expect(validateMedicineDraft(draft).valid).toBe(false);
    expect(validateMedicineDraft(draft).missingFields).toContain('scheduledTimes');

    draft = applyFollowUpToDraft(draft, 'subah 9 baje', 'scheduledTimes').updatedDraft;
    expect(validateMedicineDraft(draft).missingFields).toEqual(['availableStock']);

    draft = applyFollowUpToDraft(draft, '20', 'availableStock').updatedDraft;
    expect(validateMedicineDraft(draft).valid).toBe(true);

    // Explicit voice corrections before saving
    draft = applyFollowUpToDraft(draft, 'change name to Crocin', null).updatedDraft;
    draft = applyFollowUpToDraft(draft, 'change time to 9 PM', null).updatedDraft;
    draft = applyFollowUpToDraft(draft, 'stock 25', null).updatedDraft;

    const med = createMedicineFromDraft(draft);
    expect(med.name).toBe('Crocin');
    expect(med.scheduledTimes).toEqual(['21:00']);
    expect(med.availableStock).toBe(25);
  });

  it('accepts contextual English, Hindi, and Hinglish stock responses without corrupting quantityPerDose', () => {
    const contextualInputs = [
      '4 tablet baaki hain',
      'four',
      'chaar goli',
      'चार गोली',
      '4',
      '४ गोली',
      'four tablets left',
      '4 tablets after food',
    ];

    for (const phrase of contextualInputs) {
      const baseDraft = {
        ...createEmptyDraft(),
        name: 'Metformin',
        quantityPerDose: 1,
        scheduledTimes: ['08:00'],
      };
      const res = applyFollowUpToDraft(baseDraft, phrase, 'availableStock');
      expect(res.updatedDraft.availableStock).toBe(4);
      expect(res.updatedDraft.quantityPerDose).toBe(1);
      expect(res.updatedFields).toContain('availableStock');
      expect(validateMedicineDraft(res.updatedDraft).valid).toBe(true);
    }

    // Zero stock is valid when explicitly stated
    const zeroBase = {
      ...createEmptyDraft(),
      name: 'Metformin',
      quantityPerDose: 1,
      scheduledTimes: ['08:00'],
    };
    const zeroRes = applyFollowUpToDraft(zeroBase, 'zero', 'availableStock');
    expect(zeroRes.updatedDraft.availableStock).toBe(0);
    expect(zeroRes.updatedDraft.quantityPerDose).toBe(1);
    expect(validateMedicineDraft(zeroRes.updatedDraft).valid).toBe(true);

    // Non-numeric words containing "do" (like "Dolo") must never match Hindi "do" (2)
    const doloRes = applyFollowUpToDraft(zeroBase, 'Dolo', 'availableStock');
    expect(doloRes.updatedDraft.availableStock).toBeNull();
    expect(validateMedicineDraft(doloRes.updatedDraft).valid).toBe(false);
  });

  it('rejects negative or non-finite stock quantities and preserves active draft context', () => {
    const baseDraft = {
      ...createEmptyDraft(),
      name: 'Metformin',
      quantityPerDose: 1,
      scheduledTimes: ['08:00'],
    };

    const negDigit = applyFollowUpToDraft(baseDraft, '-4', 'availableStock');
    expect(negDigit.validationError).toBe('negative_stock');
    expect(negDigit.updatedDraft.availableStock).toBeNull();
    expect(negDigit.updatedDraft.name).toBe('Metformin');

    const negWord = applyFollowUpToDraft(baseDraft, 'minus four', 'availableStock');
    expect(negWord.validationError).toBe('negative_stock');
    expect(negWord.updatedDraft.availableStock).toBeNull();

    expect(
      validateMedicineDraft({ ...baseDraft, availableStock: -1 }).missingFields
    ).toContain('availableStock');
    expect(
      validateMedicineDraft({ ...baseDraft, availableStock: Number.NaN }).missingFields
    ).toContain('availableStock');
  });
});

describe('VoiceCare MedicationService, Duplicate Prevention & InventoryService', () => {
  const sampleMedicine: Medicine = {
    id: 'med_test_1',
    name: 'Metformin',
    strength: '500mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'twice_daily',
    scheduledTimes: ['08:00', '20:00'],
    mealInstruction: 'after_food',
    startDate: '2026-11-25',
    durationDays: 30,
    availableStock: 10,
    notes: '',
    status: 'active',
    createdAt: '2026-11-25T00:00:00.000Z',
  };

  it('creates deterministic daily schedule slots and never marks unconfirmed past doses as missed', () => {
    const now = new Date('2026-11-29T10:30:00');
    const slots = getScheduleSlotsForDate([sampleMedicine], [], '2026-11-29', now);
    expect(slots).toHaveLength(2);
    expect(slots[0].scheduledTime).toBe('08:00');
    expect(slots[0].state).toBe('unconfirmed'); // 2.5 hours past -> unconfirmed, never "missed"
    expect(slots[1].scheduledTime).toBe('20:00');
    expect(slots[1].state).toBe('upcoming');
  });

  it('prevents duplicate dose logging and duplicate stock deductions', () => {
    const slot = { medicineId: 'med_test_1', date: '2026-11-29', scheduledTime: '08:00' };

    const first = recordDoseAction([sampleMedicine], [], slot, 'taken');
    expect(first.changed).toBe(true);
    expect(first.duplicateBlocked).toBe(false);
    expect(first.medicines[0].availableStock).toBe(9);
    expect(first.doses[0].stockDeducted).toBe(true);

    // Second identical logging attempt must be blocked without deducting stock again
    const second = recordDoseAction(first.medicines, first.doses, slot, 'taken');
    expect(second.changed).toBe(false);
    expect(second.duplicateBlocked).toBe(true);
    expect(second.medicines[0].availableStock).toBe(9);
  });

  it('restores stock accurately when a taken dose is corrected to skipped', () => {
    const slot = { medicineId: 'med_test_1', date: '2026-11-29', scheduledTime: '08:00' };
    const taken = recordDoseAction([sampleMedicine], [], slot, 'taken');
    expect(taken.medicines[0].availableStock).toBe(9);

    const corrected = recordDoseAction(taken.medicines, taken.doses, slot, 'skipped', {
      allowCorrection: true,
    });
    expect(corrected.changed).toBe(true);
    expect(corrected.medicines[0].availableStock).toBe(10);
    expect(corrected.doses[0].stockDeducted).toBe(false);
  });

  it('prevents negative inventory and accurately computes days remaining & stock health', () => {
    const lowMed: Medicine = { ...sampleMedicine, availableStock: 1, quantityPerDose: 2 };
    const dose: DoseRecord = {
      id: 'med_test_1_2026-11-29_08:00',
      medicineId: 'med_test_1',
      date: '2026-11-29',
      scheduledTime: '08:00',
      status: 'taken',
      confirmedAt: new Date().toISOString(),
      snoozedUntil: null,
      stockDeducted: false,
    };

    const res = deductStockForDose(lowMed, dose);
    expect(res.updatedMedicine.availableStock).toBe(0); // Clamped at 0, never negative
    expect(getStockHealth(res.updatedMedicine)).toBe('out_of_stock');

    const refilled = applyRefill(res.updatedMedicine, 20);
    expect(refilled.availableStock).toBe(20);
    // 2 per dose * 2 times daily = 4/day -> 20 / 4 = 5 full days -> refill_soon (<= 5 days)
    expect(calculateDaysRemaining(refilled)).toBe(5);
    expect(getStockHealth(refilled)).toBe('refill_soon');
  });

  it('creates a clearly labelled Demo Reminder for active medicines', () => {
    const now = new Date('2026-11-29T07:50:00');
    const rem = createDemoReminder([sampleMedicine], [], now);
    expect(rem).not.toBeNull();
    expect(rem?.isDemoReminder).toBe(true);
    expect(rem?.medicine.id).toBe('med_test_1');
  });
});

describe('VoiceCare ReportService, Caregiver Summary & StorageService Persistence', () => {
  beforeEach(() => {
    installMockLocalStorage();
  });

  it('computes accurate deterministic weekly reports without fabricating counts', () => {
    const now = new Date('2026-11-29T22:00:00');
    const med: Medicine = {
      id: 'med_rep',
      name: 'Amlodipine',
      strength: '5mg',
      quantityPerDose: 1,
      stockUnit: 'tablets',
      frequency: 'once_daily',
      scheduledTimes: ['09:00'],
      mealInstruction: '',
      startDate: '2026-11-23',
      durationDays: 30,
      availableStock: 15,
      notes: '',
      status: 'active',
      createdAt: '2026-11-23T00:00:00.000Z',
    };

    // 7 days (Nov 23..Nov 29): 5 taken, 1 skipped, 1 unconfirmed
    const doses: DoseRecord[] = [
      { id: 'med_rep_2026-11-23_09:00', medicineId: 'med_rep', date: '2026-11-23', scheduledTime: '09:00', status: 'taken', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: true },
      { id: 'med_rep_2026-11-24_09:00', medicineId: 'med_rep', date: '2026-11-24', scheduledTime: '09:00', status: 'taken', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: true },
      { id: 'med_rep_2026-11-25_09:00', medicineId: 'med_rep', date: '2026-11-25', scheduledTime: '09:00', status: 'taken', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: true },
      { id: 'med_rep_2026-11-26_09:00', medicineId: 'med_rep', date: '2026-11-26', scheduledTime: '09:00', status: 'taken', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: true },
      { id: 'med_rep_2026-11-27_09:00', medicineId: 'med_rep', date: '2026-11-27', scheduledTime: '09:00', status: 'taken', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: true },
      { id: 'med_rep_2026-11-28_09:00', medicineId: 'med_rep', date: '2026-11-28', scheduledTime: '09:00', status: 'skipped', confirmedAt: now.toISOString(), snoozedUntil: null, stockDeducted: false },
    ];

    const report = generateMedicationReport([med], doses, { period: 'weekly', now });
    expect(report.takenCount).toBe(5);
    expect(report.skippedCount).toBe(1);
    expect(report.unconfirmedCount).toBe(1);
    expect(report.adherenceRatePercent).toBe(Math.round((5 / 7) * 100));

    const spokenEn = buildSpokenReportSummary(report, 'en');
    expect(spokenEn).toContain('5 doses taken');
    expect(spokenEn).toContain('1 unconfirmed');

    const spokenHi = buildSpokenReportSummary(report, 'hi');
    expect(spokenHi).toContain('5 खुराक');

    const caregiverText = generateCaregiverSummaryText(
      [med],
      doses,
      {
        selectedMedicineIds: ['med_rep'],
        includeSchedule: true,
        includeConfirmedHistory: true,
        includeUnconfirmed: true,
        includeStockAlerts: true,
        patientLabel: 'Demo Patient',
        language: 'en',
      },
      now
    );
    expect(caregiverText).toContain('Amlodipine (5mg)');
    expect(caregiverText).toContain('Confirmed taken: 5');
    expect(caregiverText).toContain('Unconfirmed Doses (Last 7 Days): 1');
    expect(caregiverText).toContain('Shared manually by the user via VoiceCare');
  });

  it('persists data in localStorage and strictly isolates Demo records from Personal records', () => {
    const demo = resetDemoStore();
    expect(demo.medicines.length).toBeGreaterThanOrEqual(3);

    const personalBefore = loadScopeData('personal');
    expect(personalBefore.medicines).toHaveLength(0);

    const personalMed = createMedicineFromDraft({
      ...createEmptyDraft(),
      name: 'PersonalMed',
      quantityPerDose: 1,
      scheduledTimes: ['08:00'],
      availableStock: 10,
    });
    saveScopeData('personal', {
      medicines: [personalMed],
      doses: [],
      updatedAt: new Date().toISOString(),
    });

    const reloadedPersonal = loadScopeData('personal');
    expect(reloadedPersonal.medicines).toHaveLength(1);
    expect(reloadedPersonal.medicines[0].name).toBe('PersonalMed');

    // Demo store remains completely isolated
    const reloadedDemo = loadScopeData('demo');
    expect(reloadedDemo.medicines.some((m) => m.name === 'PersonalMed')).toBe(false);

    clearAllPersonalData();
    expect(loadScopeData('personal').medicines).toHaveLength(0);
    expect(loadScopeData('demo').medicines.length).toBeGreaterThanOrEqual(3);
  });
});

describe('VoiceCare Voice Engine Repair Regression Tests', () => {
  const existingMed: Medicine = {
    id: 'med_existing_1',
    name: 'Metformin',
    strength: '500mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'twice_daily',
    scheduledTimes: ['08:00', '20:00'],
    mealInstruction: 'after_food',
    startDate: '2026-11-20',
    durationDays: 30,
    availableStock: 18,
    notes: '',
    status: 'active',
    createdAt: '2026-11-20T00:00:00.000Z',
  };

  it('recognizes natural English, Hindi, and Hinglish confirmation phrases flexibly', () => {
    const positives = [
      'Yes',
      'Confirm',
      'Save it',
      'Yes, please save it',
      'Haan',
      'Haan ji',
      'Haan sahi hai',
      'Save kar do',
      'Add kar do',
      'Theek hai',
      'हाँ',
      'सही है',
      'सेव कर दो',
      'हाँ, सेव कर दो',
    ];

    for (const phrase of positives) {
      const res = parseVoiceCommand(phrase, {
        expectedField: 'confirmation',
        hasPendingConfirmation: true,
      });
      expect(res.intent, `Expected CONFIRM for "${phrase}"`).toBe('CONFIRM');
    }

    // Medicine add commands containing drug names or "dawai" must remain ADD_MEDICINE, not CONFIRM
    expect(parseVoiceCommand('Add Metformin 500mg').intent).toBe('ADD_MEDICINE');
    expect(parseVoiceCommand('Dawai add kar do').intent).toBe('ADD_MEDICINE');
  });

  it('rejects negative confirmations including mixed positive+negative phrases', () => {
    const negatives = [
      'No',
      "No, don't save",
      'Do not save it',
      'Not right',
      'Wrong',
      'Nahi, galat hai',
      'Nahi theek nahi hai',
      'Save mat karo',
      'Haan par galat hai',
      'Haan nahi',
      'Yes wait no',
      'हाँ नहीं गलत है',
      'सेव मत करो',
      'नहीं ठीक नहीं है',
    ];

    for (const phrase of negatives) {
      const res = parseVoiceCommand(phrase, {
        expectedField: 'confirmation',
        hasPendingConfirmation: true,
      });
      expect(res.intent, `Expected non-CONFIRM for "${phrase}"`).not.toBe('CONFIRM');
      expect(res.intent).toBe('REJECT');
      expect(res.isNegativeConfirmation).toBe(true);
    }
  });

  it('parses contextual English, Hindi, Hinglish, and numeric-only stock quantities while separating strength/duration/time/dose', () => {
    const validFourPhrases = [
      '4',
      'Four',
      'Four tablets',
      'Chaar',
      'Char goli',
      '4 tablet baaki hain',
      'Mere paas 4 goli hain',
      'Abhi chaar bachi hain',
      'चार गोली',
      '४ गोलियाँ',
      'चार टैबलेट बाकी हैं',
      'I have four tablets left',
    ];

    for (const phrase of validFourPhrases) {
      const res = extractStockResponse(phrase);
      expect(res.value, `Expected 4 for "${phrase}"`).toBe(4);
    }

    expect(extractStockResponse('500mg').rejectionReason).toBe('is_strength');
    expect(extractStockResponse('for 10 days').rejectionReason).toBe('is_duration');
    expect(extractStockResponse('subah 8 baje').rejectionReason).toBe('is_time');
    expect(extractStockResponse('1 tablet per dose').rejectionReason).toBe('is_dose_phrase');
    expect(extractStockResponse('-4').rejectionReason).toBe('negative');
  });

  it('retains multi-turn conversation context, completes save via voice confirmation, and blocks duplicate saves', () => {
    let session = createInitialConversationSession();

    // Turn 1: Start adding medicine without all fields
    let turn = handleConversationTurn(session, 'Mujhe Dolo add karni hai', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.activeIntent).toBe('ADD_MEDICINE');
    expect(session.expectedField).toBe('quantityPerDose');
    expect(session.collectedFields?.name).toBe('Dolo');

    // Turn 2: Answer dose
    turn = handleConversationTurn(session, '1 tablet', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.expectedField).toBe('scheduledTimes');

    // Turn 3: Low-confidence recognition failure preserves exact draft context
    turn = handleConversationTurn(session, 'noise', {
      language: 'hinglish',
      medicines: [],
      doses: [],
      recognitionConfidence: 0.2,
    });
    session = turn.nextSession;
    expect(session.conversationStatus).toBe('error');
    expect(session.collectedFields?.name).toBe('Dolo');
    expect(session.expectedField).toBe('scheduledTimes');

    // Turn 4: Provide exact clock time
    turn = handleConversationTurn(session, 'subah 9 baje', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.expectedField).toBe('availableStock');

    // Turn 5: Answer contextual Hinglish stock
    turn = handleConversationTurn(session, '4 tablet baaki hain', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.pendingConfirmation?.type).toBe('confirm_stock_answer');

    // Turn 6: Confirm stock count -> transitions to Safety Confirmation Card
    turn = handleConversationTurn(session, 'Haan sahi hai', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.pendingConfirmation?.type).toBe('save_medicine');
    expect(session.pendingConfirmation?.confirmationToken).toBeTruthy();

    // Turn 7: Negative confirmation must NOT save and must keep Safety Card intact
    turn = handleConversationTurn(session, 'Haan par galat hai', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    expect(turn.effects.saveMedicine).toBeUndefined();
    expect(turn.nextSession.pendingConfirmation?.type).toBe('save_medicine');
    session = turn.nextSession;

    // Turn 8: Valid voice confirmation ("Add kar do") saves medicine & creates schedule
    turn = handleConversationTurn(session, 'Add kar do', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    expect(turn.effects.saveMedicine).toBeDefined();
    expect(turn.effects.saveMedicine?.name).toBe('Dolo');
    expect(turn.effects.saveMedicine?.availableStock).toBe(4);
    expect(turn.effects.saveMedicine?.scheduledTimes).toEqual(['09:00']);
    session = turn.nextSession;
    expect(session.pendingConfirmation).toBeNull();

    // Repeat "Add kar do" after completion must not save a duplicate
    const repeatTurn = handleConversationTurn(session, 'Add kar do', {
      language: 'hinglish',
      medicines: turn.effects.saveMedicine ? [turn.effects.saveMedicine] : [],
      doses: [],
    });
    expect(repeatTurn.effects.saveMedicine).toBeUndefined();
  });

  it('requires confirmation before changing existing inventory for stock updates and refills', () => {
    let session = createInitialConversationSession();

    // Stock correction (set to 4)
    let turn = handleConversationTurn(session, 'Metformin ka stock 4 kar do', {
      language: 'hinglish',
      medicines: [existingMed],
      doses: [],
    });
    expect(turn.effects.updateMedicineStock).toBeUndefined();
    expect(turn.nextSession.pendingConfirmation?.type).toBe('update_stock');
    session = turn.nextSession;

    // Rejecting update keeps stock unchanged
    turn = handleConversationTurn(session, 'Save mat karo', {
      language: 'hinglish',
      medicines: [existingMed],
      doses: [],
    });
    expect(turn.effects.updateMedicineStock).toBeUndefined();

    // Re-run and confirm stock update
    turn = handleConversationTurn(createInitialConversationSession(), 'Change Metformin stock to 4', {
      language: 'en',
      medicines: [existingMed],
      doses: [],
    });
    turn = handleConversationTurn(turn.nextSession, 'Save it', {
      language: 'en',
      medicines: [existingMed],
      doses: [],
    });
    expect(turn.effects.updateMedicineStock).toEqual({
      medicineId: 'med_existing_1',
      newStock: 4,
    });

    // Additive refill also requires confirmation
    let refillTurn = handleConversationTurn(
      createInitialConversationSession(),
      'Refill Metformin 30 tablets',
      { language: 'en', medicines: [existingMed], doses: [] }
    );
    expect(refillTurn.effects.refillMedicineStock).toBeUndefined();
    expect(refillTurn.nextSession.pendingConfirmation?.type).toBe('refill_stock');

    refillTurn = handleConversationTurn(refillTurn.nextSession, 'Yes, confirm', {
      language: 'en',
      medicines: [existingMed],
      doses: [],
    });
    expect(refillTurn.effects.refillMedicineStock).toEqual({
      medicineId: 'med_existing_1',
      addedAmount: 30,
    });
  });

  it('prevents duplicate final transcript processing, promotes interim on premature end, and resolves recognition locales in VoiceEngine', () => {
    expect(resolveRecognitionLocale('en', 'auto')).toBe('en-IN');
    expect(resolveRecognitionLocale('hi', 'auto')).toBe('hi-IN');
    expect(resolveRecognitionLocale('hinglish', 'hi-IN')).toBe('hi-IN');

    class FakeSpeechRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      static lastInstance: FakeSpeechRecognition | null = null;
      start = vi.fn(() => {
        FakeSpeechRecognition.lastInstance = this;
        this.onstart?.();
      });
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
    }

    Object.defineProperty(globalThis, 'window', {
      value: {
        SpeechRecognition: FakeSpeechRecognition,
        isSecureContext: true,
      },
      writable: true,
      configurable: true,
    });

    const engine = new VoiceEngine();
    const finals: string[] = [];
    const started = engine.startListening(
      'en',
      {
        onFinalTranscript: (text) => finals.push(text),
      },
      'en-IN'
    );
    expect(started).toBe(true);
    const rec1 = FakeSpeechRecognition.lastInstance!;
    expect(rec1.lang).toBe('en-IN');

    // Simulate duplicate final result emissions within the same session
    rec1.onresult?.({
      resultIndex: 0,
      results: Object.assign([{ isFinal: true, 0: { transcript: 'Save kar do', confidence: 0.92 } }], {
        length: 1,
      }),
    });
    rec1.onresult?.({
      resultIndex: 0,
      results: Object.assign([{ isFinal: true, 0: { transcript: 'Save kar do', confidence: 0.92 } }], {
        length: 1,
      }),
    });
    expect(finals).toEqual(['Save kar do']);

    // Simulate premature browser onend right after interim speech (no isFinal emitted)
    const finals2: string[] = [];
    engine.startListening(
      'hi',
      {
        onFinalTranscript: (text) => finals2.push(text),
      },
      'hi-IN'
    );
    const rec2 = FakeSpeechRecognition.lastInstance!;
    expect(rec2.lang).toBe('hi-IN');
    rec2.onresult?.({
      resultIndex: 0,
      results: Object.assign([{ isFinal: false, 0: { transcript: 'चार गोली', confidence: 0.8 } }], {
        length: 1,
      }),
    });
    rec2.onend?.();
    expect(finals2).toEqual(['चार गोली']);
  });
});

describe('VoiceCare Advanced Multilingual NLU (100+ Natural Phrase Matrix) & Smart Reminders', () => {
  const demoMed: Medicine = {
    id: 'med_smart_1',
    name: 'Metformin',
    strength: '500mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'twice_daily',
    scheduledTimes: ['08:00', '20:00'],
    mealInstruction: 'after_food',
    startDate: '2026-11-25',
    durationDays: 30,
    availableStock: 12,
    notes: '',
    status: 'active',
    createdAt: '2026-11-25T00:00:00.000Z',
  };

  it('classifies 100+ natural English, Hindi, Hinglish, and Roman Hindi phrases accurately', () => {
    const cases: Array<{
      phrase: string;
      expected: string;
      ctx?: { expectedField?: 'confirmation' | 'availableStock' | null; hasPendingConfirmation?: boolean };
    }> = [
      // Confirmations (16)
      { phrase: 'Haan ji', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Hanji', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Kar do', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Kardo', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Bilkul sahi hai', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Yes please', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Save it', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Thik hai', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Theek hai save karo', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Ji haan bilkul', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Ok confirm', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'हाँ जी', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'बिल्कुल सही है', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'सेव कर दें', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'ठीक है कर दो', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Confirm please', expected: 'CONFIRM', ctx: { hasPendingConfirmation: true } },

      // Reject / Correction (14)
      { phrase: 'Galat hai', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Change karo', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Nahi aisa nahi hai', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Correct this', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Wrong details', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Wait no', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Nahi badal do', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Isme galti hai', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'गलत है', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'बदलो इसे', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'नहीं ऐसा नहीं है', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Mat save karo', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'Do not confirm', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },
      { phrase: 'No please change', expected: 'REJECT', ctx: { hasPendingConfirmation: true } },

      // Add medicine (14)
      { phrase: 'Nayi dawai jodni hai', expected: 'ADD_MEDICINE' },
      { phrase: 'Ek medicine add karo', expected: 'ADD_MEDICINE' },
      { phrase: 'Add my medicine', expected: 'ADD_MEDICINE' },
      { phrase: 'Nayi goli shuru karni hai', expected: 'ADD_MEDICINE' },
      { phrase: 'Add Dolo 650mg', expected: 'ADD_MEDICINE' },
      { phrase: 'Mujhe ek dava add karni hai', expected: 'ADD_MEDICINE' },
      { phrase: 'Create a medicine schedule', expected: 'ADD_MEDICINE' },
      { phrase: 'Track new pill', expected: 'ADD_MEDICINE' },
      { phrase: 'नई दवाई जोड़नी है', expected: 'ADD_MEDICINE' },
      { phrase: 'एक दवा जोड़ें', expected: 'ADD_MEDICINE' },
      { phrase: 'Add Paracetamol 500mg morning', expected: 'ADD_MEDICINE' },
      { phrase: 'Naya course add kardo', expected: 'ADD_MEDICINE' },
      { phrase: 'Dawai likh lo', expected: 'ADD_MEDICINE' },
      { phrase: 'Ek aur dawai add karo', expected: 'ADD_MEDICINE' },

      // Dose taken (15)
      { phrase: 'Dawai le li hai', expected: 'LOG_TAKEN' },
      { phrase: 'Kha li maine', expected: 'LOG_TAKEN' },
      { phrase: 'I already took it', expected: 'LOG_TAKEN' },
      { phrase: 'Took my tablet', expected: 'LOG_TAKEN' },
      { phrase: 'Finished taking Metformin', expected: 'LOG_TAKEN' },
      { phrase: 'Goli kha li', expected: 'LOG_TAKEN' },
      { phrase: 'Dava leli', expected: 'LOG_TAKEN' },
      { phrase: 'Le li hai dawai', expected: 'LOG_TAKEN' },
      { phrase: 'Maine dose le li', expected: 'LOG_TAKEN' },
      { phrase: 'दवाई ले ली है', expected: 'LOG_TAKEN' },
      { phrase: 'गोली खा ली मैंने', expected: 'LOG_TAKEN' },
      { phrase: 'I took my afternoon dose', expected: 'LOG_TAKEN' },
      { phrase: 'Mark Metformin taken', expected: 'LOG_TAKEN' },
      { phrase: 'Amlodipine le li', expected: 'LOG_TAKEN' },
      { phrase: 'Taken just now', expected: 'LOG_TAKEN' },

      // Dose skipped (7)
      { phrase: 'Skip this dose', expected: 'LOG_SKIPPED' },
      { phrase: 'Aaj ki goli skip kardo', expected: 'LOG_SKIPPED' },
      { phrase: 'Dawai chhod di maine', expected: 'LOG_SKIPPED' },
      { phrase: 'Not taking this dose', expected: 'LOG_SKIPPED' },
      { phrase: 'I skipped Metformin', expected: 'LOG_SKIPPED' },
      { phrase: 'खुराक छोड़ दी', expected: 'LOG_SKIPPED' },
      { phrase: 'Missed taking it intentionally skip', expected: 'LOG_SKIPPED' },

      // Stock inquiry (10)
      { phrase: 'Kitni goli bachi hain', expected: 'CHECK_STOCK' },
      { phrase: 'Dawai kab khatam hogi', expected: 'CHECK_STOCK' },
      { phrase: 'Remaining stock', expected: 'CHECK_STOCK' },
      { phrase: 'Stock kitna baki hai', expected: 'CHECK_STOCK' },
      { phrase: 'How many tablets left', expected: 'CHECK_STOCK' },
      { phrase: 'Metformin kitne din chalegi', expected: 'CHECK_STOCK' },
      { phrase: 'Check stock of Amlodipine', expected: 'CHECK_STOCK' },
      { phrase: 'कितनी गोलियाँ बची हैं', expected: 'CHECK_STOCK' },
      { phrase: 'दवाई कब खत्म होगी', expected: 'CHECK_STOCK' },
      { phrase: 'Show remaining stock', expected: 'CHECK_STOCK' },

      // Snooze & Dismiss reminder (12)
      { phrase: 'Baad mein yaad dilana', expected: 'SNOOZE_REMINDER' },
      { phrase: '10 minute baad', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Remind me later', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Snooze for 15 minutes', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Thodi der baad yaad dila do', expected: 'SNOOZE_REMINDER' },
      { phrase: '5 मिनट बाद याद दिलाना', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Abhi nahi baad mein', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Snooze reminder', expected: 'SNOOZE_REMINDER' },
      { phrase: 'Dismiss reminder', expected: 'DISMISS_REMINDER' },
      { phrase: 'Close alert', expected: 'DISMISS_REMINDER' },
      { phrase: 'Reminder band karo', expected: 'DISMISS_REMINDER' },
      { phrase: 'अलर्ट बंद करें', expected: 'DISMISS_REMINDER' },

      // Report & Schedule (12)
      { phrase: 'Is hafte ka record batao', expected: 'GET_REPORT' },
      { phrase: 'Weekly report', expected: 'GET_REPORT' },
      { phrase: 'Kitni dose confirm nahi hui', expected: 'GET_REPORT' },
      { phrase: 'Monthly adherence summary', expected: 'GET_REPORT' },
      { phrase: 'आज का रिकॉर्ड सुनाओ', expected: 'GET_REPORT' },
      { phrase: 'इस हफ्ते का रिपोर्ट बताओ', expected: 'GET_REPORT' },
      { phrase: 'Aaj kaunsi dawai leni hai', expected: 'CHECK_SCHEDULE' },
      { phrase: 'What is due today?', expected: 'CHECK_SCHEDULE' },
      { phrase: 'Next medicine schedule', expected: 'CHECK_SCHEDULE' },
      { phrase: 'आज कौनसी दवा बाकी है', expected: 'CHECK_SCHEDULE' },
      { phrase: 'Open caregiver page', expected: 'NAVIGATE' },
      { phrase: 'Bhasha Hindi kar do', expected: 'CHANGE_LANGUAGE' },
    ];

    expect(cases.length).toBeGreaterThanOrEqual(100);
    for (const c of cases) {
      const res = parseVoiceCommand(c.phrase, c.ctx);
      expect(res.intent, `Failed for phrase "${c.phrase}"`).toBe(c.expected);
    }

    // Verify custom snooze minutes extraction
    expect(parseVoiceCommand('10 minute baad').entities.snoozeMinutes).toBe(10);
    expect(parseVoiceCommand('Snooze for 15 minutes').entities.snoozeMinutes).toBe(15);
  });

  it('parses natural stock quantity phrases with spelling variations cleanly', () => {
    const stockCases: Array<[string, number]> = [
      ['Chaar bachi hain', 4],
      ['4 goli hain', 4],
      ['Four tablets left', 4],
      ['Das goliyan baki hai', 10],
      ['Bees tablet hai', 20],
      ['पाँच गोली बाकी हैं', 5],
      ['12', 12],
      ['Nine left', 9],
    ];

    for (const [phrase, expectedVal] of stockCases) {
      expect(extractStockResponse(phrase).value, `Failed stock parse for "${phrase}"`).toBe(expectedVal);
    }
  });

  it('supports zero-key DeterministicIntentProvider and Web Speech recognition alternatives', async () => {
    expect(defaultIntentProvider.requiresNetwork).toBe(false);
    const p = await defaultIntentProvider.parse('noise transcript', {
      expectedField: 'confirmation',
      hasPendingConfirmation: true,
      alternatives: ['haan ji kar do'],
    });
    expect(p.intent).toBe('CONFIRM');
  });

  it('handles contextual stock correction right from the Safety Confirmation Card before saving', () => {
    let session = createInitialConversationSession();
    let turn = handleConversationTurn(
      session,
      'Add Dolo 650mg 1 tablet at 8 AM stock 4',
      { language: 'hinglish', medicines: [], doses: [] }
    );
    session = turn.nextSession;
    expect(session.pendingConfirmation?.type).toBe('save_medicine');

    // User catches wrong stock on confirmation card and asks to fix it
    turn = handleConversationTurn(session, 'Nahi stock galat hai', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    expect(turn.effects.saveMedicine).toBeUndefined();
    session = turn.nextSession;
    expect(session.expectedField).toBe('availableStock');

    // Follow-up numeric reply updates draft stock right on the Safety Confirmation Card
    turn = handleConversationTurn(session, '10', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    session = turn.nextSession;
    expect(session.pendingConfirmation?.type).toBe('save_medicine');
    if (session.pendingConfirmation?.type === 'save_medicine') {
      expect(session.pendingConfirmation.draft.availableStock).toBe(10);
    }

    // Now confirm save
    turn = handleConversationTurn(session, 'Bilkul sahi hai', {
      language: 'hinglish',
      medicines: [],
      doses: [],
    });
    expect(turn.effects.saveMedicine?.availableStock).toBe(10);
  });

  it('handles reminder repeat alerts, lockscreen privacy hiding, snooze expiry, and voice dismiss without marking taken', () => {
    const now = new Date('2026-11-30T08:05:00');
    const rem: ActiveReminder = {
      id: 'rem_test',
      slotId: 'med_smart_1_2026-11-30_08:00',
      medicine: demoMed,
      scheduledTime: '08:00',
      date: '2026-11-30',
      isDemoReminder: false,
      triggeredAt: '2026-11-30T08:00:00.000Z',
      repeatAttempt: 0,
      lastAlertedAt: '2026-11-30T08:00:00.000Z',
    };

    // Privacy default hides drug name on lock screen notifications
    const privateNotif = buildLockscreenNotificationContent(rem, 'en', true);
    expect(privateNotif.title).not.toContain('Metformin');
    expect(privateNotif.body).not.toContain('Metformin');

    const visibleNotif = buildLockscreenNotificationContent(rem, 'en', false);
    expect(visibleNotif.title).toContain('Metformin');

    // Spoken alert text in Hindi, Hinglish, English
    expect(buildReminderSpokenText(rem, 'hi')).toContain('Metformin');
    expect(buildReminderSpokenText(rem, 'hinglish')).toContain('samay ho gaya hai');
    expect(buildReminderSpokenText(rem, 'en')).toContain('scheduled medicine reminder');

    // Repeat alert checks
    expect(
      shouldTriggerRepeatAlert(rem, 5, 3, new Date('2026-11-30T08:03:00.000Z'))
    ).toBe(false);
    expect(
      shouldTriggerRepeatAlert(rem, 5, 3, new Date('2026-11-30T08:05:00.000Z'))
    ).toBe(true);
    expect(
      shouldTriggerRepeatAlert({ ...rem, repeatAttempt: 3 }, 5, 3, new Date('2026-11-30T08:15:00.000Z'))
    ).toBe(false);

    // Snooze suppresses while active, re-triggers when expired
    const snoozeUntilFuture = computeSnoozeUntil(10, now);
    const activeSnoozeDose: DoseRecord = {
      id: 'med_smart_1_2026-11-30_08:00',
      medicineId: 'med_smart_1',
      date: '2026-11-30',
      scheduledTime: '08:00',
      status: 'snoozed',
      confirmedAt: null,
      snoozedUntil: snoozeUntilFuture,
      stockDeducted: false,
    };
    expect(findDueReminderSlot([demoMed], [activeSnoozeDose], new Set(), now)).toBeNull();

    const expiredSnoozeDose: DoseRecord = {
      ...activeSnoozeDose,
      snoozedUntil: new Date(now.getTime() - 60_000).toISOString(),
    };
    const retriggered = findDueReminderSlot([demoMed], [expiredSnoozeDose], new Set(), now);
    expect(retriggered).not.toBeNull();
    expect(retriggered?.medicine.id).toBe('med_smart_1');

    // Conversational dismiss and snooze return effects without logging taken
    const snoozeTurn = handleConversationTurn(createInitialConversationSession(), '10 minute baad', {
      language: 'hinglish',
      medicines: [demoMed],
      doses: [],
    });
    expect(snoozeTurn.effects.snoozeReminder).toEqual({ minutes: 10 });
    expect(snoozeTurn.effects.logDose).toBeUndefined();

    const dismissTurn = handleConversationTurn(createInitialConversationSession(), 'Dismiss reminder', {
      language: 'en',
      medicines: [demoMed],
      doses: [],
    });
    expect(dismissTurn.effects.dismissReminder).toBe(true);
    expect(dismissTurn.effects.logDose).toBeUndefined();
  });

  it('captures alternative recognition transcripts in VoiceEngine', () => {
    class AltFakeRecognition {
      lang = '';
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      static lastInstance: AltFakeRecognition | null = null;
      start = vi.fn(() => {
        AltFakeRecognition.lastInstance = this;
        this.onstart?.();
      });
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
    }

    Object.defineProperty(globalThis, 'window', {
      value: {
        SpeechRecognition: AltFakeRecognition,
        isSecureContext: true,
      },
      writable: true,
      configurable: true,
    });

    const engine = new VoiceEngine();
    let capturedAlts: string[] | undefined;
    engine.startListening(
      'hinglish',
      {
        onFinalTranscript: (_text, _conf, alts) => {
          capturedAlts = alts;
        },
      },
      'hi-IN'
    );

    const rec = AltFakeRecognition.lastInstance!;
    expect(rec.maxAlternatives).toBe(3);
    rec.onresult?.({
      resultIndex: 0,
      results: Object.assign(
        [
          Object.assign(
            [
              { transcript: 'hanji kar do', confidence: 0.9 },
              { transcript: 'haan ji kar do', confidence: 0.85 },
            ],
            { isFinal: true, length: 2 }
          ),
        ],
        { length: 1 }
      ),
    });

    expect(capturedAlts).toEqual(['haan ji kar do']);
  });
});

describe('VoiceCare Upgraded Reminder Scheduler, Queue, 30s Trigger & Voice Synthesis Cache', () => {
  beforeEach(() => {
    installMockLocalStorage();
  });

  const activeMorningMed: Medicine = {
    id: 'med_sched_1',
    name: 'Metformin',
    strength: '500mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'twice_daily',
    scheduledTimes: ['08:00', '20:00'],
    mealInstruction: 'after_food',
    startDate: '2026-11-25',
    durationDays: 30,
    availableStock: 10,
    notes: '',
    status: 'active',
    createdAt: '2026-11-25T00:00:00.000Z',
  };

  const activeMidMorningMed: Medicine = {
    id: 'med_sched_2',
    name: 'Amlodipine',
    strength: '5mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'once_daily',
    scheduledTimes: ['8:30 AM'],
    mealInstruction: 'anytime',
    startDate: '2026-11-25',
    durationDays: 30,
    availableStock: 5,
    notes: '',
    status: 'active',
    createdAt: '2026-11-25T00:00:00.000Z',
  };

  it('excludes paused, completed, and archived medicines and catches delayed startups in a queue', () => {
    const pausedMed: Medicine = { ...activeMorningMed, id: 'med_paused', status: 'paused' };
    const completedMed: Medicine = { ...activeMorningMed, id: 'med_completed', status: 'completed' };
    const archivedMed: Medicine = { ...activeMorningMed, id: 'med_archived', status: 'archived' };

    // Opening app at 09:10 AM (70 mins after 08:00, 40 mins after 08:30 AM) still catches both due active doses
    const now = new Date('2026-11-30T09:10:00');
    const queue = collectDueRemindersQueue(
      [pausedMed, completedMed, archivedMed, activeMorningMed, activeMidMorningMed],
      [],
      new Set(),
      now
    );

    expect(queue).toHaveLength(2);
    expect(queue[0].medicine.id).toBe('med_sched_1');
    expect(queue[0].scheduledTime).toBe('08:00');
    expect(queue[1].medicine.id).toBe('med_sched_2');
    expect(queue[1].scheduledTime).toBe('08:30');

    // Dismissing the first slot leaves only the second queued reminder
    const afterDismiss = collectDueRemindersQueue(
      [activeMorningMed, activeMidMorningMed],
      [],
      new Set([queue[0].slotId]),
      now
    );
    expect(afterDismiss).toHaveLength(1);
    expect(afterDismiss[0].medicine.id).toBe('med_sched_2');
  });

  it('routes 30-second scheduled demo trigger through the same due-reminder scheduler queue', () => {
    const start = new Date('2026-11-30T10:00:00');
    const trigger = createScheduledDemoTrigger([activeMorningMed], 30, start);

    // Not due at +15 seconds
    const beforeDue = collectDueRemindersQueue(
      [],
      [],
      new Set(),
      new Date(start.getTime() + 15_000),
      [trigger]
    );
    expect(beforeDue).toHaveLength(0);

    // Next upcoming diagnostics shows countdown cleanly
    const nextInfo = getNextUpcomingScheduleInfo(
      [activeMorningMed],
      [],
      [trigger],
      new Date(start.getTime() + 10_000)
    );
    expect(nextInfo.label).toContain('Scheduled Demo in 20s');

    // Fires cleanly at +30 seconds through exact same queue pipeline
    const atDue = collectDueRemindersQueue(
      [],
      [],
      new Set(),
      new Date(start.getTime() + 30_000),
      [trigger]
    );
    expect(atDue).toHaveLength(1);
    expect(atDue[0].isDemoReminder).toBe(true);
    expect(atDue[0].scheduledCountdownDemo).toBe(true);
  });

  it('persists dismissedReminderIds isolated per scope in localStorage', () => {
    const demo = resetDemoStore();
    expect(demo.dismissedReminderIds).toEqual([]);

    saveScopeData('personal', {
      medicines: [activeMorningMed],
      doses: [],
      dismissedReminderIds: ['med_sched_1_2026-11-30_08:00'],
      updatedAt: new Date().toISOString(),
    });

    expect(loadScopeData('personal').dismissedReminderIds).toEqual([
      'med_sched_1_2026-11-30_08:00',
    ]);
    expect(loadScopeData('demo').dismissedReminderIds).toEqual([]);
  });

  it('caches voices on voiceschanged and invokes onError cleanly when speech synthesis fails', () => {
    const mockVoice = { lang: 'hi-IN', name: 'Google हिन्दी' } as SpeechSynthesisVoice;
    let voicesLoaded: SpeechSynthesisVoice[] = [];
    const hooks: {
      voicesChangedCb: (() => void) | null;
      lastUtterance: {
        lang?: string;
        voice?: SpeechSynthesisVoice | null;
        onerror?: ((e: { error: string }) => void) | null;
      } | null;
    } = {
      voicesChangedCb: null,
      lastUtterance: null,
    };

    class MockUtterance {
      text: string;
      lang = '';
      rate = 1;
      volume = 1;
      pitch = 1;
      voice: SpeechSynthesisVoice | null = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }

    Object.defineProperty(globalThis, 'SpeechSynthesisUtterance', {
      value: MockUtterance,
      writable: true,
      configurable: true,
    });

    Object.defineProperty(globalThis, 'window', {
      value: {
        speechSynthesis: {
          getVoices: () => voicesLoaded,
          addEventListener: (ev: string, cb: () => void) => {
            if (ev === 'voiceschanged') hooks.voicesChangedCb = cb;
          },
          cancel: vi.fn(),
          speak: vi.fn((u: MockUtterance) => {
            hooks.lastUtterance = u;
          }),
        },
      },
      writable: true,
      configurable: true,
    });

    const engine = new VoiceEngine();
    expect(engine.getSpeechSynthesisStatus().voiceCount).toBe(0);

    // Simulate async browser voices loading
    voicesLoaded = [mockVoice];
    hooks.voicesChangedCb?.();
    const status = engine.getSpeechSynthesisStatus();
    expect(status.voiceCount).toBe(1);
    expect(status.hasHindiVoice).toBe(true);

    let capturedError = '';
    let ended = false;
    engine.speak('दवाई का समय हो गया है', 'hi', {
      onError: (err) => {
        capturedError = err;
      },
      onEnd: () => {
        ended = true;
      },
    });

    expect(hooks.lastUtterance?.voice).toBe(mockVoice);
    hooks.lastUtterance?.onerror?.({ error: 'synthesis-failed' });
    expect(capturedError).toContain('synthesis-failed');
    expect(ended).toBe(true);
  });

  it('does not access speechSynthesis during VoiceEngine construction and renders dashboard immediately by default', () => {
    const getVoicesSpy = vi.fn(() => []);
    const addEventListenerSpy = vi.fn();
    Object.defineProperty(globalThis, 'window', {
      value: {
        speechSynthesis: {
          getVoices: getVoicesSpy,
          addEventListener: addEventListenerSpy,
        },
      },
      writable: true,
      configurable: true,
    });

    const engine = new VoiceEngine();
    expect(getVoicesSpy).not.toHaveBeenCalled();
    expect(addEventListenerSpy).not.toHaveBeenCalled();
    expect(DEFAULT_PREFERENCES.onboardingCompleted).toBe(true);

    // Lazily binds only when speech status or playback is explicitly requested
    engine.getSpeechSynthesisStatus();
    expect(getVoicesSpy).toHaveBeenCalled();
    expect(addEventListenerSpy).toHaveBeenCalledTimes(1);

    // Properly disposes voiceschanged listener
    const removeEventListenerSpy = vi.fn();
    (window.speechSynthesis as unknown as { removeEventListener: typeof removeEventListenerSpy }).removeEventListener =
      removeEventListenerSpy;
    engine.disposeVoicesListener();
    expect(removeEventListenerSpy).toHaveBeenCalledTimes(1);
  });
});

describe('Mobile Browser Compatibility, Corrupted Storage Recovery & Permission Cleanup', () => {
  beforeEach(() => {
    installMockLocalStorage();
  });

  it('initializes cleanly on a fresh browser session and safely recovers corrupted preferences & partial scope records without losing valid medicines', () => {
    // 1. Fresh empty cache defaults
    const freshPrefs = loadPreferences();
    expect(freshPrefs.onboardingCompleted).toBe(true);
    expect(freshPrefs.language).toBe('en');
    expect(freshPrefs.activeScope).toBe('personal');

    // 2. Corrupted preferences (invalid language/scope/scale) fall back safely without throwing
    window.localStorage.setItem(
      'voicecare_prefs_v1',
      JSON.stringify({
        language: 'invalid_lang',
        activeScope: 'unknown_scope',
        textScale: 999,
        theme: null,
        speechVolume: NaN,
      })
    );
    const recoveredPrefs = loadPreferences();
    expect(recoveredPrefs.language).toBe('en');
    expect(recoveredPrefs.activeScope).toBe('personal');
    expect(recoveredPrefs.textScale).toBe('standard');
    expect(recoveredPrefs.theme).toBe('light');

    // 3. Corrupted personal store with 1 valid medicine + 2 malformed entries preserves the valid record intact
    window.localStorage.setItem(
      'voicecare_personal_v1',
      JSON.stringify({
        medicines: [
          null,
          { id: '', name: 123 },
          {
            id: 'med_valid_1',
            name: 'Metformin',
            strength: '500mg',
            quantityPerDose: 1,
            stockUnit: 'tablets',
            frequency: 'once_daily',
            scheduledTimes: ['08:00', 'bad-time'],
            mealInstruction: 'after_food',
            startDate: '2026-11-01',
            durationDays: 30,
            availableStock: 12,
            notes: '',
            status: 'active',
            createdAt: '2026-11-01T08:00:00.000Z',
          },
        ],
        doses: [null, { id: 'bad' }],
      })
    );
    const loadedPersonal = loadScopeData('personal');
    expect(loadedPersonal.medicines).toHaveLength(1);
    expect(loadedPersonal.medicines[0].name).toBe('Metformin');
    expect(loadedPersonal.medicines[0].scheduledTimes).toEqual(['08:00']);
    expect(loadedPersonal.doses).toEqual([]);

    // 4. Completely invalid JSON never crashes and does not delete the raw storage key on read
    window.localStorage.setItem('voicecare_personal_v1', '{broken-json');
    expect(loadScopeData('personal').medicines).toEqual([]);
    expect(window.localStorage.getItem('voicecare_personal_v1')).toBe('{broken-json');
  });

  it('handles unsupported SpeechRecognition / Safari / WebView environments gracefully without throwing', () => {
    Object.defineProperty(globalThis, 'window', {
      value: { isSecureContext: true },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {},
      writable: true,
      configurable: true,
    });

    const caps = getVoiceCapabilities();
    expect(caps.recognitionSupported).toBe(false);
    expect(caps.synthesisSupported).toBe(false);
    expect(caps.mediaDevicesSupported).toBe(false);

    const engine = new VoiceEngine();
    let errCode = '';
    const started = engine.startListening('en', {
      onError: (code) => {
        errCode = code;
      },
    });
    expect(started).toBe(false);
    expect(errCode).toBe('unsupported');
  });

  it('handles denied microphone permission and cleans up permission & recognition listeners properly', async () => {
    const removePermListener = vi.fn();
    let permChangeHandler: (() => void) | null = null;

    Object.defineProperty(globalThis, 'navigator', {
      value: {
        mediaDevices: {
          getUserMedia: vi.fn().mockRejectedValue(new Error('Permission denied')),
        },
        permissions: {
          query: vi.fn().mockResolvedValue({
            state: 'denied',
            addEventListener: (_ev: string, cb: () => void) => {
              permChangeHandler = cb;
            },
            removeEventListener: removePermListener,
          }),
        },
      },
      writable: true,
      configurable: true,
    });

    const engine = new VoiceEngine();
    const access = await engine.requestMicrophoneAccess();
    expect(access.granted).toBe(false);
    expect(access.error).toContain('Permission denied');

    const observedStates: string[] = [];
    const unsubscribe = engine.watchMicrophonePermission((st) => observedStates.push(st));
    // Wait a microtask for async permissions.query resolution
    await new Promise((r) => setTimeout(r, 0));
    expect(observedStates).toEqual(['denied']);
    expect(permChangeHandler).not.toBeNull();

    // Unsubscribing cleanly removes the 'change' listener
    unsubscribe();
    expect(removePermListener).toHaveBeenCalledTimes(1);
  });

  it('blocks pre-gesture AudioContext instantiation on mobile browsers to prevent autoplay console errors', async () => {
    const audioCtorSpy = vi.fn();
    Object.defineProperty(globalThis, 'window', {
      value: {
        AudioContext: audioCtorSpy,
      },
      writable: true,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        userActivation: { hasBeenActive: false },
      },
      writable: true,
      configurable: true,
    });

    const res = await playReminderChime(0.8);
    expect(res.played).toBe(false);
    expect(res.blockedByAutoplay).toBe(true);
    expect(audioCtorSpy).not.toHaveBeenCalled();
  });
});



