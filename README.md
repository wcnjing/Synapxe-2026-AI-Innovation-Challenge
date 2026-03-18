# ClinicAI — Contactless Clinical Kiosk

> **Hackathon Submission — Problem Statement 2: AI for Multimodal Remote Health and Wellness Monitoring**

ClinicAI is a contactless, multimodal pre-triage kiosk that monitors patient health and wellness using only a standard webcam and microphone. It addresses the challenge of making health monitoring more accessible, continuous, and meaningful — with zero physical contact required.

Patients interact through hand gestures and voice. The system passively captures physiological signals from their face, conducts an AI-driven clinical intake interview, and delivers real-time insights to a nurse dashboard — all before the patient sees a healthcare professional.

---

## How It Addresses the Problem Statement

**Estimating physiological signals from facial video**
Heart rate and SpO₂ are estimated in real time using rPPG (remote photoplethysmography) — the CHROM algorithm extracts the blood-volume pulse signal from subtle colour changes in the patient's facial RGB channels captured by a standard webcam. No wearable, no contact.

**Detecting emotion and physical state through visual expressions**
A pain score is computed from 52 facial blendshape coefficients (MediaPipe Face Landmarker) — detecting brow furrow, eye squint, and facial tension while filtering out false positives like smiling. This provides a passive, objective pain indicator without the patient self-reporting a number.

**Integrating visual features with audio and contextual data**
At the end of the scan, a face frame is captured and passed to a vision-language model alongside the full intake transcript and measured vitals. The model generates a holistic clinical triage note that fuses visual appearance, spoken symptoms, and physiological data.

**Agentic AI that interacts with patients and provides intelligent advisories**
A conversational AI agent conducts a structured 8-point clinical intake interview — covering chief complaint, onset, severity, associated symptoms, medical history, and more. It adapts its questions based on what the patient says, acknowledges their responses warmly, and flags the nurse with a prioritised triage note and follow-up questions when complete.

**Multilingual and accessible for Singaporeans**
The system supports English, Mandarin Chinese, Bahasa Melayu, and Tamil — powered by SEA-LION (AI Singapore's Southeast Asian language model). Voice input uses Whisper for robust transcription across accents and languages. The entire interaction is contactless and gesture-driven, making it accessible to patients who may struggle with touchscreens.

---

## Features

**Patient Kiosk**
- Hand gesture navigation — open palm, fist, thumbs up (no touchscreen needed)
- Language selection in English, 中文, Bahasa Melayu, தமிழ் — switchable by gesture
- AI intake interview conducted in the patient's chosen language
- Voice capture via Whisper (Groq) — accurate across all 4 languages and accents
- Text-to-speech responses in the patient's language
- Real-time heart rate (rPPG) and SpO₂ estimation from webcam
- Passive pain score from facial expression analysis
- QR code at end — patient scans to track their queue position on their phone
- AI-generated patient-friendly summary

**Nurse Dashboard**
- Live vitals feed per patient (heart rate, SpO₂, pain score)
- AI-generated clinical triage notes in English regardless of intake language
- Priority queue sorted by urgency — high-risk patients surfaced first
- Intake completeness status (complete / partial / incomplete)
- Follow-up questions suggested by AI for each patient

---

## AI Models & Signal Processing

| Component | Technology | Purpose |
|---|---|---|
| Intake chat (EN) | Llama 3.3 70B via Groq | Structured clinical interview in English |
| Intake chat (ZH/MS/TA) | SEA-LION v2.1 via AI Singapore | Multilingual intake for local patients |
| Triage analysis | Llama 3.2 11B Vision via Groq | Fuses transcript + vitals + face frame into clinical note |
| Patient summary | Llama 3.3 70B via Groq | Plain-language summary for the patient |
| Speech transcription | Whisper Large v3 Turbo via Groq | Robust multilingual speech-to-text |
| Face detection | MediaPipe Face Landmarker (Google) | 52 blendshapes for pain scoring + face-gated rPPG |
| Heart rate | CHROM rPPG + FFT | Non-contact pulse estimation from webcam RGB |
| SpO₂ | rPPG AC/DC ratio | Blood oxygen approximation from red/blue channels |
| Pain score | Blendshape weighted scoring | Passive pain indicator from facial tension markers |

---

## Setup

### 1. Configure environment

Create `server/.env`:
```
GROQ_API_KEY=your_groq_key
GROQ_BASE_URL=https://api.groq.com/openai/v1

SEALION_API_KEY=your_sealion_key
SEALION_BASE_URL=https://api.aisingapore.org/v1
SEALION_MODEL=aisingapore/llama3-8b-cpt-sea-lionv2.1-instruct

PORT=3001
```

Get a free Groq key at [console.groq.com](https://console.groq.com).
Get a SEA-LION key at [makersuit.aisingapore.org](https://makersuit.aisingapore.org).

### 2. Install dependencies

```bash
cd server && npm install
cd ../client && npm install
```

### 3. Run

```bash
# Terminal 1 — server
cd server && npm run dev

# Terminal 2 — client
cd client && npm run dev
```

| URL | Page |
|---|---|
| http://localhost:5173 | Patient kiosk |
| http://localhost:5173/nurse | Nurse dashboard |
| http://localhost:5173/summary/:id | Patient summary (QR destination) |

---

## Gesture Controls

| Gesture | Action |
|---|---|
| Open palm 🖐 | Speak / Confirm / Next |
| Fist ✊ | Cancel / Go back |
| Thumbs up 👍 | Proceed / Cycle language |

---

## Tech Stack

- **Frontend** — React, TypeScript, Vite, Tailwind CSS
- **Backend** — Node.js, Express, Socket.io
- **Database** — LowDB (JSON flat file)
- **AI APIs** — Groq, AI Singapore SEA-LION
- **Computer Vision** — MediaPipe Tasks Vision (runs in-browser via WASM)
- **Vitals** — Custom rPPG implementation (CHROM algorithm, no external API)

---

## Project Structure

```
clinic-kiosk/
├── client/               # React frontend
│   └── src/
│       ├── components/
│       │   ├── kiosk/    # WelcomeScreen, ChatScreen, ScanScreen, DoneScreen
│       │   └── shared/   # VitalCard, GestureIndicator
│       ├── hooks/        # useVitals, useGestures, useSocket
│       ├── lib/          # rppg.ts, speech.ts, recorder.ts, gestures.ts
│       └── pages/        # KioskPage, NursePage, PatientSummaryPage
└── server/               # Express backend
    └── src/
        ├── services/     # qwen.ts (LLM + Whisper calls)
        ├── routes/       # sessions.ts
        └── db/           # LowDB setup
```
