# VoiceCare — Your Voice. Your Medicines. Your Care.

A voice-first, accessible medication management Progressive Web App (PWA) built for the **Scaler × Wispr Flow Voice-First Hackathon for India (Healthcare Theme)**.

VoiceCare enables elderly individuals, patients managing multiple prescriptions, caregivers, and people with limited digital literacy to add prescribed medicines, confirm doses, monitor remaining stock, listen to adherence reports, and prepare caregiver summaries through natural voice commands in **English, Hindi (हिन्दी), and Hinglish**.

**Zero secret API keys, accounts, or paid backend services are required to run the core workflow.**

---

## Table of Contents

1. [Problem Statement](#problem-statement)
2. [Target Users](#target-users)
3. [Unique Value Proposition](#unique-value-proposition)
4. [Key Features](#key-features)
5. [Architecture & Modules](#architecture--modules)
6. [Quick Start (Docker Compose & Local Dev)](#quick-start)
7. [Supported Voice Commands](#supported-voice-commands)
8. [Third-Party Dependency Transparency](#third-party-dependency-transparency)
9. [Browser Compatibility & Secure Context Requirements](#browser-compatibility--secure-context-requirements)
10. [Privacy & Medical Safety](#privacy--medical-safety)
11. [Known Limitations](#known-limitations)
12. [Deployment (Vercel / Static HTTPS)](#deployment)
13. [Future Roadmap](#future-roadmap)

---

## Problem Statement

Managing multiple daily medicines is error-prone for older adults and chronic-care patients in India. Conventional medication apps require typing English drug names, navigating dense forms, and setting complex time pickers—creating high friction for users with low digital literacy, visual fatigue, or regional-language preferences.

## Target Users

- **Elderly patients** managing daily chronic prescriptions (e.g., diabetes, hypertension, thyroid care).
- **Multi-medication patients** needing clear confirmation of what was already taken today to avoid accidental double-dosing.
- **Family caregivers** who want concise, user-consented adherence and low-stock updates.
- **Low-digital-literacy users** who find speaking in Hindi, Hinglish, or Indian English far easier than typing.

## Unique Value Proposition

1. **Natural Indian Voice Interaction**: Deterministic local intent parser supporting English, Hindi (Devanagari), and Hinglish phrases without needing external LLM API keys.
2. **Safety Confirmation Engine**: Extracts *only* explicitly spoken prescription details—never invents timings, strengths, dosages, or meal rules—reads the entry back aloud, and requires explicit confirmation before saving.
3. **Smart Medicine Inventory**: Automatically deducts confirmed doses once (preventing duplicates and negative stock), estimates remaining days of supply, and flags low stock.
4. **Consent-First Caregiver Connect**: Generates a clear shareable summary via Web Share API or clipboard only after explicit user review and consent.

---

## Key Features

- **Guided 3-Step Onboarding**: Language selection, spoken instructions, explicit user-gesture microphone permission, optional notifications, and skip/demo entry—no sign-in required.
- **7-State Voice Assistant**: Idle, Listening (with live transcript and animated waveform), Processing, Awaiting Confirmation, Speaking (with anti-recursion guard so TTS never triggers recognition), Success, and Error—plus a full manual command fallback.
- **Editable Safety Confirmation Card**: Voice or manual field corrections before saving any prescription.
- **Schedule & Reminder Workflow**: Displays Upcoming, Due, Taken, Skipped, and Not Confirmed doses (never labeling unconfirmed doses as "definitely missed"). Includes a clearly labelled **Demo Reminder** button for live demonstrations.
- **Dose Disambiguation & Duplicate Prevention**: Asks which medicine you meant if multiple doses match, prevents duplicate logging, and supports confirmed dose corrections with automatic stock reconciliation.
- **Deterministic History & Recharts Analytics**: Daily, 7-day, and 30-day charts, spoken report summaries, medicine filters, and print-friendly summaries.
- **Isolated Demo Mode**: Pre-seeded with clearly labelled fictional prescriptions (`Metformin (Demo)`, `Amlodipine (Demo)`, `Pantoprazole (Demo)`) kept completely separate from Personal Mode, with one-click **Reset Demo Data**.
- **PWA & Offline Core**: Web App Manifest, PNG/SVG icons, Service Worker app-shell caching, in-app install prompt, and offline localStorage persistence for all manual workflows.

---

## Architecture & Modules

VoiceCare separates deterministic business logic from React UI components:

- `src/services/VoiceEngine.ts` — Wraps browser `SpeechRecognition` and `SpeechSynthesis` with an active speaking lock and cooldown to prevent TTS-to-mic recursion.
- `src/services/IntentParser.ts` — Deterministic local parser for 12 intents (`ADD_MEDICINE`, `CONFIRM`, `CANCEL`, `LOG_TAKEN`, `LOG_SKIPPED`, `CHECK_SCHEDULE`, `CHECK_STOCK`, `REFILL_STOCK`, `GET_REPORT`, `NAVIGATE`, `CHANGE_LANGUAGE`, `UNKNOWN`) across English, Hindi, and Hinglish.
- `src/services/MedicationService.ts` — Schedule slot generation, draft validation, deterministic dose IDs (duplicate prevention), dose corrections, and course completion checks.
- `src/services/InventoryService.ts` — Single-deduction stock math, negative-stock clamping, reversal on correction, refills, and remaining-days estimates.
- `src/services/ReminderService.ts` — Active-session due-dose checks, Web Audio API chime, browser Notification API helper, and Demo Reminder trigger.
- `src/services/ReportService.ts` — Deterministic daily/weekly/monthly adherence stats, spoken report generation, and caregiver summary formatter.
- `src/services/StorageService.ts` — LocalStorage persistence with strict `personal` vs `demo` key isolation, JSON backup export, and delete-all-data.
- `src/services/LanguageService.ts` — English, Hindi, and Hinglish UI/speech templates and runtime browser Indian voice detection.

---

## Quick Start

### Option 1: Docker Compose (Recommended / Hackathon Evaluation)

Run directly from a fresh clone with **zero environment variables or secret keys**:

```bash
docker compose up --build
```

Then open **http://localhost:8080** in Chrome or Edge.

- Uses a multi-stage build (`node:22-alpine` with `npm ci` → `nginx:1.27-alpine`).
- Serves the SPA on port `8080` with client-side route fallback and a `/health` container health check.
- `http://localhost:8080` is treated as a secure context by modern browsers so microphone access works locally.

### Option 2: Local Node.js Development

```bash
npm install
npm run dev
```

Open **http://localhost:3000** (or the URL printed by Vite).

### Build, Typecheck & Automated Tests

```bash
npm run lint     # TypeScript type checking (tsc --noEmit)
npm test         # Vitest automated unit & integration tests
npm run build    # Production Vite build into dist/
```

---

## Supported Voice Commands

| Intent | English Example | Hinglish Example | Hindi (हिन्दी) Example |
| :--- | :--- | :--- | :--- |
| Add Medicine | `"Add Metformin 500mg 1 tablet at 8 AM after food stock 30"` | `"Mujhe ek dawai add karni hai"` | `"मुझे एक दवाई जोड़नी है"` |
| Confirm Taken | `"I took my medicine"` / `"Mark Metformin taken"` | `"Maine dawai le li"` | `"मैंने दवाई ले ली"` |
| Log Skipped | `"Skip my dose"` | `"Maine dawai skip ki"` | `"मैंने दवाई छोड़ दी"` |
| Check Schedule | `"What medicines are due today?"` | `"Aaj meri kaunsi dawai baaki hai?"` | `"आज मेरी कौनसी दवाई बाकी है?"` |
| Check Stock | `"How many days left in my stock?"` | `"Meri dawai kitne din aur chalegi?"` | `"मेरी दवाई कितने दिन और चलेगी?"` |
| Refill Stock | `"Refill Amlodipine 30 tablets"` | `"Amlodipine mein 30 goli add karo"` | `"Amlodipine में 30 गोलियाँ रिफिल करें"` |
| Get Report | `"Weekly medication report"` | `"Is hafte meri kitni doses miss hui?"` | `"इस हफ्ते मेरी कितनी खुराक मिस हुई?"` |
| Navigate | `"Open history"` | `"History kholo"` | `"इतिहास खोलें"` |
| Change Language | `"Change language to Hindi"` | `"Language Hinglish kar do"` | `"भाषा बदलें English"` |

---

## Third-Party Dependency Transparency

| Dependency | Purpose | Expected Cost | Internet Required | Availability Risks | Browser Compatibility | Fallback Mechanism |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Web Speech Recognition API** (`SpeechRecognition` / `webkitSpeechRecognition`) | Captures spoken commands from the user's microphone | Free (browser-provided) | **Yes (typically)** — Chromium/Safari may route audio through vendor cloud speech servers | Vendor speech endpoint outage or offline network interrupts voice recognition | Chrome (Desktop & Android), Edge, Safari (partial) | Built-in **Manual Command Input** and full manual forms work offline and in all browsers |
| **Web Speech Synthesis API** (`window.speechSynthesis`) | Reads back confirmations, reminders, and reports aloud | Free (browser-provided) | No for locally installed OS voices; may vary for network voices | Hindi/Indian voice packs may not be pre-installed on every OS | Chrome, Edge, Safari, Firefox | Full high-contrast visual readback cards and text summaries |
| **React 19, Vite 8, Tailwind CSS 4, Lucide React, Recharts** | UI framework, build tooling, accessible icons, adherence charts | Free (MIT / open source) | Only during `npm install` / Docker build | Low — bundled statically into `dist/` | All modern desktop & mobile browsers | Static pre-built bundle cached by Service Worker |
| **Google Fonts** (`Inter`, `Noto Sans Devanagari`) | Readable Latin and Devanagari typography | Free | First load only (cached by Service Worker thereafter) | Font CDN unreachable offline | All modern browsers | Graceful fallback to `system-ui, -apple-system, sans-serif` |
| **Docker & Nginx Alpine** | Reproducible container packaging and static SPA serving | Free (open source) | Only during initial image pull | None once image is built locally | N/A (server runtime) | Standard `npm run dev` / `npm run preview` or static hosting |
| **Vercel (Optional Hosting)** | Optional public HTTPS deployment | Free Hobby tier | Yes for initial load | Standard cloud hosting uptime | All modern browsers | Run locally via `docker compose up --build` |

> **Important Disclosure**: Browser Web Speech Recognition may transmit audio to the browser vendor's speech processing service and requires an active internet connection on most browsers. VoiceCare does **not** claim offline voice recognition. Core manual workflows (adding medicines, confirming doses, inventory tracking, history, and caregiver summaries) work fully offline.

---

## Browser Compatibility & Secure Context Requirements

- **Secure Context Required for Microphone**: Browsers only expose `navigator.mediaDevices.getUserMedia` and `SpeechRecognition` on **HTTPS** origins or **`http://localhost`** / `http://127.0.0.1`. If accessed over a plain HTTP LAN IP (e.g. `http://192.168.x.x:8080`), browsers block microphone access—use HTTPS (e.g. Vercel deployment) when testing on mobile phones.
- **Desktop Chrome / Edge**: Full voice recognition (`en-IN`, `hi-IN`), speech synthesis, PWA install prompt, and notifications.
- **Android Chrome**: Full voice recognition, speech synthesis, Web Share API, and Add to Home Screen PWA install.
- **iOS Safari**: Supports manual workflows, speech synthesis, Web Share API, and manual "Add to Home Screen". Web Speech Recognition support varies by iOS version and Safari settings; manual command fallback is always available.
- **Firefox**: Does not enable Web Speech Recognition by default; VoiceCare automatically reveals the manual command fallback input.

---

## Privacy & Medical Safety

- **Not Medical Advice**: VoiceCare is strictly a medication organization and tracking tool. It never diagnoses conditions, recommends medicines, suggests dosage changes, invents prescription timings, or recommends doubling missed doses. Always consult a qualified doctor or pharmacist.
- **Local-First Storage**: Personal medication data stays inside your browser's `localStorage` by default. No personal health records are transmitted to VoiceCare servers.
- **User Control**: Export your data as JSON or delete all personal records anytime from **Guide & Settings**.

---

## Known Limitations

1. **Background Reminders**: Web browsers cannot guarantee reliable background alarms when the app/browser tab is closed or suspended by mobile OS power management. VoiceCare transparently discloses this and delivers reminders reliably while open.
2. **Offline Voice Recognition**: Speech recognition depends on browser vendor implementations that typically require internet connectivity.
3. **Regional Languages**: Primary deterministic command parsing is built and tested for English, Hindi, and Hinglish. Additional Indian voice locales are only offered when actually detected in the user's browser speech synthesis engine.
4. **Single-Device Storage**: Because VoiceCare requires no login or paid cloud database, data lives locally on the browser/device (portable via JSON export).

---

## Deployment

### Vercel (Static HTTPS)

1. Push this repository to GitHub.
2. Import the repository in Vercel (Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist`).
3. `vercel.json` is already configured with SPA rewrites and PWA headers.
4. No environment variables are required.

---

## Future Roadmap

- **Phase 1 (Current Prototype)**: Voice-first English/Hindi/Hinglish workflow, Safety Confirmation Engine, Inventory Tracking, Demo Mode, PWA offline shell, Docker Compose packaging.
- **Phase 2 (Native Mobile Companion)**: Capacitor/Android wrapper for OS-level exact medication alarms that fire reliably when the app is closed.
- **Phase 3 (Regional Language Expansion)**: On-device speech recognition models (e.g., Whisper/IndicConformer) and verified parsers for Marathi, Tamil, Telugu, Bengali, and Gujarati.
- **Phase 4 (Prescription OCR Assist)**: Optional camera-assisted prescription intake still gated by the same Safety Confirmation Engine.
