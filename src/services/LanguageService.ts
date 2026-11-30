import { AppLanguage, BrowserLanguageOption, MealInstruction, StockUnit } from '../types/voicecare';

export interface LanguageStrings {
  appName: string;
  tagline: string;
  nav: {
    home: string;
    medicines: string;
    reports: string;
    caregiver: string;
    settings: string;
  };
  greeting: {
    morning: string;
    afternoon: string;
    evening: string;
  };
  voice: {
    title: string;
    tapToSpeak: string;
    ready: string;
    listening: string;
    processing: string;
    waitingForAnswer: string;
    waitingForConfirmation: string;
    speaking: string;
    success: string;
    error: string;
    idleHint: string;
    stopListening: string;
    stopVoice: string;
    typeCommand: string;
    hideTyping: string;
    typeCommandPlaceholder: string;
    sendCommand: string;
    manualFallbackLabel: string;
    confirmSave: string;
    confirmUpdate: string;
    cancel: string;
    readBack: string;
    youSaid: string;
    trySaying: string;
    openManualForm: string;
    safetyCardTitle: string;
    safetyCardSubtitle: string;
    editFields: string;
    summaryView: string;
  };
  status: {
    upcoming: string;
    due: string;
    taken: string;
    skipped: string;
    unconfirmed: string;
    sufficient: string;
    refill_soon: string;
    out_of_stock: string;
  };
  actions: {
    markTaken: string;
    skip: string;
    snooze: string;
    addMedicine: string;
    refill: string;
    edit: string;
    archive: string;
    delete: string;
    demoReminder: string;
    resetDemo: string;
    tryDemo: string;
    speakReport: string;
    todaySchedule: string;
    checkStock: string;
    weeklyReport: string;
  };
  home: {
    demoActiveLabel: string;
    personalLabel: string;
    todaysProgress: string;
    nextMedicine: string;
    quickActions: string;
    remainingSchedule: string;
    allLoggedTitle: string;
    allLoggedDesc: string;
    emptyTitle: string;
    emptyDesc: string;
    noMedicinesLeftToday: string;
  };
  disclaimer: string;
  reminderLimitation: string;
}

export const LANGUAGE_META: Record<
  AppLanguage,
  { label: string; nativeLabel: string; recognitionLang: string; synthesisLang: string }
> = {
  en: {
    label: 'English',
    nativeLabel: 'English (India)',
    recognitionLang: 'en-IN',
    synthesisLang: 'en-IN',
  },
  hi: {
    label: 'Hindi',
    nativeLabel: 'हिन्दी',
    recognitionLang: 'hi-IN',
    synthesisLang: 'hi-IN',
  },
  hinglish: {
    label: 'Hinglish',
    nativeLabel: 'Hinglish',
    recognitionLang: 'en-IN',
    synthesisLang: 'en-IN',
  },
};

export const STRINGS: Record<AppLanguage, LanguageStrings> = {
  en: {
    appName: 'VoiceCare',
    tagline: 'Your Voice. Your Medicines. Your Care.',
    nav: {
      home: 'Home',
      medicines: 'Medicines',
      reports: 'History',
      caregiver: 'Caregiver',
      settings: 'Settings',
    },
    greeting: {
      morning: 'Good morning',
      afternoon: 'Good afternoon',
      evening: 'Good evening',
    },
    voice: {
      title: 'Voice Assistant',
      tapToSpeak: 'Tap & Speak',
      ready: 'Ready — Tap the mic and speak naturally',
      listening: 'Listening… Speak naturally',
      processing: 'Understanding your request…',
      waitingForAnswer: 'Waiting for your answer',
      waitingForConfirmation: 'Waiting for your confirmation',
      speaking: 'Speaking…',
      success: 'Done',
      error: 'Could not complete request',
      idleHint: 'Say "Add a medicine", "I took my medicine", or "Check my stock".',
      stopListening: 'Stop Listening',
      stopVoice: 'Stop Voice',
      typeCommand: 'Type',
      hideTyping: 'Hide Typing',
      typeCommandPlaceholder: 'Type a command or answer…',
      sendCommand: 'Send',
      manualFallbackLabel: 'Type your command or answer (works offline & without mic)',
      confirmSave: 'Confirm & Save',
      confirmUpdate: 'Yes, Confirm',
      cancel: 'Cancel',
      readBack: 'Read Aloud',
      youSaid: 'You said:',
      trySaying: 'Try saying:',
      openManualForm: 'Open manual form →',
      safetyCardTitle: 'Safety Confirmation Card',
      safetyCardSubtitle: 'Only details you explicitly provided are filled. Review before saving.',
      editFields: 'Edit Fields',
      summaryView: 'Summary View',
    },
    status: {
      upcoming: 'Upcoming',
      due: 'Due now',
      taken: 'Taken',
      skipped: 'Skipped',
      unconfirmed: 'Not confirmed',
      sufficient: 'Sufficient stock',
      refill_soon: 'Refill soon',
      out_of_stock: 'Out of stock',
    },
    actions: {
      markTaken: 'Taken',
      skip: 'Skip',
      snooze: 'Snooze 10m',
      addMedicine: 'Add medicine',
      refill: 'Refill Stock',
      edit: 'Edit',
      archive: 'Archive',
      delete: 'Delete',
      demoReminder: 'Demo Reminder',
      resetDemo: 'Reset Demo Data',
      tryDemo: 'Try Demo',
      speakReport: 'Speak Report',
      todaySchedule: "Today's schedule",
      checkStock: 'Check stock',
      weeklyReport: 'Weekly report',
    },
    home: {
      demoActiveLabel: 'Demo Mode (Fictional Data)',
      personalLabel: 'Personal Records',
      todaysProgress: "Today's Progress",
      nextMedicine: 'Next Scheduled Medicine',
      quickActions: 'Quick Actions',
      remainingSchedule: "Today's Schedule",
      allLoggedTitle: 'All doses logged for today',
      allLoggedDesc: 'Every scheduled dose for today has been confirmed or skipped.',
      emptyTitle: 'No medicines scheduled yet',
      emptyDesc:
        'Tap the microphone above and say "Add a medicine", add a prescription manually, or try Demo Mode with sample medicines.',
      noMedicinesLeftToday: 'No pending doses remaining today.',
    },
    disclaimer:
      'VoiceCare is a medication organization tool, not a medical professional. It does not diagnose, prescribe, or suggest dosage changes. Always consult your doctor or pharmacist for medical advice.',
    reminderLimitation:
      'Browser-based reminders work while VoiceCare is open and active. They are not guaranteed when the browser is closed or suspended by your device.',
  },
  hi: {
    appName: 'VoiceCare',
    tagline: 'आपकी आवाज़। आपकी दवाइयाँ। आपकी देखभाल।',
    nav: {
      home: 'होम',
      medicines: 'दवाइयाँ',
      reports: 'इतिहास',
      caregiver: 'केयरगिवर',
      settings: 'सेटिंग्स',
    },
    greeting: {
      morning: 'सुप्रभात',
      afternoon: 'नमस्ते',
      evening: 'शुभ संध्या',
    },
    voice: {
      title: 'वॉइस असिस्टेंट',
      tapToSpeak: 'बोलने के लिए दबाएँ',
      ready: 'तैयार — माइक दबाएँ और आराम से बोलें',
      listening: 'सुन रहे हैं… आराम से बोलें',
      processing: 'आपकी बात समझ रहे हैं…',
      waitingForAnswer: 'आपके उत्तर की प्रतीक्षा है',
      waitingForConfirmation: 'कृपया पुष्टि करें',
      speaking: 'बोल रहे हैं…',
      success: 'पूरा हुआ',
      error: 'अनुरोध पूरा नहीं हो सका',
      idleHint: 'बोलें: "मुझे एक दवाई जोड़नी है", "मैंने दवाई ले ली", या "स्टॉक कितना है?"',
      stopListening: 'सुनना रोकें',
      stopVoice: 'आवाज़ रोकें',
      typeCommand: 'लिखें',
      hideTyping: 'छुपाएँ',
      typeCommandPlaceholder: 'यहाँ कमांड या उत्तर लिखें…',
      sendCommand: 'भेजें',
      manualFallbackLabel: 'लिखकर कमांड या उत्तर दें (ऑफ़लाइन और बिना माइक के काम करता है)',
      confirmSave: 'पुष्टि करें और सहेजें',
      confirmUpdate: 'हाँ, पुष्टि करें',
      cancel: 'रद्द करें',
      readBack: 'पढ़कर सुनाएँ',
      youSaid: 'आपने कहा:',
      trySaying: 'यह बोलकर देखें:',
      openManualForm: 'मैनुअल फ़ॉर्म खोलें →',
      safetyCardTitle: 'सुरक्षा पुष्टि कार्ड',
      safetyCardSubtitle: 'केवल वही विवरण भरे गए हैं जो आपने स्पष्ट रूप से बताए हैं। सहेजने से पहले जाँच लें।',
      editFields: 'बदलें',
      summaryView: 'सारांश देखें',
    },
    status: {
      upcoming: 'आने वाली',
      due: 'अभी लेनी है',
      taken: 'ली गई',
      skipped: 'छोड़ी गई',
      unconfirmed: 'पुष्टि नहीं हुई',
      sufficient: 'पर्याप्त स्टॉक',
      refill_soon: 'जल्द रिफिल करें',
      out_of_stock: 'स्टॉक समाप्त',
    },
    actions: {
      markTaken: 'ले ली',
      skip: 'छोड़ें',
      snooze: '10 मि. बाद',
      addMedicine: 'दवाई जोड़ें',
      refill: 'स्टॉक जोड़ें',
      edit: 'बदलें',
      archive: 'आर्काइव',
      delete: 'हटाएँ',
      demoReminder: 'डेमो रिमाइंडर',
      resetDemo: 'डेमो डेटा रीसेट करें',
      tryDemo: 'डेमो देखें',
      speakReport: 'रिपोर्ट सुनें',
      todaySchedule: 'आज का समय',
      checkStock: 'स्टॉक जाँचें',
      weeklyReport: 'साप्ताहिक रिपोर्ट',
    },
    home: {
      demoActiveLabel: 'डेमो मोड (काल्पनिक डेटा)',
      personalLabel: 'व्यक्तिगत रिकॉर्ड',
      todaysProgress: 'आज की प्रगति',
      nextMedicine: 'अगली निर्धारित दवाई',
      quickActions: 'त्वरित विकल्प',
      remainingSchedule: 'आज की दवाइयों की सूची',
      allLoggedTitle: 'आज की सभी खुराक पूरी हो गईं',
      allLoggedDesc: 'आज की हर निर्धारित खुराक की पुष्टि या छूट दर्ज हो चुकी है।',
      emptyTitle: 'अभी कोई दवाई नहीं जोड़ी गई है',
      emptyDesc:
        'ऊपर माइक दबाकर बोलें "मुझे एक दवाई जोड़नी है", या हाथ से दवाई जोड़ें, या डेमो मोड आज़माएँ।',
      noMedicinesLeftToday: 'आज के लिए कोई बकाया खुराक नहीं है।',
    },
    disclaimer:
      'VoiceCare केवल दवाइयों के समय और रिकॉर्ड को व्यवस्थित करने का उपकरण है, डॉक्टर या चिकित्सा सलाहकार नहीं। चिकित्सा सलाह या खुराक में बदलाव के लिए हमेशा अपने डॉक्टर या फार्मासिस्ट से पूछें।',
    reminderLimitation:
      'ब्राउज़र रिमाइंडर तभी काम करते हैं जब VoiceCare खुला हो। ऐप या ब्राउज़र बंद होने पर अलार्म की गारंटी नहीं होती।',
  },
  hinglish: {
    appName: 'VoiceCare',
    tagline: 'Aapki Aawaz. Aapki Dawaiyan. Aapki Care.',
    nav: {
      home: 'Home',
      medicines: 'Dawaiyan',
      reports: 'History',
      caregiver: 'Caregiver',
      settings: 'Settings',
    },
    greeting: {
      morning: 'Good morning',
      afternoon: 'Namaste',
      evening: 'Good evening',
    },
    voice: {
      title: 'VoiceCare Assistant',
      tapToSpeak: 'Tap karein aur bolein',
      ready: 'Ready — Mic dabayein aur aaram se bolein',
      listening: 'Sun rahe hain… aaram se bolein',
      processing: 'Aapka command samajh rahe hain…',
      waitingForAnswer: 'Aapke jawab ka intezaar hai',
      waitingForConfirmation: 'Check karke confirm karein',
      speaking: 'Bol rahe hain…',
      success: 'Ho gaya',
      error: 'Command samajh nahi aaya',
      idleHint:
        'Bolein: "Mujhe ek dawai add karni hai", "Maine dawai le li", ya "Stock kitna hai?"',
      stopListening: 'Rok dein',
      stopVoice: 'Aawaz rokein',
      typeCommand: 'Type karein',
      hideTyping: 'Chhupayein',
      typeCommandPlaceholder: 'Command ya jawab type karein…',
      sendCommand: 'Bhejein',
      manualFallbackLabel: 'Command ya jawab type karein (offline aur bina mic ke kaam karta hai)',
      confirmSave: 'Confirm & Save',
      confirmUpdate: 'Haan, Confirm karein',
      cancel: 'Cancel',
      readBack: 'Bolkar Sunayein',
      youSaid: 'Aapne kaha:',
      trySaying: 'Yeh bolkar dekhein:',
      openManualForm: 'Manual form kholein →',
      safetyCardTitle: 'Safety Confirmation Card',
      safetyCardSubtitle:
        'Sirf wahi details bhari gayi hain jo aapne batayi hain. Save karne se pehle check karein.',
      editFields: 'Edit karein',
      summaryView: 'Summary dekhein',
    },
    status: {
      upcoming: 'Aane wali',
      due: 'Abhi leni hai',
      taken: 'Le li',
      skipped: 'Skip ki',
      unconfirmed: 'Confirm nahi hui',
      sufficient: 'Stock theek hai',
      refill_soon: 'Jald refill karein',
      out_of_stock: 'Stock khatam',
    },
    actions: {
      markTaken: 'Le li',
      skip: 'Skip',
      snooze: '10 min baad',
      addMedicine: 'Dawai add karein',
      refill: 'Refill Karein',
      edit: 'Edit',
      archive: 'Archive',
      delete: 'Delete',
      demoReminder: 'Demo Reminder',
      resetDemo: 'Reset Demo Data',
      tryDemo: 'Demo Try Karein',
      speakReport: 'Report Sunein',
      todaySchedule: 'Aaj ka schedule',
      checkStock: 'Stock check',
      weeklyReport: 'Weekly report',
    },
    home: {
      demoActiveLabel: 'Demo Mode (Sample Data)',
      personalLabel: 'Personal Records',
      todaysProgress: 'Aaj ki Progress',
      nextMedicine: 'Agli Dawai',
      quickActions: 'Quick Actions',
      remainingSchedule: 'Aaj ka Schedule',
      allLoggedTitle: 'Aaj ki saari doses log ho gayi hain',
      allLoggedDesc: 'Aaj ki sabhi scheduled doses confirm ya skip ho chuki hain.',
      emptyTitle: 'Abhi koi dawai add nahi hui hai',
      emptyDesc:
        'Upar mic dabakar bolein "Mujhe ek dawai add karni hai", manual add karein, ya Demo Mode try karein.',
      noMedicinesLeftToday: 'Aaj ke liye koi pending dose nahi hai.',
    },
    disclaimer:
      'VoiceCare sirf medicine schedule aur tracking ke liye hai, doctor nahi. Kisi bhi medical advice ya dosage change ke liye hamesha apne doctor ya pharmacist se salaah lein.',
    reminderLimitation:
      'Browser-based reminders tabhi kaam karte hain jab VoiceCare khula ho. Browser band ya suspended hone par reminder ki guarantee nahi hoti.',
  },
};

export function getGreeting(lang: AppLanguage, now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return STRINGS[lang].greeting.morning;
  if (hour < 17) return STRINGS[lang].greeting.afternoon;
  return STRINGS[lang].greeting.evening;
}

export function formatTime12h(time24: string, lang: AppLanguage = 'en'): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const minPadded = String(m).padStart(2, '0');
  if (lang === 'hi') {
    const hiPeriod = h < 12 ? 'सुबह' : h < 17 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात';
    return `${hiPeriod} ${hour12}:${minPadded}`;
  }
  return `${hour12}:${minPadded} ${period}`;
}

export function formatMealInstruction(meal: MealInstruction, lang: AppLanguage): string {
  if (!meal) {
    return lang === 'hi' ? 'निर्दिष्ट नहीं' : lang === 'hinglish' ? 'Specified nahi' : 'Not specified';
  }
  const map: Record<Exclude<MealInstruction, ''>, Record<AppLanguage, string>> = {
    before_food: {
      en: 'Before food',
      hi: 'खाना खाने से पहले',
      hinglish: 'Khane se pehle',
    },
    after_food: {
      en: 'After food',
      hi: 'खाना खाने के बाद',
      hinglish: 'Khane ke baad',
    },
    with_food: {
      en: 'With food',
      hi: 'खाने के साथ',
      hinglish: 'Khane ke saath',
    },
    anytime: {
      en: 'With or without food',
      hi: 'खाने से पहले या बाद में',
      hinglish: 'Khane se pehle ya baad',
    },
  };
  return map[meal][lang];
}

export function formatStockUnit(unit: StockUnit, lang: AppLanguage): string {
  const map: Record<StockUnit, Record<AppLanguage, string>> = {
    tablets: { en: 'tablets', hi: 'गोलियाँ', hinglish: 'tablets' },
    capsules: { en: 'capsules', hi: 'कैप्सूल', hinglish: 'capsules' },
    ml: { en: 'ml', hi: 'मिली', hinglish: 'ml' },
    drops: { en: 'drops', hi: 'बूँदें', hinglish: 'drops' },
    sachets: { en: 'sachets', hi: 'सैशे', hinglish: 'sachets' },
    puffs: { en: 'puffs', hi: 'पफ', hinglish: 'puffs' },
    units: { en: 'units', hi: 'यूनिट', hinglish: 'units' },
  };
  return map[unit][lang];
}

const KNOWN_INDIAN_LOCALES: Array<{ code: string; label: string; nativeLabel: string }> = [
  { code: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)' },
  { code: 'hi-IN', label: 'Hindi', nativeLabel: 'हिन्दी' },
  { code: 'bn-IN', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'ta-IN', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'gu-IN', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  { code: 'kn-IN', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'pa-IN', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ' },
];

/**
 * Inspects browser SpeechSynthesis voices and ONLY returns Indian languages
 * genuinely available in the current browser runtime. Never falsely claims recognition support.
 */
export function detectSupportedIndianVoices(): BrowserLanguageOption[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return [];
  }
  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
  if (!voices || voices.length === 0) return [];

  const supported: BrowserLanguageOption[] = [];
  for (const locale of KNOWN_INDIAN_LOCALES) {
    const prefix = locale.code.toLowerCase();
    const shortPrefix = prefix.split('-')[0];
    const matches = voices.filter((v) => {
      const vl = v.lang.toLowerCase().replace('_', '-');
      return vl === prefix || (prefix !== 'en-in' && vl.startsWith(`${shortPrefix}-`));
    });
    if (matches.length > 0) {
      supported.push({
        ...locale,
        voiceCount: matches.length,
      });
    }
  }
  return supported;
}
