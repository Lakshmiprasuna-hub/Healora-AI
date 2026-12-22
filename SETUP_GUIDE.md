# VedaCare AI — Setup & Integration Guide

## 1. Architecture Overview
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + React Router + Recharts + Framer Motion + jsPDF
- **Backend**: Express (`server.ts`) mounting Vite in development and serving static builds in production
- **Database & Auth**: Firebase Cloud Firestore (Enterprise) + Firebase Authentication (Google Sign-In)
- **AI Multi-Agent System**: `@google/genai` (`ai.interactions.create`, model `gemini-helium`) orchestrated server-side via `/api/ai/orchestrate`

## 2. Environment Variables (`.env.example`)
- `GEMINI_API_KEY` — Required for AI specialist navigation, appointment summaries, document extraction, assistants, billing Q&A, and analytics synthesis. Configure via AI Studio **Settings → Secrets**.
- `APP_URL` — Hosting URL injected automatically by AI Studio.
- `EMAIL_SERVICE_API_KEY` & `EMAIL_FROM_ADDRESS` — Optional email provider credentials. Until configured, notifications are persisted in-app only and clearly marked `not configured`.
- `PAYMENT_GATEWAY_KEY` — Optional payment gateway key (use test mode during development).
- `GOOGLE_MAPS_API_KEY` — Optional maps key.
- `ADMIN_BOOTSTRAP_EMAILS` — Optional comma-separated list extending the authorized platform administrator email list.

## 3. Running Locally
```bash
npm install
npm run dev
```
The full-stack server listens on `http://localhost:3000`.

## 4. Testing Each Portal
1. **Admin Portal (`/login?role=admin`)**:
   - Sign in with the provisioned administrator Google account.
   - Click **Load DEMO DATA Catalog** on **Platform Overview** once to populate clearly labeled `DEMO DATA` hospitals, verified doctors, and the 12 AI agents.
   - Open **AI Command Center** to test real Pause / Resume / Disable controls (disabled/paused agents return HTTP 423 and stop executing).
   - Open **Hospital Management** to add/edit/remove hospitals, add doctors, and verify pending doctor registrations.
   - Open **Daily Reports** to generate AI insights and export CSV/PDF reports.
2. **Patient Portal (`/login?role=patient`)**:
   - Register with Indian State/District selection → Search hospitals & run AI symptom-to-specialist navigation → View hospital & verified doctors → Book a slot (atomic lock prevents double-booking) → Explore insurance rules & upload a document for AI field extraction → View/export invoices & ask the Billing AI Agent → Chat with the multilingual Patient AI Assistant → Track notifications.
3. **Doctor Portal (`/login?role=doctor`)**:
   - Register with hospital association & medical registration number (starts as `pending`—cannot access patient records until an Admin verifies the account).
   - Once verified, manage appointments (Accept, Queue, Complete, Cancel), review AI urgency decision-support flags, use the Doctor AI Assistant, and export real Analytics charts.
4. **Additional Auth Providers**:
   - Only Google Sign-In is configured by default. To add Email/Password sign-in, enable it in the Firebase Console under **Authentication → Sign-in method**.
