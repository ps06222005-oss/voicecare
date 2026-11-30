import React, {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActiveReminder,
  AudioActivationStatus,
  DoseRecord,
  Medicine,
  ReminderDiagnostics,
  ScheduledReminderTrigger,
  ScopedStoreData,
  UserPreferences,
} from '../types/voicecare';
import { recordDoseAction } from '../services/MedicationService';
import {
  buildLockscreenNotificationContent,
  buildReminderSpokenText,
  collectDueRemindersQueue,
  createDemoReminder,
  createScheduledDemoTrigger,
  getAudioActivationStatus,
  getNextUpcomingScheduleInfo,
  getNotificationPermissionState,
  hasUserGestureActivation,
  installPassiveUserGestureTracker,
  markUserGestureActivated,
  playReminderChime,
  requestBrowserNotificationPermission,
  shouldTriggerRepeatAlert,
  showBrowserNotification,
  unlockReminderAudio,
} from '../services/ReminderService';
import { voiceEngine } from '../services/VoiceEngine';

const ReminderBannerModal = React.lazy(() =>
  import('../components/ReminderBannerModal').then((m) => ({ default: m.ReminderBannerModal }))
);

export interface ReminderContextValue {
  activeReminder: ActiveReminder | null;
  reminderQueue: ActiveReminder[];
  isSpeakingReminder: boolean;
  audioStatus: AudioActivationStatus;
  lastError: string | null;
  notifPermission: NotificationPermission | 'unsupported';
  scheduledDemoCountdownSec: number | null;
  diagnostics: ReminderDiagnostics;
  enableReminderAudio: () => Promise<{ unlocked: boolean; reason?: string }>;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  markActiveReminderTaken: () => void;
  snoozeActiveReminder: (customMinutes?: number) => void;
  skipActiveReminder: () => void;
  dismissActiveReminder: () => void;
  replayActiveReminderAudio: () => void;
  triggerTestPopup: () => void;
  triggerTestSound: () => Promise<{ played: boolean; blockedByAutoplay?: boolean; error?: string }>;
  triggerTestVoice: () => void;
  triggerCompleteReminderNow: () => void;
  scheduleDemoReminderIn30Seconds: () => void;
  cancelScheduledDemoReminder: () => void;
  resetTransientReminderState: () => void;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

interface ReminderProviderProps {
  prefs: UserPreferences;
  store: ScopedStoreData;
  onLogDose: (
    slot: { medicineId: string; date: string; scheduledTime: string },
    status: 'taken' | 'skipped'
  ) => { changed: boolean; duplicateBlocked: boolean };
  onPersistStore: (nextStore: ScopedStoreData) => void;
  onShowToast: (msg: string) => void;
  children: React.ReactNode;
}

const POLL_INTERVAL_MS = 5_000;

export const ReminderProvider: React.FC<ReminderProviderProps> = ({
  prefs,
  store,
  onLogDose,
  onPersistStore,
  onShowToast,
  children,
}) => {
  const [reminderQueue, setReminderQueue] = useState<ActiveReminder[]>([]);
  const [isSpeakingReminder, setIsSpeakingReminder] = useState(false);
  const [audioStatus, setAudioStatus] = useState<AudioActivationStatus>(() =>
    getAudioActivationStatus()
  );
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | 'unsupported'>(
    () => getNotificationPermissionState()
  );
  const [lastCheckAt, setLastCheckAt] = useState<string | null>(null);
  const [lastTriggeredReminderId, setLastTriggeredReminderId] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [schedulerRunning, setSchedulerRunning] = useState<boolean>(false);
  const [scheduledOverrides, setScheduledOverrides] = useState<ScheduledReminderTrigger[]>([]);
  const [scheduledDemoCountdownSec, setScheduledDemoCountdownSec] = useState<number | null>(null);
  const [nowClock, setNowClock] = useState<Date>(() => new Date());

  // Mutable refs to prevent stale closures inside timers and window listeners
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const storeRef = useRef(store);
  storeRef.current = store;

  const queueRef = useRef(reminderQueue);
  queueRef.current = reminderQueue;

  const overridesRef = useRef(scheduledOverrides);
  overridesRef.current = scheduledOverrides;

  // Tracks slotIds currently fired or queued in this session so 5s checks don't duplicate audio
  const triggeredSlotIdsRef = useRef<Set<string>>(new Set());
  // Tracks snoozedUntil stamps already known so snooze expiry re-arms triggeredSlotIdsRef cleanly
  const lastSeenSnoozeMapRef = useRef<Map<string, string>>(new Map());
  const demoTimeoutRef = useRef<number | null>(null);
  const didMountScheduleEffectRef = useRef(false);

  const activeReminder = reminderQueue[0] ?? null;

  // Track first real user interaction passively so audio/TTS never trigger mobile autoplay errors on load
  useEffect(() => {
    return installPassiveUserGestureTracker();
  }, []);

  const speakReminderAloud = useCallback((rem: ActiveReminder) => {
    const p = prefsRef.current;
    const text = buildReminderSpokenText(rem, p.language);
    voiceEngine.speak(text, p.language, {
      localeOverride: p.speechLocaleOverride,
      volume: p.speechVolume ?? 0.95,
      rate: p.speechRate ?? 0.92,
      onStart: () => setIsSpeakingReminder(true),
      onEnd: () => setIsSpeakingReminder(false),
      onError: (reason) => {
        setIsSpeakingReminder(false);
        setLastError(reason);
      },
    });
  }, []);

  const deliverReminderAlert = useCallback(
    async (rem: ActiveReminder) => {
      if (rem.testOnlyPopup) return;
      const p = prefsRef.current;
      setLastTriggeredReminderId(rem.id);

      const notif = buildLockscreenNotificationContent(
        rem,
        p.language,
        p.privacyHideLockscreenDetails !== false
      );
      const notifRes = await showBrowserNotification(notif.title, notif.body, {
        tag: rem.slotId,
        renotify: true,
      });
      setNotifPermission(getNotificationPermissionState());
      if (!notifRes.shown && notifRes.error && getNotificationPermissionState() === 'granted') {
        setLastError(notifRes.error);
      }

      if (p.reminderSound) {
        const chimeRes = await playReminderChime(p.chimeVolume ?? 0.85);
        setAudioStatus(getAudioActivationStatus());
        if (!chimeRes.played && chimeRes.error) {
          setLastError(chimeRes.error);
        } else if (chimeRes.played) {
          setLastError((prev) =>
            prev && prev.includes('blocked reminder sound') ? null : prev
          );
        }
      }

      if (
        p.spokenReminderEnabled !== false &&
        p.speakResponses &&
        !voiceEngine.isListening() &&
        hasUserGestureActivation()
      ) {
        speakReminderAloud(rem);
      }
    },
    [speakReminderAloud]
  );

  const enqueueReminder = useCallback(
    (rem: ActiveReminder, options?: { skipAlert?: boolean }) => {
      if (queueRef.current.some((item) => item.slotId === rem.slotId)) {
        return;
      }
      triggeredSlotIdsRef.current.add(rem.slotId);
      const isFront = queueRef.current.length === 0;

      setReminderQueue((prev) => {
        if (prev.some((item) => item.slotId === rem.slotId)) {
          return prev;
        }
        return [...prev, rem];
      });

      if (!options?.skipAlert) {
        setLastTriggeredReminderId(rem.id);
        if (isFront) {
          void deliverReminderAlert(rem);
        }
      }
    },
    [deliverReminderAlert]
  );

  const runScheduleCheck = useCallback(() => {
    const currentPrefs = prefsRef.current;
    if (!currentPrefs.onboardingCompleted) return;

    const now = new Date();
    if (import.meta.env.DEV || overridesRef.current.some((o) => o.scheduledCountdownDemo)) {
      setNowClock(now);
    }
    setLastCheckAt(now.toISOString());
    setNotifPermission(getNotificationPermissionState());
    setAudioStatus(getAudioActivationStatus());

    const currentStore = storeRef.current;

    // Re-arm slot if its snoozedUntil expired since last check
    for (const dose of currentStore.doses) {
      if (dose.status === 'snoozed' && dose.snoozedUntil) {
        const expiryMs = new Date(dose.snoozedUntil).getTime();
        const prevStamp = lastSeenSnoozeMapRef.current.get(dose.id);
        if (prevStamp !== dose.snoozedUntil) {
          lastSeenSnoozeMapRef.current.set(dose.id, dose.snoozedUntil);
        }
        if (!Number.isNaN(expiryMs) && expiryMs <= now.getTime()) {
          // Only re-arm if not currently queued right now
          if (!queueRef.current.some((item) => item.slotId === dose.id)) {
            triggeredSlotIdsRef.current.delete(dose.id);
          }
        }
      }
    }

    const dismissedSet = new Set<string>(currentStore.dismissedReminderIds ?? []);
    const dueList = collectDueRemindersQueue(
      currentStore.medicines,
      currentStore.doses,
      dismissedSet,
      now,
      overridesRef.current
    );

    if (dueList.length > 0) {
      const freshDue = dueList.filter(
        (d) =>
          !triggeredSlotIdsRef.current.has(d.slotId) &&
          !queueRef.current.some((q) => q.slotId === d.slotId)
      );

      if (freshDue.length > 0) {
        // Consume any fired overrides so they don't stay pending
        const firedSlotSet = new Set(freshDue.map((d) => d.slotId));
        setScheduledOverrides((prev) => prev.filter((o) => !firedSlotSet.has(o.slotId)));

        freshDue.forEach((d) => triggeredSlotIdsRef.current.add(d.slotId));
        const shouldAlertFirst = queueRef.current.length === 0;

        setReminderQueue((prev) => {
          const existingSlots = new Set(prev.map((p) => p.slotId));
          const toAppend = freshDue.filter((d) => !existingSlots.has(d.slotId));
          return [...prev, ...toAppend];
        });

        if (shouldAlertFirst && freshDue[0]) {
          void deliverReminderAlert(freshDue[0]);
        }
      }
    }

    // Also evaluate repeat alert for the currently open front reminder
    const currentFront = queueRef.current[0];
    if (currentFront && !currentFront.testOnlyPopup) {
      const repeatInterval = currentPrefs.reminderRepeatIntervalMinutes ?? 5;
      const maxRepeats = currentPrefs.reminderMaxRepeats ?? 3;
      if (shouldTriggerRepeatAlert(currentFront, repeatInterval, maxRepeats, now)) {
        const updatedFront: ActiveReminder = {
          ...currentFront,
          repeatAttempt: (currentFront.repeatAttempt ?? 0) + 1,
          lastAlertedAt: now.toISOString(),
        };
        setReminderQueue((prev) =>
          prev.map((item, idx) => (idx === 0 ? updatedFront : item))
        );
        void deliverReminderAlert(updatedFront);
      }
    }
  }, [deliverReminderAlert]);

  // Root 5-second interval + deferred initial check + focus & visibilitychange checks
  useEffect(() => {
    if (!prefs.onboardingCompleted) {
      setSchedulerRunning(false);
      return;
    }

    setSchedulerRunning(true);
    // Defer the first check off the initial mount frame so mobile dashboard paints immediately
    const initialTimerId = window.setTimeout(runScheduleCheck, 0);
    const intervalId = window.setInterval(runScheduleCheck, POLL_INTERVAL_MS);
    const handleFocus = () => runScheduleCheck();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runScheduleCheck();
      }
    };

    window.addEventListener('focus', handleFocus, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      setSchedulerRunning(false);
      window.clearTimeout(initialTimerId);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [prefs.onboardingCompleted, runScheduleCheck]);

  // Re-run immediate check whenever medicines/doses change after initial mount
  useEffect(() => {
    if (!didMountScheduleEffectRef.current) {
      didMountScheduleEffectRef.current = true;
      return;
    }
    if (prefs.onboardingCompleted) {
      runScheduleCheck();
    }
  }, [prefs.onboardingCompleted, store.medicines, store.doses, runScheduleCheck]);

  // Live 1-second countdown ticker while a 30s scheduled demo reminder is pending
  useEffect(() => {
    const activeDemoTrigger = scheduledOverrides.find((o) => o.scheduledCountdownDemo);
    if (!activeDemoTrigger) {
      setScheduledDemoCountdownSec(null);
      return;
    }

    const updateCountdown = () => {
      const remainingMs = activeDemoTrigger.triggerAtMs - Date.now();
      if (remainingMs <= 0) {
        setScheduledDemoCountdownSec(null);
        runScheduleCheck();
      } else {
        setScheduledDemoCountdownSec(Math.ceil(remainingMs / 1000));
      }
    };

    updateCountdown();
    const tickId = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(tickId);
  }, [scheduledOverrides, runScheduleCheck]);

  // Cleanup exact demo timeout on unmount
  useEffect(() => {
    return () => {
      if (demoTimeoutRef.current !== null) {
        window.clearTimeout(demoTimeoutRef.current);
      }
    };
  }, []);

  const shiftQueueAndAlertNext = useCallback(
    (removedSlotId: string) => {
      const remaining = queueRef.current.filter((item) => item.slotId !== removedSlotId);
      setReminderQueue(remaining);
      if (remaining[0]) {
        void deliverReminderAlert(remaining[0]);
      }
    },
    [deliverReminderAlert]
  );

  const persistDismissedSlotId = useCallback(
    (slotId: string) => {
      const currentStore = storeRef.current;
      const existing = currentStore.dismissedReminderIds ?? [];
      if (existing.includes(slotId)) return;
      onPersistStore({
        ...currentStore,
        dismissedReminderIds: [...existing, slotId],
      });
    },
    [onPersistStore]
  );

  const removeDismissedSlotId = useCallback(
    (slotId: string) => {
      const currentStore = storeRef.current;
      const existing = currentStore.dismissedReminderIds ?? [];
      if (!existing.includes(slotId)) return;
      onPersistStore({
        ...currentStore,
        dismissedReminderIds: existing.filter((id) => id !== slotId),
      });
    },
    [onPersistStore]
  );

  const markActiveReminderTaken = useCallback(() => {
    const current = queueRef.current[0];
    if (!current) return;

    voiceEngine.stopListening();
    voiceEngine.stopSpeaking();
    setIsSpeakingReminder(false);

    const medExistsInStore = storeRef.current.medicines.some(
      (m) => m.id === current.medicine.id
    );

    if (current.testOnlyPopup) {
      onShowToast('Test popup confirmed (demo test only — no stock deducted).');
    } else if (current.scheduledCountdownDemo) {
      onShowToast('Scheduled demo reminder marked taken (demo test — personal stock unchanged).');
    } else if (medExistsInStore) {
      onLogDose(
        {
          medicineId: current.medicine.id,
          date: current.date,
          scheduledTime: current.scheduledTime,
        },
        'taken'
      );
      persistDismissedSlotId(current.slotId);
    } else {
      onShowToast('Demo reminder marked taken.');
    }

    setScheduledOverrides((prev) => prev.filter((o) => o.slotId !== current.slotId));
    shiftQueueAndAlertNext(current.slotId);
  }, [onLogDose, onShowToast, persistDismissedSlotId, shiftQueueAndAlertNext]);

  const snoozeActiveReminder = useCallback(
    (customMinutes?: number) => {
      const current = queueRef.current[0];
      if (!current) return;

      const mins = customMinutes ?? prefsRef.current.snoozeDurationMinutes ?? 10;
      voiceEngine.stopListening();
      voiceEngine.stopSpeaking();
      setIsSpeakingReminder(false);

      triggeredSlotIdsRef.current.delete(current.slotId);
      removeDismissedSlotId(current.slotId);

      const medExistsInStore = storeRef.current.medicines.some(
        (m) => m.id === current.medicine.id
      );

      if (!current.testOnlyPopup && medExistsInStore && !current.scheduledCountdownDemo) {
        const result = recordDoseAction(
          storeRef.current.medicines,
          storeRef.current.doses,
          {
            medicineId: current.medicine.id,
            date: current.date,
            scheduledTime: current.scheduledTime,
          },
          'snoozed',
          { snoozeMinutes: mins }
        );
        if (result.changed) {
          onPersistStore({
            ...storeRef.current,
            medicines: result.medicines,
            doses: result.doses,
            dismissedReminderIds: (storeRef.current.dismissedReminderIds ?? []).filter(
              (id) => id !== current.slotId
            ),
          });
        }
      } else if (!current.testOnlyPopup) {
        // Reschedule override (e.g. demo countdown or sample med) through the exact same scheduler!
        const nextTrigger: ScheduledReminderTrigger = {
          id: `rem_snooze_${Date.now()}`,
          slotId: current.slotId,
          medicine: current.medicine,
          scheduledTime: current.scheduledTime,
          date: current.date,
          triggerAtMs: Date.now() + mins * 60 * 1000,
          isDemoReminder: current.isDemoReminder,
        };
        setScheduledOverrides((prev) => [
          ...prev.filter((o) => o.slotId !== current.slotId),
          nextTrigger,
        ]);
      }

      onShowToast(`Reminder snoozed for ${mins} minutes.`);
      shiftQueueAndAlertNext(current.slotId);
    },
    [onPersistStore, onShowToast, removeDismissedSlotId, shiftQueueAndAlertNext]
  );

  const skipActiveReminder = useCallback(() => {
    const current = queueRef.current[0];
    if (!current) return;

    voiceEngine.stopListening();
    voiceEngine.stopSpeaking();
    setIsSpeakingReminder(false);

    const medExistsInStore = storeRef.current.medicines.some(
      (m) => m.id === current.medicine.id
    );
    if (!current.testOnlyPopup && medExistsInStore && !current.scheduledCountdownDemo) {
      onLogDose(
        {
          medicineId: current.medicine.id,
          date: current.date,
          scheduledTime: current.scheduledTime,
        },
        'skipped'
      );
      persistDismissedSlotId(current.slotId);
    }

    setScheduledOverrides((prev) => prev.filter((o) => o.slotId !== current.slotId));
    shiftQueueAndAlertNext(current.slotId);
  }, [onLogDose, persistDismissedSlotId, shiftQueueAndAlertNext]);

  const dismissActiveReminder = useCallback(() => {
    const current = queueRef.current[0];
    if (!current) return;

    voiceEngine.stopListening();
    voiceEngine.stopSpeaking();
    setIsSpeakingReminder(false);

    // Dismiss closes alerts WITHOUT marking dose taken or deducting stock
    if (!current.testOnlyPopup && !current.scheduledCountdownDemo) {
      persistDismissedSlotId(current.slotId);
    }
    triggeredSlotIdsRef.current.add(current.slotId);
    setScheduledOverrides((prev) => prev.filter((o) => o.slotId !== current.slotId));
    shiftQueueAndAlertNext(current.slotId);
  }, [persistDismissedSlotId, shiftQueueAndAlertNext]);

  const replayActiveReminderAudio = useCallback(() => {
    const current = queueRef.current[0];
    if (!current) return;
    markUserGestureActivated();
    void deliverReminderAlert({ ...current, testOnlyPopup: false });
  }, [deliverReminderAlert]);

  const enableReminderAudio = useCallback(async () => {
    markUserGestureActivated();
    const res = await unlockReminderAudio(true, prefsRef.current.chimeVolume ?? 0.85);
    setAudioStatus(res.status);
    if (!res.unlocked && res.reason) {
      setLastError(res.reason);
    } else {
      setLastError(null);
    }
    return res;
  }, []);

  const requestNotificationPermissionHandler = useCallback(async () => {
    markUserGestureActivated();
    const res = await requestBrowserNotificationPermission();
    setNotifPermission(res);
    return res;
  }, []);

  const triggerTestPopup = useCallback(() => {
    markUserGestureActivated();
    const rem = createDemoReminder(storeRef.current.medicines, storeRef.current.doses, new Date(), {
      testOnlyPopup: true,
    });
    const testRem: ActiveReminder = {
      ...rem,
      id: `test_popup_${Date.now()}`,
      slotId: `test_popup_slot_${Date.now()}`,
      testOnlyPopup: true,
    };
    enqueueReminder(testRem, { skipAlert: true });
  }, [enqueueReminder]);

  const triggerTestSound = useCallback(async () => {
    markUserGestureActivated();
    const res = await playReminderChime(prefsRef.current.chimeVolume ?? 0.85);
    setAudioStatus(getAudioActivationStatus());
    if (!res.played && res.error) {
      setLastError(res.error);
      onShowToast(res.error);
    } else {
      setLastError(null);
      onShowToast('Reminder chime played.');
    }
    return res;
  }, [onShowToast]);

  const triggerTestVoice = useCallback(() => {
    markUserGestureActivated();
    const sampleRem = createDemoReminder(
      storeRef.current.medicines,
      storeRef.current.doses,
      new Date()
    );
    speakReminderAloud(sampleRem);
  }, [speakReminderAloud]);

  const triggerCompleteReminderNow = useCallback(() => {
    markUserGestureActivated();
    const rem = createDemoReminder(
      storeRef.current.medicines,
      storeRef.current.doses,
      new Date()
    );
    const uniqueRem: ActiveReminder = {
      ...rem,
      id: `complete_demo_${Date.now()}`,
      slotId: `complete_demo_slot_${Date.now()}`,
    };
    enqueueReminder(uniqueRem);
  }, [enqueueReminder]);

  const scheduleDemoReminderIn30Seconds = useCallback(() => {
    if (demoTimeoutRef.current !== null) {
      window.clearTimeout(demoTimeoutRef.current);
      demoTimeoutRef.current = null;
    }

    const trigger = createScheduledDemoTrigger(storeRef.current.medicines, 30, new Date());
    setScheduledOverrides((prev) => [
      ...prev.filter((o) => !o.scheduledCountdownDemo),
      trigger,
    ]);
    setScheduledDemoCountdownSec(30);
    onShowToast('Demo reminder scheduled — will fire in 30 seconds through scheduler.');

    demoTimeoutRef.current = window.setTimeout(() => {
      demoTimeoutRef.current = null;
      runScheduleCheck();
    }, 30_100);
  }, [onShowToast, runScheduleCheck]);

  const cancelScheduledDemoReminder = useCallback(() => {
    if (demoTimeoutRef.current !== null) {
      window.clearTimeout(demoTimeoutRef.current);
      demoTimeoutRef.current = null;
    }
    setScheduledOverrides((prev) => prev.filter((o) => !o.scheduledCountdownDemo));
    setScheduledDemoCountdownSec(null);
    onShowToast('Scheduled 30-second demo reminder cancelled.');
  }, [onShowToast]);

  const resetTransientReminderState = useCallback(() => {
    if (demoTimeoutRef.current !== null) {
      window.clearTimeout(demoTimeoutRef.current);
      demoTimeoutRef.current = null;
    }
    voiceEngine.stopListening();
    voiceEngine.stopSpeaking();
    setIsSpeakingReminder(false);
    triggeredSlotIdsRef.current.clear();
    lastSeenSnoozeMapRef.current.clear();
    setScheduledOverrides([]);
    setScheduledDemoCountdownSec(null);
    setReminderQueue([]);
  }, []);

  const diagnostics: ReminderDiagnostics = useMemo(() => {
    const nextInfo = getNextUpcomingScheduleInfo(
      store.medicines,
      store.doses,
      scheduledOverrides,
      nowClock
    );
    const ttsStatus = import.meta.env.DEV
      ? voiceEngine.getSpeechSynthesisStatus()
      : { available: false, voiceCount: 0 };
    return {
      currentLocalTime: nowClock.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      nextScheduledReminderLabel: nextInfo.label,
      schedulerRunning,
      lastCheckAt,
      lastTriggeredReminderId,
      notificationPermission: notifPermission,
      audioStatus,
      speechSynthesisAvailable: ttsStatus.available,
      speechVoiceCount: ttsStatus.voiceCount,
      lastError,
      queueLength: reminderQueue.length,
    };
  }, [
    audioStatus,
    lastCheckAt,
    lastError,
    lastTriggeredReminderId,
    notifPermission,
    nowClock,
    reminderQueue.length,
    scheduledOverrides,
    schedulerRunning,
    store.doses,
    store.medicines,
  ]);

  const value: ReminderContextValue = {
    activeReminder,
    reminderQueue,
    isSpeakingReminder,
    audioStatus,
    lastError,
    notifPermission,
    scheduledDemoCountdownSec,
    diagnostics,
    enableReminderAudio,
    requestNotificationPermission: requestNotificationPermissionHandler,
    markActiveReminderTaken,
    snoozeActiveReminder,
    skipActiveReminder,
    dismissActiveReminder,
    replayActiveReminderAudio,
    triggerTestPopup,
    triggerTestSound,
    triggerTestVoice,
    triggerCompleteReminderNow,
    scheduleDemoReminderIn30Seconds,
    cancelScheduledDemoReminder,
    resetTransientReminderState,
  };

  return (
    <ReminderContext.Provider value={value}>
      {children}
      {activeReminder && (
        <Suspense fallback={null}>
          <ReminderBannerModal
            reminder={activeReminder}
            queueCount={reminderQueue.length}
            language={prefs.language}
            recognitionLocale={prefs.recognitionLocale}
            snoozeDurationMinutes={prefs.snoozeDurationMinutes ?? 10}
            maxRepeats={prefs.reminderMaxRepeats ?? 3}
            isSpeakingReminder={isSpeakingReminder}
            audioStatus={audioStatus}
            audioError={lastError}
            onEnableAudio={() => void enableReminderAudio()}
            onMarkTaken={markActiveReminderTaken}
            onSnooze={snoozeActiveReminder}
            onSkip={skipActiveReminder}
            onDismiss={dismissActiveReminder}
            onSpeakReminder={replayActiveReminderAudio}
          />
        </Suspense>
      )}
    </ReminderContext.Provider>
  );
};

export function useReminders(): ReminderContextValue {
  const ctx = useContext(ReminderContext);
  if (!ctx) {
    throw new Error('useReminders must be used inside a ReminderProvider');
  }
  return ctx;
}
