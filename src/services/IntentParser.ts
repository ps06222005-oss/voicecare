import {
  AppLanguage,
  DraftMedicine,
  ExpectedField,
  ExtractedMedicineEntities,
  MealInstruction,
  NavTab,
  ParsedIntent,
  StockUnit,
} from '../types/voicecare';

const HINDI_NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  shunya: 0,
  शून्य: 0,
  nil: 0,
  ek: 1,
  एक: 1,
  one: 1,
  do: 2,
  दो: 2,
  two: 2,
  teen: 3,
  तीन: 3,
  three: 3,
  chaar: 4,
  char: 4,
  चार: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  पांच: 5,
  पाँच: 5,
  five: 5,
  chhe: 6,
  cheh: 6,
  che: 6,
  छह: 6,
  छः: 6,
  six: 6,
  saat: 7,
  sat: 7,
  सात: 7,
  seven: 7,
  aath: 8,
  ath: 8,
  आठ: 8,
  eight: 8,
  nau: 9,
  नौ: 9,
  nine: 9,
  das: 10,
  dus: 10,
  दस: 10,
  ten: 10,
  gyarah: 11,
  ग्यारह: 11,
  eleven: 11,
  barah: 12,
  बारह: 12,
  twelve: 12,
  terah: 13,
  तेरह: 13,
  thirteen: 13,
  chaudah: 14,
  चौदह: 14,
  fourteen: 14,
  pandrah: 15,
  पंद्रह: 15,
  fifteen: 15,
  solah: 16,
  सोलह: 16,
  sixteen: 16,
  satrah: 17,
  सत्रह: 17,
  seventeen: 17,
  atharah: 18,
  अठारह: 18,
  eighteen: 18,
  unnis: 19,
  उन्नीस: 19,
  nineteen: 19,
  bees: 20,
  bis: 20,
  बीस: 20,
  twenty: 20,
  pachees: 25,
  pachis: 25,
  पच्चीस: 25,
  tees: 30,
  tis: 30,
  तीस: 30,
  thirty: 30,
  chaalis: 40,
  chalis: 40,
  चालीस: 40,
  forty: 40,
  pachas: 50,
  pachaas: 50,
  पचास: 50,
  fifty: 50,
  saath: 60,
  साठ: 60,
  sixty: 60,
  sattar: 70,
  सत्तर: 70,
  seventy: 70,
  assi: 80,
  अस्सी: 80,
  eighty: 80,
  nabbe: 90,
  नब्बे: 90,
  ninety: 90,
  sau: 100,
  सौ: 100,
  hundred: 100,
};

const SORTED_NUMBER_WORDS = Object.keys(HINDI_NUMBER_WORDS).sort((a, b) => b.length - a.length);
const COMPOUND_ENGLISH_TENS =
  '(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\\s-]+(?:one|two|three|four|five|six|seven|eight|nine)';
const NUM_BOUNDARY_BEFORE = '(?<![a-zA-Z0-9\\u0900-\\u097F])';
const NUM_BOUNDARY_AFTER = '(?![a-zA-Z0-9\\u0900-\\u097F])';
const NUM_TOKEN_SRC = `${NUM_BOUNDARY_BEFORE}(?:\\d+(?:\\.\\d+)?|${COMPOUND_ENGLISH_TENS}|${SORTED_NUMBER_WORDS.join('|')})${NUM_BOUNDARY_AFTER}`;
const UNIT_SRC =
  '(?:tablets?|capsules?|tabs?|caps?|goliyaan|goliya|goliyan|goli|ml|drops?|boond|sachets?|puffs?|units?|टैबलेट्स|टैबलेट|टेबलेट्स|टेबलेट|गोलियाँ|गोलियां|गोली|कैप्सूल्स|कैप्सूल|बूँदें|बूँद|सैशे|पफ|मिली|यूनिट्स|यूनिट)';

function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - 0x0966));
}

function normalizeText(input: string): string {
  return normalizeDevanagariDigits(input)
    .replace(/[“”"'`]/g, '')
    .replace(/\bkr\s*do\b/gi, 'kar do')
    .replace(/\bkrdo\b/gi, 'kar do')
    .replace(/\bkardo\b/gi, 'kar do')
    .replace(/\bhanji\b/gi, 'haan ji')
    .replace(/\bhaa\s*ji\b/gi, 'haan ji')
    .replace(/\bhaa\b/gi, 'haan')
    .replace(/\bhan\b/gi, 'haan')
    .replace(/\bthik\b/gi, 'theek')
    .replace(/\bnahin\b/gi, 'nahi')
    .replace(/\bbaki\b/gi, 'baaki')
    .replace(/\bleli\b/gi, 'le li')
    .replace(/\b(dawai|dawa|goli)\s+khali\b/gi, '$1 kha li')
    .replace(/\bkhali\s+(maine|hai|hain|hun|hoon)\b/gi, 'kha li $1')
    .replace(/\btablates?\b/gi, 'tablet')
    .replace(/\bteblets?\b/gi, 'tablet')
    .replace(/\bdavai\b/gi, 'dawai')
    .replace(/\bdava\b/gi, 'dawai')
    .replace(/\bdawaiyaan\b/gi, 'dawaiyan')
    .replace(/\bgoliyaan\b/gi, 'goliyan')
    .replace(/\bgoliya\b/gi, 'goliyan')
    .trim()
    .replace(/[।?!.,]+$/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Exposes raw + normalized text cleanly for diagnostics and deterministic NLU.
 */
export function normalizeVoiceTranscript(rawInput: string): { raw: string; normalized: string } {
  return {
    raw: rawInput,
    normalized: normalizeText(rawInput),
  };
}

function parseNumberToken(token: string): number | null {
  const clean = normalizeDevanagariDigits(token).toLowerCase().trim();
  if (/^\d+(\.\d+)?$/.test(clean)) return Number(clean);
  const compound = clean.match(
    /^(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[\s-]+(one|two|three|four|five|six|seven|eight|nine)$/
  );
  if (compound) {
    const tens = HINDI_NUMBER_WORDS[compound[1]];
    const ones = HINDI_NUMBER_WORDS[compound[2]];
    if (tens !== undefined && ones !== undefined) return tens + ones;
  }
  if (clean in HINDI_NUMBER_WORDS) return HINDI_NUMBER_WORDS[clean];
  return null;
}

function hasNegativeNumberMention(text: string): boolean {
  const clean = normalizeDevanagariDigits(text).toLowerCase();
  return /(?:^|\s)-\s*\d+|(?:^|\s)(?:minus|negative|माइनस)\s+(?:\d+|[a-z\u0900-\u097F]+)/i.test(
    clean
  );
}

function detectStockUnit(lower: string): StockUnit | undefined {
  const unitMap: Array<[RegExp, StockUnit]> = [
    [
      /(tablet|tablets|tab|tabs|goli|goliya|goliyan|goliyaan|टैबलेट|टैबलेट्स|टेबलेट|टेबलेट्स|गोली|गोलियाँ|गोलियां)/i,
      'tablets',
    ],
    [/(capsule|capsules|cap|caps|कैप्सूल|कैप्सूल्स)/i, 'capsules'],
    [/(drop|drops|boond|बूँद|बूँदें)/i, 'drops'],
    [/(sachet|sachets|pudiya|सैशे)/i, 'sachets'],
    [/(puff|puffs|inhaler|पफ)/i, 'puffs'],
    [/(syrup|spoon|ml|मिली)/i, 'ml'],
    [/(unit|units|यूनिट|यूनिट्स)/i, 'units'],
  ];
  for (const [rx, unit] of unitMap) {
    if (rx.test(lower)) return unit;
  }
  return undefined;
}

/**
 * Extracts explicit clock times ONLY when an exact hour/time is spoken.
 * Never guesses or invents a clock time when only "morning", "subah", or "night" is spoken.
 */
export function extractExplicitTimes(text: string): {
  times: string[];
  ambiguousTimeMention?: string;
} {
  const times = new Set<string>();
  const lower = normalizeDevanagariDigits(text).toLowerCase();

  // Pattern 1: English 12-hour format e.g. "8 am", "8:30 pm", "9.30pm", "8 a.m."
  const amPmRegex = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/gi;
  let m: RegExpExecArray | null;
  while ((m = amPmRegex.exec(lower)) !== null) {
    let hour = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    const isPm = m[3].startsWith('p');
    if (hour >= 1 && hour <= 12 && min >= 0 && min < 60) {
      if (isPm && hour < 12) hour += 12;
      if (!isPm && hour === 12) hour = 0;
      times.add(`${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
    }
  }

  // Pattern 2: Hindi/Hinglish period + hour + baje e.g. "subah 8 baje", "raat 9:30 baje", "सुबह 8 बजे", "रात 9 बजे"
  const bajeRegex =
    /(?:(subah|morning|savere|सुबह|सवेरे|dopahar|afternoon|दोपहर|shaam|sham|evening|शाम|raat|rat|night|रात)\s+)?(?:ke\s+|को\s+)?(\d{1,2}|ek|do|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das|एक|दो|तीन|चार|पांच|पाँच|छह|सात|आठ|नौ|दस)(?:[:.](\d{2}))?\s*(?:baje|बजे|o'?clock)/gi;
  while ((m = bajeRegex.exec(lower)) !== null) {
    const period = (m[1] || '').toLowerCase();
    const rawHour = parseNumberToken(m[2]);
    const min = m[3] ? Number(m[3]) : 0;
    if (rawHour === null || rawHour < 1 || rawHour > 23 || min < 0 || min >= 60) continue;

    let hour = rawHour;
    if (['raat', 'rat', 'night', 'रात', 'shaam', 'sham', 'evening', 'शाम'].includes(period)) {
      if (hour < 12) hour += 12;
    } else if (['dopahar', 'afternoon', 'दोपहर'].includes(period)) {
      if (hour >= 1 && hour <= 6) hour += 12;
    } else if (['subah', 'morning', 'savere', 'सुबह', 'सवेरे'].includes(period)) {
      if (hour === 12) hour = 0;
    }
    times.add(`${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }

  // Pattern 3: Explicit 24-hour HH:mm e.g. "at 20:00" or "08:30" (when not already matched)
  const h24Regex = /\b([01]?\d|2[0-3]):([0-5]\d)\b/g;
  while ((m = h24Regex.exec(lower)) !== null) {
    const after = lower.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (/^\s*(a\.?m\.?|p\.?m\.?)/i.test(after)) continue;
    const hour = Number(m[1]);
    const min = Number(m[2]);
    times.add(`${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`);
  }

  let ambiguousTimeMention: string | undefined;
  if (times.size === 0) {
    const vagueMatch = lower.match(
      /\b(morning|subah|savere|afternoon|dopahar|evening|shaam|sham|night|raat|bedtime)\b|(सुबह|दोपहर|शाम|रात)/i
    );
    if (vagueMatch) {
      ambiguousTimeMention = vagueMatch[0];
    }
  }

  return {
    times: Array.from(times).sort(),
    ambiguousTimeMention,
  };
}

export type FollowUpField =
  | 'name'
  | 'quantityPerDose'
  | 'scheduledTimes'
  | 'availableStock'
  | 'strength'
  | 'mealInstruction';

export type StockRejectionReason =
  | 'is_strength'
  | 'is_duration'
  | 'is_time'
  | 'is_dose_phrase'
  | 'negative';

export interface StockExtractionResult {
  value: number | null;
  unit?: StockUnit;
  isCorrection: boolean;
  rejectionReason?: StockRejectionReason;
}

/**
 * Extracts contextual English, Hindi, Hinglish, or numeric-only stock responses,
 * while strictly distinguishing current stock from strength (mg/ml), dose quantity,
 * clock times, and course duration.
 */
export function extractStockResponse(rawInput: string): StockExtractionResult {
  const clean = normalizeText(rawInput);
  const lower = clean.toLowerCase();
  const isCorrection =
    /^(?:no|nahi|nahin|actually|sorry|change|make\s*it|not\s*\d+|नहीं|गलत)\b/i.test(lower);
  const unit = detectStockUnit(lower);

  if (!clean) {
    return { value: null, isCorrection };
  }

  if (hasNegativeNumberMention(lower)) {
    return { value: null, unit, isCorrection, rejectionReason: 'negative' };
  }

  // Strip correction preamble like "No, actually 4" or "Nahi 4 nahi 5" -> inspect tail if "nahi X"
  let targetText = lower;
  const correctionTail = lower.match(/(?:nahi|no|not\s+\S+|actually)[,\s]+(.+)$/i);
  if (correctionTail && correctionTail[1]) {
    targetText = correctionTail[1].trim();
  }

  // 1. Reject explicit strength-only answers (e.g. "500mg", "5 ml", "40 mg")
  const hasExplicitStockCue =
    /(stock|available|left|remaining|baaki|baki|bachi|bacha|bache|mere\s*paas|i\s*have|स्टॉक|बाकी|बची|बचा|बचे|पास)/i.test(
      targetText
    );
  const strengthOnly = /^\s*(?:\d+(?:\.\d+)?)\s*(?:mg|mcg|g|gm|ml|iu|%)\s*$/i.test(targetText);
  if (strengthOnly || (!hasExplicitStockCue && /\b\d+(?:\.\d+)?\s*(?:mg|mcg|gm|iu|%)\b/i.test(targetText))) {
    return { value: null, unit, isCorrection, rejectionReason: 'is_strength' };
  }

  // 2. Reject duration phrases when spoken as stock answer (e.g. "10 days", "7 din", "2 weeks")
  if (
    !hasExplicitStockCue &&
    /(?:for\s+)?(?:\d+|ek|do|teen|chaar|char|paanch|saat|das|pandrah|bees|tees|एक|दो|तीन|चार|सात|दस|पंद्रह|तीस)\s*(?:days?|din|दिन|weeks?|hafte|hafta|सप्ताह|हफ्ते)/i.test(
      targetText
    )
  ) {
    return { value: null, unit, isCorrection, rejectionReason: 'is_duration' };
  }

  // 3. Reject clock-time phrases (e.g. "8 AM", "subah 8 baje", "20:00")
  if (!hasExplicitStockCue && extractExplicitTimes(targetText).times.length > 0) {
    return { value: null, unit, isCorrection, rejectionReason: 'is_time' };
  }

  // 4. Reject explicit single-dose phrasing (e.g. "1 tablet per dose", "take 2 tablets", "ek goli khani hai")
  if (
    !hasExplicitStockCue &&
    /(?:per\s*dose|a\s*dose|take\s+\S+|khani\s*hai|leni\s*hai|खानी\s*है|लेनी\s*है|एक\s*बार\s*में)/i.test(
      targetText
    )
  ) {
    return { value: null, unit, isCorrection, rejectionReason: 'is_dose_phrase' };
  }

  // 5. Explicit stock / possession patterns (handles "4 tablet baaki hain", "Abhi chaar bachi hain", "Mere paas 4 goli hain", "I have four tablets left")
  const explicitPatterns = [
    new RegExp(
      `(?:in\\s*stock|change\\s*stock\\s*(?:to)?|set\\s*stock\\s*(?:to)?|stock\\s*(?:to)?|available|have|mere\\s*paas|paas|total|pack\\s*of|bottle\\s*of|स्टॉक|पास)\\s*(?:is|hai|hain|mein|में|of|to|:|को)?\\s*(${NUM_TOKEN_SRC})(?:\\s*${UNIT_SRC})?`,
      'i'
    ),
    new RegExp(
      `(${NUM_TOKEN_SRC})\\s*${UNIT_SRC}\\s*(?:in\\s*stock|stock|available|left|remaining|baaki|baki|bachi|bacha|bache|hai|hain|स्टॉक|बाकी|बची|बचा|बचे|हैं|है)?`,
      'i'
    ),
    new RegExp(
      `(${NUM_TOKEN_SRC})\\s+(?:in\\s*stock|available|left|remaining|baaki|baki|bachi|bacha|bache|बाकी|बची|बचा|बचे)(?:\\s*(?:hai|hain|है|हैं))?`,
      'i'
    ),
  ];

  for (const rx of explicitPatterns) {
    const match = rx.exec(targetText);
    if (match && match[1]) {
      const val = parseNumberToken(match[1]);
      if (val !== null && val >= 0) {
        return { value: val, unit, isCorrection };
      }
    }
  }

  // 6. Contextual bare number / number word (e.g. "4", "four", "Chaar", "४", "abhi 4")
  const stripped = targetText
    .replace(/\b(?:abhi|sirf|only|total|around|approx|approximately|lagbhag|करीब|लगभग|अभी|सिर्फ)\b/gi, '')
    .trim();
  const bareMatch = stripped.match(new RegExp(`(${NUM_TOKEN_SRC})`, 'i'));
  if (bareMatch) {
    const val = parseNumberToken(bareMatch[0]);
    if (val !== null && val >= 0) {
      return { value: val, unit, isCorrection };
    }
  }

  return { value: null, unit, isCorrection };
}

/**
 * Extracts ONLY explicitly provided medicine attributes from natural English, Hindi, or Hinglish text.
 * Never fabricates dosage, strength, meal instructions, duration, or timings.
 */
export function extractMedicineEntities(
  text: string,
  options?: { expectedField?: FollowUpField | null }
): ExtractedMedicineEntities & {
  ambiguousTimeMention?: string;
} {
  const clean = normalizeText(text);
  const lower = clean.toLowerCase();
  const result: ExtractedMedicineEntities & { ambiguousTimeMention?: string } = {};

  // 1. Strength (e.g. 500mg, 500 mg, 5ml, 650 mg, 60000 IU, 10mcg)
  const strengthMatch = clean.match(/\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|gm|ml|iu|%)\b/i);
  if (strengthMatch) {
    result.strength = `${strengthMatch[1]}${strengthMatch[2].toLowerCase()}`;
  }

  // 2. Times
  const timeExtraction = extractExplicitTimes(clean);
  if (timeExtraction.times.length > 0) {
    result.scheduledTimes = timeExtraction.times;
  } else if (timeExtraction.ambiguousTimeMention) {
    result.ambiguousTimeMention = timeExtraction.ambiguousTimeMention;
  }

  // 3. Meal instruction (ONLY when explicitly stated)
  if (
    /(before\s*(food|meal|meals|eating|breakfast|lunch|dinner)|empty\s*stomach|khane\s*se\s*pehle|khali\s*pet|खाना\s*खाने\s*से\s*पहले|खाने\s*से\s*पहले|खाली\s*पेट)/i.test(
      lower
    )
  ) {
    result.mealInstruction = 'before_food';
  } else if (
    /(after\s*(food|meal|meals|eating|breakfast|lunch|dinner)|khane\s*ke\s*baad|खाना\s*खाने\s*के\s*बाद|खाने\s*के\s*बाद)/i.test(
      lower
    )
  ) {
    result.mealInstruction = 'after_food';
  } else if (/(with\s*(food|meal|meals)|khane\s*ke\s*saath|खाने\s*के\s*साथ)/i.test(lower)) {
    result.mealInstruction = 'with_food';
  }

  // 4. Stock unit detection
  const detectedUnit = detectStockUnit(lower);
  if (detectedUnit) {
    result.stockUnit = detectedUnit;
  }

  // 5. Available stock (explicit stock/pack/remaining phrase)
  const stockPatterns = [
    new RegExp(
      `(?:in\\s*stock|change\\s*stock\\s*(?:to)?|stock|available|have|mere\\s*paas|paas|total|pack\\s*of|bottle\\s*of|स्टॉक|पास)\\s*(?:is|hai|hain|mein|में|of|to|:)?\\s*(${NUM_TOKEN_SRC})(?:\\s*${UNIT_SRC})?`,
      'i'
    ),
    new RegExp(
      `(${NUM_TOKEN_SRC})\\s*${UNIT_SRC}\\s*(?:in\\s*stock|stock|available|left|remaining|baaki|baki|bachi|bacha|bache|स्टॉक|बाकी|बची|बचा|बचे)(?:\\s*(?:hai|hain|है|हैं))?`,
      'i'
    ),
    new RegExp(
      `(${NUM_TOKEN_SRC})\\s+(?:in\\s*stock|available|left|remaining|baaki|baki|bachi|bacha|bache|बाकी|बची|बचा|बचे)(?:\\s*(?:hai|hain|है|हैं))?`,
      'i'
    ),
  ];

  let stockMatchRange: [number, number] | null = null;
  if (!hasNegativeNumberMention(lower)) {
    for (const rx of stockPatterns) {
      const sm = rx.exec(lower);
      if (sm && sm[1]) {
        const val = parseNumberToken(sm[1]);
        if (val !== null && val >= 0) {
          result.availableStock = val;
          stockMatchRange = [sm.index, sm.index + sm[0].length];
          break;
        }
      }
    }
  }

  // 6. Quantity per dose
  const hasExplicitDoseCue = /(?:take\s+|dose\s*(?:of\s*)?|per\s*dose\s*|khani|leni|खानी|लेनी)/i.test(
    lower
  );
  const skipAmbiguousDoseForStock =
    options?.expectedField === 'availableStock' && !hasExplicitDoseCue;

  if (!skipAmbiguousDoseForStock) {
    const doseQtyRegex = new RegExp(
      `(?:take\\s+|dose\\s*(?:of\\s*)?|per\\s*dose\\s*)?(${NUM_TOKEN_SRC})\\s*(${UNIT_SRC})(?!\\s*(?:stock|available|in\\s*stock|left|remaining|baaki|baki|bachi|bacha|bache|स्टॉक|बाकी|बची|बचा|बचे))`,
      'gi'
    );
    for (const dm of lower.matchAll(doseQtyRegex)) {
      const matchStart = dm.index ?? 0;
      const matchEnd = matchStart + dm[0].length;
      if (
        stockMatchRange &&
        matchStart < stockMatchRange[1] &&
        matchEnd > stockMatchRange[0]
      ) {
        continue;
      }
      const qty = parseNumberToken(dm[1]);
      if (qty !== null && qty > 0 && qty <= 6 && qty !== result.availableStock) {
        result.quantityPerDose = qty;
        break;
      }
    }
  }

  // 7. Duration (e.g. "for 10 days", "7 din", "15 दिन", "2 weeks")
  const durDays = lower.match(
    /(?:for\s+)?(\d+|ek|do|teen|paanch|saat|das|pandrah|bees|tees|सात|दस|पंद्रह|तीस)\s*(?:days?|din|दिन)/i
  );
  if (durDays) {
    const d = parseNumberToken(durDays[1]);
    if (d !== null && d > 0) result.durationDays = d;
  } else {
    const durWeeks = lower.match(
      /(?:for\s+)?(\d+|ek|do|teen|chaar|one|two|three|four)\s*(?:weeks?|hafte|hafta|सप्ताह|हफ्ते)/i
    );
    if (durWeeks) {
      const w = parseNumberToken(durWeeks[1]);
      if (w !== null && w > 0) result.durationDays = w * 7;
    }
  }

  // 8. Frequency hints (only sets label; never invents clock times)
  if (
    /(once\s*a?\s*day|once\s*daily|din\s*mein\s*ek\s*baar|roz\s*ek\s*baar|दिन\s*में\s*एक\s*बार)/i.test(
      lower
    )
  ) {
    result.frequency = 'once_daily';
  } else if (/(twice\s*a?\s*day|twice\s*daily|din\s*mein\s*do\s*baar|दो\s*बार)/i.test(lower)) {
    result.frequency = 'twice_daily';
  } else if (/(thrice|three\s*times|din\s*mein\s*teen\s*baar|तीन\s*बार)/i.test(lower)) {
    result.frequency = 'thrice_daily';
  }

  // 9. Extract Medicine Name carefully
  let nameCandidate = clean;
  nameCandidate = nameCandidate.replace(
    /^(?:please\s+|kindly\s+)?(?:i\s*(?:want|need)\s*to\s+)?(?:add\s+(?:a\s+|my\s+)?(?:new\s+)?(?:medicine|medication|med|tablet|pill|capsule|dawai)?\s*(?:called|named)?|new\s+medicine|(?:mujhe|mera|meri|mere|humko|humein|main|maine)\s+(?:ek\s+)?(?:nayi\s+)?(?:(?:dawai|medicine|goli)\s*)?(?:add\s*karni\s*hai|jodni\s*hai)?|ek\s+(?:nayi\s+)?(?:dawai|medicine|goli)\s*(?:add\s*karo|jodo)?|meri\s+(?:nayi\s+)?(?:dawai|medicine)\s*|मुझे\s*(?:एक\s*)?(?:नई\s*)?(?:दवाई\s*)?(?:जोड़नी\s*है|ऐड\s*करनी\s*है)?|दवाई\s*जोड़ें)\s*/i,
    ''
  );
  nameCandidate = nameCandidate.replace(
    /\s*(?:add\s*karo|add\s*karni\s*hai|add\s*karna\s*hai|add\s*kar\s*do|add\s*kar\s*de|jod\s*do|jodni\s*hai|likh\s*lo|save\s*kar\s*do|जोड़ें|जोड़नी\s*है|जोड़\s*दो|ऐड\s*करो|ऐड\s*करनी\s*है).*$/i,
    ''
  );
  nameCandidate = nameCandidate
    .replace(/\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|gm|ml|iu|%)\b.*$/i, '')
    .replace(
      /\b(?:at|from|for|after|before|with|stock|available|left|remaining|baaki|baki|bachi|take|once|twice|thrice|daily|subah|shaam|raat|dopahar|khane|morning|evening|night)\b.*$/i,
      ''
    )
    .replace(/(?:सुबह|शाम|रात|दोपहर|खाना|खाने|स्टॉक|बाकी|बची|दिन|गोली|गोलियाँ|टैबलेट|कैप्सूल).*$/i, '')
    .replace(
      /\b(?:ek|do|teen|chaar|one|two|three|four|\d+)\s*(?:tablet|tablets|capsule|capsules|goli|goliya|goliyan|drops|ml)\b.*$/i,
      ''
    )
    .replace(
      /\b(?:medicine|medication|dawai|tablet|pill|capsule|name|naam|is|hai|hain|ka|ki|ko|my|nayi|naya|new|please|mujhe|mera|meri|mere|humko|humein)\b/gi,
      ''
    )
    .replace(/(?:को|नाम|है|हैं|की|का|नई|कृपया|मुझे|मेरा|मेरी|मेरे|हमको|हमें)/g, '')
    .replace(/^[-:,\s]+|[-:,\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    nameCandidate.length >= 2 &&
    !/^(a|an|the|my|meri|mera|mere|ek|nayi|naya|new|एक|नई|दवाई|medicine)$/i.test(nameCandidate)
  ) {
    result.name = nameCandidate
      .split(' ')
      .map((w) => (/^[a-zA-Z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
      .join(' ');
  }

  return result;
}

function hasExplicitNegationOrCorrection(lower: string): boolean {
  return (
    /(?:^|\s)(?:no|nope|not|never|don't|dont|do\s+not|wrong|incorrect|wait|actually|change|correct\s+this|nahi|nahin|na|mat|galat|galti|badlo)(?=$|\s|,)/i.test(
      lower
    ) || /(नहीं|मत|गलत|गलती|न|रुकिए|रुको|बदलो|सुधारो)/.test(lower)
  );
}

function isFlexiblePositiveConfirmation(lower: string): boolean {
  if (hasExplicitNegationOrCorrection(lower)) {
    return false;
  }

  // Must not introduce a medicine name, dawai word, strength, or time
  if (
    /\b(?:dawai|dawa|medicine|medication|tablet|capsule|pill|goli|mg|ml|am|pm)\b|(?:दवाई|दवा|गोली|टैबलेट)/i.test(
      lower
    )
  ) {
    return false;
  }

  const hasConfirmCue =
    /\b(?:yes|yeah|yep|yup|confirm|confirmed|save|ok|okay|correct|right|go\s*ahead|proceed|done|sure|fine|haan|han|haa|haanji|hanji|ji\s*haan|theek|thik|sahi|bilkul|add\s*kar\s*do|add\s*it|save\s*kar\s*do|save\s*karo|save\s*it|save\s*this|confirm\s*karo|confirm\s*kar\s*do|kar\s*do|jod\s*do)\b/i.test(
      lower
    ) ||
    /(हाँ|हां|जी\s*हाँ|सही|ठीक|सेव|पुष्टि|जोड़\s*दो|सहेजें|सहेज|बिल्कुल|कर\s*दो)/.test(lower);

  if (!hasConfirmCue) return false;

  // Strip allowed confirmation & filler words; verify no stray drug/command payload remains
  const stripped = lower
    .replace(
      /\b(?:yes|yeah|yep|yup|confirm|confirmed|save|add|it|this|that|please|kindly|ok|okay|correct|right|go|ahead|proceed|looks|good|sounds|great|done|sure|fine|is|and|haan|han|haa|haanji|hanji|ji|theek|thik|sahi|bilkul|hai|hain|kar|karo|do|dein|kardo|chalo|jod)\b/gi,
      ''
    )
    .replace(
      /(?:हाँ|हां|जी|सही|ठीक|सेव|पुष्टि|जोड़|सहेजें|सहेज|बिल्कुल|कर|दो|दें|करो|करें|है|हैं|कृपया|चलो)/g,
      ''
    )
    .replace(/[-,:.\s]+/g, '')
    .trim();

  return stripped.length === 0;
}

/**
 * Deterministic local context-aware intent classifier supporting English, Hindi (Devanagari), and Hinglish.
 */
export function parseVoiceCommand(
  rawInput: string,
  context?: {
    expectedField?: ExpectedField;
    hasPendingConfirmation?: boolean;
    alternatives?: string[];
  }
): ParsedIntent {
  const primary = parseSingleTranscript(rawInput, context);
  if (primary.intent !== 'UNKNOWN' || !context?.alternatives?.length) {
    return primary;
  }

  for (const alt of context.alternatives) {
    const candidate = parseSingleTranscript(alt, {
      ...context,
      alternatives: undefined,
    });
    if (candidate.intent !== 'UNKNOWN') {
      return {
        ...candidate,
        rawText: rawInput,
        alternatives: context.alternatives,
      };
    }
  }
  return primary;
}

function parseSingleTranscript(
  rawInput: string,
  context?: {
    expectedField?: ExpectedField;
    hasPendingConfirmation?: boolean;
    alternatives?: string[];
  }
): ParsedIntent {
  const { raw, normalized } = normalizeVoiceTranscript(rawInput);
  const lower = normalized.toLowerCase();

  if (!normalized) {
    return {
      intent: 'UNKNOWN',
      confidence: 0,
      rawText: raw,
      normalizedText: normalized,
      entities: {},
      clarificationNeeded: true,
      clarificationReason: 'empty',
    };
  }

  // 1. Explicit full CANCEL (aborts active workflow)
  if (
    /^(?:please\s+)?(?:cancel(?:\s+(?:this|the|it|all))?(?:\s+(?:operation|action|request|update))?|abort|never\s*mind|stop(?:\s+it)?|band\s*karo|cancel\s*karo|cancel\s*kar\s*do|chhodo|रद्द(?:\s*करें|\s*करो)?|बंद\s*करो|छोड़ो)$/i.test(
      lower
    )
  ) {
    return {
      intent: 'CANCEL',
      confidence: 0.98,
      rawText: raw,
      normalizedText: normalized,
      entities: {},
    };
  }

  // 2. Negative confirmation / rejection / correction BEFORE positive confirmation (safety-critical!).
  // Never treat a phrase containing negation ("No, don't save", "Haan par galat hai", "Save mat karo", "Galat hai") as CONFIRM.
  const isPureCorrectionPhrase =
    /^(?:(?:isme\s+)?(?:galat|galti)(?:\s+hai)?|change\s*(?:karo|kar\s*do|it|this|the\s*(?:stock|time|dose|name|quantity))?|correct\s*(?:this|it)|nahi\s*aisa\s*nahi(?:\s*hai)?|(?:isko\s*)?(?:change|badlo|badal\s*do)|गलत(?:\s*है)?|सही\s*करो|(?:इसे\s*)?बदलो(?:\s*इसे)?|सुधारो)$/i.test(
      lower
    );

  const isNegativePhrase =
    isPureCorrectionPhrase ||
    (hasExplicitNegationOrCorrection(lower) &&
      (/(?:^|\s)(?:no|nope|not\s+(?:right|correct|yet|now)|don't|dont|do\s+not|wrong|incorrect|nahi|nahin|na|mat\s*(?:karo|kar|save|add|confirm)|save\s*mat|add\s*mat|confirm\s*mat|galat|galti|sahi\s*nahi|theek\s*nahi|aisa\s*nahi)(?=$|\s|,)/i.test(
        lower
      ) ||
        /(नहीं|मत\s*(?:करो|सेव|जोड़|पुष्टि)|सेव\s*मत|जोड़\s*मत|गलत|गलती|सही\s*नहीं|ठीक\s*नहीं|ऐसा\s*नहीं)/.test(lower)));

  if (
    isNegativePhrase &&
    !/\b(?:dawai\s+nahi\s+li|skip|missed|baad\s*mein|later|snooze|remind|confirm\s*nahi\s*hui|kitni\s*dose)\b|(?:छोड़\s*दी|नहीं\s*ली|बाद\s*में|याद\s*दिलाना|कन्फर्म\s*नहीं\s*हुई)/i.test(
      lower
    ) &&
    !/^(?:change|update|set)\s+[a-z\u0900-\u097F]+\s+(?:stock|time|dose)\s+(?:to|ko)?\s*\d+/i.test(lower)
  ) {
    return {
      intent: 'REJECT',
      confidence: 0.97,
      rawText: raw,
      normalizedText: normalized,
      isNegativeConfirmation: true,
      alternatives: context?.alternatives,
      entities: {
        isCorrection: isPureCorrectionPhrase || /(?:change|correct|galat|galti|गलत|गलती|बदलो|सुधारो)/i.test(lower),
      },
    };
  }

  // 3. Natural Positive CONFIRM (English, Hindi, Hinglish)
  if (isFlexiblePositiveConfirmation(lower)) {
    return {
      intent: 'CONFIRM',
      confidence: 0.97,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {},
    };
  }

  // 4. SNOOZE_REMINDER & DISMISS_REMINDER
  if (
    /(snooze|remind\s*(?:me\s*)?(?:later|after)|baad\s*mein\s*(?:yaad|batana)|abhi\s+nahi\s+baad\s+mein|yaad\s*dilana|yaad\s*kara\s*dena|thodi\s*der\s*baad|\d+\s*(?:min|mins|minute|minutes)\s*(?:baad|later)|बाद\s*में\s*याद|थोड़ी\s*देर\s*बाद|मिनट\s*बाद|याद\s*दिलाना)/i.test(
      lower
    )
  ) {
    const minMatch = lower.match(new RegExp(`(${NUM_TOKEN_SRC})\\s*(?:min|mins|minute|minutes|मिनट)`, 'i'));
    const mins = minMatch ? parseNumberToken(minMatch[1]) ?? undefined : undefined;
    return {
      intent: 'SNOOZE_REMINDER',
      confidence: 0.95,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        snoozeMinutes: mins && mins > 0 && mins <= 120 ? mins : undefined,
      },
    };
  }

  if (
    /^(?:dismiss(?:\s+(?:reminder|alert))?|close(?:\s+(?:reminder|alert))?|(?:reminder|alert)\s*(?:band\s*karo|band\s*kar\s*do|hatao)|hatao|band\s*kar\s*do|(?:अलर्ट|रिमाइंडर)\s*बंद\s*करें|हटाओ)$/i.test(
      lower
    )
  ) {
    return {
      intent: 'DISMISS_REMINDER',
      confidence: 0.94,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {},
    };
  }

  // 5. RESUME_CONVERSATION
  if (
    /^(?:resume|continue|what\s*was\s*i\s*doing|go\s*back|aage\s*badho|phir\s*se\s*batao|कहाँ\s*थे|आगे\s*बढ़ें)$/i.test(
      lower
    )
  ) {
    return {
      intent: 'RESUME_CONVERSATION',
      confidence: 0.94,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {},
    };
  }

  // 6. CHANGE_LANGUAGE
  if (
    /(change\s*language|switch\s*language|language\s*(?:to|mein|set)|bhasha\s*(?:badlo|hindi|english|hinglish)|भाषा\s*(?:बदलें|चुनें)|speak\s*in|hindi\s*mein\s*(?:bolo|set|karo)|english\s*mein\s*(?:bolo|set|karo)|hinglish\s*mein\s*(?:bolo|set|karo)|हिन्दी\s*में\s*बोलें)/i.test(
      lower
    )
  ) {
    let targetLanguage: AppLanguage | undefined;
    if (/(hinglish|हिंग्लिश)/i.test(lower)) targetLanguage = 'hinglish';
    else if (/(hindi|हिन्दी|हिंदी)/i.test(lower)) targetLanguage = 'hi';
    else if (/(english|अंग्रेजी|अंग्रेज़ी)/i.test(lower)) targetLanguage = 'en';

    return {
      intent: 'CHANGE_LANGUAGE',
      confidence: targetLanguage ? 0.96 : 0.65,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: { targetLanguage },
      clarificationNeeded: !targetLanguage,
      clarificationReason: targetLanguage ? undefined : 'missing_language',
    };
  }

  // 7. NAVIGATE
  if (
    /^(?:please\s+)?(?:open|go\s*to|show|view|take\s*me\s*to|kholo|dikhao|खोलें|दिखाएं|दिखाओ)\s+(?:my\s+)?(home|dashboard|medicines?|meds?|dawaiyan|दवाइयाँ|history|reports?|इतिहास|रिपोर्ट|caregiver|family|केयरगिवर|settings?|guide|help|सेटिंग्स)/i.test(
      lower
    ) ||
    /(history\s*(?:kholo|dikhao)|dashboard\s*(?:kholo|dikhao)|settings?\s*(?:kholo|dikhao)|medicines?\s*(?:kholo|dikhao)|dawaiyan\s*(?:kholo|dikhao)|caregiver\s*(?:kholo|dikhao)|इतिहास\s*खोलें|दवाइयाँ\s*दिखाओ)/i.test(
      lower
    )
  ) {
    let targetTab: NavTab = 'home';
    if (/(history|report|इतिहास|रिपोर्ट)/i.test(lower)) targetTab = 'reports';
    else if (/(medicine|meds|dawai|दवा)/i.test(lower)) targetTab = 'medicines';
    else if (/(caregiver|family|केयरगिवर|परिवार)/i.test(lower)) targetTab = 'caregiver';
    else if (/(setting|guide|help|सेटिंग)/i.test(lower)) targetTab = 'settings';
    return {
      intent: 'NAVIGATE',
      confidence: 0.95,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: { targetTab },
    };
  }

  // 8. REFILL_STOCK (strictly additive — check before UPDATE_STOCK and ADD_MEDICINE)
  if (
    /(refill|restock|add\s*stock|stock\s*add|stock\s*badhao|aur\s*jodo|स्टॉक\s*(?:जोड़ें|बढ़ाएं)|रिफिल|mein\s+\S+\s*(?:goli|goliyan|tablets?|capsules?|टैबलेट|गोली|गोलियाँ)?\s*(?:add|jod))/i.test(
      lower
    )
  ) {
    const qtyMatch = lower.match(new RegExp(`(${NUM_TOKEN_SRC})\\s*${UNIT_SRC}?`, 'i'));
    const refillAmount = qtyMatch ? parseNumberToken(qtyMatch[1]) ?? undefined : undefined;
    const medName = normalized
      .replace(
        /(?:please\s+)?(?:\b(?:refill|restock|add\s*stock|stock\s*add|aur\s*jodo)\b|रिफिल|स्टॉक\s*(?:जोड़ें|बढ़ाएं))/gi,
        ''
      )
      .replace(new RegExp(NUM_TOKEN_SRC, 'gi'), '')
      .replace(
        /\b(?:tablets?|capsules?|tabs?|goli|goliya|goliyan|ml|drops?|units?|of|for|to|with|in|mein|add|karo|kar|do|jod|my|meri|stock|medicine|dawai)\b/gi,
        ''
      )
      .replace(/(?:के|में|जोड़ें|गोलियाँ|गोलियां|गोली|टैबलेट|करें|दवाई)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      intent: 'REFILL_STOCK',
      confidence: 0.93,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        medicineQuery: medName.length >= 2 ? medName : undefined,
        refillAmount,
      },
      clarificationNeeded: !medName || !refillAmount,
    };
  }

  // 9. UPDATE_STOCK (absolute stock update or telling the app how much stock is currently on hand)
  if (
    !context?.expectedField &&
    /(?:(?:change|update|set|fix|correct)\s+.*stock|stock\s*(?:update|change|set|kar\s*do|karo|कर\s*दें|कर\s*दो)|ka\s*stock|का\s*स्टॉक|(?:mere\s*paas|i\s*have|abhi).*(?:goli|goliyan|tablets?|capsules?|baaki|bachi|left|remaining|गोली|गोलियाँ|टैबलेट|बाकी|बची)|^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|ek|do|teen|chaar|char|paanch|panch|das|bees|tees|चार|पांच|दस)\s*(?:goli|goliyan|tablets?|capsules?)?\s*(?:baaki|bachi|left|remaining|hain|baaki\s*hain|bachi\s*hain|बाकी|बची))/i.test(
      lower
    ) &&
    !/\b(?:check|kitna|kitni|how\s*much|how\s*many|days|din)\b|(?:कितना|कितनी|कितने)/i.test(lower)
  ) {
    const stockRes = extractStockResponse(normalized);
    const medName = normalized
      .replace(
        /\b(?:change|update|set|fix|correct|my|meri|ka|ki|ke|stock|to|is|hai|hain|kar|do|karo|mere|paas|abhi|i|have|only|sirf|left|remaining|baaki|baki|bachi|bacha|bache|available|in)\b/gi,
        ''
      )
      .replace(new RegExp(UNIT_SRC, 'gi'), '')
      .replace(new RegExp(NUM_TOKEN_SRC, 'gi'), '')
      .replace(/(?:का|की|के|स्टॉक|को|कर\s*दें|कर\s*दो|करो|मेरे|पास|अभी|बाकी|बची|बचा|बचे|हैं|है)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      intent: 'UPDATE_STOCK',
      confidence: 0.92,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        medicineQuery: medName.length >= 2 ? medName : undefined,
        updateStockAmount: stockRes.value !== null ? stockRes.value : undefined,
        updateStockUnit: stockRes.unit,
      },
    };
  }

  // 10. GET_REPORT
  if (
    /(miss\s*hui|missed\s+(?:doses?|medicines?|count|record)|kitni\s*doses|how\s*many\s*doses|confirm\s*nahi\s*hui|unconfirmed|adherence|summary|record\s*(?:batao|dikhao|bataiye)?|report|is\s*hafte|this\s*week|last\s*week|this\s*month|is\s*mahine|इस\s*हफ्ते|इस\s*सप्ताह|रिपोर्ट|रिकॉर्ड|कितनी\s*खुराक|कन्फर्म\s*नहीं\s*हुई)/i.test(
      lower
    ) &&
    !/\bskip\b/i.test(lower)
  ) {
    let reportPeriod: 'daily' | 'weekly' | 'monthly' = 'weekly';
    if (/(today|aaj|आज)/i.test(lower)) reportPeriod = 'daily';
    else if (/(month|mahine|महीने)/i.test(lower)) reportPeriod = 'monthly';

    return {
      intent: 'GET_REPORT',
      confidence: 0.93,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: { reportPeriod },
    };
  }

  // 11. CHECK_STOCK
  if (
    /(kitne\s*din|how\s*many\s*days|how\s*much\s*(?:\w+\s+)?stock|how\s*(?:many|much)\s+.*\b(?:left|remaining)\b|remaining\s*stock|check\s*(?:my\s*)?stock|stock\s*(?:check|left|remaining|kitna|status|bacha)|kab\s*khatam\s*hogi|aur\s*chalegi|low\s*stock|kitni\s*(?:goli|goliyan|tablets?|dawai)\s*(?:bachi|baaki|left)|कितने\s*दिन|स्टॉक\s*कितना|कितनी\s*(?:दवा|दवाई|गोली|गोलियाँ|गोलियां|टैबलेट)\s*(?:बची|बाकी)|कब\s*खत्म\s*होगी|शेष\s*स्टॉक)/i.test(
      lower
    )
  ) {
    const medQuery = normalized
      .replace(
        /\b(?:check|show|tell\s*me|my|meri|mera|how\s*many|how\s*much|do|i|have|days?|left|remaining|stock|status|of|for|will|last|kab|khatam|hogi|kitne|din|aur|chalegi|kitna|kitni|hai|hain|bacha|dawai|medicine|tablets?|goli|goliyan|bachi|baaki|in)\b/gi,
        ''
      )
      .replace(/(?:मेरी|दवाई|गोली|कितने|कितनी|दिन|और|चलेगी|कब|खत्म|होगी|स्टॉक|कितना|है|हैं|बची|शेष)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      intent: 'CHECK_STOCK',
      confidence: 0.93,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        medicineQuery: medQuery.length >= 2 ? medQuery : undefined,
      },
    };
  }

  // 12. CHECK_SCHEDULE
  if (
    /(kaunsi\s*dawai|konsi\s*dawai|dawai\s*(?:baaki|baki|leni\s*hai|khani\s*hai)|what\s*(?:medicine|medicines|do\s*i\s*need\s*to\s*take)|which\s*medicine|today'?s?\s*schedule|my\s*schedule|aaj\s*ka\s*schedule|next\s*(?:medicine|dose)|due\s*(?:today|now)|remaining\s*(?:doses|medicines)|आज\s*(?:मेरी\s*)?कौनसी\s*दवा(?:ई)?|कौनसी\s*दवा(?:ई)?\s*बाकी|अगली\s*दवा(?:ई)?)/i.test(
      lower
    )
  ) {
    return {
      intent: 'CHECK_SCHEDULE',
      confidence: 0.94,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {},
    };
  }

  // 13. LOG_SKIPPED
  if (
    /(skip(?:ped)?\s*(?:my\s*|this\s*)?(?:dose|medicine)?|not\s+taking\s+(?:this\s+|my\s+)?(?:dose|medicine|tablet)|didn'?t\s*take|did\s*not\s*take|maine\s*dawai\s*(?:nahi\s*li|skip\s*ki|chhod\s*di)|dawai\s*(?:skip|chhod)|छोड़\s*दी|नहीं\s*ली)/i.test(
      lower
    )
  ) {
    const medQuery = normalized
      .replace(
        /\b(?:i\s*have|i|have|just|didn'?t|did\s*not|take|skip(?:ped)?|mark|as|my|today'?s?|aaj\s*ki|dose|of|medicine|dawai|maine|nahi|li|ki|kar\s*di|chhod|di)\b/gi,
        ''
      )
      .replace(/(?:मैंने|दवाई|छोड़|दी|नहीं|ली|अपनी|आज|की)/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      intent: 'LOG_SKIPPED',
      confidence: 0.92,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        medicineQuery: medQuery.length >= 2 ? medQuery : undefined,
      },
    };
  }

  // 14. LOG_TAKEN
  if (
    /(maine\s+.*(?:le\s*li|kha\s*li|liya|le\s*chuka|le\s*chuki)|(?:dawai|goli)\s*(?:le\s*li|kha\s*li|liya)|(?:le\s*li|kha\s*li)\s*(?:maine|hai|hain)|i\s*(?:have\s*|just\s*|already\s*)?(?:took|taken|had)\s*|finished\s*taking|mark\s+.*taken|took\s+(?:my\s*)?|taken\s+\w+|dose\s*taken|le\s*chuka|le\s*chuki|\w+\s+(?:le\s*li|kha\s*li|liya)|मैंने\s*.*(?:ले\s*ली|खा\s*ली|लिया|ले\s*चुका)|(?:दवाई|गोली)\s*(?:ले\s*ली|खा\s*ली)|ले\s*ली\s*है|खा\s*ली\s*है)/i.test(
      lower
    )
  ) {
    const medQuery = normalized
      .replace(
        /\b(?:i\s*have|i|just|already|took|taken|had|it|finished|taking|mark|as|my|the|morning|evening|night|subah|shaam|raat|ki|ka|today'?s?|dose|of|medicine|tablet|capsule|goli|dawai|maine|apni|le\s*li|kha\s*li|liya|le\s*chuka|le\s*chuki|hai|hain)\b/gi,
        ''
      )
      .replace(/(?:मैंने|अपनी|दवाई|गोली|सुबह|की|ले\s*ली|खा\s*ली|लिया|ले\s*चुका|चुक|हूँ|है|हैं)/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      intent: 'LOG_TAKEN',
      confidence: 0.94,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities: {
        medicineQuery: medQuery.length >= 2 ? medQuery : undefined,
      },
    };
  }

  // 15. ADD_MEDICINE
  if (
    /(add\s+(?:a\s+|my\s+)?(?:new\s+)?(?:medicine|medication|med|tablet|pill|capsule)|(?:want|need)\s+to\s+add\s+(?:a\s+|my\s+)?(?:medicine|medication|tablet)|add\s+(?!stock\b)[a-zA-Z\u0900-\u097F]+|(?:new|create\s+a?|track\s+new)\s+(?:medicine|pill|tablet|medication)|(?:nayi|naya|ek)\s+(?:aur\s+)?(?:dawai|medicine|goli)\s*(?:add|jod|jodni|shuru|start|likh)|(?:dawai|goli|medicine|tablet|capsule)\s*(?:add|jod|jodni|shuru|likh\s*lo)|mujhe\s+(?:ek\s+)?(?:nayi\s+)?(?:dawai|goli|medicine)|(?:दवा|दवाई)\s*(?:जोड़नी|जोड़ें|जोड़|ऐड|शुरू)|नई\s*(?:दवा|दवाई|गोली)|गोली\s*(?:जोड़नी|जोड़ें|शुरू))/i.test(
      lower
    )
  ) {
    const entities = extractMedicineEntities(normalized);
    return {
      intent: 'ADD_MEDICINE',
      confidence: 0.94,
      rawText: raw,
      normalizedText: normalized,
      alternatives: context?.alternatives,
      entities,
    };
  }

  return {
    intent: 'UNKNOWN',
    confidence: 0.25,
    rawText: raw,
    normalizedText: normalized,
    alternatives: context?.alternatives,
    entities: {},
    clarificationNeeded: true,
    clarificationReason: 'unrecognized_command',
  };
}

/**
 * Applies spoken follow-up answers or field corrections onto a DraftMedicine
 * during the multi-turn Add Medicine flow.
 */
export function applyFollowUpToDraft(
  draft: DraftMedicine,
  rawInput: string,
  expectedField?: FollowUpField | null
): {
  updatedDraft: DraftMedicine;
  updatedFields: string[];
  ambiguousTimeMention?: string;
  validationError?: 'negative_stock' | 'invalid_dose';
  stockRejectionReason?: StockRejectionReason;
} {
  const clean = normalizeText(rawInput);
  const next: DraftMedicine = { ...draft, scheduledTimes: [...draft.scheduledTimes] };
  const updatedFields: string[] = [];

  if (
    hasNegativeNumberMention(clean) &&
    (expectedField === 'availableStock' || /stock|baaki|baki|bachi|left|remaining|स्टॉक|बाकी|बची/i.test(clean))
  ) {
    return {
      updatedDraft: next,
      updatedFields: [],
      validationError: 'negative_stock',
      stockRejectionReason: 'negative',
    };
  }

  if (hasNegativeNumberMention(clean) && expectedField === 'quantityPerDose') {
    return {
      updatedDraft: next,
      updatedFields: [],
      validationError: 'invalid_dose',
    };
  }

  // When specifically awaiting availableStock, prioritize contextual stock extraction first
  if (expectedField === 'availableStock') {
    const stockRes = extractStockResponse(clean);
    if (stockRes.unit) {
      next.stockUnit = stockRes.unit;
    }
    if (stockRes.value !== null) {
      next.availableStock = stockRes.value;
      updatedFields.push('availableStock');
      // Still allow optional meal instruction spoken in the same phrase (e.g. "4 tablets after food")
      const extras = extractMedicineEntities(clean, { expectedField: 'availableStock' });
      if (extras.mealInstruction) {
        next.mealInstruction = extras.mealInstruction;
        updatedFields.push('mealInstruction');
      }
      return {
        updatedDraft: next,
        updatedFields,
      };
    }

    if (stockRes.rejectionReason) {
      return {
        updatedDraft: next,
        updatedFields: [],
        validationError: stockRes.rejectionReason === 'negative' ? 'negative_stock' : undefined,
        stockRejectionReason: stockRes.rejectionReason,
      };
    }
  }

  const extracted = extractMedicineEntities(clean, { expectedField });

  if (extracted.strength) {
    next.strength = extracted.strength;
    updatedFields.push('strength');
  }
  if (extracted.scheduledTimes && extracted.scheduledTimes.length > 0) {
    if (/(change|replace|badal|बदल)/i.test(clean)) {
      next.scheduledTimes = extracted.scheduledTimes;
    } else {
      next.scheduledTimes = Array.from(
        new Set([...next.scheduledTimes, ...extracted.scheduledTimes])
      ).sort();
    }
    updatedFields.push('scheduledTimes');
  }
  if (extracted.mealInstruction) {
    next.mealInstruction = extracted.mealInstruction;
    updatedFields.push('mealInstruction');
  }
  if (extracted.stockUnit) {
    next.stockUnit = extracted.stockUnit;
  }
  if (extracted.durationDays !== undefined) {
    next.durationDays = extracted.durationDays;
    updatedFields.push('durationDays');
  }
  if (extracted.availableStock !== undefined) {
    next.availableStock = extracted.availableStock;
    updatedFields.push('availableStock');
  }
  if (extracted.quantityPerDose !== undefined) {
    next.quantityPerDose = extracted.quantityPerDose;
    updatedFields.push('quantityPerDose');
  }

  // Explicit name correction during confirmation e.g. "change name to Crocin"
  const nameCorrection = clean.match(
    /(?:change\s*name\s*to|rename\s*to|naam\s*badal\s*kar)\s+([a-zA-Z\u0900-\u097F0-9\s-]{2,40})/i
  );
  if (nameCorrection) {
    const corrected = nameCorrection[1].replace(/\s*(?:kar\s*do|karo|rakh\s*do)$/i, '').trim();
    if (corrected.length >= 2) {
      next.name = corrected
        .split(' ')
        .map((w) => (/^[a-zA-Z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
        .join(' ');
      updatedFields.push('name');
    }
  }

  if (updatedFields.length === 0 && expectedField) {
    if (expectedField === 'name') {
      const cleanedName = clean.replace(/^(?:name\s*is|naam\s*hai|it\s*is|its)\s+/i, '').trim();
      if (cleanedName.length >= 2) {
        next.name = cleanedName
          .split(' ')
          .map((w) => (/^[a-zA-Z]/.test(w) ? w.charAt(0).toUpperCase() + w.slice(1) : w))
          .join(' ');
        updatedFields.push('name');
      }
    } else if (expectedField === 'quantityPerDose') {
      const numMatch = clean.match(new RegExp(NUM_TOKEN_SRC, 'i'));
      const val = numMatch ? parseNumberToken(numMatch[0]) : null;
      if (val !== null && val > 0) {
        next.quantityPerDose = val;
        updatedFields.push('quantityPerDose');
      } else if (val !== null && val <= 0) {
        return {
          updatedDraft: next,
          updatedFields: [],
          validationError: 'invalid_dose',
        };
      }
    }
  } else if (extracted.name && !next.name) {
    next.name = extracted.name;
    updatedFields.push('name');
  }

  return {
    updatedDraft: next,
    updatedFields,
    ambiguousTimeMention: extracted.ambiguousTimeMention,
  };
}
