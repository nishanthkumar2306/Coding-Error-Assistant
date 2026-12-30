# Coding Error Assistant — AI Programming Mentor

**Live Demo:** [coding-error-assistant.onrender.com](https://coding-error-assistant.onrender.com)  
*(Note: Hosted on Render's free tier—if the site has been idle, the first load may take ~50 seconds to wake up.)*

A full-stack developer workspace for detecting programming errors, understanding root causes, reviewing side-by-side code fixes, running code safely in an isolated sandbox, practicing algorithms, and preparing for technical interviews.

---

## Architecture

This workspace runs on a unified **Node.js + Express + Vite + React + TypeScript** stack with built-in SQLite persistence (`node:sqlite` `DatabaseSync`), real compiler/AST integrations, and optional server-side Gemini AI (`@google/genai` Interactions API).

- **Frontend (`src/`):** React 19, Vite 8, Tailwind CSS v4 (class-based light/dark mode), Monaco Editor, Recharts, Lucide icons.
- **Backend (`server.ts`, `server/`):**
  - `server/config.ts` — Probes installed toolchains at boot (`python3`/`python`, `node`, `gcc`, `g++`, `javac`, `Rscript`) and exposes live capability metadata.
  - `server/db.ts` — SQLite schema, parameterized prepared statements, idempotent transactional seeding for all 400 practice/interview items, and live dashboard aggregations.
  - `server/data/` — Modular 400-item content bank (`practiceProblems.ts`, `interviewMcqs.ts`, `interviewChallenges.ts`, `interviewQa.ts`).
  - `server/pythonHelper.py` — Real Python 3 AST parser, scope-aware undefined-variable detector, bug/security checks, and structural complexity analyzer.
  - `server/analyzers.ts` — Multi-language engine using Python AST (with strengthened fallback static checks), Node.js `--check`, GCC/G++ `-fsyntax-only -Wall -Wextra`, merged static quality checks (deep loop nesting, repeated statements, redundant comparisons, long functions), and structural checks for Java/R.
  - `server/sandbox.ts` — Isolated subprocess execution (`shell: false`, temporary directory per run with cleanup, Windows-safe `minimalEnv` preserving `PATH`, `TEMP`, `TMP`, `LOCALAPPDATA`, `APPDATA`, and `SystemRoot`, `.exe` binary support, 3.5s timeout, 64KB output cap, static dangerous-call blocklist).
  - `server/fixer.ts` — Deterministic rule-based auto-fixer with side-by-side `diffLines` output and re-analysis verification, plus optional Gemini AI mode.
  - `server/explainer.ts` — Line-by-line & structural code explainer distinguishing AST-verified bounds from heuristic estimates.
  - `server/chat.ts` — SQLite-persistent interactive debugging mentor supporting free rule-based mode and optional Gemini AI mode.

---

## Content Bank (400 Unique Items)

Every section uses a strict **50 Beginner / 30 Intermediate / 20 Advanced** split:

| Section | Total | Split | Features |
| --- | :---: | :---: | --- |
| **Coding Practice** | 100 | 50 / 30 / 20 | 6-language TODO-only starter skeletons, hidden solutions (*Reveal Solution*), constraints, examples, search, pagination, reset |
| **Interview MCQs** | 100 | 50 / 30 / 20 | 4 options, graded answers, explanations, topic/difficulty filters |
| **Interview Technical Q&A** | 100 | 50 / 30 / 20 | Core CS, OOP, databases, concurrency, networking, debugging |
| **Interview Coding Challenges** | 100 | 50 / 30 / 20 | Interactive Code Editor, hidden solutions, Run & Submit Tests via `/api/interview/submit` |

---

## Language Support (Live Capability Detection)

| Language | Static / Compiler Analysis | Sandboxed Execution |
| --- | --- | --- |
| **Python** | Full (Python 3 AST + scope & fallback checks) | Enabled (`python3` / `python`) |
| **JavaScript** | Full (Node.js `--check` + static rules) | Enabled (Node.js + heap cap) |
| **C** | Full (GCC `-std=c11 -fsyntax-only -Wall -Wextra`) | Enabled (GCC binary / `.exe`) |
| **C++** | Full (G++ `-std=c++17 -fsyntax-only -Wall -Wextra`) | Enabled (G++ binary / `.exe`) |
| **Java** | Structural static checks (if `javac` missing) | Enabled when `javac` is installed |
| **R** | Structural static checks (if `Rscript` missing) | Enabled when `Rscript` is installed |

---

## REST API Endpoints (18)

- `GET /api/capabilities` — Live toolchain status, Gemini availability, and sandbox limits.
- `POST /api/analyze` — Detect errors, warnings, static quality issues, and complexity bounds; saves to SQLite.
- `POST /api/run` — Execute supported code in an isolated temporary directory.
- `POST /api/fix` — Generate reviewable side-by-side code fixes with verification.
- `POST /api/fix/accept` — Record accepted fix in SQLite history.
- `POST /api/explain` — Generate line-by-line and structural explanation.
- `POST /api/debug-chat` — Send message to the SQLite-backed debugging mentor.
- `GET /api/chat/sessions` & `GET /api/chat/sessions/:id` — Retrieve chat sessions.
- `GET /api/practice` & `POST /api/practice/submit` — Browse exercises and run real test cases.
- `GET /api/interview` & `POST /api/interview/attempt` — Browse and grade MCQs/technical Q&A.
- `POST /api/interview/submit` — Run and submit test cases for Interview Coding Challenges.
- `GET /api/dashboard` — Live metrics and 7-day activity timeline from SQLite.
- `GET /api/settings` & `PUT /api/settings` — Persist theme, editor, and engine preferences.
- `DELETE /api/history` — Clear saved user analytics history.

---

## Running Locally

### Windows PowerShell (6/6 Compilers)
1. Ensure Python 3, Node.js, Java (`javac`), R (`Rscript`), and GCC/G++ (e.g., MSYS2 UCRT64 `gcc`/`g++`) are installed and available on `PATH`.
2. Copy the environment file, install dependencies, and start the dev server:
   ```powershell
   Copy-Item .env.example .env
   npm install --legacy-peer-deps
   npm run dev
