# RE:FOUND AI — The Lost & Found Detective

> **Lost isn't gone. AI investigates the connection.**

RE:FOUND AI is an explainable AI Lost & Found Investigation and Safe Recovery Platform built with React, TypeScript, Tailwind CSS, Node.js/Express, Google Gemini (`@google/genai`), and Google Firestore (with zero-config local persistence for instant demos).

## Core Capabilities

1. **Multimodal Evidence Intake**: Accepts uploaded images + incomplete natural-language reports and extracts structured evidence (category, brand/model, color profile, distinguishing marks, condition, and spatial-temporal context).
2. **Automated Detective Matching & Contradiction Detection**: Evaluates LOST × FOUND pairs across visual, semantic, spatial corridor, and timeline dimensions—actively catching false positives (e.g., item found *before* reported loss, incompatible colors, missing decals/stickers).
3. **Explainable Case Dossier**: Displays a 6-dimension Evidence Matrix, confidence breakdown, supporting signals, and contradiction alerts.
4. **Privacy-Preserving Blind Verification**: Seals private ownership details (`secretDetail`) and contact emails; generates non-leaking verification challenges and scores claimant answers before unlocking handoff details.
5. **Safe Recovery Coordinator**: Issues a unique handoff code (`RF-xxx-xxxx`), staffed public Safe Exchange Desk location, safety checklist, and audit trail.

## Quick Start (Zero-Config Demo Mode)

```bash
npm install
npm --prefix server install
npm --prefix client install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000`

## Enabling Live Google Gemini & Firestore

Copy `.env.example` to `.env` and configure:

```env
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GOOGLE_CLOUD_PROJECT=your-gcp-project-id
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json
```

You can also paste a temporary `GEMINI_API_KEY` directly in the UI header settings for live hackathon testing.

## Testing & Production Build

```bash
npm test
npm run build
npm start
```
