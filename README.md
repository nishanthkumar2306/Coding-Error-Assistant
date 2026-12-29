# Coding Error Assistant — AI Programming Mentor

A full-stack developer workspace for detecting programming errors, understanding root causes, reviewing side-by-side code fixes, running code safely in an isolated sandbox, practicing algorithms, and preparing for technical interviews.

## Architecture

This workspace runs on a unified **Node.js + Express + Vite + React + TypeScript** stack with built-in **SQLite** persistence (`node:sqlite` `DatabaseSync`), real compiler/AST integrations, and optional server-side **Gemini AI** (`@google/genai` Interactions API).

- **Frontend (`src/`)**: React 19, Vite 8, Tailwind CSS v4 (class-based light/dark mode), Monaco Editor, Recharts, Lucide icons.
- **Backend (`server.ts`, `server/`)**:
  - `server/config.ts` — Probes installed toolchains at boot (`python3`, `node`, `gcc`, `g++`, `javac`, `Rscript`) and exposes honest capability metadata.
  - `server/db.ts` — SQLite schema, parameterized prepared statements, idempotent practice/interview seeding, and live dashboard aggregations.
  - `server/pythonHelper.py` — Real Python 3 AST parser, scope-aware undefined-variable detector, bug/security checks, and structural complexity analyzer.
  - `server/analyzers.ts` — Multi-language engine using Python AST, Node.js `--check`, GCC/G++ `-fsyntax-only -Wall -Wextra`, and honest structural static analysis for Java/R when compilers are absent.
  - `server/sandbox.ts` — Isolated subprocess execution (`shell: false`, temporary directory per run with cleanup, stripped env vars, POSIX `timeout` + `prlimit`, 64KB output cap, static dangerous-call blocklist).
  - `server/fixer.ts` — Deterministic rule-based auto-fixer with side-by-side `diffLines` output and re-analysis verification, plus optional Gemini AI mode.
  - `server/reviewer.ts` — Evidence-backed code quality reviewer across 8 categories.
  - `server/explainer.ts` — Line-by-line & structural code explainer clearly distinguishing AST-verified bounds from heuristic estimates.
  - `server/chat.ts` — SQLite-persistent interactive debugging mentor supporting free rule-based mode and optional Gemini AI mode.

## Language Support (Live Capability Detection)

| Language | Static / Compiler Analysis | Sandboxed Execution |
| :--- | :--- | :--- |
| Python | Full (Python 3 AST + scope analysis) | Enabled (`python3 -I -B`) |
| JavaScript | Full (Node.js `--check` + static rules) | Enabled (Node.js + heap cap) |
| C | Full (GCC `-std=c11 -fsyntax-only -Wall -Wextra`) | Enabled (GCC binary) |
| C++ | Full (G++ `-std=c++17 -fsyntax-only -Wall -Wextra`) | Enabled (G++ binary) |
| Java | Structural static checks (if `javac` missing) | Enabled only when `javac` is installed |
| R | Structural static checks (if `Rscript` missing) | Enabled only when `Rscript` is installed |

## REST API Endpoints

- `GET /api/capabilities` — Live toolchain status, Gemini availability, and sandbox limits.
- `POST /api/analyze` — Detect errors, warnings, and complexity bounds; saves to SQLite.
- `POST /api/run` — Execute supported code in an isolated temporary directory.
- `POST /api/fix` — Generate reviewable side-by-side code fixes with verification.
- `POST /api/fix/accept` — Record accepted fix in SQLite history.
- `POST /api/explain` — Generate line-by-line and structural explanation.
- `POST /api/review` — Produce evidence-backed code review findings.
- `POST /api/debug-chat` — Send message to the SQLite-backed debugging mentor.
- `GET /api/chat/sessions` & `GET /api/chat/sessions/:id` — Retrieve chat sessions.
- `GET /api/practice` & `POST /api/practice/submit` — Browse exercises and run real test cases.
- `GET /api/interview` & `POST /api/interview/attempt` — Browse and grade MCQs/technical Q&A.
- `GET /api/dashboard` — Live metrics and 7-day activity timeline from SQLite.
- `GET /api/settings` & `PUT /api/settings` — Persist theme, editor, and engine preferences.
- `DELETE /api/history` — Clear saved user analytics history.

## Running Locally

### Linux / macOS
```bash
npm install
npm run dev
```

### Windows PowerShell
```powershell
npm install
npm run dev
```

### Automated Tests & Checks
```bash
npm test
npm run lint
npm run build
```

## Security Safeguards & Known Limitations

- User code runs in a dedicated temporary directory created per request and deleted in a `finally` block.
- Subprocesses run with `shell: false`, stripped environment variables (no `GEMINI_API_KEY` or host secrets passed), 3.5s wall-clock timeout, CPU/file-size limits via `prlimit`, and a 64KB stdout/stderr cap.
- Static blocklists reject high-risk shell, network, filesystem deletion, and env-access patterns prior to running code.
- **Limitation**: Full kernel-level container/seccomp/network-namespace isolation is not enabled inside a single-container preview host. For multi-tenant production deployment, route `/api/run` through an external microVM/container runner (e.g., Firecracker, gVisor, or nsjail).
- **Optional Gemini AI**: Keep `GEMINI_API_KEY` server-side only (never in client code). When unset, the entire app operates in free rule-based/static mode.
