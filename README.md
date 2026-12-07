# 🎓 LearnSphere — AI-Powered Universal Learning Resource Discovery & Roadmap Platform

Search courses, videos, docs and certifications from ten learning platforms at once, get personalised
roadmaps and skill-gap analysis from a **local LLM (Ollama)**, and track your progress — all in one app.

| Layer | Tech |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, shadcn-style UI, TanStack Query, React Hook Form + Zod, Recharts, Lucide |
| Backend | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2 |
| Database | PostgreSQL (SQLite for zero-setup local dev) |
| AI (local only) | Ollama chat model, hashing / Sentence-Transformers embeddings, RAG over the resource DB |
| Auth | Short-lived JWT access token + HttpOnly refresh cookie, Argon2id hashing, role-based access |
| Quality | Pytest (+cov), Vitest + Testing Library, Playwright, Ruff, ESLint, GitHub Actions |

---

## ▶️ Quick start (VS Code)

Prerequisites: **Python 3.11+**, **Node 20+**, Git. *(Optional: [Ollama](https://ollama.com) for the AI features, Docker for Postgres.)*

Open the project folder in VS Code, then open **two terminals** (`Ctrl+\``, then the `+` / split button).

**Terminal 1 — backend**

```bash
cd backend
python -m venv .venv
```
```bash
# Windows PowerShell:      .venv\Scripts\Activate.ps1
# Windows cmd:             .venv\Scripts\activate.bat
# macOS / Linux:
source .venv/bin/activate
```
```bash
pip install -r requirements-dev.txt
cp .env.example .env          # Windows: copy .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

API docs: <http://localhost:8000/docs> · health: <http://localhost:8000/health>

**Terminal 2 — frontend**

```bash
cd frontend
cp .env.example .env.local    # Windows: copy .env.example .env.local
npm install
npm run dev
```

Open <http://localhost:3000>. Log in as the seeded admin from `backend/.env`
(`admin@example.com` / `Admin12345!` — **change it**) or register a new account.

The first start seeds 10 providers, 8 categories and ~60 curated resources automatically.

> Verification / password-reset emails are **printed in the backend terminal** unless you configure `SMTP_*`.
> Look for `===== EMAIL to … =====` and click the link.

### Turn on the local AI (optional but recommended)

```bash
# install Ollama from https://ollama.com, then:
ollama pull llama3.2
ollama serve            # skip if the Ollama app is already running
```

The **Assistant** page shows a green “Online · llama3.2” badge when the backend can reach Ollama.
Change the model with `OLLAMA_CHAT_MODEL` in `backend/.env`. Without Ollama everything still works:
recommendations and roadmaps use deterministic fallbacks and the assistant lists matching resources.

### Everything in Docker instead

```bash
docker compose up --build            # Postgres + API + web  → http://localhost:3000
```
Ollama on your host is reached via `host.docker.internal`. To run Ollama in Docker too:
`docker compose --profile ollama up --build` then `docker compose exec ollama ollama pull llama3.2`.

---

## 🧪 Running the tests

```bash
# backend (unit + API; 46 tests)
cd backend && pytest --cov=app
cd backend && ruff check . && ruff format --check .

# frontend (component/unit tests + lint + types)
cd frontend && npm test && npm run lint && npm run typecheck

# end-to-end (starts backend + mock Ollama + frontend itself; needs `npx playwright install chromium` once)
cd frontend && npx playwright install chromium
npm run e2e
```
Playwright tests use their own throwaway SQLite database (`backend/e2e.db`) and a tiny mock Ollama server
(`frontend/e2e/mock-ollama.mjs`) so streaming can be asserted deterministically.
Set `E2E_PYTHON` to your venv’s python if `python` isn’t on PATH (e.g. `backend/.venv/bin/python`).

To run the backend tests against PostgreSQL: `DATABASE_URL=postgresql+psycopg://… pytest`.

---

## 🏗️ Architecture

```
Browser (Next.js)  ──REST + SSE──►  FastAPI  ──SQLAlchemy──►  PostgreSQL
   │ access token in memory            │  ├── providers: YouTube API, Microsoft Learn, curated catalog
   │ refresh token in HttpOnly cookie  │  ├── search: lexical + embedding relevance, dedupe, filters
                                       │  └── ai: RAG → Ollama (HTTP) ─► local LLM (your machine)
```

### Feature map

| Requirement | Where |
|---|---|
| Landing, auth, dashboard, search, library, progress, analytics, admin | `frontend/src/app/*` |
| Streaming assistant (SSE, Stop button, grounded sources) | `routers/ai.py`, `services/ai.py`, `frontend/src/lib/stream.ts`, `app/assistant` |
| Access + refresh tokens, Argon2, RBAC | `security.py`, `routers/auth.py`, `deps.py`, `frontend/src/lib/api.ts` |
| Forgot / reset password, email verification | `routers/auth.py`, `services/mail.py`, `app/forgot-password`, `reset-password`, `verify-email` |
| Dark mode | `lib/theme.ts`, `components/theme-toggle.tsx` |
| Multi-provider search + normalisation + dedupe | `services/providers.py`, `dedupe.py`, `search.py` |
| Ranking & semantic search | `services/search.py`, `embeddings.py` |
| Recommendations / roadmaps / skill gap | `services/ai.py` (LLM output is validated; IDs must exist in the DB) |
| Migrations | `backend/alembic/` |

### Security design
- **Tokens:** 15-minute access JWT is held **only in JS memory** (never `localStorage`), so an XSS bug cannot
  read it from storage. A 7-day refresh JWT lives in an **HttpOnly, SameSite** cookie scoped to `/auth`; the
  frontend silently refreshes on load and on any 401 (single-flight, rotated each time).
- Each user has a `token_version`; resetting/changing a password or disabling an account revokes all refresh tokens.
- Reset tokens embed a fingerprint of the current password hash, so they are **single-use**. Forgot-password
  answers identically for known/unknown emails (no account enumeration).
- Argon2id password hashing; per-IP rate limits on login/register/forgot/chat; strict Pydantic validation;
  http(s)-only resource URLs; external links open with `rel="noopener noreferrer"`.
- CORS is limited to `CORS_ORIGINS`. For a cross-site production deployment set
  `COOKIE_SECURE=true` and `COOKIE_SAMESITE=none` (see `render.yaml`).

### Ranking, duplicates and semantic search
Relevance = `0.65 × lexical (title ×3, tags ×2, description ×1) + 0.35 × cosine(query, resource embedding)`.
The default embedder is a deterministic **hashing embedder** (no downloads, works offline, fuzzy on word
forms). For real semantic matching: `pip install -r requirements-ml.txt` and set
`EMBEDDINGS_BACKEND=sentence-transformers`, then re-save resources (admin edit) or re-seed so stored
vectors use the new model. Duplicates are detected by canonical URL (strips `www`, tracking params, `youtu.be`
forms) and by normalised title within a provider.

Vectors are stored as JSON and compared in Python, which is fine for a few thousand resources. Beyond that,
switch to **pgvector**: add a `vector(384)` column, an HNSW index, and replace the cosine loop in
`services/search.py` with `ORDER BY embedding <=> :q LIMIT n`.

### Providers — what is live and what is curated
| Provider | Mode |
|---|---|
| YouTube | **Live** via YouTube Data API v3 (needs `YOUTUBE_API_KEY`; quota/errors become UI warnings) |
| Microsoft Learn | **Live**, best-effort via its public search endpoint |
| Coursera, Udemy, NPTEL, AWS Skill Builder, Google Skills, freeCodeCamp, Cisco Skills for All, Infosys Springboard | **Curated catalog** (no public search API / partner approval required). Seed entries are starter content — verify and extend them in **Admin → Resources** |

Live results are normalised into the common resource format, de-duplicated and stored. Tick
“Also query live providers” on the search page to use them. Disabling a provider in Admin hides its resources.

### Deploying the local AI (important)
Vercel/Render **cannot run Ollama**. Run it on a machine you control (a home server, a GPU VPS, a workstation) and
point the backend at it with `OLLAMA_BASE_URL`. Expose it only over a private network / VPN / authenticated reverse
proxy — Ollama has no built-in auth. If it’s unreachable the app degrades gracefully (see above), so a public demo can
run without it.

### Deploying
1. **Database + API (Render):** push to GitHub → *New → Blueprint* → select `render.yaml`. Set `CORS_ORIGINS` and
   `FRONTEND_URL` to your Vercel URL, plus `ADMIN_EMAIL`/`ADMIN_PASSWORD`, optionally `YOUTUBE_API_KEY`/`OLLAMA_BASE_URL`/`SMTP_*`.
   The container runs `alembic upgrade head` on start.
2. **Frontend (Vercel):** import the repo, set **Root Directory = `frontend`**, env `NEXT_PUBLIC_API_URL=https://<your-api>.onrender.com`.
3. CI (`.github/workflows/ci.yml`) lints, type-checks, runs unit tests against a real Postgres service, runs migrations
   up and down, builds both Docker images and runs the Playwright suite.

---

## 📁 Layout
```
backend/   FastAPI app (app/), Alembic migrations, pytest suite, Dockerfile
frontend/  Next.js app (src/), Vitest tests, Playwright e2e (e2e/), Dockerfile
docker-compose.yml   render.yaml   .github/workflows/ci.yml
```

## 🔑 Environment variables
See `backend/.env.example` (all documented) and `frontend/.env.example` (`NEXT_PUBLIC_API_URL`). Never commit `.env`.

## Known limitations
- Curated catalog URLs are unverified starter data; live provider coverage is YouTube + Microsoft Learn only.
- The hashing embedder is lexical-ish; use sentence-transformers for true semantic search.
- No demo GIF/screenshots are committed — record one after your first run and add it here.
- Email verification is optional (unverified users can still log in; a banner nudges them).
