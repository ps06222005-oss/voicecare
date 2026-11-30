import {
  ActiveReminder,
  AppLanguage,
  AudioActivationStatus,
  DoseRecord,
  Medicine,
  ScheduledReminderTrigger,
} from '../types/voicecare';
import { formatStockUnit, formatTime12h } from './LanguageService';
import {
  getScheduleSlotsForDate,
  isMedicineScheduledOnDate,
  normalizeTime24h,
  timeToMinutes,
  toLocalDateISO,
} from './MedicationService';

let sharedAudioCtx: AudioContext | null = null;
let lastAudioStatus: AudioActivationStatus =
  typeof window === 'undefined' ? 'unsupported' : 'uninitialized';
let userGestureActivated = false;

export function markUserGestureActivated(): void {
  userGestureActivated = true;
}

export function hasUserGestureActivation(): boolean {
  if (userGestureActivated) return true;
  if (typeof navigator === 'undefined') return false;
  try {
    const nav = navigator as Navigator & { userActivation?: { hasBeenActive?: boolean } };
    if (nav.userActivation && typeof nav.userActivation.hasBeenActive === 'boolean') {
      return nav.userActivation.hasBeenActive;
    }
  } catch {
    // Ignore restricted navigator access
  }
  return false;
}

/**
 * Installs passive one-time interaction listeners so reminder audio/speech
 * only initializes after a real user gesture (required by iOS Safari & mobile Chrome).
 */
export function installPassiveUserGestureTracker(): () => void {
  if (typeof document === 'undefined' || userGestureActivated) {
    return () => {};
  }
  const onGesture = () => {
    userGestureActivated = true;
    cleanup();
  };
  const cleanup = () => {
    document.removeEventListener('pointerdown', onGesture);
    document.removeEventListener('keydown', onGesture);
    document.removeEventListener('touchstart', onGesture);
  };
  document.addEventListener('pointerdown', onGesture, { once: true, passive: true });
  document.addEventListener('keydown', onGesture, { once: true, passive: true });
  document.addEventListener('touchstart', onGesture, { once: true, passive: true });
  return cleanup;
}

export interface ChimePlaybackResult {
  played: boolean;
  blockedByAutoplay?: boolean;
  error?: string;
}

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function getAudioActivationStatus(): AudioActivationStatus {
  if (typeof window === 'undefined') return 'unsupported';
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return 'unsupported';
  if (sharedAudioCtx?.state === 'running') return 'ready';
  if (sharedAudioCtx?.state === 'suspended' && lastAudioStatus === 'blocked') return 'blocked';
  return lastAudioStatus;
}

/**
 * Unlocks Web Audio API on an explicit user tap/click so foreground reminders
 * can play chimes reliably where browser autoplay rules apply.
 */
export async function unlockReminderAudio(
  playConfirmationTone = true,
  volume = 0.75
): Promise<{
  unlocked: boolean;
  status: AudioActivationStatus;
  reason?: string;
}> {
  if (typeof window === 'undefined') {
    lastAudioStatus = 'unsupported';
    return {
      unlocked: false,
      status: 'unsupported',
      reason: 'Unavailable outside browser environment.',
    };
  }
  markUserGestureActivated();
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      lastAudioStatus = 'unsupported';
      return {
        unlocked: false,
        status: 'unsupported',
        reason: 'Web Audio API is not supported in this browser.',
      };
    }
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }

    const running = ctx.state === 'running';
    if (!running) {
      lastAudioStatus = 'blocked';
      return {
        unlocked: false,
        status: 'blocked',
        reason: 'Browser paused audio output. Tap Enable Reminder Audio again to allow sound.',
      };
    }

    lastAudioStatus = 'ready';
    if (playConfirmationTone) {
      await playReminderChime(volume);
    }
    return { unlocked: true, status: 'ready' };
  } catch (err) {
    lastAudioStatus = 'blocked';
    return {
      unlocked: false,
      status: 'blocked',
      reason: err instanceof Error ? err.message : 'Browser blocked audio initialization.',
    };
  }
}

/**
 * Plays a clear, warm 3-note healthcare chime via Web Audio API at configurable volume.
 * Reports whether browser autoplay blocked playback so the UI can show an audio activation prompt.
 * Does NOT attempt to override device silent mode, Do Not Disturb, or system hardware volume.
 */
export async function playReminderChime(volume = 0.85): Promise<ChimePlaybackResult> {
  if (typeof window === 'undefined') {
    return { played: false, error: 'Audio unavailable outside browser.' };
  }
  const clampedVol = Math.min(1.0, Math.max(0.05, Number.isFinite(volume) ? volume : 0.85));

  // Avoid creating/resuming AudioContext before any user gesture on mobile Safari/Chrome
  if (!hasUserGestureActivation() && sharedAudioCtx?.state !== 'running') {
    lastAudioStatus = 'blocked';
    return {
      played: false,
      blockedByAutoplay: true,
      error: 'Tap "Enable Reminder Audio" to allow reminder chimes on this device.',
    };
  }

  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      lastAudioStatus = 'unsupported';
      return { played: false, error: 'Web Audio API is not supported in this browser.' };
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        // Check state immediately below
      }
    }

    if (ctx.state !== 'running') {
      lastAudioStatus = 'blocked';
      return {
        played: false,
        blockedByAutoplay: true,
        error: 'Browser blocked reminder sound. Tap "Enable Reminder Audio" to allow chimes.',
      };
    }

    lastAudioStatus = 'ready';
    const now = ctx.currentTime;
    const peakGain = 0.3 * clampedVol;
    // Clear warm triad chime: C5 -> E5 -> G5
    const notes = [
      { freq: 523.25, offset: 0, duration: 0.36 },
      { freq: 659.25, offset: 0.2, duration: 0.36 },
      { freq: 783.99, offset: 0.4, duration: 0.55 },
    ];

    notes.forEach(({ freq, offset, duration }) => {
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, now + offset);

      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + offset + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);

      harmonicGain.gain.setValueAtTime(0.001, now + offset);
      harmonicGain.gain.exponentialRampToValueAtTime(peakGain * 0.2, now + offset + 0.03);
      harmonicGain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration * 0.75);

      osc.connect(gain);
      harmonic.connect(harmonicGain);
      gain.connect(ctx.destination);
      harmonicGain.connect(ctx.destination);

      osc.start(now + offset);
      osc.stop(now + offset + duration + 0.04);
      harmonic.start(now + offset);
      harmonic.stop(now + offset + duration + 0.04);
    });

    await new Promise<void>((resolve) => {
      window.setTimeout(resolve, 1020);
    });

    return { played: true };
  } catch (err) {
    return {
      played: false,
      error: err instanceof Error ? err.message : 'Unable to play reminder chime.',
    };
  }
}

/**
 * Generates clear, polite multilingual spoken alert text for an active reminder.
 */
export function buildReminderSpokenText(reminder: ActiveReminder, language: AppLanguage): string {
  const med = reminder.medicine;
  const timeStr = formatTime12h(reminder.scheduledTime, language);
  const unit = formatStockUnit(med.stockUnit, language);
  const strengthPart = med.strength ? ` ${med.strength}` : '';
  const demoPrefix = reminder.isDemoReminder
    ? language === 'hi'
      ? 'डेमो रिमाइंडर। '
      : 'Demo reminder. '
    : '';

  if (language === 'hi') {
    return `${demoPrefix}आपकी दवाई का समय हो गया है। कृपया अपनी दवाई का रिमाइंडर देखें। ${med.name}${strengthPart}, खुराक ${med.quantityPerDose} ${unit}, समय ${timeStr}।`;
  }
  if (language === 'hinglish') {
    return `${demoPrefix}Aapki dawai ka samay ho gaya hai. Please apna medicine reminder check karein. ${med.name}${strengthPart}, dose ${med.quantityPerDose} ${unit}, time ${timeStr}.`;
  }
  return `${demoPrefix}It is time for your scheduled medicine. Please check your scheduled medicine reminder. ${med.name}${strengthPart}, ${med.quantityPerDose} ${unit}, scheduled for ${timeStr}.`;
}

/**
 * Builds privacy-safe system notification content.
 * Hides specific medicine names and doses on lock screens by default.
 */
export function buildLockscreenNotificationContent(
  reminder: ActiveReminder,
  language: AppLanguage,
  hideDetails = true
): { title: string; body: string } {
  if (hideDetails) {
    if (language === 'hi') {
      return {
        title: reminder.isDemoReminder ? 'VoiceCare डेमो रिमाइंडर' : 'VoiceCare दवाई रिमाइंडर',
        body: 'आपकी निर्धारित दवाई का समय हो गया है। विवरण देखने के लिए VoiceCare खोलें।',
      };
    }
    if (language === 'hinglish') {
      return {
        title: reminder.isDemoReminder ? 'VoiceCare Demo Reminder' : 'VoiceCare Reminder',
        body: 'Aapki scheduled dawai ka time ho gaya hai. Details dekhne ke liye VoiceCare kholein.',
      };
    }
    return {
      title: reminder.isDemoReminder ? 'VoiceCare Demo Reminder' : 'VoiceCare Reminder',
      body: 'It is time for your scheduled medicine. Open VoiceCare to view private details.',
    };
  }

  const timeStr = formatTime12h(reminder.scheduledTime, language);
  const unit = formatStockUnit(reminder.medicine.stockUnit, language);
  return {
    title: `${reminder.isDemoReminder ? 'Demo Reminder' : 'VoiceCare Reminder'}: ${reminder.medicine.name}`,
    body: `${reminder.medicine.quantityPerDose} ${unit} scheduled for ${timeStr}.`,
  };
}

/**
 * Pure helper: determines if an unacknowledged active reminder should emit a repeat alert now.
 */
export function shouldTriggerRepeatAlert(
  reminder: ActiveReminder,
  repeatIntervalMinutes: number,
  maxRepeats: number,
  now: Date = new Date()
): boolean {
  if (reminder.testOnlyPopup) return false;
  if (maxRepeats <= 0 || repeatIntervalMinutes <= 0) return false;
  const currentAttempt = reminder.repeatAttempt ?? 0;
  if (currentAttempt >= maxRepeats) return false;

  const anchorIso = reminder.lastAlertedAt || reminder.triggeredAt;
  const anchorMs = new Date(anchorIso).getTime();
  if (Number.isNaN(anchorMs)) return false;

  const elapsedMs = now.getTime() - anchorMs;
  return elapsedMs >= repeatIntervalMinutes * 60 * 1000;
}

export function computeSnoozeUntil(snoozeMinutes: number, now: Date = new Date()): string {
  const safeMins = Math.max(1, Math.min(120, Math.round(snoozeMinutes)));
  return new Date(now.getTime() + safeMins * 60 * 1000).toISOString();
}

/**
 * Collects all currently due reminders (scheduled slots whose time has arrived today,
 * expired snoozed doses, and due scheduled countdown overrides) in deterministic chronological order.
 * Does NOT depend on exact second or exact minute equality, so brief delays/startup checks catch due doses cleanly.
 */
export function collectDueRemindersQueue(
  medicines: Medicine[],
  doses: DoseRecord[],
  dismissedSlotIds: Set<string>,
  now: Date = new Date(),
  scheduledOverrides: ScheduledReminderTrigger[] = []
): ActiveReminder[] {
  const nowMs = now.getTime();
  const nowISO = now.toISOString();
  const todayISO = toLocalDateISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const dueQueue: ActiveReminder[] = [];
  const seenSlotIds = new Set<string>();

  // 1. Evaluate explicit scheduled triggers (e.g., 30-second scheduled demo reminder)
  const dueOverrides = scheduledOverrides
    .filter((tr) => tr.triggerAtMs <= nowMs && !dismissedSlotIds.has(tr.slotId))
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs);

  for (const ov of dueOverrides) {
    if (seenSlotIds.has(ov.slotId)) continue;
    seenSlotIds.add(ov.slotId);
    dueQueue.push({
      id: ov.id,
      slotId: ov.slotId,
      medicine: ov.medicine,
      scheduledTime: ov.scheduledTime,
      date: ov.date,
      isDemoReminder: ov.isDemoReminder,
      scheduledCountdownDemo: ov.scheduledCountdownDemo,
      triggeredAt: nowISO,
      repeatAttempt: 0,
      lastAlertedAt: nowISO,
    });
  }

  // 2. Evaluate all active medication schedule slots for today
  const slots = getScheduleSlotsForDate(medicines, doses, todayISO, now);

  for (const slot of slots) {
    if (seenSlotIds.has(slot.id)) continue;
    if (dismissedSlotIds.has(slot.id)) continue;
    if (slot.state === 'taken' || slot.state === 'skipped') continue;

    // Respect active snooze timer; re-trigger immediately once snooze expires
    if (slot.record?.status === 'snoozed' && slot.record.snoozedUntil) {
      const snoozeExpiryMs = new Date(slot.record.snoozedUntil).getTime();
      if (!Number.isNaN(snoozeExpiryMs) && snoozeExpiryMs > nowMs) {
        continue;
      }
      seenSlotIds.add(slot.id);
      dueQueue.push({
        id: `rem_${slot.id}`,
        slotId: slot.id,
        medicine: slot.medicine,
        scheduledTime: normalizeTime24h(slot.scheduledTime),
        date: slot.date,
        isDemoReminder: false,
        triggeredAt: nowISO,
        repeatAttempt: 0,
        lastAlertedAt: nowISO,
      });
      continue;
    }

    const slotMin = timeToMinutes(slot.scheduledTime);
    // Any unconfirmed/unacknowledged slot whose scheduled local time has arrived today is due
    if (nowMinutes >= slotMin) {
      seenSlotIds.add(slot.id);
      dueQueue.push({
        id: `rem_${slot.id}`,
        slotId: slot.id,
        medicine: slot.medicine,
        scheduledTime: normalizeTime24h(slot.scheduledTime),
        date: slot.date,
        isDemoReminder: false,
        triggeredAt: nowISO,
        repeatAttempt: 0,
        lastAlertedAt: nowISO,
      });
    }
  }

  return dueQueue;
}

/**
 * Backward-compatible helper returning the highest-priority due reminder slot.
 */
export function findDueReminderSlot(
  medicines: Medicine[],
  doses: DoseRecord[],
  dismissedSlotIds: Set<string>,
  now: Date = new Date(),
  scheduledOverrides: ScheduledReminderTrigger[] = []
): ActiveReminder | null {
  const queue = collectDueRemindersQueue(medicines, doses, dismissedSlotIds, now, scheduledOverrides);
  return queue[0] ?? null;
}

/**
 * Computes next upcoming scheduled reminder label for diagnostics (zero PHI — time/countdown only).
 */
export function getNextUpcomingScheduleInfo(
  medicines: Medicine[],
  doses: DoseRecord[],
  scheduledOverrides: ScheduledReminderTrigger[] = [],
  now: Date = new Date()
): { label: string; triggerInMs: number | null } {
  const nowMs = now.getTime();

  const futureOverride = scheduledOverrides
    .filter((o) => o.triggerAtMs > nowMs)
    .sort((a, b) => a.triggerAtMs - b.triggerAtMs)[0];

  let earliestSlotMs: number | null = null;
  let earliestTimeLabel: string | null = null;

  // Check today and tomorrow for earliest upcoming unconfirmed/snoozed slot
  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    const checkDate = new Date(now);
    checkDate.setDate(checkDate.getDate() + dayOffset);
    const dateISO = toLocalDateISO(checkDate);
    const slots = getScheduleSlotsForDate(medicines, doses, dateISO, now);

    for (const slot of slots) {
      if (slot.state === 'taken' || slot.state === 'skipped') continue;
      if (!isMedicineScheduledOnDate(slot.medicine, dateISO)) continue;

      let targetMs: number;
      if (slot.record?.status === 'snoozed' && slot.record.snoozedUntil) {
        targetMs = new Date(slot.record.snoozedUntil).getTime();
      } else {
        const mins = timeToMinutes(slot.scheduledTime);
        const slotDate = new Date(checkDate);
        slotDate.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
        targetMs = slotDate.getTime();
      }

      if (targetMs > nowMs && (earliestSlotMs === null || targetMs < earliestSlotMs)) {
        earliestSlotMs = targetMs;
        const formatted = formatTime12h(normalizeTime24h(slot.scheduledTime), 'en');
        earliestTimeLabel = dayOffset === 0 ? `Today ${formatted}` : `Tomorrow ${formatted}`;
      }
    }
  }

  if (futureOverride && (earliestSlotMs === null || futureOverride.triggerAtMs <= earliestSlotMs)) {
    const secs = Math.max(1, Math.ceil((futureOverride.triggerAtMs - nowMs) / 1000));
    return {
      label: `Scheduled Demo in ${secs}s`,
      triggerInMs: futureOverride.triggerAtMs - nowMs,
    };
  }

  if (earliestSlotMs !== null && earliestTimeLabel) {
    const diffMins = Math.max(1, Math.round((earliestSlotMs - nowMs) / 60_000));
    return {
      label: `${earliestTimeLabel} (in ${diffMins}m)`,
      triggerInMs: earliestSlotMs - nowMs,
    };
  }

  return { label: 'No upcoming active schedule', triggerInMs: null };
}

/**
 * Creates a fictional fallback medicine when user has no active medicines yet.
 */
export function buildDemoFallbackMedicine(now: Date = new Date()): Medicine {
  const todayISO = toLocalDateISO(now);
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    id: 'demo_med_sample',
    name: 'DemoMed',
    strength: '500mg',
    quantityPerDose: 1,
    stockUnit: 'tablets',
    frequency: 'once_daily',
    scheduledTimes: [`${hh}:${mm}`],
    mealInstruction: 'after_food',
    startDate: todayISO,
    durationDays: 7,
    availableStock: 10,
    notes: 'Fictional demo medicine entry for reminder testing.',
    status: 'active',
    createdAt: now.toISOString(),
  };
}

/**
 * Creates an immediate, clearly labelled Demo Reminder for live demonstration.
 */
export function createDemoReminder(
  medicines: Medicine[],
  doses: DoseRecord[],
  now: Date = new Date(),
  options?: { testOnlyPopup?: boolean }
): ActiveReminder {
  const todayISO = toLocalDateISO(now);
  const slots = getScheduleSlotsForDate(medicines, doses, todayISO, now);

  // Pick the first unconfirmed/upcoming/due slot today so confirming it deducts stock cleanly
  const targetSlot =
    slots.find((s) => s.state !== 'taken' && s.state !== 'skipped') ?? slots[0];
  const nowISO = now.toISOString();

  if (targetSlot) {
    return {
      id: `demo_rem_${Date.now()}`,
      slotId: targetSlot.id,
      medicine: targetSlot.medicine,
      scheduledTime: targetSlot.scheduledTime,
      date: targetSlot.date,
      isDemoReminder: true,
      triggeredAt: nowISO,
      repeatAttempt: 0,
      lastAlertedAt: nowISO,
      testOnlyPopup: options?.testOnlyPopup,
    };
  }

  const activeMed = medicines.find((m) => m.status === 'active');
  const chosenMed = activeMed ?? buildDemoFallbackMedicine(now);
  const time = chosenMed.scheduledTimes[0] || '09:00';
  return {
    id: `demo_rem_${Date.now()}`,
    slotId: activeMed ? `${chosenMed.id}_${todayISO}_${time}` : `demo_popup_${Date.now()}`,
    medicine: chosenMed,
    scheduledTime: time,
    date: todayISO,
    isDemoReminder: true,
    triggeredAt: nowISO,
    repeatAttempt: 0,
    lastAlertedAt: nowISO,
    testOnlyPopup: options?.testOnlyPopup,
  };
}

/**
 * Creates a real scheduled trigger for N seconds from now so the scheduler engine fires it natively.
 */
export function createScheduledDemoTrigger(
  medicines: Medicine[],
  delaySeconds = 30,
  now: Date = new Date()
): ScheduledReminderTrigger {
  const targetDate = new Date(now.getTime() + delaySeconds * 1000);
  const todayISO = toLocalDateISO(targetDate);
  const hh = String(targetDate.getHours()).padStart(2, '0');
  const mm = String(targetDate.getMinutes()).padStart(2, '0');
  const scheduledTime = `${hh}:${mm}`;

  const activeMed = medicines.find((m) => m.status === 'active');
  const chosenMed = activeMed ?? buildDemoFallbackMedicine(targetDate);
  const uniqueSlotId = `demo_scheduled_${chosenMed.id}_${targetDate.getTime()}`;

  return {
    id: `rem_demo_30s_${targetDate.getTime()}`,
    slotId: uniqueSlotId,
    medicine: chosenMed,
    scheduledTime,
    date: todayISO,
    triggerAtMs: targetDate.getTime(),
    isDemoReminder: true,
    scheduledCountdownDemo: true,
  };
}

export function isBrowserNotificationSupported(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      typeof window.Notification === 'function'
    );
  } catch {
    return false;
  }
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function showBrowserNotification(
  title: string,
  body: string,
  options?: { tag?: string; renotify?: boolean }
): Promise<{ shown: boolean; error?: string }> {
  if (!isBrowserNotificationSupported()) {
    return { shown: false, error: 'Browser notifications unsupported.' };
  }
  if (Notification.permission !== 'granted') {
    return { shown: false, error: `Notification permission is ${Notification.permission}.` };
  }

  const notifOptions: NotificationOptions & { renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: options?.tag || 'voicecare-reminder',
    renotify: options?.renotify ?? true,
  };

  try {
    if ('serviceWorker' in navigator && typeof navigator.serviceWorker.getRegistration === 'function') {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, notifOptions);
        return { shown: true };
      }
    }
    const notif = new Notification(title, notifOptions);
    notif.onclick = () => {
      try {
        window.focus();
        notif.close();
      } catch {
        // Ignore window focus errors
      }
    };
    return { shown: true };
  } catch (err) {
    return {
      shown: false,
      error: err instanceof Error ? err.message : 'Notification unavailable in this browser.',
    };
  }
}
