import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Share2, ShieldCheck } from 'lucide-react';
import { AppLanguage, DoseRecord, Medicine } from '../types/voicecare';
import { generateCaregiverSummaryText } from '../services/ReportService';

interface CaregiverViewProps {
  language: AppLanguage;
  medicines: Medicine[];
  doses: DoseRecord[];
}

export const CaregiverView: React.FC<CaregiverViewProps> = ({
  language,
  medicines,
  doses,
}) => {
  const activeMedicines = useMemo(
    () => medicines.filter((m) => m.status === 'active'),
    [medicines]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    activeMedicines.map((m) => m.id)
  );
  const [patientLabel, setPatientLabel] = useState<string>('');
  const [includeSchedule, setIncludeSchedule] = useState<boolean>(true);
  const [includeConfirmedHistory, setIncludeConfirmedHistory] = useState<boolean>(true);
  const [includeUnconfirmed, setIncludeUnconfirmed] = useState<boolean>(true);
  const [includeStockAlerts, setIncludeStockAlerts] = useState<boolean>(true);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [shareFeedback, setShareFeedback] = useState<string>('');

  const isHi = language === 'hi';
  const isHinglish = language === 'hinglish';

  useEffect(() => {
    setSelectedIds(activeMedicines.map((m) => m.id));
    setConsentChecked(false);
    setShareFeedback('');
  }, [activeMedicines]);

  const summaryText = useMemo(
    () =>
      generateCaregiverSummaryText(medicines, doses, {
        selectedMedicineIds: selectedIds,
        includeSchedule,
        includeConfirmedHistory,
        includeUnconfirmed,
        includeStockAlerts,
        patientLabel,
        language,
      }),
    [
      medicines,
      doses,
      selectedIds,
      includeSchedule,
      includeConfirmedHistory,
      includeUnconfirmed,
      includeStockAlerts,
      patientLabel,
      language,
    ]
  );

  const toggleMedicine = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleWebShare = async () => {
    if (!consentChecked) return;
    try {
      await navigator.share({
        title: 'VoiceCare Medication Summary',
        text: summaryText,
      });
      setShareFeedback(
        isHi
          ? 'शेयर विकल्प खुल गया है।'
          : isHinglish
          ? 'Share sheet khul gaya hai.'
          : 'Opened your device share sheet.'
      );
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        await handleCopy();
      }
    }
  };

  const handleCopy = async () => {
    if (!consentChecked) return;
    try {
      await navigator.clipboard.writeText(summaryText);
      setShareFeedback(
        isHi
          ? 'सारांश कॉपी हो गया है। अब आप इसे WhatsApp या SMS में भेज सकते हैं।'
          : isHinglish
          ? 'Summary copy ho gayi hai. Ab aap WhatsApp ya SMS mein paste kar sakte hain.'
          : 'Summary copied. You can paste it into WhatsApp, SMS, or email.'
      );
    } catch {
      setShareFeedback(
        isHi
          ? 'स्वचालित कॉपी नहीं हो सका। कृपया ऊपर से टेक्स्ट चुनकर कॉपी करें।'
          : 'Could not copy automatically. Please select and copy the preview text.'
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {isHi
            ? 'केयरगिवर सारांश साझा करें'
            : isHinglish
            ? 'Caregiver Summary Share Karein'
            : 'Caregiver Summary'}
        </h1>
        <p className="text-base text-slate-600 dark:text-slate-400">
          {isHi
            ? 'परिवार या केयरगिवर के साथ साझा करने के लिए 3 आसान चरण। आपकी अनुमति के बिना कुछ भी स्वतः नहीं भेजा जाता।'
            : isHinglish
            ? 'Family ya caregiver ko bhejne ke liye 3 aasaan steps. Aapki permission ke bina kuch bhi automatic share nahi hota.'
            : 'Share a clear medication update in 3 simple steps. VoiceCare never shares anything automatically without your confirmation.'}
        </p>
      </div>

      {/* STEP 1: Select Information */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-full bg-[#0D9488] text-white font-bold flex items-center justify-center shrink-0">
            1
          </span>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {isHi
              ? 'चरण 1: जानकारी चुनें'
              : isHinglish
              ? 'Step 1: Jaankari Chunein'
              : 'Step 1: Select Information'}
          </h2>
        </div>

        <label className="block space-y-1.5 max-w-md">
          <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {isHi
              ? 'मरीज़ का नाम (वैकल्पिक)'
              : isHinglish
              ? 'Patient ka Naam (optional)'
              : 'Patient Name / Label (optional)'}
          </span>
          <input
            type="text"
            value={patientLabel}
            onChange={(e) => setPatientLabel(e.target.value)}
            placeholder={isHi ? 'जैसे: पापा / अम्मा' : 'e.g. Papa / Amma'}
            className="w-full min-h-[52px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </label>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {isHi
                ? 'दवाइयाँ चुनें'
                : isHinglish
                ? 'Dawaiyan Chunein'
                : 'Select Medicines'}
            </p>
            {activeMedicines.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {isHi ? 'अभी कोई सक्रिय दवाई नहीं है।' : 'No active medicines available yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {activeMedicines.map((med) => (
                  <label
                    key={med.id}
                    className="flex items-center gap-3 min-h-[52px] px-4 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(med.id)}
                      onChange={() => toggleMedicine(med.id)}
                      className="w-5 h-5 accent-[#0D9488]"
                    />
                    <span className="font-medium text-slate-900 dark:text-white">
                      {med.name} {med.strength}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              {isHi ? 'शामिल विवरण' : isHinglish ? 'Report ke Hissay' : 'Sections to Include'}
            </p>
            {[
              {
                label: isHi
                  ? 'दवाइयों का समय'
                  : isHinglish
                  ? 'Medicine schedule aur time'
                  : 'Medication schedule & times',
                checked: includeSchedule,
                set: setIncludeSchedule,
              },
              {
                label: isHi
                  ? 'पिछले 7 दिनों का इतिहास'
                  : isHinglish
                  ? 'Pichhle 7 dino ki history'
                  : 'Confirmed 7-day dose history',
                checked: includeConfirmedHistory,
                set: setIncludeConfirmedHistory,
              },
              {
                label: isHi
                  ? 'अपुष्ट खुराक की गिनती'
                  : isHinglish
                  ? 'Unconfirmed doses ki ginti'
                  : 'Unconfirmed doses count',
                checked: includeUnconfirmed,
                set: setIncludeUnconfirmed,
              },
              {
                label: isHi
                  ? 'स्टॉक और बचे दिन'
                  : isHinglish
                  ? 'Stock alerts aur bache din'
                  : 'Stock alerts & days remaining',
                checked: includeStockAlerts,
                set: setIncludeStockAlerts,
              },
            ].map((opt) => (
              <label
                key={opt.label}
                className="flex items-center gap-3 min-h-[48px] px-3 rounded-xl border border-slate-100 dark:border-slate-800 cursor-pointer text-base text-slate-700 dark:text-slate-300"
              >
                <input
                  type="checkbox"
                  checked={opt.checked}
                  onChange={(e) => opt.set(e.target.checked)}
                  className="w-5 h-5 accent-[#0D9488]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* STEP 2: Preview Summary */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-full bg-[#0D9488] text-white font-bold flex items-center justify-center shrink-0">
            2
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {isHi
                ? 'चरण 2: सारांश जाँचें'
                : isHinglish
                ? 'Step 2: Summary Preview Dekhein'
                : 'Step 2: Preview Summary'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isHi
                ? 'साझा करने से पहले पूरा संदेश पढ़ लें।'
                : isHinglish
                ? 'Share karne se pehle poora message padh lein.'
                : 'Review the exact text before sharing.'}
            </p>
          </div>
        </div>

        <pre className="whitespace-pre-wrap font-sans text-sm sm:text-base bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-slate-800 dark:text-slate-200 max-h-[340px] overflow-y-auto leading-relaxed">
          {summaryText}
        </pre>
      </section>

      {/* STEP 3: Confirm & Share */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-full bg-[#0D9488] text-white font-bold flex items-center justify-center shrink-0">
            3
          </span>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            {isHi
              ? 'चरण 3: पुष्टि करें और साझा करें'
              : isHinglish
              ? 'Step 3: Confirm aur Share Karein'
              : 'Step 3: Confirm & Share'}
          </h2>
        </div>

        <label className="flex items-start gap-3 p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="w-6 h-6 mt-0.5 accent-[#0D9488] shrink-0"
          />
          <span className="text-base text-slate-800 dark:text-slate-200">
            {isHi
              ? 'मैंने यह दवा सारांश पढ़ लिया है और इसे अपने केयरगिवर के साथ साझा करने की सहमति देता हूँ।'
              : isHinglish
              ? 'Maine yeh summary padh li hai aur apne caregiver ke saath share karne ki permission deta hoon.'
              : 'I have reviewed this medication summary and explicitly confirm sharing it with my caregiver.'}
          </span>
        </label>

        <div className="flex flex-col sm:flex-row gap-3">
          {canWebShare && (
            <button
              type="button"
              disabled={!consentChecked}
              onClick={() => {
                void handleWebShare();
              }}
              className="flex-1 min-h-[56px] px-5 rounded-xl bg-[#0D9488] disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-teal-700 transition-colors"
            >
              <Share2 className="w-5 h-5" />
              <span>
                {isHi ? 'ऐप से साझा करें' : isHinglish ? 'Device se Share Karein' : 'Share via Device'}
              </span>
            </button>
          )}
          <button
            type="button"
            disabled={!consentChecked}
            onClick={() => {
              void handleCopy();
            }}
            className={`flex-1 min-h-[56px] px-5 rounded-xl font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              canWebShare
                ? 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50'
                : 'bg-[#0D9488] disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white hover:bg-teal-700'
            }`}
          >
            <Copy className="w-5 h-5" />
            <span>
              {isHi ? 'सारांश कॉपी करें' : isHinglish ? 'Summary Copy Karein' : 'Copy Summary Text'}
            </span>
          </button>
        </div>

        {shareFeedback && (
          <p className="text-sm font-medium text-[#15803D] dark:text-emerald-400 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{shareFeedback}</span>
          </p>
        )}

        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
          <ShieldCheck className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
          <p>
            {isHi
              ? 'गोपनीयता: आपका स्वास्थ्य डेटा बाहरी सर्वर पर नहीं जाता और न ही स्वतः किसी को संदेश भेजा जाता है।'
              : isHinglish
              ? 'Privacy: Aapka data kisi server par upload nahi hota aur bina aapki marzi ke message nahi bheja jaata.'
              : 'Privacy guarantee: VoiceCare does not upload your health data or automatically message caregivers.'}
          </p>
        </div>
      </section>
    </div>
  );
};
