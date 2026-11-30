export type AppLanguage = 'en' | 'hi' | 'hinglish';

export type NavTab = 'home' | 'medicines' | 'reports' | 'caregiver' | 'settings';

export type DataScope = 'personal' | 'demo';

export type TextScale = 'standard' | 'large' | 'xlarge';

export type StockUnit =
  | 'tablets'
  | 'capsules'
  | 'ml'
  | 'drops'
  | 'sachets'
  | 'puffs'
  | 'units';

export type MealInstruction = '' | 'before_food' | 'after_food' | 'with_food' | 'anytime';

export type FrequencyType = 'once_daily' | 'twice_daily' | 'thrice_daily' | 'custom';

export type MedicineStatus = 'active' | 'archived' | 'completed' | 'paused';

export interface Medicine {
  id: string;
  name: string;
  strength: string; // Only explicitly entered strength (e.g. "500mg"), empty string if not provided
  quantityPerDose: number; // Confirmed dose quantity (e.g. 1)
  stockUnit: StockUnit;
  frequency: FrequencyType;
  scheduledTimes: string[]; // Exact 24h "HH:mm" strings explicitly confirmed by user
  mealInstruction: MealInstruction;
  startDate: string; // YYYY-MM-DD
  durationDays: number | null; // null if ongoing / not specified
  availableStock: number;
  notes: string;
  status: MedicineStatus;
  createdAt: string;
}

export type DoseStatus = 'taken' | 'skipped' | 'snoozed' | 'unconfirmed';

export type ScheduleSlotState = 'upcoming' | 'due' | 'taken' | 'skipped' | 'unconfirmed';

export interface DoseRecord {
  id: string; // Deterministic `${medicineId}_${date}_${scheduledTime}` to prevent duplicates
  medicineId: string;
  date: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  status: DoseStatus;
  confirmedAt: string | null;
  snoozedUntil: string | null;
  stockDeducted: boolean;
}

export interface ScheduledDoseSlot {
  id: string;
  medicine: Medicine;
  date: string;
  scheduledTime: string;
  state: ScheduleSlotState;
  record: DoseRecord | null;
}

export type StockHealth = 'sufficient' | 'refill_soon' | 'out_of_stock';

export type VoiceIntentType =
  | 'ADD_MEDICINE'
  | 'CONFIRM'
  | 'REJECT'
  | 'CANCEL'
  | 'LOG_TAKEN'
  | 'LOG_SKIPPED'
  | 'SNOOZE_REMINDER'
  | 'DISMISS_REMINDER'
  | 'CHECK_SCHEDULE'
  | 'CHECK_STOCK'
  | 'UPDATE_STOCK'
  | 'REFILL_STOCK'
  | 'GET_REPORT'
  | 'NAVIGATE'
  | 'CHANGE_LANGUAGE'
  | 'RESUME_CONVERSATION'
  | 'UNKNOWN';

export type RecognitionLocaleOption = 'auto' | 'en-IN' | 'hi-IN';

export interface ExtractedMedicineEntities {
  name?: string;
  strength?: string;
  quantityPerDose?: number;
  stockUnit?: StockUnit;
  frequency?: FrequencyType;
  scheduledTimes?: string[];
  mealInstruction?: MealInstruction;
  startDate?: string;
  durationDays?: number;
  availableStock?: number;
  notes?: string;
}

export interface ParsedIntent {
  intent: VoiceIntentType;
  confidence: number;
  rawText: string;
  normalizedText?: string;
  isNegativeConfirmation?: boolean;
  entities: ExtractedMedicineEntities & {
    medicineQuery?: string;
    refillAmount?: number;
    updateStockAmount?: number;
    updateStockUnit?: StockUnit;
    snoozeMinutes?: number;
    isCorrection?: boolean;
    targetTab?: NavTab;
    targetLanguage?: AppLanguage;
    reportPeriod?: 'daily' | 'weekly' | 'monthly';
    ambiguousTimeMention?: string;
  };
  alternatives?: string[];
  clarificationNeeded?: boolean;
  clarificationReason?: string;
}

export type VoiceAssistantState =
  | 'ready'
  | 'listening'
  | 'processing'
  | 'waiting_for_answer'
  | 'waiting_for_confirmation'
  | 'speaking'
  | 'error';

export type ConversationStatus = VoiceAssistantState;

export type ExpectedField =
  | 'name'
  | 'quantityPerDose'
  | 'scheduledTimes'
  | 'availableStock'
  | 'medicineQuery'
  | 'refillAmount'
  | 'confirmation'
  | null;

export interface DisambiguationCandidate {
  id: string;
  label: string;
  sublabel: string;
  slot?: ScheduledDoseSlot;
  medicine?: Medicine;
  refillAmount?: number;
  updateStockAmount?: number;
}

export type PendingConfirmation =
  | {
      type: 'confirm_stock_answer';
      confirmationToken?: string;
      mode: 'draft' | 'update_existing';
      value: number;
      unit: StockUnit;
      draft?: DraftMedicine;
      medicineId?: string;
      medicineName?: string;
      previousStock?: number;
      summaryText: string;
    }
  | {
      type: 'save_medicine';
      confirmationToken?: string;
      draft: DraftMedicine;
      summaryText: string;
    }
  | {
      type: 'update_stock';
      confirmationToken?: string;
      medicineId: string;
      medicineName: string;
      previousStock: number;
      nextStock: number;
      unit: StockUnit;
      summaryText: string;
    }
  | {
      type: 'refill_stock';
      confirmationToken?: string;
      medicineId: string;
      medicineName: string;
      previousStock: number;
      addedAmount: number;
      nextStock: number;
      unit: StockUnit;
      summaryText: string;
    }
  | {
      type: 'disambiguate';
      confirmationToken?: string;
      action: 'take' | 'skip' | 'refill' | 'update_stock';
      candidates: DisambiguationCandidate[];
      summaryText: string;
    };

export interface ConversationSession {
  activeIntent: VoiceIntentType | null;
  currentQuestion: string;
  expectedField: ExpectedField;
  collectedFields: DraftMedicine | null;
  missingFields: Array<'name' | 'quantityPerDose' | 'scheduledTimes' | 'availableStock'>;
  selectedMedicineId: string | null;
  pendingConfirmation: PendingConfirmation | null;
  previousQuestion: string;
  conversationStatus: ConversationStatus;
  lastTranscript: string;
  assistantMessage: string;
  errorMessage: string;
  ambiguousTimeMention?: string;
  pendingStatusOutcome?: 'success' | null;
}

export interface VoiceDiagnosticSnapshot {
  rawTranscript: string;
  normalizedTranscript: string;
  recognitionLocale: string;
  recognitionConfidence: number | null;
  detectedIntent: VoiceIntentType | string;
  expectedField: ExpectedField;
  extractedValues: Record<string, unknown>;
  pendingConfirmation: string | null;
  lastActionResult: string;
  lastError: string | null;
  timestamp: string;
}

export interface DraftMedicine {
  name: string;
  strength: string;
  quantityPerDose: number | null;
  stockUnit: StockUnit;
  frequency: FrequencyType | '';
  scheduledTimes: string[];
  mealInstruction: MealInstruction;
  startDate: string;
  durationDays: number | null;
  availableStock: number | null;
  notes: string;
}

export type RepeatIntervalMinutes = 2 | 5 | 10;
export type SnoozeDurationMinutes = 5 | 10 | 15;

export interface UserPreferences {
  language: AppLanguage;
  theme: 'light' | 'dark';
  simpleMode: boolean;
  textScale: TextScale;
  onboardingCompleted: boolean;
  speakResponses: boolean;
  reminderSound: boolean;
  spokenReminderEnabled: boolean;
  speechVolume: number; // 0.2 .. 1.0
  speechRate: number; // 0.7 .. 1.2
  chimeVolume: number; // 0.2 .. 1.0
  reminderRepeatIntervalMinutes: RepeatIntervalMinutes;
  reminderMaxRepeats: number; // 0, 2, 3, 5
  snoozeDurationMinutes: SnoozeDurationMinutes;
  privacyHideLockscreenDetails: boolean;
  activeScope: DataScope;
  speechLocaleOverride?: string;
  recognitionLocale?: RecognitionLocaleOption;
  autoResumeListening?: boolean;
}

export interface ScopedStoreData {
  medicines: Medicine[];
  doses: DoseRecord[];
  dismissedReminderIds?: string[];
  updatedAt: string;
}

export interface ActiveReminder {
  id: string;
  slotId: string;
  medicine: Medicine;
  scheduledTime: string;
  date: string;
  isDemoReminder: boolean;
  triggeredAt: string;
  repeatAttempt?: number;
  lastAlertedAt?: string;
  scheduledCountdownDemo?: boolean;
  testOnlyPopup?: boolean;
}

export interface ScheduledReminderTrigger {
  id: string;
  slotId: string;
  medicine: Medicine;
  scheduledTime: string;
  date: string;
  triggerAtMs: number;
  isDemoReminder: boolean;
  scheduledCountdownDemo?: boolean;
}

export type AudioActivationStatus = 'uninitialized' | 'ready' | 'blocked' | 'unsupported';

export interface ReminderDiagnostics {
  currentLocalTime: string;
  nextScheduledReminderLabel: string;
  schedulerRunning: boolean;
  lastCheckAt: string | null;
  lastTriggeredReminderId: string | null;
  notificationPermission: NotificationPermission | 'unsupported';
  audioStatus: AudioActivationStatus;
  speechSynthesisAvailable: boolean;
  speechVoiceCount: number;
  lastError: string | null;
  queueLength: number;
}

export interface BrowserLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  voiceCount: number;
}

export interface DemoProgress {
  addedMedicine: boolean;
  triggeredReminder: boolean;
  confirmedDose: boolean;
  checkedReport: boolean;
}
