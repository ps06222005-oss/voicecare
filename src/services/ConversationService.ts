import {
  AppLanguage,
  ConversationSession,
  DisambiguationCandidate,
  DoseRecord,
  DraftMedicine,
  Medicine,
  NavTab,
  ParsedIntent,
  PendingConfirmation,
  StockUnit,
} from '../types/voicecare';
import {
  applyFollowUpToDraft,
  extractStockResponse,
  parseVoiceCommand,
  StockRejectionReason,
} from './IntentParser';
import { calculateDaysRemaining, validateStockQuantityForUnit } from './InventoryService';
import {
  formatMealInstruction,
  formatStockUnit,
  formatTime12h,
  STRINGS,
} from './LanguageService';
import {
  createEmptyDraft,
  createMedicineFromDraft,
  getScheduleSlotsForDate,
  toLocalDateISO,
  validateMedicineDraft,
} from './MedicationService';
import { buildSpokenReportSummary, generateMedicationReport } from './ReportService';

export interface ConversationTurnContext {
  language: AppLanguage;
  medicines: Medicine[];
  doses: DoseRecord[];
  recognitionConfidence?: number;
  alternatives?: string[];
  now?: Date;
}

export interface ConversationEffects {
  saveMedicine?: Medicine;
  updateMedicineStock?: { medicineId: string; newStock: number };
  refillMedicineStock?: { medicineId: string; addedAmount: number };
  logDose?: {
    slot: { medicineId: string; date: string; scheduledTime: string };
    status: 'taken' | 'skipped';
  };
  snoozeReminder?: { minutes?: number };
  dismissReminder?: boolean;
  navigateTo?: NavTab;
  changeLanguage?: AppLanguage;
  speakText?: string;
  speakLanguage?: AppLanguage;
}

export function createInitialConversationSession(): ConversationSession {
  return {
    activeIntent: null,
    currentQuestion: '',
    expectedField: null,
    collectedFields: null,
    missingFields: [],
    selectedMedicineId: null,
    pendingConfirmation: null,
    previousQuestion: '',
    conversationStatus: 'ready',
    lastTranscript: '',
    assistantMessage: '',
    errorMessage: '',
    pendingStatusOutcome: null,
  };
}

export function buildDraftReadbackText(draft: DraftMedicine, lang: AppLanguage): string {
  const times =
    draft.scheduledTimes.length > 0
      ? draft.scheduledTimes.map((t) => formatTime12h(t, lang)).join(', ')
      : lang === 'hi'
      ? 'समय नहीं बताया गया'
      : 'time not set';
  const strengthPart = draft.strength ? ` ${draft.strength}` : '';
  const mealPart = draft.mealInstruction
    ? `, ${formatMealInstruction(draft.mealInstruction, lang)}`
    : '';
  const unit = formatStockUnit(draft.stockUnit, lang);

  if (lang === 'hi') {
    return `कृपया पुष्टि करें: दवाई ${draft.name}${strengthPart}, खुराक ${draft.quantityPerDose ?? '?'} ${unit}, समय ${times}${mealPart}, उपलब्ध स्टॉक ${draft.availableStock ?? '?'} ${unit}। सहेजने के लिए हाँ बोलें या पुष्टि बटन दबाएँ।`;
  }
  if (lang === 'hinglish') {
    return `Please confirm karein: ${draft.name}${strengthPart}, dose ${draft.quantityPerDose ?? '?'} ${unit}, time ${times}${mealPart}, stock ${draft.availableStock ?? '?'} ${unit}. Save karne ke liye Haan bolein ya Confirm button dabayein.`;
  }
  return `Please confirm: ${draft.name}${strengthPart}, ${draft.quantityPerDose ?? '?'} ${unit} per dose at ${times}${mealPart}, with ${draft.availableStock ?? '?'} ${unit} in stock. Say Yes or tap Confirm to save.`;
}

export function getMissingFieldPrompt(
  field: 'name' | 'quantityPerDose' | 'scheduledTimes' | 'availableStock',
  lang: AppLanguage,
  ambiguousTime?: string
): string {
  if (field === 'scheduledTimes' && ambiguousTime) {
    if (lang === 'hi') {
      return `आपने "${ambiguousTime}" कहा, लेकिन सटीक समय नहीं बताया। कृपया सटीक समय बोलें, जैसे सुबह 8 बजे या रात 9 बजे।`;
    }
    if (lang === 'hinglish') {
      return `Aapne "${ambiguousTime}" kaha, par exact time nahi bataya. Please exact time bolein, jaise subah 8 baje ya 9 PM.`;
    }
    return `You mentioned "${ambiguousTime}", which does not specify an exact clock time. Please provide the exact prescribed time, such as 8 AM or 9 PM.`;
  }

  const prompts: Record<typeof field, Record<AppLanguage, string>> = {
    name: {
      en: 'What is the name of the medicine?',
      hi: 'दवाई का नाम क्या है?',
      hinglish: 'Dawai ka naam kya hai?',
    },
    quantityPerDose: {
      en: 'How many tablets or units per dose were prescribed?',
      hi: 'एक बार में कितनी गोली या यूनिट लेनी है?',
      hinglish: 'Ek dose mein kitni goli ya units leni hain?',
    },
    scheduledTimes: {
      en: 'At what exact clock time should this medicine be scheduled? For example, 8 AM or 9:30 PM.',
      hi: 'यह दवाई किस सटीक समय पर लेनी है? जैसे सुबह 8 बजे या रात 9 बजे।',
      hinglish: 'Yeh dawai kis exact time par leni hai? Jaise 8 AM ya raat 9 baje.',
    },
    availableStock: {
      en: 'How many tablets or units are currently available in stock?',
      hi: 'अभी आपके पास इस दवाई की कितनी गोलियाँ या यूनिट स्टॉक में हैं?',
      hinglish: 'Abhi aapke paas is dawai ki kitni goli ya units stock mein hain?',
    },
  };
  return prompts[field][lang];
}

function buildStockAnswerConfirmText(
  value: number,
  unit: StockUnit,
  lang: AppLanguage,
  isCorrection = false
): string {
  const unitLabel = formatStockUnit(unit, lang);
  if (lang === 'hi') {
    return isCorrection
      ? `ठीक है, इसे ${value} ${unitLabel} कर दिया है। क्या यह सही है?`
      : `मैंने ${value} ${unitLabel} समझा। क्या यह सही है?`;
  }
  if (lang === 'hinglish') {
    return isCorrection
      ? `Theek hai, stock ${value} ${unitLabel} update kar diya hai. Kya yeh sahi hai?`
      : `Maine ${value} ${unitLabel} samjha. Kya yeh sahi hai?`;
  }
  return isCorrection
    ? `Updated to ${value} ${unitLabel}. Is that correct?`
    : `I understood ${value} ${unitLabel}. Is that correct?`;
}

function buildStockRejectionText(
  reason: StockRejectionReason | undefined,
  lang: AppLanguage
): string {
  if (reason === 'is_strength') {
    return lang === 'hi'
      ? 'वह दवाई की ताकत (mg/ml) लगती है, स्टॉक की संख्या नहीं। कृपया बताएं कुल कितनी गोलियाँ या यूनिट बची हैं?'
      : lang === 'hinglish'
      ? 'Yeh medicine strength (mg/ml) lag rahi hai, stock count nahi. Please batayein kitni tablets ya units baaki hain?'
      : 'That looks like a medicine strength (mg/ml), not the remaining stock count. How many tablets or units are available in stock?';
  }
  if (reason === 'is_duration') {
    return lang === 'hi'
      ? 'वह दिनों की अवधि लगती है, स्टॉक की संख्या नहीं। कृपया बताएं अभी कितनी गोलियाँ या यूनिट उपलब्ध हैं?'
      : lang === 'hinglish'
      ? 'Yeh course ke din lag rahe hain, stock count nahi. Please batayein abhi kitni tablets ya units available hain?'
      : 'That looks like treatment duration, not the stock count. How many tablets or units do you have in stock?';
  }
  if (reason === 'is_time') {
    return lang === 'hi'
      ? 'वह समय लगता है, स्टॉक की संख्या नहीं। कृपया बताएं अभी कितनी गोलियाँ या यूनिट स्टॉक में हैं?'
      : lang === 'hinglish'
      ? 'Yeh clock time lag raha hai, stock count nahi. Please batayein kitni tablets ya units stock mein hain?'
      : 'That looks like a clock time, not the stock count. How many tablets or units are available in stock?';
  }
  if (reason === 'is_dose_phrase') {
    return lang === 'hi'
      ? 'कृपया एक खुराक नहीं, बल्कि कुल उपलब्ध स्टॉक बताएं (जैसे 4 गोलियाँ या 10 टैबलेट)।'
      : lang === 'hinglish'
      ? 'Please ek dose nahi, total available stock batayein (jaise 4 tablets ya 10 goli).'
      : 'Please tell me the total available stock on hand, not the single dose amount (for example, 4 tablets or 20 tablets).';
  }
  return getMissingFieldPrompt('availableStock', lang);
}

function buildUpdateStockConfirmText(
  medName: string,
  prevStock: number,
  nextStock: number,
  unit: StockUnit,
  lang: AppLanguage
): string {
  const unitLabel = formatStockUnit(unit, lang);
  if (lang === 'hi') {
    return `${medName} का वर्तमान स्टॉक ${prevStock} ${unitLabel} है। क्या इसे बदलकर ${nextStock} ${unitLabel} कर दें? पुष्टि के लिए हाँ बोलें।`;
  }
  if (lang === 'hinglish') {
    return `${medName} ka abhi stock ${prevStock} ${unitLabel} hai. Kya ise badalkar ${nextStock} ${unitLabel} kar dein? Confirm karne ke liye Haan bolein.`;
  }
  return `${medName} currently has ${prevStock} ${unitLabel}. Update stock to ${nextStock} ${unitLabel}? Say Yes to confirm or Cancel.`;
}

function buildRefillConfirmText(
  medName: string,
  prevStock: number,
  addedAmount: number,
  unit: StockUnit,
  lang: AppLanguage
): string {
  const nextTotal = prevStock + addedAmount;
  const unitLabel = formatStockUnit(unit, lang);
  if (lang === 'hi') {
    return `${medName} में +${addedAmount} ${unitLabel} जोड़ें (नया कुल स्टॉक: ${nextTotal} ${unitLabel})? पुष्टि के लिए हाँ बोलें।`;
  }
  if (lang === 'hinglish') {
    return `${medName} mein +${addedAmount} ${unitLabel} add karein (naya total: ${nextTotal} ${unitLabel})? Confirm karne ke liye Haan bolein.`;
  }
  return `Add +${addedAmount} ${unitLabel} to ${medName} (new total: ${nextTotal} ${unitLabel})? Say Yes to confirm or Cancel.`;
}

function isExplicitFullCancel(rawInput: string): boolean {
  const lower = rawInput.trim().toLowerCase();
  return /^(?:cancel|cancel\s+(?:this|the)\s+(?:operation|action|request|update)|cancel\s+it|stop|never\s*mind|abort|leave\s+it|mat\s*karo|nahi\s*mat\s*karo|cancel\s*karo|band\s*karo|chhodo|रद्द|रद्द\s*करें|मत\s*करो|बंद\s*करो)$/i.test(
    lower
  );
}

function nextConfirmationToken(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function isBareNo(rawInput: string): boolean {
  const lower = rawInput.trim().toLowerCase();
  return /^(?:no|nope|nahi|nahin|na|नहीं)$/i.test(lower);
}

/**
 * Deterministic multi-turn context-aware conversation state machine.
 * Never depends on external API keys, never fabricates medical info, and always preserves state safely.
 */
export function handleConversationTurn(
  session: ConversationSession,
  rawInput: string,
  context: ConversationTurnContext
): { nextSession: ConversationSession; effects: ConversationEffects; parsedIntent?: ParsedIntent } {
  const text = rawInput.trim();
  const lang = context.language;

  if (!text) {
    return { nextSession: session, effects: {} };
  }

  // Never execute medication actions on very low speech recognition confidence
  if (
    typeof context.recognitionConfidence === 'number' &&
    context.recognitionConfidence > 0 &&
    context.recognitionConfidence < 0.45
  ) {
    const clarifyMsg =
      lang === 'hi'
        ? `आवाज़ स्पष्ट नहीं सुनाई दी ("${text}")। कृपया दोबारा साफ़ बोलें या टाइप करें।`
        : lang === 'hinglish'
        ? `Aawaz clear nahi sunai di ("${text}"). Please dobara saaf bolein ya neeche type karein.`
        : `I was not sure I heard that clearly ("${text}"). Please repeat clearly or type your command before I make any change.`;

    return {
      nextSession: {
        ...session,
        lastTranscript: text,
        assistantMessage: clarifyMsg,
        errorMessage: '',
        conversationStatus: 'error',
      },
      effects: { speakText: clarifyMsg, speakLanguage: lang },
    };
  }

  const parsed = parseVoiceCommand(text, {
    expectedField: session.expectedField,
    hasPendingConfirmation: Boolean(session.pendingConfirmation),
    alternatives: context.alternatives,
  });
  const result = routeConversationTurn(session, text, parsed, context);
  return { ...result, parsedIntent: result.parsedIntent ?? parsed };
}

function routeConversationTurn(
  session: ConversationSession,
  text: string,
  parsed: ParsedIntent,
  context: ConversationTurnContext
): { nextSession: ConversationSession; effects: ConversationEffects; parsedIntent?: ParsedIntent } {
  const lang = context.language;
  const hasActiveFlow = Boolean(
    session.collectedFields || session.pendingConfirmation || session.selectedMedicineId
  );

  // 1. Handle explicit full cancellation ("Cancel this operation", "Cancel", "रद्द करें")
  if (hasActiveFlow && (parsed.intent === 'CANCEL' || isExplicitFullCancel(text))) {
    const cancelMsg =
      lang === 'hi'
        ? 'यह प्रक्रिया रद्द कर दी गई है। कोई बदलाव नहीं किया गया।'
        : lang === 'hinglish'
        ? 'Theek hai, yeh operation cancel kar diya gaya hai. Koi badlaav nahi hua.'
        : 'Cancelled. Nothing was changed.';
    return {
      nextSession: {
        ...createInitialConversationSession(),
        lastTranscript: text,
        assistantMessage: cancelMsg,
        conversationStatus: 'ready',
      },
      effects: { speakText: cancelMsg, speakLanguage: lang },
      parsedIntent: parsed,
    };
  }

  // 1b. Preserve active conversation context if user switches language mid-flow
  if (parsed.intent === 'CHANGE_LANGUAGE' && parsed.entities.targetLanguage && hasActiveFlow) {
    const newLang = parsed.entities.targetLanguage;
    let prompt = session.currentQuestion || session.assistantMessage;
    if (session.pendingConfirmation?.type === 'save_medicine') {
      prompt = buildDraftReadbackText(session.pendingConfirmation.draft, newLang);
    } else if (
      session.expectedField === 'name' ||
      session.expectedField === 'quantityPerDose' ||
      session.expectedField === 'scheduledTimes' ||
      session.expectedField === 'availableStock'
    ) {
      prompt = getMissingFieldPrompt(session.expectedField, newLang, session.ambiguousTimeMention);
    }
    return {
      nextSession: {
        ...session,
        lastTranscript: text,
        currentQuestion: prompt,
        assistantMessage: prompt,
      },
      effects: {
        changeLanguage: newLang,
        speakText: prompt,
        speakLanguage: newLang,
      },
      parsedIntent: parsed,
    };
  }

  // 2. Handle Resumption ("Resume", "What was I doing?")
  if (parsed.intent === 'RESUME_CONVERSATION' && hasActiveFlow) {
    const resumeMsg =
      session.pendingConfirmation?.summaryText ||
      session.currentQuestion ||
      session.assistantMessage;
    return {
      nextSession: {
        ...session,
        lastTranscript: text,
        assistantMessage: resumeMsg,
        conversationStatus: session.pendingConfirmation
          ? 'waiting_for_confirmation'
          : 'waiting_for_answer',
      },
      effects: { speakText: resumeMsg, speakLanguage: lang },
      parsedIntent: parsed,
    };
  }

  // 3. Handle Active Pending Confirmation
  if (session.pendingConfirmation) {
    const pending = session.pendingConfirmation;

    // 3a. Disambiguation picker via voice
    if (pending.type === 'disambiguate') {
      if (isBareNo(text)) {
        const cancelMsg =
          lang === 'hi'
            ? 'रद्द कर दिया गया है।'
            : lang === 'hinglish'
            ? 'Cancel kar diya gaya hai.'
            : 'Cancelled. Nothing was changed.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: cancelMsg,
          },
          effects: { speakText: cancelMsg, speakLanguage: lang },
        };
      }

      const lower = text.toLowerCase();
      const matched = pending.candidates.find(
        (c, idx) =>
          lower.includes(c.label.toLowerCase().replace(' (demo)', '')) ||
          lower === String(idx + 1) ||
          (idx === 0 && /\b(first|pehli|पहली|1)\b/i.test(lower)) ||
          (idx === 1 && /\b(second|doosri|dusri|दूसरी|2)\b/i.test(lower))
      );

      if (matched) {
        return resolveDisambiguatedCandidate(session, pending.action, matched, context, text);
      }

      const askAgain =
        lang === 'hi'
          ? 'कृपया सही दवाई का नाम बोलें या नीचे दी गई सूची में से चुनें।'
          : lang === 'hinglish'
          ? 'Please sahi dawai ka naam bolein ya neeche diye options mein se chunein.'
          : 'Please say the medicine name or choose one of the options below.';
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          assistantMessage: askAgain,
          conversationStatus: 'waiting_for_confirmation',
        },
        effects: { speakText: askAgain, speakLanguage: lang },
      };
    }

    // 3b. Two-step Stock Answer Confirmation ("I understood 4 tablets. Is that correct?")
    if (pending.type === 'confirm_stock_answer') {
      if (parsed.intent === 'CONFIRM') {
        if (pending.mode === 'draft' && pending.draft) {
          const updatedDraft: DraftMedicine = {
            ...pending.draft,
            availableStock: pending.value,
            stockUnit: pending.unit,
          };
          const validation = validateMedicineDraft(updatedDraft);
          if (validation.valid) {
            const readback = buildDraftReadbackText(updatedDraft, lang);
            return {
              nextSession: {
                ...session,
                lastTranscript: text,
                previousQuestion: session.currentQuestion,
                currentQuestion: readback,
                expectedField: 'confirmation',
                collectedFields: updatedDraft,
                missingFields: [],
                pendingConfirmation: {
                  type: 'save_medicine',
                  confirmationToken: nextConfirmationToken('save'),
                  draft: updatedDraft,
                  summaryText: readback,
                },
                assistantMessage: readback,
                conversationStatus: 'waiting_for_confirmation',
              },
              effects: { speakText: readback, speakLanguage: lang },
              parsedIntent: parsed,
            };
          }

          const nextMissing = validation.missingFields[0];
          const prompt = getMissingFieldPrompt(nextMissing, lang);
          return {
            nextSession: {
              ...session,
              lastTranscript: text,
              previousQuestion: session.currentQuestion,
              currentQuestion: prompt,
              expectedField: nextMissing,
              collectedFields: updatedDraft,
              missingFields: validation.missingFields,
              pendingConfirmation: null,
              assistantMessage: prompt,
              conversationStatus: 'waiting_for_answer',
            },
            effects: { speakText: prompt, speakLanguage: lang },
            parsedIntent: parsed,
          };
        }

        if (pending.mode === 'update_existing' && pending.medicineId) {
          const unitLabel = formatStockUnit(pending.unit, lang);
          const msg =
            lang === 'hi'
              ? `${pending.medicineName} का स्टॉक अब ${pending.value} ${unitLabel} कर दिया गया है।`
              : lang === 'hinglish'
              ? `${pending.medicineName} ka stock ab ${pending.value} ${unitLabel} update ho gaya hai.`
              : `Updated ${pending.medicineName} stock to ${pending.value} ${unitLabel}.`;

          return {
            nextSession: {
              ...createInitialConversationSession(),
              lastTranscript: text,
              assistantMessage: msg,
              conversationStatus: 'ready',
              pendingStatusOutcome: 'success',
            },
            effects: {
              updateMedicineStock: { medicineId: pending.medicineId, newStock: pending.value },
              speakText: msg,
              speakLanguage: lang,
            },
            parsedIntent: parsed,
          };
        }
      }

      // Check for inline correction first ("No, four", "Actually five", "Nahi, chaar hain")
      const stockParsed = extractStockResponse(text);
      if (stockParsed.value !== null) {
        const targetUnit = stockParsed.unit ?? pending.unit;
        const unitCheck = validateStockQuantityForUnit(stockParsed.value, pending.unit, {
          spokenUnit: stockParsed.unit,
          lang,
          enforceExactUnit: pending.mode === 'update_existing',
        });

        if (!unitCheck.valid) {
          const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
          return {
            nextSession: {
              ...session,
              lastTranscript: text,
              currentQuestion: msg,
              expectedField: 'availableStock',
              pendingConfirmation: null,
              assistantMessage: msg,
              conversationStatus: 'waiting_for_answer',
            },
            effects: { speakText: msg, speakLanguage: lang },
            parsedIntent: parsed,
          };
        }

        const nextDraft = pending.draft
          ? {
              ...pending.draft,
              availableStock: stockParsed.value,
              stockUnit: pending.mode === 'draft' ? targetUnit : pending.draft.stockUnit,
            }
          : undefined;
        const confirmPrompt = buildStockAnswerConfirmText(
          stockParsed.value,
          pending.mode === 'draft' ? targetUnit : pending.unit,
          lang,
          true
        );

        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            previousQuestion: session.currentQuestion,
            currentQuestion: confirmPrompt,
            expectedField: 'confirmation',
            collectedFields: nextDraft ?? session.collectedFields,
            pendingConfirmation: {
              ...pending,
              confirmationToken: nextConfirmationToken('stock'),
              value: stockParsed.value,
              unit: pending.mode === 'draft' ? targetUnit : pending.unit,
              draft: nextDraft,
              summaryText: confirmPrompt,
            },
            assistantMessage: confirmPrompt,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: confirmPrompt, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      // Check for negative confirmation ("No", "Nahi, galat hai") -> step back and re-ask stock question
      if (parsed.intent === 'REJECT' || isBareNo(text)) {
        const reAsk = getMissingFieldPrompt('availableStock', lang);
        const revertedDraft = pending.draft
          ? { ...pending.draft, availableStock: null }
          : session.collectedFields;
        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            previousQuestion: session.currentQuestion,
            currentQuestion: reAsk,
            expectedField: 'availableStock',
            collectedFields: revertedDraft,
            pendingConfirmation: null,
            assistantMessage: reAsk,
            conversationStatus: 'waiting_for_answer',
          },
          effects: { speakText: reAsk, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      const clarifyConfirm = buildStockAnswerConfirmText(pending.value, pending.unit, lang, false);
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          assistantMessage: clarifyConfirm,
          conversationStatus: 'waiting_for_confirmation',
        },
        effects: { speakText: clarifyConfirm, speakLanguage: lang },
      };
    }

    // 3c. Existing Medicine Absolute Stock Update Confirmation
    if (pending.type === 'update_stock') {
      if (parsed.intent === 'CONFIRM') {
        const unitLabel = formatStockUnit(pending.unit, lang);
        const msg =
          lang === 'hi'
            ? `${pending.medicineName} का स्टॉक बदलकर ${pending.nextStock} ${unitLabel} कर दिया गया है।`
            : lang === 'hinglish'
            ? `${pending.medicineName} ka stock update karke ${pending.nextStock} ${unitLabel} kar diya gaya hai.`
            : `Updated ${pending.medicineName} stock to ${pending.nextStock} ${unitLabel}.`;
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'ready',
            pendingStatusOutcome: 'success',
          },
          effects: {
            updateMedicineStock: { medicineId: pending.medicineId, newStock: pending.nextStock },
            speakText: msg,
            speakLanguage: lang,
          },
          parsedIntent: parsed,
        };
      }

      const stockParsed = extractStockResponse(text);
      if (stockParsed.value !== null) {
        const unitCheck = validateStockQuantityForUnit(stockParsed.value, pending.unit, {
          spokenUnit: stockParsed.unit,
          lang,
          enforceExactUnit: true,
        });
        if (!unitCheck.valid) {
          const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
          return {
            nextSession: {
              ...session,
              lastTranscript: text,
              assistantMessage: msg,
              conversationStatus: 'waiting_for_confirmation',
            },
            effects: { speakText: msg, speakLanguage: lang },
            parsedIntent: parsed,
          };
        }
        const summaryText = buildUpdateStockConfirmText(
          pending.medicineName,
          pending.previousStock,
          stockParsed.value,
          pending.unit,
          lang
        );
        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            previousQuestion: session.currentQuestion,
            currentQuestion: summaryText,
            pendingConfirmation: {
              ...pending,
              confirmationToken: nextConfirmationToken('upd'),
              nextStock: stockParsed.value,
              summaryText,
            },
            assistantMessage: summaryText,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: summaryText, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      if (parsed.intent === 'REJECT' || isBareNo(text)) {
        const reAsk = getMissingFieldPrompt('availableStock', lang);
        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            previousQuestion: session.currentQuestion,
            currentQuestion: reAsk,
            expectedField: 'availableStock',
            selectedMedicineId: pending.medicineId,
            pendingConfirmation: null,
            assistantMessage: reAsk,
            conversationStatus: 'waiting_for_answer',
          },
          effects: { speakText: reAsk, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }
    }

    // 3d. Existing Medicine Refill Confirmation (additive)
    if (pending.type === 'refill_stock') {
      if (parsed.intent === 'CONFIRM') {
        const unitLabel = formatStockUnit(pending.unit, lang);
        const msg =
          lang === 'hi'
            ? `${pending.medicineName} में +${pending.addedAmount} जोड़ दिए गए हैं। नया स्टॉक ${pending.nextStock} ${unitLabel} है।`
            : lang === 'hinglish'
            ? `${pending.medicineName} mein +${pending.addedAmount} add ho gaye hain. Naya stock ${pending.nextStock} ${unitLabel} hai.`
            : `Added +${pending.addedAmount} ${unitLabel} to ${pending.medicineName}. New stock is ${pending.nextStock} ${unitLabel}.`;
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'ready',
            pendingStatusOutcome: 'success',
          },
          effects: {
            refillMedicineStock: { medicineId: pending.medicineId, addedAmount: pending.addedAmount },
            speakText: msg,
            speakLanguage: lang,
          },
          parsedIntent: parsed,
        };
      }

      if (parsed.intent === 'REJECT' || isBareNo(text)) {
        const cancelMsg =
          lang === 'hi'
            ? 'रिफिल रद्द कर दिया गया है।'
            : lang === 'hinglish'
            ? 'Refill cancel kar diya gaya hai.'
            : 'Refill cancelled. Stock was not changed.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: cancelMsg,
          },
          effects: { speakText: cancelMsg, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }
    }

    // 3e. Save Medicine Safety Confirmation Card
    if (pending.type === 'save_medicine') {
      if (parsed.intent === 'CONFIRM') {
        const validation = validateMedicineDraft(pending.draft);
        if (validation.valid) {
          const newMed = createMedicineFromDraft(pending.draft);
          const msg =
            lang === 'hi'
              ? `${newMed.name} सफलतापूर्वक सहेज ली गई है।`
              : lang === 'hinglish'
              ? `${newMed.name} save ho gayi hai aur schedule ban gaya hai.`
              : `${newMed.name} has been confirmed and added to your schedule.`;

          return {
            nextSession: {
              ...createInitialConversationSession(),
              lastTranscript: text,
              assistantMessage: msg,
              conversationStatus: 'ready',
              pendingStatusOutcome: 'success',
            },
            effects: {
              saveMedicine: newMed,
              speakText: msg,
              speakLanguage: lang,
            },
            parsedIntent: parsed,
          };
        }
      }

      // Allow natural corrections on the confirmation card (e.g. "Change the stock to four", "No, time 9 PM")
      const correctionExpected =
        session.expectedField === 'availableStock' ? 'availableStock' : null;
      const { updatedDraft, updatedFields } = applyFollowUpToDraft(
        pending.draft,
        text,
        correctionExpected
      );
      if (updatedFields.length > 0) {
        if (updatedFields.includes('availableStock') && updatedDraft.availableStock !== null) {
          const unitCheck = validateStockQuantityForUnit(
            updatedDraft.availableStock,
            updatedDraft.stockUnit,
            { lang }
          );
          if (!unitCheck.valid) {
            const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
            return {
              nextSession: {
                ...session,
                lastTranscript: text,
                assistantMessage: msg,
                conversationStatus: 'waiting_for_confirmation',
              },
              effects: { speakText: msg, speakLanguage: lang },
              parsedIntent: parsed,
            };
          }
        }

        const validation = validateMedicineDraft(updatedDraft);
        if (validation.valid) {
          const readback = buildDraftReadbackText(updatedDraft, lang);
          return {
            nextSession: {
              ...session,
              lastTranscript: text,
              previousQuestion: session.currentQuestion,
              currentQuestion: readback,
              expectedField: 'confirmation',
              collectedFields: updatedDraft,
              missingFields: [],
              pendingConfirmation: {
                type: 'save_medicine',
                confirmationToken: nextConfirmationToken('save'),
                draft: updatedDraft,
                summaryText: readback,
              },
              assistantMessage: readback,
              conversationStatus: 'waiting_for_confirmation',
            },
            effects: { speakText: readback, speakLanguage: lang },
            parsedIntent: parsed,
          };
        }
      }

      if (parsed.intent === 'REJECT' || isBareNo(text)) {
        const asksStockCorrection =
          /\b(?:stock|quantity|count|ginti|tablet|tablets|goli|goliyan)\b|(?:स्टॉक|संख्या|गिनती|गोली|गोलियाँ)/i.test(
            text
          );
        const msg = asksStockCorrection
          ? lang === 'hi'
            ? 'दवाई अभी सहेजी नहीं गई। कृपया सही स्टॉक संख्या बताएं, जैसे "10"।'
            : lang === 'hinglish'
            ? 'Abhi save nahi kiya hai. Please sahi stock count batayein, jaise "10".'
            : 'Nothing was saved yet. Please say the corrected stock quantity, for example "10 tablets".'
          : lang === 'hi'
          ? 'दवाई सहेजी नहीं गई। आप कोई भी विवरण बोलकर बदल सकते हैं, जैसे "स्टॉक 4 कर दें", या "रद्द करें" बोलें।'
          : lang === 'hinglish'
          ? 'Abhi save nahi kiya hai. Aap koi bhi field bolkar ya edit karke badal sakte hain, ya "Cancel" bolein.'
          : 'Nothing was saved. You can say what you want to change (for example, "Change the stock to four") or say "Cancel".';
        return {
          nextSession: {
            ...session,
            expectedField: asksStockCorrection ? 'availableStock' : session.expectedField,
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: msg, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }
    }
  }

  // 4. Handle Waiting for Existing Medicine Stock Answer (selectedMedicineId without draft)
  if (
    !session.collectedFields &&
    session.selectedMedicineId &&
    session.expectedField === 'availableStock'
  ) {
    const med = context.medicines.find((m) => m.id === session.selectedMedicineId);
    if (med) {
      const stockParsed = extractStockResponse(text);
      if (stockParsed.value !== null) {
        const unitCheck = validateStockQuantityForUnit(stockParsed.value, med.stockUnit, {
          spokenUnit: stockParsed.unit,
          lang,
          enforceExactUnit: true,
        });
        if (!unitCheck.valid) {
          const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
          return {
            nextSession: {
              ...session,
              lastTranscript: text,
              assistantMessage: msg,
              conversationStatus: 'waiting_for_answer',
            },
            effects: { speakText: msg, speakLanguage: lang },
          };
        }

        const confirmPrompt = buildStockAnswerConfirmText(
          stockParsed.value,
          med.stockUnit,
          lang,
          stockParsed.isCorrection
        );
        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            previousQuestion: session.currentQuestion,
            currentQuestion: confirmPrompt,
            expectedField: 'confirmation',
            pendingConfirmation: {
              type: 'confirm_stock_answer',
              mode: 'update_existing',
              value: stockParsed.value,
              unit: med.stockUnit,
              medicineId: med.id,
              medicineName: med.name,
              previousStock: med.availableStock,
              summaryText: confirmPrompt,
            },
            assistantMessage: confirmPrompt,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: confirmPrompt, speakLanguage: lang },
        };
      }

      const rejectMsg = buildStockRejectionText(stockParsed.rejectionReason, lang);
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          assistantMessage: rejectMsg,
          conversationStatus: 'waiting_for_answer',
        },
        effects: { speakText: rejectMsg, speakLanguage: lang },
      };
    }
  }

  // 5. Handle Active Add-Medicine Multi-Turn Draft Collection
  if (session.collectedFields) {
    if (isBareNo(text)) {
      const cancelMsg =
        lang === 'hi'
          ? 'दवाई जोड़ना रद्द कर दिया गया है।'
          : lang === 'hinglish'
          ? 'Dawai add karna cancel kar diya gaya hai.'
          : 'Cancelled adding medicine. Nothing was saved.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: cancelMsg,
        },
        effects: { speakText: cancelMsg, speakLanguage: lang },
      };
    }

    const activeExpected =
      session.expectedField === 'name' ||
      session.expectedField === 'quantityPerDose' ||
      session.expectedField === 'scheduledTimes' ||
      session.expectedField === 'availableStock'
        ? session.expectedField
        : null;

    const { updatedDraft, updatedFields, ambiguousTimeMention, stockRejectionReason } =
      applyFollowUpToDraft(session.collectedFields, text, activeExpected);

    // If user just answered the stock question with a valid quantity, verify unit appropriateness and ask 1 confirmation ("I understood 4 tablets. Is that correct?")
    if (
      activeExpected === 'availableStock' &&
      updatedFields.includes('availableStock') &&
      updatedDraft.availableStock !== null
    ) {
      const unitCheck = validateStockQuantityForUnit(
        updatedDraft.availableStock,
        updatedDraft.stockUnit,
        { lang }
      );
      if (!unitCheck.valid) {
        const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
        const reverted = { ...updatedDraft, availableStock: null };
        return {
          nextSession: {
            ...session,
            lastTranscript: text,
            collectedFields: reverted,
            assistantMessage: msg,
            conversationStatus: 'waiting_for_answer',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const confirmPrompt = buildStockAnswerConfirmText(
        updatedDraft.availableStock,
        updatedDraft.stockUnit,
        lang,
        false
      );
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          previousQuestion: session.currentQuestion,
          currentQuestion: confirmPrompt,
          expectedField: 'confirmation',
          collectedFields: updatedDraft,
          missingFields: validateMedicineDraft(updatedDraft).missingFields,
          pendingConfirmation: {
            type: 'confirm_stock_answer',
            confirmationToken: nextConfirmationToken('stock'),
            mode: 'draft',
            value: updatedDraft.availableStock,
            unit: updatedDraft.stockUnit,
            draft: updatedDraft,
            summaryText: confirmPrompt,
          },
          assistantMessage: confirmPrompt,
          conversationStatus: 'waiting_for_confirmation',
        },
        effects: { speakText: confirmPrompt, speakLanguage: lang },
        parsedIntent: parsed,
      };
    }

    if (activeExpected === 'availableStock' && updatedFields.length === 0) {
      const rejectMsg = buildStockRejectionText(stockRejectionReason, lang);
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          assistantMessage: rejectMsg,
          conversationStatus: 'waiting_for_answer',
        },
        effects: { speakText: rejectMsg, speakLanguage: lang },
        parsedIntent: parsed,
      };
    }

    const validation = validateMedicineDraft(updatedDraft);
    if (validation.valid) {
      const readback = buildDraftReadbackText(updatedDraft, lang);
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          previousQuestion: session.currentQuestion,
          currentQuestion: readback,
          expectedField: 'confirmation',
          collectedFields: updatedDraft,
          missingFields: [],
          pendingConfirmation: {
            type: 'save_medicine',
            confirmationToken: nextConfirmationToken('save'),
            draft: updatedDraft,
            summaryText: readback,
          },
          assistantMessage: readback,
          conversationStatus: 'waiting_for_confirmation',
          ambiguousTimeMention,
        },
        effects: { speakText: readback, speakLanguage: lang },
        parsedIntent: parsed,
      };
    }

    const nextMissing = validation.missingFields[0];
    const followUp =
      updatedFields.length === 0 && ambiguousTimeMention
        ? getMissingFieldPrompt('scheduledTimes', lang, ambiguousTimeMention)
        : getMissingFieldPrompt(nextMissing, lang, ambiguousTimeMention);

    return {
      nextSession: {
        ...session,
        lastTranscript: text,
        previousQuestion: session.currentQuestion,
        currentQuestion: followUp,
        expectedField: nextMissing,
        collectedFields: updatedDraft,
        missingFields: validation.missingFields,
        pendingConfirmation: null,
        assistantMessage: followUp,
        conversationStatus: 'waiting_for_answer',
        ambiguousTimeMention,
      },
      effects: { speakText: followUp, speakLanguage: lang },
    };
  }

  // 6. Top-level Intent Routing
  const activeMeds = context.medicines.filter((m) => m.status === 'active');

  switch (parsed.intent) {
    case 'ADD_MEDICINE': {
      const base = createEmptyDraft();
      const e = parsed.entities;
      const nextDraft: DraftMedicine = {
        ...base,
        name: e.name ?? '',
        strength: e.strength ?? '',
        quantityPerDose: e.quantityPerDose ?? null,
        stockUnit: e.stockUnit ?? 'tablets',
        frequency: e.frequency ?? '',
        scheduledTimes: e.scheduledTimes ?? [],
        mealInstruction: e.mealInstruction ?? '',
        durationDays: e.durationDays ?? null,
        availableStock: e.availableStock ?? null,
      };

      const validation = validateMedicineDraft(nextDraft);
      if (validation.valid) {
        const readback = buildDraftReadbackText(nextDraft, lang);
        return {
          nextSession: {
            ...createInitialConversationSession(),
            activeIntent: 'ADD_MEDICINE',
            currentQuestion: readback,
            expectedField: 'confirmation',
            collectedFields: nextDraft,
            missingFields: [],
            pendingConfirmation: {
              type: 'save_medicine',
              confirmationToken: nextConfirmationToken('save'),
              draft: nextDraft,
              summaryText: readback,
            },
            lastTranscript: text,
            assistantMessage: readback,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: readback, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      const firstMissing = validation.missingFields[0];
      const prompt = getMissingFieldPrompt(firstMissing, lang, e.ambiguousTimeMention);
      return {
        nextSession: {
          ...createInitialConversationSession(),
          activeIntent: 'ADD_MEDICINE',
          currentQuestion: prompt,
          expectedField: firstMissing,
          collectedFields: nextDraft,
          missingFields: validation.missingFields,
          lastTranscript: text,
          assistantMessage: prompt,
          conversationStatus: 'waiting_for_answer',
          ambiguousTimeMention: e.ambiguousTimeMention,
        },
        effects: { speakText: prompt, speakLanguage: lang },
      };
    }

    case 'UPDATE_STOCK': {
      if (activeMeds.length === 0) {
        const msg =
          lang === 'hi'
            ? 'आपके पास अभी कोई सक्रिय दवाई दर्ज नहीं है। पहले दवाई जोड़ें।'
            : lang === 'hinglish'
            ? 'Abhi koi active dawai save nahi hai. Pehle ek dawai add karein.'
            : 'You do not have any active medicines tracked yet. Add a medicine first.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'error',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const q = parsed.entities.medicineQuery?.toLowerCase();
      const matches = q
        ? activeMeds.filter((m) => m.name.toLowerCase().includes(q))
        : activeMeds;
      const amount = parsed.entities.updateStockAmount;

      if (matches.length === 1) {
        const med = matches[0];
        if (amount === undefined) {
          const askQty =
            lang === 'hi'
              ? `${med.name} की कितनी ${formatStockUnit(med.stockUnit, lang)} अभी स्टॉक में हैं?`
              : lang === 'hinglish'
              ? `${med.name} ki kitni ${formatStockUnit(med.stockUnit, lang)} abhi stock mein hain?`
              : `How many ${med.stockUnit} of ${med.name} are currently available in stock?`;
          return {
            nextSession: {
              ...createInitialConversationSession(),
              activeIntent: 'UPDATE_STOCK',
              currentQuestion: askQty,
              expectedField: 'availableStock',
              selectedMedicineId: med.id,
              lastTranscript: text,
              assistantMessage: askQty,
              conversationStatus: 'waiting_for_answer',
            },
            effects: { speakText: askQty, speakLanguage: lang },
          };
        }

        const unitCheck = validateStockQuantityForUnit(amount, med.stockUnit, {
          spokenUnit: parsed.entities.updateStockUnit,
          lang,
          enforceExactUnit: true,
        });
        if (!unitCheck.valid) {
          const msg = unitCheck.message || getMissingFieldPrompt('availableStock', lang);
          return {
            nextSession: {
              ...createInitialConversationSession(),
              activeIntent: 'UPDATE_STOCK',
              currentQuestion: msg,
              expectedField: 'availableStock',
              selectedMedicineId: med.id,
              lastTranscript: text,
              assistantMessage: msg,
              conversationStatus: 'waiting_for_answer',
            },
            effects: { speakText: msg, speakLanguage: lang },
          };
        }

        const confirmText = buildUpdateStockConfirmText(
          med.name,
          med.availableStock,
          amount,
          med.stockUnit,
          lang
        );
        return {
          nextSession: {
            ...createInitialConversationSession(),
            activeIntent: 'UPDATE_STOCK',
            currentQuestion: confirmText,
            expectedField: 'confirmation',
            selectedMedicineId: med.id,
            pendingConfirmation: {
              type: 'update_stock',
              confirmationToken: nextConfirmationToken('upd'),
              medicineId: med.id,
              medicineName: med.name,
              previousStock: med.availableStock,
              nextStock: amount,
              unit: med.stockUnit,
              summaryText: confirmText,
            },
            lastTranscript: text,
            assistantMessage: confirmText,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: confirmText, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      const targets = matches.length > 1 ? matches : activeMeds;
      const askWhich =
        lang === 'hi'
          ? 'किस दवाई का स्टॉक अपडेट करना है? नीचे चुनें।'
          : lang === 'hinglish'
          ? 'Kis dawai ka stock update karna hai? Neeche chunein.'
          : 'Which medicine stock should be updated? Choose below.';

      return {
        nextSession: {
          ...createInitialConversationSession(),
          activeIntent: 'UPDATE_STOCK',
          currentQuestion: askWhich,
          expectedField: 'medicineQuery',
          pendingConfirmation: {
            type: 'disambiguate',
            action: 'update_stock',
            summaryText: askWhich,
            candidates: targets.map((m) => ({
              id: m.id,
              label: `${m.name} ${m.strength}`.trim(),
              sublabel: `Current stock: ${m.availableStock} ${formatStockUnit(m.stockUnit, lang)}`,
              medicine: m,
              updateStockAmount: amount,
            })),
          },
          lastTranscript: text,
          assistantMessage: askWhich,
          conversationStatus: 'waiting_for_confirmation',
        },
        effects: { speakText: askWhich, speakLanguage: lang },
      };
    }

    case 'REFILL_STOCK': {
      const amount = parsed.entities.refillAmount;
      const q = parsed.entities.medicineQuery?.toLowerCase();

      if (!amount || amount <= 0) {
        const msg =
          lang === 'hi'
            ? 'कृपया बताएं कितनी गोलियाँ या यूनिट जोड़नी हैं, जैसे "Metformin में 30 गोलियाँ रिफिल करें"।'
            : lang === 'hinglish'
            ? 'Please batayein kitni goli add karni hain, jaise "Refill Metformin 30 tablets".'
            : 'Please specify the refill quantity to add, for example: "Refill Metformin 30 tablets".';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'error',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const matches = q
        ? activeMeds.filter((m) => m.name.toLowerCase().includes(q))
        : activeMeds;

      if (matches.length === 1) {
        const med = matches[0];
        const confirmText = buildRefillConfirmText(
          med.name,
          med.availableStock,
          amount,
          med.stockUnit,
          lang
        );
        return {
          nextSession: {
            ...createInitialConversationSession(),
            activeIntent: 'REFILL_STOCK',
            currentQuestion: confirmText,
            expectedField: 'confirmation',
            selectedMedicineId: med.id,
            pendingConfirmation: {
              type: 'refill_stock',
              confirmationToken: nextConfirmationToken('refill'),
              medicineId: med.id,
              medicineName: med.name,
              previousStock: med.availableStock,
              addedAmount: amount,
              nextStock: med.availableStock + amount,
              unit: med.stockUnit,
              summaryText: confirmText,
            },
            lastTranscript: text,
            assistantMessage: confirmText,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: confirmText, speakLanguage: lang },
          parsedIntent: parsed,
        };
      }

      if (matches.length > 1) {
        const msg =
          lang === 'hi'
            ? `किस दवाई में +${amount} का स्टॉक जोड़ना है? नीचे चुनें।`
            : lang === 'hinglish'
            ? `Kis dawai mein +${amount} add karna hai? Neeche chunein.`
            : `Which medicine should receive +${amount} stock? Choose below.`;
        return {
          nextSession: {
            ...createInitialConversationSession(),
            activeIntent: 'REFILL_STOCK',
            currentQuestion: msg,
            expectedField: 'medicineQuery',
            pendingConfirmation: {
              type: 'disambiguate',
              action: 'refill',
              summaryText: msg,
              candidates: matches.map((m) => ({
                id: m.id,
                label: `${m.name} ${m.strength}`.trim(),
                sublabel: `Current stock: ${m.availableStock} ${formatStockUnit(m.stockUnit, lang)}`,
                medicine: m,
                refillAmount: amount,
              })),
            },
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const noMatch =
        lang === 'hi'
          ? 'उस नाम की कोई सक्रिय दवाई नहीं मिली।'
          : lang === 'hinglish'
          ? 'Us naam ki koi active dawai nahi mili.'
          : 'No active medicine matched that refill request.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: noMatch,
          conversationStatus: 'error',
        },
        effects: { speakText: noMatch, speakLanguage: lang },
      };
    }

    case 'LOG_TAKEN':
    case 'LOG_SKIPPED': {
      const statusToLog = parsed.intent === 'LOG_TAKEN' ? 'taken' : 'skipped';
      const now = context.now ?? new Date();
      const todayISO = toLocalDateISO(now);
      const todaySlots = getScheduleSlotsForDate(context.medicines, context.doses, todayISO, now);
      const actionable = todaySlots.filter((s) => s.state !== 'taken' && s.state !== 'skipped');

      if (actionable.length === 0) {
        const msg =
          lang === 'hi'
            ? 'आज के लिए कोई बकाया खुराक नहीं मिली।'
            : lang === 'hinglish'
            ? 'Aaj ke liye koi pending dose nahi mili.'
            : 'There are no remaining unconfirmed doses scheduled for today.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'ready',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const query = parsed.entities.medicineQuery?.toLowerCase();
      const matches = query
        ? actionable.filter((s) => s.medicine.name.toLowerCase().includes(query))
        : actionable;

      if (matches.length === 0 || matches.length > 1) {
        const listForPicker = matches.length === 0 ? actionable : matches;
        const namesList = listForPicker
          .slice(0, 4)
          .map((m) => `${m.medicine.name} (${formatTime12h(m.scheduledTime, lang)})`)
          .join(', ');
        const msg =
          matches.length === 0
            ? lang === 'hi'
              ? `"${parsed.entities.medicineQuery}" के लिए आज कोई लंबित खुराक नहीं मिली। कृपया नीचे से चुनें।`
              : lang === 'hinglish'
              ? `"${parsed.entities.medicineQuery}" ki koi pending dose nahi mili. Please sahi dawai chunein.`
              : `No pending dose matched "${parsed.entities.medicineQuery}". Please choose which medicine you meant.`
            : lang === 'hi'
            ? `कई दवाइयाँ मेल खाती हैं: ${namesList}। आप किस दवाई की पुष्टि करना चाहते हैं?`
            : lang === 'hinglish'
            ? `Ek se zyada dawaiyan baaki hain: ${namesList}. Aap kaunsi dawai confirm karna chahte hain?`
            : `Multiple scheduled doses match: ${namesList}. Which medicine did you mean?`;

        return {
          nextSession: {
            ...createInitialConversationSession(),
            activeIntent: parsed.intent,
            currentQuestion: msg,
            expectedField: 'medicineQuery',
            pendingConfirmation: {
              type: 'disambiguate',
              action: statusToLog === 'taken' ? 'take' : 'skip',
              summaryText: msg,
              candidates: listForPicker.map((slot) => ({
                id: slot.id,
                label: `${slot.medicine.name} ${slot.medicine.strength}`.trim(),
                sublabel: `${formatTime12h(slot.scheduledTime, lang)} · ${slot.medicine.quantityPerDose} ${formatStockUnit(slot.medicine.stockUnit, lang)}`,
                slot,
              })),
            },
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'waiting_for_confirmation',
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const target = matches[0];
      const nextStock =
        statusToLog === 'taken'
          ? Math.max(0, target.medicine.availableStock - target.medicine.quantityPerDose)
          : target.medicine.availableStock;
      const unitLabel = formatStockUnit(target.medicine.stockUnit, lang);

      const msg =
        statusToLog === 'taken'
          ? lang === 'hi'
            ? `${target.medicine.name} की खुराक दर्ज हो गई है। बचा हुआ स्टॉक: ${nextStock} ${unitLabel}।`
            : lang === 'hinglish'
            ? `${target.medicine.name} taken mark ho gayi hai. Bacha hua stock: ${nextStock} ${unitLabel}.`
            : `Confirmed ${target.medicine.name} taken. Remaining stock is ${nextStock} ${unitLabel}.`
          : lang === 'hi'
          ? `${target.medicine.name} की खुराक छोड़ी गई के रूप में दर्ज की गई है।`
          : lang === 'hinglish'
          ? `${target.medicine.name} skipped mark ho gayi hai.`
          : `Marked ${target.medicine.name} (${formatTime12h(target.scheduledTime, lang)}) as skipped.`;

      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'ready',
          pendingStatusOutcome: 'success',
        },
        effects: {
          logDose: {
            slot: {
              medicineId: target.medicine.id,
              date: target.date,
              scheduledTime: target.scheduledTime,
            },
            status: statusToLog,
          },
          speakText: msg,
          speakLanguage: lang,
        },
      };
    }

    case 'CHECK_SCHEDULE': {
      const now = context.now ?? new Date();
      const todayISO = toLocalDateISO(now);
      const slots = getScheduleSlotsForDate(context.medicines, context.doses, todayISO, now);
      const pending = slots.filter((s) => s.state !== 'taken' && s.state !== 'skipped');

      let msg = '';
      if (slots.length === 0) {
        msg =
          lang === 'hi'
            ? 'आज के लिए कोई दवाई निर्धारित नहीं है।'
            : lang === 'hinglish'
            ? 'Aaj ke liye koi dawai scheduled nahi hai.'
            : 'You have no medicines scheduled for today.';
      } else if (pending.length === 0) {
        msg =
          lang === 'hi'
            ? 'बढ़िया! आज की सभी निर्धारित दवाइयों की पुष्टि हो चुकी है।'
            : lang === 'hinglish'
            ? 'Bahut badhiya! Aaj ki saari scheduled doses confirm ho chuki hain.'
            : 'All scheduled medicines for today have already been logged.';
      } else {
        const list = pending
          .map((s) => `${s.medicine.name} (${formatTime12h(s.scheduledTime, lang)})`)
          .join(', ');
        msg =
          lang === 'hi'
            ? `आज आपकी ${pending.length} खुराक बाकी हैं: ${list}।`
            : lang === 'hinglish'
            ? `Aaj aapki ${pending.length} dawaiyan baaki hain: ${list}.`
            : `You have ${pending.length} remaining doses today: ${list}.`;
      }

      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'ready',
          pendingStatusOutcome: 'success',
        },
        effects: { speakText: msg, speakLanguage: lang },
      };
    }

    case 'CHECK_STOCK': {
      if (activeMeds.length === 0) {
        const msg =
          lang === 'hi'
            ? 'आपके पास अभी कोई सक्रिय दवाई दर्ज नहीं है।'
            : lang === 'hinglish'
            ? 'Abhi koi active dawai save nahi hai.'
            : 'You do not have any active medicines tracked yet.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
          },
          effects: { speakText: msg, speakLanguage: lang },
        };
      }

      const q = parsed.entities.medicineQuery?.toLowerCase();
      const targets = q
        ? activeMeds.filter((m) => m.name.toLowerCase().includes(q))
        : activeMeds;
      const list = targets.length > 0 ? targets : activeMeds;

      const parts = list.map((m) => {
        const days = calculateDaysRemaining(m);
        const unitLabel = formatStockUnit(m.stockUnit, lang);
        if (lang === 'hi') {
          return `${m.name}: ${m.availableStock} ${unitLabel} (लगभग ${days ?? 0} दिन)`;
        }
        if (lang === 'hinglish') {
          return `${m.name}: ${m.availableStock} ${unitLabel} (lagbhag ${days ?? 0} din)`;
        }
        return `${m.name}: ${m.availableStock} ${unitLabel} (about ${days ?? 0} days remaining)`;
      });

      const msg = parts.join('. ') + '.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'ready',
          pendingStatusOutcome: 'success',
        },
        effects: { speakText: msg, speakLanguage: lang },
      };
    }

    case 'GET_REPORT': {
      const period = parsed.entities.reportPeriod ?? 'weekly';
      const report = generateMedicationReport(context.medicines, context.doses, {
        period,
        now: context.now,
      });
      const summary = buildSpokenReportSummary(report, lang);
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: summary,
          conversationStatus: 'ready',
          pendingStatusOutcome: 'success',
        },
        effects: { speakText: summary, speakLanguage: lang },
      };
    }

    case 'NAVIGATE': {
      if (parsed.entities.targetTab) {
        const msg =
          lang === 'hi'
            ? `${STRINGS.hi.nav[parsed.entities.targetTab]} खुल गया है।`
            : lang === 'hinglish'
            ? `${STRINGS.hinglish.nav[parsed.entities.targetTab]} khul gaya hai.`
            : `Opened ${STRINGS.en.nav[parsed.entities.targetTab]}.`;
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'ready',
            pendingStatusOutcome: 'success',
          },
          effects: {
            navigateTo: parsed.entities.targetTab,
            speakText: msg,
            speakLanguage: lang,
          },
        };
      }
      return { nextSession: session, effects: {} };
    }

    case 'CHANGE_LANGUAGE': {
      if (parsed.entities.targetLanguage) {
        const newLang = parsed.entities.targetLanguage;
        const msg =
          newLang === 'hi'
            ? 'भाषा हिन्दी में बदल दी गई है।'
            : newLang === 'hinglish'
            ? 'Language Hinglish mein set ho gayi hai.'
            : 'Language switched to English.';
        return {
          nextSession: {
            ...createInitialConversationSession(),
            lastTranscript: text,
            assistantMessage: msg,
            conversationStatus: 'ready',
            pendingStatusOutcome: 'success',
          },
          effects: {
            changeLanguage: newLang,
            speakText: msg,
            speakLanguage: newLang,
          },
        };
      }
      const errMsg =
        lang === 'hi'
          ? 'कृपया English, हिन्दी, या Hinglish बोलें।'
          : 'Please say English, Hindi, or Hinglish.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: errMsg,
          conversationStatus: 'error',
        },
        effects: { speakText: errMsg, speakLanguage: lang },
      };
    }

    case 'SNOOZE_REMINDER': {
      const mins = parsed.entities.snoozeMinutes;
      const msg =
        lang === 'hi'
          ? mins
            ? `ठीक है, रिमाइंडर को ${mins} मिनट बाद के लिए स्नूज़ किया जाएगा।`
            : 'ठीक है, सक्रिय रिमाइंडर को स्नूज़ किया जाएगा।'
          : lang === 'hinglish'
          ? mins
            ? `Theek hai, reminder ko ${mins} minute baad ke liye snooze kar diya gaya hai.`
            : 'Theek hai, active reminder ko baad mein yaad dilaunga.'
          : mins
          ? `Okay, snoozing the active reminder for ${mins} minutes.`
          : 'Okay, snoozing the active reminder for later.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'ready',
          pendingStatusOutcome: 'success',
        },
        effects: {
          snoozeReminder: { minutes: mins },
          speakText: msg,
          speakLanguage: lang,
        },
        parsedIntent: parsed,
      };
    }

    case 'DISMISS_REMINDER': {
      const msg =
        lang === 'hi'
          ? 'सक्रिय रिमाइंडर अलर्ट बंद कर दिया गया है (खुराक ली गई दर्ज नहीं की गई)।'
          : lang === 'hinglish'
          ? 'Reminder alert dismiss kar diya gaya hai (dose taken mark nahi hui hai).'
          : 'Dismissed the active reminder alert without marking the dose taken.';
      return {
        nextSession: {
          ...createInitialConversationSession(),
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'ready',
        },
        effects: {
          dismissReminder: true,
          speakText: msg,
          speakLanguage: lang,
        },
        parsedIntent: parsed,
      };
    }

    default: {
      const msg =
        lang === 'hi'
          ? 'माफ़ कीजिए, मैं वह समझ नहीं पाया। बोलें: "दवाई जोड़ें", "मैंने दवाई ले ली", या "आज कौनसी दवाई बाकी है?"'
          : lang === 'hinglish'
          ? 'Maaf kijiye, main samajh nahi paaya. Bolein: "Mujhe ek dawai add karni hai", "Maine dawai le li", ya "Is hafte kitni doses miss hui?"'
          : 'I could not understand that command safely. Try saying "Add a medicine", "I took my medicine", "What medicines are due today?", or "Weekly report".';
      return {
        nextSession: {
          ...session,
          lastTranscript: text,
          assistantMessage: msg,
          conversationStatus: 'error',
        },
        effects: { speakText: msg, speakLanguage: lang },
        parsedIntent: parsed,
      };
    }
  }
}

/**
 * Resolves user selection from a disambiguation card (via voice or tap).
 */
export function resolveDisambiguatedCandidate(
  session: ConversationSession,
  action: 'take' | 'skip' | 'refill' | 'update_stock',
  candidate: DisambiguationCandidate,
  context: ConversationTurnContext,
  transcriptText?: string
): { nextSession: ConversationSession; effects: ConversationEffects } {
  const lang = context.language;

  if (action === 'refill' && candidate.medicine && candidate.refillAmount) {
    const med = candidate.medicine;
    const confirmText = buildRefillConfirmText(
      med.name,
      med.availableStock,
      candidate.refillAmount,
      med.stockUnit,
      lang
    );
    return {
      nextSession: {
        ...session,
        lastTranscript: transcriptText ?? session.lastTranscript,
        previousQuestion: session.currentQuestion,
        currentQuestion: confirmText,
        expectedField: 'confirmation',
        selectedMedicineId: med.id,
        pendingConfirmation: {
          type: 'refill_stock',
          confirmationToken: nextConfirmationToken('refill'),
          medicineId: med.id,
          medicineName: med.name,
          previousStock: med.availableStock,
          addedAmount: candidate.refillAmount,
          nextStock: med.availableStock + candidate.refillAmount,
          unit: med.stockUnit,
          summaryText: confirmText,
        },
        assistantMessage: confirmText,
        conversationStatus: 'waiting_for_confirmation',
      },
      effects: { speakText: confirmText, speakLanguage: lang },
    };
  }

  if (action === 'update_stock' && candidate.medicine) {
    const med = candidate.medicine;
    if (candidate.updateStockAmount !== undefined) {
      const confirmText = buildUpdateStockConfirmText(
        med.name,
        med.availableStock,
        candidate.updateStockAmount,
        med.stockUnit,
        lang
      );
      return {
        nextSession: {
          ...session,
          lastTranscript: transcriptText ?? session.lastTranscript,
          previousQuestion: session.currentQuestion,
          currentQuestion: confirmText,
          expectedField: 'confirmation',
          selectedMedicineId: med.id,
          pendingConfirmation: {
            type: 'update_stock',
            confirmationToken: nextConfirmationToken('upd'),
            medicineId: med.id,
            medicineName: med.name,
            previousStock: med.availableStock,
            nextStock: candidate.updateStockAmount,
            unit: med.stockUnit,
            summaryText: confirmText,
          },
          assistantMessage: confirmText,
          conversationStatus: 'waiting_for_confirmation',
        },
        effects: { speakText: confirmText, speakLanguage: lang },
      };
    }

    const askQty =
      lang === 'hi'
        ? `${med.name} की कितनी ${formatStockUnit(med.stockUnit, lang)} अभी स्टॉक में हैं?`
        : lang === 'hinglish'
        ? `${med.name} ki kitni ${formatStockUnit(med.stockUnit, lang)} abhi stock mein hain?`
        : `How many ${med.stockUnit} of ${med.name} are currently available in stock?`;
    return {
      nextSession: {
        ...session,
        lastTranscript: transcriptText ?? session.lastTranscript,
        previousQuestion: session.currentQuestion,
        currentQuestion: askQty,
        expectedField: 'availableStock',
        selectedMedicineId: med.id,
        pendingConfirmation: null,
        assistantMessage: askQty,
        conversationStatus: 'waiting_for_answer',
      },
      effects: { speakText: askQty, speakLanguage: lang },
    };
  }

  if ((action === 'take' || action === 'skip') && candidate.slot) {
    const status = action === 'take' ? 'taken' : 'skipped';
    const slot = candidate.slot;
    const nextStock =
      status === 'taken'
        ? Math.max(0, slot.medicine.availableStock - slot.medicine.quantityPerDose)
        : slot.medicine.availableStock;
    const unitLabel = formatStockUnit(slot.medicine.stockUnit, lang);

    const msg =
      status === 'taken'
        ? lang === 'hi'
          ? `${slot.medicine.name} ली गई दर्ज की गई। शेष स्टॉक: ${nextStock} ${unitLabel}।`
          : lang === 'hinglish'
          ? `${slot.medicine.name} taken mark ho gayi. Bacha stock: ${nextStock} ${unitLabel}.`
          : `Confirmed ${slot.medicine.name} taken. Remaining stock: ${nextStock} ${unitLabel}.`
        : lang === 'hi'
        ? `${slot.medicine.name} छोड़ी गई दर्ज की गई।`
        : `Marked ${slot.medicine.name} as skipped.`;

    return {
      nextSession: {
        ...createInitialConversationSession(),
        lastTranscript: transcriptText ?? session.lastTranscript,
        assistantMessage: msg,
        conversationStatus: 'ready',
        pendingStatusOutcome: 'success',
      },
      effects: {
        logDose: {
          slot: {
            medicineId: slot.medicine.id,
            date: slot.date,
            scheduledTime: slot.scheduledTime,
          },
          status,
        },
        speakText: msg,
        speakLanguage: lang,
      },
    };
  }

  return { nextSession: session, effects: {} };
}
