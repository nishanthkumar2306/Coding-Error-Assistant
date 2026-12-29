import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import { analyzeCode } from './analyzers.ts';
import { handleDebugChat } from './chat.ts';
import { getCapabilities } from './config.ts';
import {
  acceptFix,
  clearUserHistory,
  getDashboardData,
  getDb,
  getSettings,
  logActivity,
  recordAnalysis,
  recordFixSuggestion,
  updateSettings,
} from './db.ts';
import { explainCode } from './explainer.ts';
import { suggestCodeFix } from './fixer.ts';
import { executeCodeSafely } from './sandbox.ts';
import type { InterviewQuestion, PracticeProblem, PracticeSubmissionResult, PracticeTestCase, SupportedLanguage } from '../src/types.ts';

export const apiRouter = express.Router();

const LanguageSchema = z.enum(['python', 'javascript', 'c', 'cpp', 'java', 'r']);
const EngineSchema = z.enum(['free', 'gemini']).optional();
const CodeSchema = z.string().max(100_000, 'Code exceeds 100KB limit');

const AnalyzeBodySchema = z.object({
  code: CodeSchema.refine((s) => s.trim().length > 0, 'Code cannot be empty'),
  language: LanguageSchema,
});

const RunBodySchema = z.object({
  code: CodeSchema.refine((s) => s.trim().length > 0, 'Code cannot be empty'),
  language: LanguageSchema,
  stdin: z.string().max(32_000).optional().default(''),
});

const FixBodySchema = z.object({
  code: CodeSchema.refine((s) => s.trim().length > 0, 'Code cannot be empty'),
  language: LanguageSchema,
  preferredEngine: EngineSchema,
});

const AcceptFixSchema = z.object({
  fixId: z.number().int().positive(),
});

const ExplainBodySchema = z.object({
  code: CodeSchema.refine((s) => s.trim().length > 0, 'Code cannot be empty'),
  language: LanguageSchema,
  preferredEngine: EngineSchema,
});

const ChatBodySchema = z.object({
  sessionId: z.number().int().positive().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(4000),
  code: CodeSchema.optional().default(''),
  language: LanguageSchema,
  preferredEngine: EngineSchema,
});

const PracticeSubmitSchema = z.object({
  problemId: z.string().min(1).max(128),
  language: LanguageSchema,
  code: CodeSchema.refine((s) => s.trim().length > 0, 'Solution code cannot be empty'),
});

const InterviewAttemptSchema = z.object({
  questionId: z.string().min(1).max(128),
  selectedIndex: z.number().int().min(0).max(10).nullable().optional(),
  selfMarkedCorrect: z.boolean().optional(),
});

const SettingsSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  defaultLanguage: LanguageSchema.optional(),
  editorFontSize: z.number().int().min(11).max(24).optional(),
  editorTabSize: z.number().int().min(2).max(8).optional(),
  preferredEngine: z.enum(['free', 'gemini']).optional(),
  wordWrap: z.boolean().optional(),
});

function validationError(res: Response, parsed: { error: z.ZodError }) {
  return res.status(400).json({
    error: 'Validation error',
    details: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
  });
}

function normalizeOutput(text: string): string {
  return text.replace(/\r\n/g, '\n').trim();
}

apiRouter.get('/capabilities', (_req: Request, res: Response) => {
  res.json(getCapabilities());
});

apiRouter.post('/analyze', async (req: Request, res: Response) => {
  const parsed = AnalyzeBodySchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const result = await analyzeCode(parsed.data.code, parsed.data.language);
    const analysisId = recordAnalysis({
      language: parsed.data.language,
      code: parsed.data.code,
      errorCount: result.errorCount,
      warningCount: result.warningCount,
      engineSummary: result.engineSummary,
      errors: result.errors.map((e) => ({
        category: e.category,
        severity: e.severity,
        message: e.message,
        line: e.line,
      })),
    });
    res.json({
      analysisId,
      analyzedAt: new Date().toISOString(),
      ...result,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Analysis failed' });
  }
});

apiRouter.post('/run', async (req: Request, res: Response) => {
  const parsed = RunBodySchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const result = await executeCodeSafely(parsed.data.language, parsed.data.code, parsed.data.stdin);
    logActivity(
      'run',
      parsed.data.language,
      result.blockedReason
        ? `Blocked unsafe/unsupported ${parsed.data.language} execution`
        : result.timedOut
        ? `Execution timed out for ${parsed.data.language}`
        : `Ran ${parsed.data.language} program (exit ${result.exitCode ?? 'null'}, ${result.durationMs}ms)`,
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Execution failed' });
  }
});

apiRouter.post('/fix', async (req: Request, res: Response) => {
  const parsed = FixBodySchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const settings = getSettings();
    const preferredEngine = parsed.data.preferredEngine ?? settings.preferredEngine;
    const fix = await suggestCodeFix({
      code: parsed.data.code,
      language: parsed.data.language,
      preferredEngine,
    });
    const fixId = fix.hasChanges
      ? recordFixSuggestion({
          language: parsed.data.language,
          originalCode: fix.originalCode,
          correctedCode: fix.correctedCode,
          engine: fix.engine,
          modificationsCount: fix.modifications.length,
        })
      : null;
    res.json({ fixId, ...fix });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Fix generation failed' });
  }
});

apiRouter.post('/fix/accept', (req: Request, res: Response) => {
  const parsed = AcceptFixSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  const ok = acceptFix(parsed.data.fixId);
  if (!ok) return res.status(404).json({ error: 'Fix record not found' });
  res.json({ accepted: true, fixId: parsed.data.fixId });
});

apiRouter.post('/explain', async (req: Request, res: Response) => {
  const parsed = ExplainBodySchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const settings = getSettings();
    const result = await explainCode({
      code: parsed.data.code,
      language: parsed.data.language,
      preferredEngine: parsed.data.preferredEngine ?? settings.preferredEngine,
    });
    logActivity('explain', parsed.data.language, `Generated ${parsed.data.language} code explanation (${result.engine})`);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Explanation failed' });
  }
});

apiRouter.post('/debug-chat', async (req: Request, res: Response) => {
  const parsed = ChatBodySchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  try {
    const settings = getSettings();
    const result = await handleDebugChat({
      sessionId: parsed.data.sessionId,
      message: parsed.data.message,
      code: parsed.data.code,
      language: parsed.data.language,
      preferredEngine: parsed.data.preferredEngine ?? settings.preferredEngine,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Chat failed' });
  }
});

apiRouter.get('/chat/sessions', (_req: Request, res: Response) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT s.id, s.title, s.language, s.updated_at AS updatedAt,
              (SELECT COUNT(*) FROM chat_messages m WHERE m.session_id = s.id) AS messageCount
       FROM chat_sessions s
       ORDER BY s.updated_at DESC, s.id DESC
       LIMIT 30`,
    )
    .all();
  res.json({ sessions: rows });
});

apiRouter.get('/chat/sessions/:id', (req: Request, res: Response) => {
  const sessionId = Number(req.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return res.status(400).json({ error: 'Invalid session id' });
  }
  const db = getDb();
  const session = db
    .prepare(`SELECT id, title, language, code_snapshot AS codeSnapshot, updated_at AS updatedAt FROM chat_sessions WHERE id = ?`)
    .get(sessionId);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  const messages = db
    .prepare(`SELECT id, role, content, source, created_at AS createdAt FROM chat_messages WHERE session_id = ? ORDER BY id ASC`)
    .all(sessionId);
  res.json({ session, messages });
});

apiRouter.get('/practice', (req: Request, res: Response) => {
  const db = getDb();
  const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined;
  const topic = typeof req.query.topic === 'string' ? req.query.topic : undefined;

  const rows = db.prepare(`SELECT * FROM practice_problems ORDER BY rowid ASC`).all() as Array<{
    id: string;
    title: string;
    difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
    topic: string;
    description: string;
    constraints: string;
    examples_json: string;
    sample_input: string;
    expected_output: string;
    hints_json: string;
    starter_code_json: string;
    solution_code_json: string;
    test_cases_json: string;
    solution_explanation: string;
    supported_languages_json: string;
  }>;

  const subStats = db
    .prepare(
      `SELECT problem_id,
              COUNT(*) AS attempts,
              MAX(passed) AS solved,
              MAX(passed_count) AS best_passed
       FROM practice_submissions
       GROUP BY problem_id`,
    )
    .all() as Array<{ problem_id: string; attempts: number; solved: number; best_passed: number }>;

  const statsMap = new Map(subStats.map((s) => [s.problem_id, s]));

  const problems: PracticeProblem[] = rows
    .filter((r) => (!difficulty || difficulty === 'All' || r.difficulty === difficulty) && (!topic || topic === 'All' || r.topic === topic))
    .map((r) => {
      const testCases = JSON.parse(r.test_cases_json) as PracticeTestCase[];
      const st = statsMap.get(r.id);
      return {
        id: r.id,
        title: r.title,
        difficulty: r.difficulty,
        topic: r.topic,
        description: r.description,
        constraints: r.constraints || '',
        examples: JSON.parse(r.examples_json || '[]') as Array<{ input: string; output: string; explanation?: string }>,
        sampleInput: r.sample_input,
        expectedOutput: r.expected_output,
        hints: JSON.parse(r.hints_json) as string[],
        starterCode: JSON.parse(r.starter_code_json) as Record<SupportedLanguage, string>,
        solutionCode: JSON.parse(r.solution_code_json || '{}') as Record<SupportedLanguage, string>,
        solutionExplanation: r.solution_explanation,
        testCaseCount: testCases.length,
        supportedLanguages: JSON.parse(r.supported_languages_json) as SupportedLanguage[],
        solved: Boolean(st?.solved),
        attempts: Number(st?.attempts || 0),
        bestPassedCount: Number(st?.best_passed || 0),
      };
    });

  const topics = Array.from(new Set(rows.map((r) => r.topic))).sort();
  res.json({ problems, topics });
});

apiRouter.post('/practice/submit', async (req: Request, res: Response) => {
  const parsed = PracticeSubmitSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const db = getDb();
  const row = db.prepare(`SELECT * FROM practice_problems WHERE id = ?`).get(parsed.data.problemId) as
    | {
        id: string;
        title: string;
        test_cases_json: string;
        solution_explanation: string;
      }
    | undefined;
  if (!row) return res.status(404).json({ error: 'Practice problem not found' });

  const testCases = JSON.parse(row.test_cases_json) as PracticeTestCase[];
  const results: PracticeSubmissionResult['testResults'] = [];
  let passedCount = 0;

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    const run = await executeCodeSafely(parsed.data.language, parsed.data.code, tc.input);
    if (!run.executed) {
      return res.status(400).json({ error: run.blockedReason || 'Execution unavailable for this language.' });
    }
    const actual = normalizeOutput(run.stdout);
    const expected = normalizeOutput(tc.expectedOutput);
    const ok = run.exitCode === 0 && !run.timedOut && actual === expected;
    if (ok) passedCount++;
    results.push({
      index: i + 1,
      isHidden: Boolean(tc.isHidden),
      input: tc.isHidden ? '(hidden test input)' : tc.input,
      expectedOutput: tc.isHidden ? '(hidden)' : expected,
      actualOutput: tc.isHidden && ok ? '(matched)' : actual,
      stderr: run.stderr.slice(0, 600),
      passed: ok,
      timedOut: run.timedOut,
    });
  }

  const allPassed = passedCount === testCases.length;
  db.prepare(
    `INSERT INTO practice_submissions (problem_id, language, code, passed, passed_count, total_count)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(row.id, parsed.data.language, parsed.data.code, allPassed ? 1 : 0, passedCount, testCases.length);

  logActivity(
    'practice',
    parsed.data.language,
    `${allPassed ? 'Solved' : 'Attempted'} "${row.title}" (${passedCount}/${testCases.length} tests passed)`,
  );

  const response: PracticeSubmissionResult = {
    problemId: row.id,
    language: parsed.data.language,
    passed: allPassed,
    passedCount,
    totalCount: testCases.length,
    testResults: results,
    solutionExplanation: allPassed ? row.solution_explanation : undefined,
  };
  res.json(response);
});

apiRouter.get('/interview', (req: Request, res: Response) => {
  const db = getDb();
  const topic = typeof req.query.topic === 'string' ? req.query.topic : undefined;
  const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined;
  const kind = typeof req.query.kind === 'string' ? req.query.kind : undefined;

  const rows = db.prepare(`SELECT * FROM interview_questions ORDER BY rowid ASC`).all() as Array<{
    id: string;
    kind: InterviewQuestion['kind'];
    topic: string;
    difficulty: InterviewQuestion['difficulty'];
    title: string | null;
    question: string;
    code_context: string | null;
    options_json: string | null;
    correct_answer_index: number | null;
    answer_explanation: string;
    sample_answer: string | null;
    constraints: string | null;
    examples_json: string | null;
    sample_input: string | null;
    expected_output: string | null;
    hints_json: string | null;
    starter_code_json: string | null;
    solution_code_json: string | null;
    test_cases_json: string | null;
    supported_languages_json: string | null;
  }>;

  const attempts = db
    .prepare(
      `SELECT question_id, is_correct
       FROM interview_attempts
       WHERE id IN (SELECT MAX(id) FROM interview_attempts GROUP BY question_id)`,
    )
    .all() as Array<{ question_id: string; is_correct: number }>;
  const attemptMap = new Map(attempts.map((a) => [a.question_id, Boolean(a.is_correct)]));

  const questions: InterviewQuestion[] = rows
    .filter(
      (r) =>
        (!topic || topic === 'All' || r.topic === topic) &&
        (!difficulty || difficulty === 'All' || r.difficulty === difficulty) &&
        (!kind || kind === 'All' || r.kind === kind),
    )
    .map((r) => {
      const tcs = r.test_cases_json ? (JSON.parse(r.test_cases_json) as PracticeTestCase[]) : undefined;
      return {
        id: r.id,
        kind: r.kind,
        topic: r.topic,
        difficulty: r.difficulty,
        title: r.title ?? undefined,
        question: r.question,
        codeContext: r.code_context ?? undefined,
        options: r.options_json ? (JSON.parse(r.options_json) as string[]) : undefined,
        correctAnswerIndex: r.correct_answer_index ?? undefined,
        answerExplanation: r.answer_explanation,
        sampleAnswer: r.sample_answer ?? undefined,
        constraints: r.constraints ?? undefined,
        examples: r.examples_json
          ? (JSON.parse(r.examples_json) as Array<{ input: string; output: string; explanation?: string }>)
          : undefined,
        sampleInput: r.sample_input ?? undefined,
        expectedOutput: r.expected_output ?? undefined,
        hints: r.hints_json ? (JSON.parse(r.hints_json) as string[]) : undefined,
        starterCode: r.starter_code_json
          ? (JSON.parse(r.starter_code_json) as Record<SupportedLanguage, string>)
          : undefined,
        solutionCode: r.solution_code_json
          ? (JSON.parse(r.solution_code_json) as Record<SupportedLanguage, string>)
          : undefined,
        testCaseCount: tcs ? tcs.length : undefined,
        supportedLanguages: r.supported_languages_json
          ? (JSON.parse(r.supported_languages_json) as SupportedLanguage[])
          : undefined,
        attempted: attemptMap.has(r.id),
        lastCorrect: attemptMap.has(r.id) ? attemptMap.get(r.id)! : null,
      };
    });

  const topics = Array.from(new Set(rows.map((r) => r.topic))).sort();
  res.json({ questions, topics });
});

apiRouter.post('/interview/submit', async (req: Request, res: Response) => {
  const parsed = PracticeSubmitSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const db = getDb();
  const row = db
    .prepare(`SELECT id, title, topic, test_cases_json, answer_explanation FROM interview_questions WHERE id = ? AND kind = 'coding_challenge'`)
    .get(parsed.data.problemId) as
    | { id: string; title: string | null; topic: string; test_cases_json: string | null; answer_explanation: string }
    | undefined;
  if (!row || !row.test_cases_json) {
    return res.status(404).json({ error: 'Coding challenge not found' });
  }

  const testCases = JSON.parse(row.test_cases_json) as PracticeTestCase[];
  const results: PracticeSubmissionResult['testResults'] = [];
  let passedCount = 0;

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    const run = await executeCodeSafely(parsed.data.language, parsed.data.code, tc.input);
    if (!run.executed) {
      return res.status(400).json({ error: run.blockedReason || 'Execution unavailable for this language.' });
    }
    const actual = normalizeOutput(run.stdout);
    const expected = normalizeOutput(tc.expectedOutput);
    const ok = run.exitCode === 0 && !run.timedOut && actual === expected;
    if (ok) passedCount++;
    results.push({
      index: i + 1,
      isHidden: Boolean(tc.isHidden),
      input: tc.isHidden ? '(hidden test input)' : tc.input,
      expectedOutput: tc.isHidden ? '(hidden)' : expected,
      actualOutput: tc.isHidden && ok ? '(matched)' : actual,
      stderr: run.stderr.slice(0, 600),
      passed: ok,
      timedOut: run.timedOut,
    });
  }

  const allPassed = passedCount === testCases.length;
  db.prepare(`INSERT INTO interview_attempts (question_id, selected_index, is_correct) VALUES (?, NULL, ?)`).run(
    row.id,
    allPassed ? 1 : 0,
  );
  logActivity(
    'interview',
    parsed.data.language,
    `${allPassed ? 'Solved' : 'Attempted'} challenge "${row.title || row.id}" (${passedCount}/${testCases.length})`,
  );

  const response: PracticeSubmissionResult = {
    problemId: row.id,
    language: parsed.data.language,
    passed: allPassed,
    passedCount,
    totalCount: testCases.length,
    testResults: results,
    solutionExplanation: allPassed ? row.answer_explanation : undefined,
  };
  res.json(response);
});

apiRouter.post('/interview/attempt', (req: Request, res: Response) => {
  const parsed = InterviewAttemptSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);

  const db = getDb();
  const q = db
    .prepare(`SELECT id, kind, topic, correct_answer_index, answer_explanation, sample_answer FROM interview_questions WHERE id = ?`)
    .get(parsed.data.questionId) as
    | {
        id: string;
        kind: string;
        topic: string;
        correct_answer_index: number | null;
        answer_explanation: string;
        sample_answer: string | null;
      }
    | undefined;
  if (!q) return res.status(404).json({ error: 'Interview question not found' });

  let isCorrect = false;
  if (q.kind === 'mcq') {
    if (parsed.data.selectedIndex === undefined || parsed.data.selectedIndex === null) {
      return res.status(400).json({ error: 'selectedIndex is required for MCQ questions' });
    }
    isCorrect = parsed.data.selectedIndex === q.correct_answer_index;
  } else {
    isCorrect = Boolean(parsed.data.selfMarkedCorrect);
  }

  db.prepare(`INSERT INTO interview_attempts (question_id, selected_index, is_correct) VALUES (?, ?, ?)`).run(
    q.id,
    parsed.data.selectedIndex ?? null,
    isCorrect ? 1 : 0,
  );
  logActivity('interview', q.topic, `${isCorrect ? 'Mastered' : 'Reviewed'} ${q.topic} interview question`);

  res.json({
    questionId: q.id,
    isCorrect,
    correctAnswerIndex: q.correct_answer_index,
    answerExplanation: q.answer_explanation,
    sampleAnswer: q.sample_answer,
  });
});

apiRouter.get('/dashboard', (_req: Request, res: Response) => {
  res.json(getDashboardData());
});

apiRouter.get('/settings', (_req: Request, res: Response) => {
  res.json(getSettings());
});

apiRouter.put('/settings', (req: Request, res: Response) => {
  const parsed = SettingsSchema.safeParse(req.body);
  if (!parsed.success) return validationError(res, parsed);
  const updated = updateSettings(parsed.data);
  res.json(updated);
});

apiRouter.delete('/history', (_req: Request, res: Response) => {
  clearUserHistory();
  res.json({ cleared: true });
});
