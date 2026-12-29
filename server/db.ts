import { DatabaseSync } from 'node:sqlite';
import { ensureDataDir } from './config.ts';
import { INTERVIEW_QUESTIONS, PRACTICE_PROBLEMS } from './seedData.ts';
import type { DashboardData, SupportedLanguage, UserSettings } from '../src/types.ts';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = ensureDataDir();
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDatabase(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language TEXT NOT NULL,
      code TEXT NOT NULL,
      error_count INTEGER NOT NULL DEFAULT 0,
      warning_count INTEGER NOT NULL DEFAULT 0,
      engine_summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS detected_errors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      analysis_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL,
      message TEXT NOT NULL,
      line INTEGER NOT NULL,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS fixes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      language TEXT NOT NULL,
      original_code TEXT NOT NULL,
      corrected_code TEXT NOT NULL,
      engine TEXT NOT NULL,
      modifications_count INTEGER NOT NULL DEFAULT 0,
      accepted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS practice_problems (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      topic TEXT NOT NULL,
      description TEXT NOT NULL,
      constraints TEXT NOT NULL DEFAULT '',
      examples_json TEXT NOT NULL DEFAULT '[]',
      sample_input TEXT NOT NULL,
      expected_output TEXT NOT NULL,
      hints_json TEXT NOT NULL,
      starter_code_json TEXT NOT NULL,
      solution_code_json TEXT NOT NULL DEFAULT '{}',
      test_cases_json TEXT NOT NULL,
      solution_explanation TEXT NOT NULL,
      supported_languages_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS practice_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      problem_id TEXT NOT NULL,
      language TEXT NOT NULL,
      code TEXT NOT NULL,
      passed INTEGER NOT NULL,
      passed_count INTEGER NOT NULL,
      total_count INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (problem_id) REFERENCES practice_problems(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS interview_questions (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      topic TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      title TEXT,
      question TEXT NOT NULL,
      code_context TEXT,
      options_json TEXT,
      correct_answer_index INTEGER,
      answer_explanation TEXT NOT NULL,
      sample_answer TEXT,
      constraints TEXT,
      examples_json TEXT,
      sample_input TEXT,
      expected_output TEXT,
      hints_json TEXT,
      starter_code_json TEXT,
      solution_code_json TEXT,
      test_cases_json TEXT,
      supported_languages_json TEXT
    );

    CREATE TABLE IF NOT EXISTS interview_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id TEXT NOT NULL,
      selected_index INTEGER,
      is_correct INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (question_id) REFERENCES interview_questions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      language TEXT NOT NULL,
      code_snapshot TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      language TEXT,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases created before new columns existed
  const ensureColumn = (table: string, col: string, ddl: string) => {
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!info.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl};`);
    }
  };
  ensureColumn('practice_problems', 'solution_code_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('practice_problems', 'constraints', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('practice_problems', 'examples_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('interview_questions', 'title', 'TEXT');
  ensureColumn('interview_questions', 'constraints', 'TEXT');
  ensureColumn('interview_questions', 'examples_json', 'TEXT');
  ensureColumn('interview_questions', 'sample_input', 'TEXT');
  ensureColumn('interview_questions', 'expected_output', 'TEXT');
  ensureColumn('interview_questions', 'hints_json', 'TEXT');
  ensureColumn('interview_questions', 'starter_code_json', 'TEXT');
  ensureColumn('interview_questions', 'solution_code_json', 'TEXT');
  ensureColumn('interview_questions', 'test_cases_json', 'TEXT');
  ensureColumn('interview_questions', 'supported_languages_json', 'TEXT');
}

function seedDatabase(db: DatabaseSync): void {
  const upsertProblem = db.prepare(`
    INSERT INTO practice_problems (
      id, title, difficulty, topic, description, constraints, examples_json,
      sample_input, expected_output, hints_json, starter_code_json, solution_code_json,
      test_cases_json, solution_explanation, supported_languages_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      difficulty = excluded.difficulty,
      topic = excluded.topic,
      description = excluded.description,
      constraints = excluded.constraints,
      examples_json = excluded.examples_json,
      sample_input = excluded.sample_input,
      expected_output = excluded.expected_output,
      hints_json = excluded.hints_json,
      starter_code_json = excluded.starter_code_json,
      solution_code_json = excluded.solution_code_json,
      test_cases_json = excluded.test_cases_json,
      solution_explanation = excluded.solution_explanation,
      supported_languages_json = excluded.supported_languages_json
  `);

  const upsertQuestion = db.prepare(`
    INSERT INTO interview_questions (
      id, kind, topic, difficulty, title, question, code_context, options_json,
      correct_answer_index, answer_explanation, sample_answer,
      constraints, examples_json, sample_input, expected_output,
      hints_json, starter_code_json, solution_code_json, test_cases_json, supported_languages_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      kind = excluded.kind,
      topic = excluded.topic,
      difficulty = excluded.difficulty,
      title = excluded.title,
      question = excluded.question,
      code_context = excluded.code_context,
      options_json = excluded.options_json,
      correct_answer_index = excluded.correct_answer_index,
      answer_explanation = excluded.answer_explanation,
      sample_answer = excluded.sample_answer,
      constraints = excluded.constraints,
      examples_json = excluded.examples_json,
      sample_input = excluded.sample_input,
      expected_output = excluded.expected_output,
      hints_json = excluded.hints_json,
      starter_code_json = excluded.starter_code_json,
      solution_code_json = excluded.solution_code_json,
      test_cases_json = excluded.test_cases_json,
      supported_languages_json = excluded.supported_languages_json
  `);

  db.exec('BEGIN TRANSACTION;');
  try {
    for (const p of PRACTICE_PROBLEMS) {
      upsertProblem.run(
        p.id,
        p.title,
        p.difficulty,
        p.topic,
        p.description,
        p.constraints,
        JSON.stringify(p.examples),
        p.sampleInput,
        p.expectedOutput,
        JSON.stringify(p.hints),
        JSON.stringify(p.starterCode),
        JSON.stringify(p.solutionCode),
        JSON.stringify(p.testCases),
        p.solutionExplanation,
        JSON.stringify(p.supportedLanguages),
      );
    }

    for (const q of INTERVIEW_QUESTIONS) {
      const isChallenge = q.kind === 'coding_challenge';
      const codeContext = q.kind !== 'technical' ? q.codeContext ?? null : null;
      const optionsJson = q.kind !== 'technical' && q.options ? JSON.stringify(q.options) : null;
      const correctAnswerIndex = q.kind !== 'technical' ? q.correctAnswerIndex ?? null : null;
      const sampleAnswer = q.kind !== 'mcq' ? q.sampleAnswer ?? null : null;
      upsertQuestion.run(
        q.id,
        q.kind,
        q.topic,
        q.difficulty,
        isChallenge ? q.title ?? null : null,
        q.question,
        codeContext,
        optionsJson,
        correctAnswerIndex,
        q.answerExplanation,
        sampleAnswer,
        isChallenge ? q.constraints ?? null : null,
        isChallenge && q.examples ? JSON.stringify(q.examples) : null,
        isChallenge ? q.sampleInput ?? null : null,
        isChallenge ? q.expectedOutput ?? null : null,
        isChallenge && q.hints ? JSON.stringify(q.hints) : null,
        isChallenge && q.starterCode ? JSON.stringify(q.starterCode) : null,
        isChallenge && q.solutionCode ? JSON.stringify(q.solutionCode) : null,
        isChallenge && q.testCases ? JSON.stringify(q.testCases) : null,
        isChallenge && q.supportedLanguages ? JSON.stringify(q.supportedLanguages) : null,
      );
    }
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const defaultSettings: UserSettings = {
    theme: 'dark',
    defaultLanguage: 'python',
    editorFontSize: 14,
    editorTabSize: 4,
    preferredEngine: 'free',
    wordWrap: true,
  };
  const insertSetting = db.prepare(`INSERT OR IGNORE INTO user_settings (key, value) VALUES (?, ?)`);
  for (const [k, v] of Object.entries(defaultSettings)) {
    insertSetting.run(k, JSON.stringify(v));
  }
}

export function logActivity(action: string, language: string | null, summary: string): void {
  const db = getDb();
  db.prepare(`INSERT INTO activity_log (action, language, summary) VALUES (?, ?, ?)`).run(
    action,
    language,
    summary,
  );
}

export function recordAnalysis(params: {
  language: SupportedLanguage;
  code: string;
  errorCount: number;
  warningCount: number;
  engineSummary: string;
  errors: Array<{ category: string; severity: string; message: string; line: number }>;
}): number {
  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO analyses (language, code, error_count, warning_count, engine_summary)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(params.language, params.code, params.errorCount, params.warningCount, params.engineSummary);

  const analysisId = Number(result.lastInsertRowid);
  const insertErr = db.prepare(
    `INSERT INTO detected_errors (analysis_id, category, severity, message, line)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const e of params.errors) {
    insertErr.run(analysisId, e.category, e.severity, e.message, e.line);
  }
  logActivity(
    'analyze',
    params.language,
    params.errorCount > 0
      ? `Analyzed ${params.language} snippet — found ${params.errorCount} error(s), ${params.warningCount} warning(s)`
      : `Analyzed ${params.language} snippet — no errors found`,
  );
  return analysisId;
}

export function recordFixSuggestion(params: {
  language: SupportedLanguage;
  originalCode: string;
  correctedCode: string;
  engine: string;
  modificationsCount: number;
}): number {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO fixes (language, original_code, corrected_code, engine, modifications_count, accepted)
       VALUES (?, ?, ?, ?, ?, 0)`,
    )
    .run(params.language, params.originalCode, params.correctedCode, params.engine, params.modificationsCount);
  logActivity('fix_generated', params.language, `Generated ${params.modificationsCount} suggested fix(es) via ${params.engine}`);
  return Number(res.lastInsertRowid);
}

export function acceptFix(fixId: number): boolean {
  const db = getDb();
  const row = db.prepare(`SELECT id, language FROM fixes WHERE id = ?`).get(fixId) as
    | { id: number; language: string }
    | undefined;
  if (!row) return false;
  db.prepare(`UPDATE fixes SET accepted = 1 WHERE id = ?`).run(fixId);
  logActivity('fix_accepted', row.language, `Accepted suggested fix for ${row.language} code`);
  return true;
}

export function getSettings(): UserSettings {
  const db = getDb();
  const rows = db.prepare(`SELECT key, value FROM user_settings`).all() as Array<{ key: string; value: string }>;
  const settings: UserSettings = {
    theme: 'dark',
    defaultLanguage: 'python',
    editorFontSize: 14,
    editorTabSize: 4,
    preferredEngine: 'free',
    wordWrap: true,
  };
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value);
      if (row.key in settings) {
        (settings as unknown as Record<string, unknown>)[row.key] = parsed;
      }
    } catch {
      // Ignore malformed stored value
    }
  }
  return settings;
}

export function updateSettings(partial: Partial<UserSettings>): UserSettings {
  const db = getDb();
  const upsert = db.prepare(
    `INSERT INTO user_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  );
  for (const [k, v] of Object.entries(partial)) {
    if (v !== undefined) {
      upsert.run(k, JSON.stringify(v));
    }
  }
  return getSettings();
}

export function getDashboardData(): DashboardData {
  const db = getDb();

  const totalAnalyzed = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM analyses`).get() as { c: number }).c,
  );
  const errorsDetected = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM detected_errors WHERE severity = 'error'`).get() as { c: number }).c,
  );
  const errorsFixed = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM fixes WHERE accepted = 1`).get() as { c: number }).c,
  );
  const totalPracticeProblems = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM practice_problems`).get() as { c: number }).c,
  );
  const practiceCompleted = Number(
    (db.prepare(`SELECT COUNT(DISTINCT problem_id) AS c FROM practice_submissions WHERE passed = 1`).get() as { c: number }).c,
  );
  const practiceTotalAttempts = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM practice_submissions`).get() as { c: number }).c,
  );
  const practicePassedAttempts = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM practice_submissions WHERE passed = 1`).get() as { c: number }).c,
  );
  const interviewAttempted = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM interview_attempts`).get() as { c: number }).c,
  );
  const interviewCorrect = Number(
    (db.prepare(`SELECT COUNT(*) AS c FROM interview_attempts WHERE is_correct = 1`).get() as { c: number }).c,
  );

  const languageUsage = db
    .prepare(
      `SELECT language, COUNT(*) AS count
       FROM analyses
       GROUP BY language
       ORDER BY count DESC`,
    )
    .all() as Array<{ language: string; count: number }>;

  const errorCategories = db
    .prepare(
      `SELECT category, COUNT(*) AS count
       FROM detected_errors
       GROUP BY category
       ORDER BY count DESC
       LIMIT 8`,
    )
    .all() as Array<{ category: string; count: number }>;

  const recentActivity = db
    .prepare(
      `SELECT id, action, language, summary, created_at AS createdAt
       FROM activity_log
       ORDER BY id DESC
       LIMIT 12`,
    )
    .all() as Array<{
    id: number;
    action: string;
    language: string | null;
    summary: string;
    createdAt: string;
  }>;

  // Build real 7-day timeline from SQLite rows
  const days: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }

  const analyzeByDay = db
    .prepare(`SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM analyses GROUP BY d`)
    .all() as Array<{ d: string; c: number }>;
  const fixByDay = db
    .prepare(`SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM fixes WHERE accepted = 1 GROUP BY d`)
    .all() as Array<{ d: string; c: number }>;
  const practiceByDay = db
    .prepare(`SELECT substr(created_at, 1, 10) AS d, COUNT(*) AS c FROM practice_submissions GROUP BY d`)
    .all() as Array<{ d: string; c: number }>;

  const aMap = new Map(analyzeByDay.map((r) => [r.d, Number(r.c)]));
  const fMap = new Map(fixByDay.map((r) => [r.d, Number(r.c)]));
  const pMap = new Map(practiceByDay.map((r) => [r.d, Number(r.c)]));

  const activityTimeline = days.map((date) => ({
    date: date.slice(5),
    analyses: aMap.get(date) || 0,
    fixes: fMap.get(date) || 0,
    practice: pMap.get(date) || 0,
  }));

  const diffs: Array<'Beginner' | 'Intermediate' | 'Advanced'> = ['Beginner', 'Intermediate', 'Advanced'];
  const practiceByDifficulty = diffs.map((difficulty) => {
    const total = Number(
      (db.prepare(`SELECT COUNT(*) AS c FROM practice_problems WHERE difficulty = ?`).get(difficulty) as { c: number }).c,
    );
    const solved = Number(
      (
        db
          .prepare(
            `SELECT COUNT(DISTINCT s.problem_id) AS c
             FROM practice_submissions s
             JOIN practice_problems p ON p.id = s.problem_id
             WHERE p.difficulty = ? AND s.passed = 1`,
          )
          .get(difficulty) as { c: number }
      ).c,
    );
    const attempts = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c
             FROM practice_submissions s
             JOIN practice_problems p ON p.id = s.problem_id
             WHERE p.difficulty = ?`,
          )
          .get(difficulty) as { c: number }
      ).c,
    );
    const passed = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS c
             FROM practice_submissions s
             JOIN practice_problems p ON p.id = s.problem_id
             WHERE p.difficulty = ? AND s.passed = 1`,
          )
          .get(difficulty) as { c: number }
      ).c,
    );
    return {
      difficulty,
      solved,
      total,
      accuracy: attempts > 0 ? Math.round((passed / attempts) * 100) : 0,
    };
  });

  return {
    stats: {
      totalAnalyzed,
      errorsDetected,
      errorsFixed,
      practiceCompleted,
      totalPracticeProblems,
      practiceAccuracy: practiceTotalAttempts > 0 ? Math.round((practicePassedAttempts / practiceTotalAttempts) * 100) : 0,
      interviewAttempted,
      interviewAccuracy: interviewAttempted > 0 ? Math.round((interviewCorrect / interviewAttempted) * 100) : 0,
    },
    languageUsage,
    errorCategories,
    recentActivity,
    activityTimeline,
    practiceByDifficulty,
  };
}

export function clearUserHistory(): void {
  const db = getDb();
  db.exec(`
    DELETE FROM detected_errors;
    DELETE FROM analyses;
    DELETE FROM fixes;
    DELETE FROM practice_submissions;
    DELETE FROM interview_attempts;
    DELETE FROM chat_messages;
    DELETE FROM chat_sessions;
    DELETE FROM activity_log;
  `);
}
