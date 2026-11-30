import {
  DataScope,
  DoseRecord,
  Medicine,
  ScopedStoreData,
  UserPreferences,
} from '../types/voicecare';
import { buildDoseId, toLocalDateISO } from './MedicationService';

const STORAGE_KEYS = {
  personal: 'voicecare_personal_v1',
  demo: 'voicecare_demo_v1',
  prefs: 'voicecare_prefs_v1',
} as const;

export const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'en',
  theme: 'light',
  simpleMode: true,
  textScale: 'standard',
  onboardingCompleted: true,
  speakResponses: true,
  reminderSound: true,
  spokenReminderEnabled: true,
  speechVolume: 0.95,
  speechRate: 0.92,
  chimeVolume: 0.85,
  reminderRepeatIntervalMinutes: 5,
  reminderMaxRepeats: 3,
  snoozeDurationMinutes: 10,
  privacyHideLockscreenDetails: true,
  activeScope: 'personal',
  recognitionLocale: 'auto',
  autoResumeListening: true,
};

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

const VALID_LANGUAGES = new Set(['en', 'hi', 'hinglish']);
const VALID_THEMES = new Set(['light', 'dark']);
const VALID_SCALES = new Set(['standard', 'large', 'xlarge']);
const VALID_SCOPES = new Set(['personal', 'demo']);
const VALID_REC_LOCALES = new Set(['auto', 'en-IN', 'hi-IN']);
const VALID_REPEAT_INTERVALS = new Set([2, 5, 10]);
const VALID_SNOOZE_MINS = new Set([5, 10, 15]);
const VALID_STOCK_UNITS = new Set(['tablets', 'capsules', 'ml', 'drops', 'sachets', 'puffs', 'units']);
const VALID_MED_STATUSES = new Set(['active', 'completed', 'archived']);
const VALID_DOSE_STATUSES = new Set(['taken', 'skipped', 'snoozed', 'unconfirmed']);

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!isPlainObject(raw)) return { ...DEFAULT_PREFERENCES };
  const p = raw as Partial<UserPreferences>;
  return {
    language: VALID_LANGUAGES.has(p.language as string)
      ? (p.language as UserPreferences['language'])
      : DEFAULT_PREFERENCES.language,
    theme: VALID_THEMES.has(p.theme as string)
      ? (p.theme as UserPreferences['theme'])
      : DEFAULT_PREFERENCES.theme,
    simpleMode:
      typeof p.simpleMode === 'boolean' ? p.simpleMode : DEFAULT_PREFERENCES.simpleMode,
    textScale: VALID_SCALES.has(p.textScale as string)
      ? (p.textScale as UserPreferences['textScale'])
      : DEFAULT_PREFERENCES.textScale,
    onboardingCompleted:
      typeof p.onboardingCompleted === 'boolean'
        ? p.onboardingCompleted
        : DEFAULT_PREFERENCES.onboardingCompleted,
    speakResponses:
      typeof p.speakResponses === 'boolean'
        ? p.speakResponses
        : DEFAULT_PREFERENCES.speakResponses,
    reminderSound:
      typeof p.reminderSound === 'boolean' ? p.reminderSound : DEFAULT_PREFERENCES.reminderSound,
    spokenReminderEnabled:
      typeof p.spokenReminderEnabled === 'boolean'
        ? p.spokenReminderEnabled
        : DEFAULT_PREFERENCES.spokenReminderEnabled,
    speechVolume:
      typeof p.speechVolume === 'number' && Number.isFinite(p.speechVolume)
        ? Math.min(1, Math.max(0.1, p.speechVolume))
        : DEFAULT_PREFERENCES.speechVolume,
    speechRate:
      typeof p.speechRate === 'number' && Number.isFinite(p.speechRate)
        ? Math.min(1.5, Math.max(0.6, p.speechRate))
        : DEFAULT_PREFERENCES.speechRate,
    chimeVolume:
      typeof p.chimeVolume === 'number' && Number.isFinite(p.chimeVolume)
        ? Math.min(1, Math.max(0.1, p.chimeVolume))
        : DEFAULT_PREFERENCES.chimeVolume,
    reminderRepeatIntervalMinutes: VALID_REPEAT_INTERVALS.has(
      p.reminderRepeatIntervalMinutes as number
    )
      ? (p.reminderRepeatIntervalMinutes as UserPreferences['reminderRepeatIntervalMinutes'])
      : DEFAULT_PREFERENCES.reminderRepeatIntervalMinutes,
    reminderMaxRepeats:
      typeof p.reminderMaxRepeats === 'number' &&
      Number.isFinite(p.reminderMaxRepeats) &&
      p.reminderMaxRepeats >= 0
        ? Math.min(10, Math.round(p.reminderMaxRepeats))
        : DEFAULT_PREFERENCES.reminderMaxRepeats,
    snoozeDurationMinutes: VALID_SNOOZE_MINS.has(p.snoozeDurationMinutes as number)
      ? (p.snoozeDurationMinutes as UserPreferences['snoozeDurationMinutes'])
      : DEFAULT_PREFERENCES.snoozeDurationMinutes,
    privacyHideLockscreenDetails:
      typeof p.privacyHideLockscreenDetails === 'boolean'
        ? p.privacyHideLockscreenDetails
        : DEFAULT_PREFERENCES.privacyHideLockscreenDetails,
    activeScope: VALID_SCOPES.has(p.activeScope as string)
      ? (p.activeScope as UserPreferences['activeScope'])
      : DEFAULT_PREFERENCES.activeScope,
    speechLocaleOverride:
      typeof p.speechLocaleOverride === 'string' && p.speechLocaleOverride.trim()
        ? p.speechLocaleOverride.trim()
        : undefined,
    recognitionLocale: VALID_REC_LOCALES.has(p.recognitionLocale as string)
      ? (p.recognitionLocale as UserPreferences['recognitionLocale'])
      : DEFAULT_PREFERENCES.recognitionLocale,
    autoResumeListening:
      typeof p.autoResumeListening === 'boolean'
        ? p.autoResumeListening
        : DEFAULT_PREFERENCES.autoResumeListening,
  };
}

function sanitizeMedicine(raw: unknown): Medicine | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const times = Array.isArray(raw.scheduledTimes)
    ? raw.scheduledTimes.filter((t): t is string => typeof t === 'string' && /^\d{1,2}:\d{2}$/.test(t.trim()))
    : [];
  const qty =
    typeof raw.quantityPerDose === 'number' && Number.isFinite(raw.quantityPerDose) && raw.quantityPerDose > 0
      ? raw.quantityPerDose
      : 1;
  const stock =
    typeof raw.availableStock === 'number' && Number.isFinite(raw.availableStock) && raw.availableStock >= 0
      ? raw.availableStock
      : 0;
  return {
    id: raw.id,
    name: raw.name.trim(),
    strength: typeof raw.strength === 'string' ? raw.strength : '',
    quantityPerDose: qty,
    stockUnit: VALID_STOCK_UNITS.has(raw.stockUnit as string)
      ? (raw.stockUnit as Medicine['stockUnit'])
      : 'tablets',
    frequency:
      typeof raw.frequency === 'string' ? (raw.frequency as Medicine['frequency']) : 'once_daily',
    scheduledTimes: times,
    mealInstruction:
      typeof raw.mealInstruction === 'string'
        ? (raw.mealInstruction as Medicine['mealInstruction'])
        : '',
    startDate:
      typeof raw.startDate === 'string' && raw.startDate.trim()
        ? raw.startDate
        : toLocalDateISO(),
    durationDays:
      typeof raw.durationDays === 'number' && Number.isFinite(raw.durationDays) && raw.durationDays > 0
        ? raw.durationDays
        : null,
    availableStock: stock,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    status: VALID_MED_STATUSES.has(raw.status as string)
      ? (raw.status as Medicine['status'])
      : 'active',
    createdAt:
      typeof raw.createdAt === 'string' && raw.createdAt.trim()
        ? raw.createdAt
        : new Date().toISOString(),
  };
}

function sanitizeDose(raw: unknown): DoseRecord | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.medicineId !== 'string' ||
    typeof raw.date !== 'string' ||
    typeof raw.scheduledTime !== 'string'
  ) {
    return null;
  }
  if (!VALID_DOSE_STATUSES.has(raw.status as string)) return null;
  return {
    id: raw.id,
    medicineId: raw.medicineId,
    date: raw.date,
    scheduledTime: raw.scheduledTime,
    status: raw.status as DoseRecord['status'],
    confirmedAt: typeof raw.confirmedAt === 'string' ? raw.confirmedAt : null,
    snoozedUntil: typeof raw.snoozedUntil === 'string' ? raw.snoozedUntil : null,
    stockDeducted: Boolean(raw.stockDeducted),
  };
}

export function loadPreferences(): UserPreferences {
  const storage = getStorage();
  if (!storage) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = storage.getItem(STORAGE_KEYS.prefs);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
  } catch {
    // Ignore quota errors gracefully
  }
}

/**
 * Creates clearly labelled fictional demo data for hackathon demonstrations.
 * Kept strictly isolated from personal user data.
 */
export function buildFictionalDemoData(now: Date = new Date()): ScopedStoreData {
  const startDateObj = new Date(now);
  startDateObj.setDate(startDateObj.getDate() - 10);
  const startDate = toLocalDateISO(startDateObj);

  const medicines: Medicine[] = [
    {
      id: 'demo_med_metformin',
      name: 'Metformin (Demo)',
      strength: '500mg',
      quantityPerDose: 1,
      stockUnit: 'tablets',
      frequency: 'twice_daily',
      scheduledTimes: ['08:00', '20:00'],
      mealInstruction: 'after_food',
      startDate,
      durationDays: 30,
      availableStock: 18,
      notes: 'Fictional demo entry — prescribed after breakfast and dinner.',
      status: 'active',
      createdAt: startDateObj.toISOString(),
    },
    {
      id: 'demo_med_amlodipine',
      name: 'Amlodipine (Demo)',
      strength: '5mg',
      quantityPerDose: 1,
      stockUnit: 'tablets',
      frequency: 'once_daily',
      scheduledTimes: ['09:00'],
      mealInstruction: 'anytime',
      startDate,
      durationDays: 30,
      availableStock: 4, // Deliberately low stock (4 days left -> Refill soon)
      notes: 'Fictional demo entry — morning dose.',
      status: 'active',
      createdAt: startDateObj.toISOString(),
    },
    {
      id: 'demo_med_pantoprazole',
      name: 'Pantoprazole (Demo)',
      strength: '40mg',
      quantityPerDose: 1,
      stockUnit: 'capsules',
      frequency: 'once_daily',
      scheduledTimes: ['07:30'],
      mealInstruction: 'before_food',
      startDate,
      durationDays: 14,
      availableStock: 9,
      notes: 'Fictional demo entry — 30 minutes before breakfast.',
      status: 'active',
      createdAt: startDateObj.toISOString(),
    },
  ];

  const doses: DoseRecord[] = [];

  // Seed deterministic fictional history for the past 6 days (excluding today so today can be demonstrated live)
  for (let offset = 6; offset >= 1; offset--) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const dateISO = toLocalDateISO(d);

    for (const med of medicines) {
      for (const time of med.scheduledTimes) {
        const id = buildDoseId(med.id, dateISO, time);
        let status: DoseRecord['status'] = 'taken';
        // Include 1 realistic skipped and 1 unconfirmed entry so reports & charts are accurate and informative
        if (offset === 3 && med.id === 'demo_med_metformin' && time === '20:00') {
          status = 'skipped';
        } else if (offset === 2 && med.id === 'demo_med_amlodipine') {
          status = 'unconfirmed';
        }

        if (status !== 'unconfirmed') {
          doses.push({
            id,
            medicineId: med.id,
            date: dateISO,
            scheduledTime: time,
            status,
            confirmedAt: new Date(`${dateISO}T${time}:05`).toISOString(),
            snoozedUntil: null,
            stockDeducted: status === 'taken',
          });
        }
      }
    }
  }

  // Mark today's earliest fictional dose (07:30) taken if current time is past 08:00 so progress bar shows live progress
  const todayISO = toLocalDateISO(now);
  if (now.getHours() >= 8) {
    doses.push({
      id: buildDoseId('demo_med_pantoprazole', todayISO, '07:30'),
      medicineId: 'demo_med_pantoprazole',
      date: todayISO,
      scheduledTime: '07:30',
      status: 'taken',
      confirmedAt: new Date(`${todayISO}T07:35:00`).toISOString(),
      snoozedUntil: null,
      stockDeducted: true,
    });
  }

  return {
    medicines,
    doses,
    dismissedReminderIds: [],
    updatedAt: now.toISOString(),
  };
}

export function loadScopeData(scope: DataScope): ScopedStoreData {
  const storage = getStorage();
  const key = STORAGE_KEYS[scope];

  if (storage) {
    try {
      const raw = storage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (isPlainObject(parsed)) {
          const medicines = Array.isArray(parsed.medicines)
            ? parsed.medicines.map(sanitizeMedicine).filter((m): m is Medicine => m !== null)
            : [];
          const doses = Array.isArray(parsed.doses)
            ? parsed.doses.map(sanitizeDose).filter((d): d is DoseRecord => d !== null)
            : [];
          const dismissedReminderIds = Array.isArray(parsed.dismissedReminderIds)
            ? parsed.dismissedReminderIds.filter((id): id is string => typeof id === 'string')
            : [];
          return {
            medicines,
            doses,
            dismissedReminderIds,
            updatedAt:
              typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
          };
        }
      }
    } catch {
      // Never delete or overwrite unreadable storage automatically on read; fall back cleanly in memory
    }
  }

  if (scope === 'demo') {
    const seeded = buildFictionalDemoData();
    saveScopeData('demo', seeded);
    return seeded;
  }

  return {
    medicines: [],
    doses: [],
    dismissedReminderIds: [],
    updatedAt: new Date().toISOString(),
  };
}

export function saveScopeData(scope: DataScope, data: ScopedStoreData): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    const payload: ScopedStoreData = {
      ...data,
      dismissedReminderIds: data.dismissedReminderIds ?? [],
      updatedAt: new Date().toISOString(),
    };
    storage.setItem(STORAGE_KEYS[scope], JSON.stringify(payload));
  } catch {
    // Ignore storage write errors gracefully
  }
}

export function resetDemoStore(): ScopedStoreData {
  const fresh = buildFictionalDemoData();
  saveScopeData('demo', fresh);
  return fresh;
}

export function clearAllPersonalData(): ScopedStoreData {
  const empty: ScopedStoreData = {
    medicines: [],
    doses: [],
    dismissedReminderIds: [],
    updatedAt: new Date().toISOString(),
  };
  saveScopeData('personal', empty);
  return empty;
}

export function exportScopeDataAsJson(scope: DataScope): string {
  const data = loadScopeData(scope);
  return JSON.stringify(
    {
      application: 'VoiceCare',
      scope,
      exportedAt: new Date().toISOString(),
      ...data,
    },
    null,
    2
  );
}
