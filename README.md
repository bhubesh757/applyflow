# ApplyFlow — Web App, Python FastAPI Backend & Chrome Extension

A clean-room, full-stack **Auto-Apply workspace** and **Manifest V3 Chrome extension** with AI-assisted form filling, persistent answer memory, cross-site stand-in suggestions, human-in-the-loop review, and a built-in sandbox ATS form.

## Architecture

- **`backend/`** — **Python 3.12 + FastAPI + Pydantic v2 + built-in `sqlite3`** (WAL mode)
  - Salted `scrypt` password hashing (`hashlib.scrypt`), SHA-256-hashed session tokens, `HttpOnly` cookies (web) + `Bearer` tokens (extension).
  - Interactive OpenAPI documentation available at `/docs` and `/openapi.json`.
  - Full REST surface: `/api/auth/*`, `/api/resumes/*`, `/api/auto-apply/*` (profile, history, facts, saved-answers, job-answers, stand-ins, preferences, `ai-fill`), `/jobs/*` (`extension-state`, `extension-arrival`, `pending-apply`).
  - **AI Answer Engine (`backend/app/ai.py`):** Uses `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` via `httpx` when set in the environment, and falls back gracefully to a deterministic résumé-grounded engine that works offline with zero API keys.
- **`web/`** — Vite + React 19 + TypeScript + React Router + Vanilla CSS design system
  - **Auto Apply Hub (`/auto-apply`):** 3-step setup quest, pairing token generator, interactive fill preview, and application ledger covering all 9 lifecycle states.
  - **Jobs (`/jobs`):** Sample job feed with `applyKind` tags, résumé tailoring, and pending-apply extension handoff.
  - **Résumés (`/resumes`):** Upload/paste/parse résumés, automatic profile sync, primary selector.
  - **Preferences & Answer Memory (`/preferences`):** Contact, links, work rights, CTC/notice period, AI provider selector, remembered answers CRUD, and cross-site stand-ins (`This is my answer` / `Forget` + undo).
  - **Demo ATS (`/demo-ats`):** Safe sandbox form to test both web AI auto-fill and live Chrome extension DOM filling.
- **`extension/`** — Manifest V3 Chrome Extension (`extension/dist/`)
  - Content-script bridge (`data-applyflow-ext`, `data-applyflow-ext-ack`, `applyflow:open-for-job`).
  - Site adapters for Greenhouse, Lever, Ashby, Workday, LinkedIn Easy Apply, Indeed Quick Apply, Naukri, Wellfound, Foundit, Glassdoor, ApplyFlow Demo ATS, and generic HTML forms.
  - Chrome **Side Panel** UI for scanning forms, drafting AI answers, editing & saving answers back to memory, filling React-controlled inputs, highlighting review-required fields, and logging submissions.

## Quick Start

```bash
# 1. Install frontend dependencies
npm install

# 2. Set up Python backend virtualenv (first time only)
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt

# 3. Build web app + Chrome extension
npm run build

# 4. Run the FastAPI server (serves API + built React app on port 4100)
npm start
```

Open `http://localhost:4100`, click **Try Demo Workspace** (or register your own account), and explore:
- **Auto Apply** → Generate a Chrome extension pairing token.
- **Demo ATS** → Click **AI Auto-Fill Form** to test end-to-end grounded drafting and ledger logging.
- **API Docs** → Open `http://localhost:4100/docs` for Swagger UI.

### Load the Chrome Extension

1. Run `npm run build:extension` (outputs `extension/dist/`).
2. Open `chrome://extensions` in Google Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `applyflow/extension/dist`.
5. Click the ApplyFlow toolbar icon to open the **Side Panel**, paste your server URL (`http://localhost:4100`) and pairing token, and click **Connect & Sync**.

### Optional: Connect a Live LLM Provider

Set one of these environment variables before starting the server:

```bash
export GEMINI_API_KEY="your-key"      # or OPENAI_API_KEY / ANTHROPIC_API_KEY
npm start
```

## Verify & Test

```bash
npm run check   # Builds web + extension, then runs pytest + extension adapter tests
```
