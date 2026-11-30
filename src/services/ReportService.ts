import {
  AppLanguage,
  DoseRecord,
  Medicine,
  ScheduledDoseSlot,
} from '../types/voicecare';
import { calculateDaysRemaining, getStockHealth } from './InventoryService';
import { formatStockUnit, formatTime12h } from './LanguageService';
import { getScheduleSlotsForDate, toLocalDateISO } from './MedicationService';

export interface DailyReportRow {
  date: string;
  label: string;
  taken: number;
  skipped: number;
  unconfirmed: number;
  upcoming: number;
  totalScheduled: number;
}

export interface MedicationReport {
  period: 'daily' | 'weekly' | 'monthly';
  daysCount: number;
  medicineFilterId: string | 'all';
  totalScheduledPastOrCurrent: number;
  takenCount: number;
  skippedCount: number;
  unconfirmedCount: number;
  upcomingCount: number;
  adherenceRatePercent: number | null; // null if 0 scheduled doses so we never fabricate stats
  dailySeries: DailyReportRow[];
  stockAlerts: Array<{
    medicine: Medicine;
    daysRemaining: number | null;
    health: ReturnType<typeof getStockHealth>;
  }>;
  slots: ScheduledDoseSlot[];
}

export function generateMedicationReport(
  medicines: Medicine[],
  doses: DoseRecord[],
  options: {
    period: 'daily' | 'weekly' | 'monthly';
    medicineFilterId?: string | 'all';
    now?: Date;
  }
): MedicationReport {
  const now = options.now ?? new Date();
  const filterId = options.medicineFilterId ?? 'all';
  const daysCount = options.period === 'daily' ? 1 : options.period === 'weekly' ? 7 : 30;

  const filteredMeds =
    filterId === 'all' ? medicines : medicines.filter((m) => m.id === filterId);

  const dailySeries: DailyReportRow[] = [];
  const allSlots: ScheduledDoseSlot[] = [];

  let takenCount = 0;
  let skippedCount = 0;
  let unconfirmedCount = 0;
  let upcomingCount = 0;

  for (let offset = daysCount - 1; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(d.getDate() - offset);
    const dateISO = toLocalDateISO(d);
    const daySlots = getScheduleSlotsForDate(filteredMeds, doses, dateISO, now);

    let dTaken = 0;
    let dSkipped = 0;
    let dUnconfirmed = 0;
    let dUpcoming = 0;

    for (const slot of daySlots) {
      allSlots.push(slot);
      if (slot.state === 'taken') dTaken++;
      else if (slot.state === 'skipped') dSkipped++;
      else if (slot.state === 'unconfirmed' || slot.state === 'due') dUnconfirmed++;
      else dUpcoming++;
    }

    takenCount += dTaken;
    skippedCount += dSkipped;
    unconfirmedCount += dUnconfirmed;
    upcomingCount += dUpcoming;

    const shortLabel = d.toLocaleDateString('en-IN', {
      month: 'short',
      day: 'numeric',
    });

    dailySeries.push({
      date: dateISO,
      label: shortLabel,
      taken: dTaken,
      skipped: dSkipped,
      unconfirmed: dUnconfirmed,
      upcoming: dUpcoming,
      totalScheduled: daySlots.length,
    });
  }

  const totalScheduledPastOrCurrent = takenCount + skippedCount + unconfirmedCount;
  const adherenceRatePercent =
    totalScheduledPastOrCurrent > 0
      ? Math.round((takenCount / totalScheduledPastOrCurrent) * 100)
      : null;

  const stockAlerts = filteredMeds
    .filter((m) => m.status === 'active')
    .map((m) => ({
      medicine: m,
      daysRemaining: calculateDaysRemaining(m),
      health: getStockHealth(m),
    }))
    .filter((item) => item.health !== 'sufficient');

  return {
    period: options.period,
    daysCount,
    medicineFilterId: filterId,
    totalScheduledPastOrCurrent,
    takenCount,
    skippedCount,
    unconfirmedCount,
    upcomingCount,
    adherenceRatePercent,
    dailySeries,
    stockAlerts,
    slots: allSlots.reverse(),
  };
}

/**
 * Generates an honest, accurate spoken report summary strictly from computed values.
 */
export function buildSpokenReportSummary(
  report: MedicationReport,
  lang: AppLanguage
): string {
  const periodLabel =
    report.period === 'daily'
      ? lang === 'hi'
        ? 'आज'
        : lang === 'hinglish'
        ? 'aaj'
        : 'today'
      : report.period === 'weekly'
      ? lang === 'hi'
        ? 'पिछले 7 दिनों में'
        : lang === 'hinglish'
        ? 'pichhle 7 dino mein'
        : 'over the past 7 days'
      : lang === 'hi'
      ? 'पिछले 30 दिनों में'
      : lang === 'hinglish'
      ? 'pichhle 30 dino mein'
      : 'over the past 30 days';

  if (report.totalScheduledPastOrCurrent === 0) {
    if (lang === 'hi') {
      return `${periodLabel} कोई निर्धारित खुराक दर्ज नहीं है।`;
    }
    if (lang === 'hinglish') {
      return `${periodLabel} koi scheduled dose record nahi hai.`;
    }
    return `There are no scheduled past or current doses recorded ${periodLabel}.`;
  }

  const rateText = report.adherenceRatePercent !== null ? `${report.adherenceRatePercent}%` : '';

  let stockNote = '';
  if (report.stockAlerts.length > 0) {
    const names = report.stockAlerts.map((a) => a.medicine.name).join(', ');
    if (lang === 'hi') {
      stockNote = ` ध्यान दें: ${names} का स्टॉक कम है।`;
    } else if (lang === 'hinglish') {
      stockNote = ` Dhyan dein: ${names} ka stock kam hai.`;
    } else {
      stockNote = ` Refill alert: ${names} is running low.`;
    }
  }

  if (lang === 'hi') {
    return `${periodLabel} आपने ${report.takenCount} खुराक ली हैं, ${report.skippedCount} छोड़ी हैं, और ${report.unconfirmedCount} खुराक की पुष्टि नहीं हुई है। पुष्टि दर ${rateText} है।${stockNote}`;
  }
  if (lang === 'hinglish') {
    return `${periodLabel} aapne ${report.takenCount} doses li hain, ${report.skippedCount} skip ki hain, aur ${report.unconfirmedCount} doses confirm nahi hui hain. Confirmed rate ${rateText} hai.${stockNote}`;
  }
  return `${periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1)}, you confirmed ${report.takenCount} doses taken, skipped ${report.skippedCount}, and have ${report.unconfirmedCount} unconfirmed doses. Confirmed adherence is ${rateText}.${stockNote}`;
}

export interface CaregiverSummaryOptions {
  selectedMedicineIds: string[];
  includeSchedule: boolean;
  includeConfirmedHistory: boolean;
  includeUnconfirmed: boolean;
  includeStockAlerts: boolean;
  patientLabel?: string;
  language: AppLanguage;
}

export function generateCaregiverSummaryText(
  medicines: Medicine[],
  doses: DoseRecord[],
  options: CaregiverSummaryOptions,
  now: Date = new Date()
): string {
  const selectedMeds = medicines.filter((m) => options.selectedMedicineIds.includes(m.id));
  const todayISO = toLocalDateISO(now);
  const weeklyReport = generateMedicationReport(selectedMeds, doses, {
    period: 'weekly',
    now,
  });
  const lang = options.language;
  const isHi = lang === 'hi';
  const isHinglish = lang === 'hinglish';

  const lines: string[] = [];
  lines.push(
    isHi
      ? `VoiceCare दवा सारांश (${todayISO})`
      : isHinglish
      ? `VoiceCare Medication Summary (${todayISO})`
      : `VoiceCare Medication Summary (${todayISO})`
  );
  if (options.patientLabel && options.patientLabel.trim()) {
    lines.push(
      isHi
        ? `मरीज़ / नाम: ${options.patientLabel.trim()}`
        : isHinglish
        ? `Patient / Naam: ${options.patientLabel.trim()}`
        : `Prepared for / by: ${options.patientLabel.trim()}`
    );
  }
  lines.push('---');

  if (options.includeSchedule) {
    lines.push(
      isHi
        ? 'सक्रिय दवाइयाँ और समय:'
        : isHinglish
        ? 'Active Dawaiyan aur Schedule:'
        : 'Active Medicines & Schedule:'
    );
    if (selectedMeds.length === 0) {
      lines.push(isHi ? '- कोई दवाई नहीं चुनी गई।' : '- No medicines selected.');
    } else {
      for (const med of selectedMeds) {
        const times = med.scheduledTimes.map((t) => formatTime12h(t, lang)).join(', ');
        const strengthPart = med.strength ? ` (${med.strength})` : '';
        lines.push(
          isHi
            ? `- ${med.name}${strengthPart}: ${med.quantityPerDose} ${formatStockUnit(med.stockUnit, lang)}, समय ${times}`
            : `- ${med.name}${strengthPart}: ${med.quantityPerDose} ${formatStockUnit(med.stockUnit, lang)} at ${times}`
        );
      }
    }
    lines.push('');
  }

  if (options.includeConfirmedHistory) {
    lines.push(
      isHi
        ? 'पिछले 7 दिनों का विवरण:'
        : isHinglish
        ? 'Pichhle 7 Dino ka Summary:'
        : 'Last 7 Days Summary:'
    );
    lines.push(
      isHi
        ? `- ली गई खुराक: ${weeklyReport.takenCount}`
        : isHinglish
        ? `- Confirmed li gayi: ${weeklyReport.takenCount}`
        : `- Confirmed taken: ${weeklyReport.takenCount}`
    );
    lines.push(
      isHi
        ? `- छोड़ी गई: ${weeklyReport.skippedCount}`
        : isHinglish
        ? `- Skip ki gayi: ${weeklyReport.skippedCount}`
        : `- Skipped: ${weeklyReport.skippedCount}`
    );
    if (weeklyReport.adherenceRatePercent !== null) {
      lines.push(
        isHi
          ? `- पुष्टि दर: ${weeklyReport.adherenceRatePercent}%`
          : isHinglish
          ? `- Confirmed adherence: ${weeklyReport.adherenceRatePercent}%`
          : `- Confirmed adherence: ${weeklyReport.adherenceRatePercent}%`
      );
    }
    lines.push('');
  }

  if (options.includeUnconfirmed) {
    lines.push(
      isHi
        ? `अपुष्ट खुराक (पिछले 7 दिन): ${weeklyReport.unconfirmedCount}`
        : isHinglish
        ? `Unconfirmed Doses (Pichhle 7 din): ${weeklyReport.unconfirmedCount}`
        : `Unconfirmed Doses (Last 7 Days): ${weeklyReport.unconfirmedCount}`
    );
    lines.push(
      isHi
        ? '(नोट: अपुष्ट का अर्थ है कि ऐप में पुष्टि दर्ज नहीं हुई, यह ज़रूरी नहीं कि खुराक छूटी हो।)'
        : isHinglish
        ? '(Note: Unconfirmed ka matlab sirf yeh hai ki app mein confirm nahi hua, zaroori nahi ki dose miss hui ho.)'
        : '(Note: Unconfirmed doses mean confirmation was not logged in VoiceCare, not necessarily that a dose was missed.)'
    );
    lines.push('');
  }

  if (options.includeStockAlerts) {
    lines.push(
      isHi ? 'स्टॉक स्थिति:' : isHinglish ? 'Stock Status:' : 'Stock Status:'
    );
    if (selectedMeds.length === 0) {
      lines.push(isHi ? '- कोई दवाई नहीं चुनी गई।' : '- No medicines selected.');
    } else {
      for (const med of selectedMeds) {
        const days = calculateDaysRemaining(med);
        const health = getStockHealth(med);
        const statusLabel = isHi
          ? health === 'out_of_stock'
            ? 'स्टॉक समाप्त'
            : health === 'refill_soon'
            ? 'जल्द रिफिल करें'
            : 'पर्याप्त'
          : isHinglish
          ? health === 'out_of_stock'
            ? 'STOCK KHATAM'
            : health === 'refill_soon'
            ? 'JALD REFILL KAREIN'
            : 'Theek hai'
          : health === 'out_of_stock'
          ? 'OUT OF STOCK'
          : health === 'refill_soon'
          ? 'REFILL SOON'
          : 'Sufficient';
        const daysStr =
          days !== null
            ? isHi
              ? ` (~${days} दिन शेष)`
              : ` (~${days} days left)`
            : '';
        lines.push(
          `- ${med.name}: ${med.availableStock} ${formatStockUnit(med.stockUnit, lang)}${daysStr} — ${statusLabel}`
        );
      }
    }
    lines.push('');
  }

  lines.push(
    isHi
      ? 'सूचना: यह रिपोर्ट उपयोगकर्ता द्वारा VoiceCare से स्वयं साझा की गई है। चिकित्सीय सलाह के लिए डॉक्टर या फार्मासिस्ट से संपर्क करें।'
      : isHinglish
      ? 'Disclaimer: Yeh summary user ne khud VoiceCare se share ki hai. Medical salah ke liye doctor ya pharmacist se baat karein.'
      : 'Disclaimer: Shared manually by the user via VoiceCare. For medical guidance or prescription changes, consult a doctor or pharmacist.'
  );

  return lines.join('\n');
}
