import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  EyeOff,
  HelpCircle,
  Loader2,
  Play,
  RotateCcw,
  Search,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CodeSurface } from '../components/CodeSurface';
import { api } from '../lib/api';
import { LANGUAGE_LABELS } from '../lib/samples';
import type {
  InterviewQuestion,
  PracticeSubmissionResult,
  SupportedLanguage,
  UserSettings,
} from '../types';

interface InterviewPageProps {
  settings: UserSettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onActivityChange: () => void;
}

const PAGE_SIZE = 12;

export function InterviewPage({ settings, onNotify, onActivityChange }: InterviewPageProps) {
  const [questions, setQuestions] = useState<InterviewQuestion[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [topic, setTopic] = useState('All');
  const [difficulty, setDifficulty] = useState('All');
  const [kind, setKind] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [revealed, setRevealed] = useState<Record<string, { isCorrect: boolean; explanation: string; sampleAnswer: string | null }>>({});
  const [revealedSolutions, setRevealedSolutions] = useState<Record<string, boolean>>({});
  const [revealedHints, setRevealedHints] = useState<Record<string, boolean>>({});

  // Single active coding challenge editor so pagination stays lightweight
  const [activeChallengeId, setActiveChallengeId] = useState<string | null>(null);
  const [challengeLang, setChallengeLang] = useState<Record<string, SupportedLanguage>>({});
  const [challengeCode, setChallengeCode] = useState<Record<string, string>>({});
  const [challengeResults, setChallengeResults] = useState<Record<string, PracticeSubmissionResult>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);

  const loadQuestions = async () => {
    setLoading(true);
    try {
      const res = await api.getInterview({ topic, difficulty, kind });
      setQuestions(res.questions);
      setTopics(res.topics);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load interview questions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    setActiveChallengeId(null);
    loadQuestions();
  }, [topic, difficulty, kind]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const filteredQuestions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return questions;
    return questions.filter(
      (item) =>
        item.question.toLowerCase().includes(q) ||
        (item.title || '').toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.difficulty.toLowerCase().includes(q),
    );
  }, [questions, search]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedQuestions = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredQuestions.slice(start, start + PAGE_SIZE);
  }, [filteredQuestions, safePage]);

  const handleSubmitMcq = async (q: InterviewQuestion, idx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [q.id]: idx }));
    try {
      const res = await api.attemptInterview({ questionId: q.id, selectedIndex: idx });
      setRevealed((prev) => ({
        ...prev,
        [q.id]: {
          isCorrect: res.isCorrect,
          explanation: res.answerExplanation,
          sampleAnswer: res.sampleAnswer,
        },
      }));
      onActivityChange();
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? { ...item, attempted: true, lastCorrect: res.isCorrect } : item)),
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not record attempt');
    }
  };

  const handleMarkConceptual = async (q: InterviewQuestion, mastered: boolean) => {
    try {
      const res = await api.attemptInterview({ questionId: q.id, selfMarkedCorrect: mastered });
      setRevealed((prev) => ({
        ...prev,
        [q.id]: {
          isCorrect: res.isCorrect,
          explanation: res.answerExplanation,
          sampleAnswer: res.sampleAnswer,
        },
      }));
      onActivityChange();
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? { ...item, attempted: true, lastCorrect: res.isCorrect } : item)),
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not record review');
    }
  };

  const getChallengeLang = (q: InterviewQuestion): SupportedLanguage => {
    const saved = challengeLang[q.id];
    const supported = q.supportedLanguages && q.supportedLanguages.length > 0 ? q.supportedLanguages : ['python' as SupportedLanguage];
    if (saved && supported.includes(saved)) return saved;
    return supported.includes('python') ? 'python' : supported[0];
  };

  const getCodeKey = (id: string, lang: SupportedLanguage) => `${id}::${lang}`;

  const handleToggleEditor = (q: InterviewQuestion) => {
    if (activeChallengeId === q.id) {
      setActiveChallengeId(null);
      return;
    }
    const lang = getChallengeLang(q);
    const key = getCodeKey(q.id, lang);
    setChallengeLang((prev) => ({ ...prev, [q.id]: lang }));
    setChallengeCode((prev) => (key in prev ? prev : { ...prev, [key]: q.starterCode?.[lang] || '' }));
    setActiveChallengeId(q.id);
  };

  const handleChallengeLangChange = (q: InterviewQuestion, nextLang: SupportedLanguage) => {
    const key = getCodeKey(q.id, nextLang);
    setChallengeLang((prev) => ({ ...prev, [q.id]: nextLang }));
    setChallengeCode((prev) => (key in prev ? prev : { ...prev, [key]: q.starterCode?.[nextLang] || '' }));
  };

  const handleResetChallengeStarter = (q: InterviewQuestion) => {
    const lang = getChallengeLang(q);
    const key = getCodeKey(q.id, lang);
    setChallengeCode((prev) => ({ ...prev, [key]: q.starterCode?.[lang] || '' }));
    setChallengeResults((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });
    onNotify('info', `Reset editor to starter code for "${q.title || q.question}".`);
  };

  const handleSubmitChallenge = async (q: InterviewQuestion) => {
    if (submittingId) return;
    const lang = getChallengeLang(q);
    const key = getCodeKey(q.id, lang);
    const code = challengeCode[key] ?? q.starterCode?.[lang] ?? '';
    if (!code.trim()) {
      onNotify('error', 'Please enter your solution before submitting.');
      return;
    }
    setSubmittingId(q.id);
    try {
      const res = await api.submitInterviewChallenge(q.id, lang, code);
      setChallengeResults((prev) => ({ ...prev, [q.id]: res }));
      setQuestions((prev) =>
        prev.map((item) => (item.id === q.id ? { ...item, attempted: true, lastCorrect: res.passed } : item)),
      );
      onActivityChange();
      onNotify(
        res.passed ? 'success' : 'info',
        res.passed
          ? `All ${res.totalCount} test cases passed!`
          : `${res.passedCount} of ${res.totalCount} test cases passed.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Challenge submission failed');
    } finally {
      setSubmittingId(null);
    }
  };

  const PaginationBar = () =>
    filteredQuestions.length > 0 ? (
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
        <span className="tabular-nums">
          {filteredQuestions.length} items · Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredQuestions.length)} · Page {safePage} of {totalPages}
        </span>
        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                setActiveChallengeId(null);
              }}
              disabled={safePage <= 1}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              onClick={() => {
                setPage((p) => Math.min(totalPages, p + 1));
                setActiveChallengeId(null);
              }}
              disabled={safePage >= totalPages}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Interview Preparation
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Practice MCQs, technical Q&A, and interactive coding challenges across Python, JavaScript, Java, C, C++, R, OOP, and DSA.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search questions..."
              aria-label="Search interview questions"
              className="h-9 pl-8 pr-3 w-48 sm:w-52 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            aria-label="Filter by question type"
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="All">All Types</option>
            <option value="mcq">MCQs</option>
            <option value="technical">Technical Q&A</option>
            <option value="coding_challenge">Coding Challenges</option>
          </select>
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Filter by topic"
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="All">All Topics</option>
            {topics.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value)}
            aria-label="Filter by difficulty"
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            {['All', 'Beginner', 'Intermediate', 'Advanced'].map((d) => (
              <option key={d} value={d}>{d === 'All' ? 'All Levels' : d}</option>
            ))}
          </select>
        </div>
      </div>

      {!loading && filteredQuestions.length > 0 && <PaginationBar />}

      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
      ) : filteredQuestions.length === 0 ? (
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-500 dark:text-slate-400">
          No questions match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {pagedQuestions.map((q) => {
            const rev = revealed[q.id];
            const chosen = selectedAnswers[q.id];
            const isCodingChallenge = q.kind === 'coding_challenge';
            const isEditorOpen = activeChallengeId === q.id;
            const activeLang = getChallengeLang(q);
            const codeKey = getCodeKey(q.id, activeLang);
            const currentCode = challengeCode[codeKey] ?? q.starterCode?.[activeLang] ?? '';
            const cResult = challengeResults[q.id];
            const showSol = Boolean(revealedSolutions[q.id]);
            const showHints = Boolean(revealedHints[q.id]);
            const supportedLangs = q.supportedLanguages && q.supportedLanguages.length > 0 ? q.supportedLanguages : (['python'] as SupportedLanguage[]);

            return (
              <article key={q.id} className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {q.topic} · {q.difficulty} · {q.kind === 'mcq' ? 'MCQ' : q.kind === 'technical' ? 'Technical Q&A' : `Coding Challenge${q.testCaseCount ? ` · ${q.testCaseCount} tests` : ''}`}
                  </span>
                  {q.attempted && (
                    <span className={`font-medium inline-flex items-center gap-1 ${q.lastCorrect ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                      {q.lastCorrect ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {q.lastCorrect ? 'Correct / Mastered' : 'Needs Review'}
                    </span>
                  )}
                </div>

                <div>
                  {isCodingChallenge && q.title && (
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
                      {q.title}
                    </h3>
                  )}
                  <p className={isCodingChallenge && q.title ? 'text-sm text-slate-700 dark:text-slate-300 leading-relaxed' : 'text-base font-semibold text-slate-900 dark:text-slate-100'}>
                    {q.question}
                  </p>
                </div>

                {q.codeContext && (
                  <pre className="p-3.5 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs overflow-x-auto text-slate-900 dark:text-slate-100">
                    {q.codeContext}
                  </pre>
                )}

                {isCodingChallenge && q.constraints && (
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      Constraints
                    </p>
                    <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                      {q.constraints}
                    </p>
                  </div>
                )}

                {isCodingChallenge && q.examples && q.examples.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {q.examples.map((ex, idx) => (
                      <div key={idx} className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Example {idx + 1}
                        </p>
                        <div className="font-mono text-[11px] space-y-0.5 text-slate-800 dark:text-slate-200">
                          <div><span className="font-sans text-slate-500">Input: </span>{ex.input}</div>
                          <div><span className="font-sans text-slate-500">Output: </span>{ex.output}</div>
                        </div>
                        {ex.explanation && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">{ex.explanation}</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {q.kind === 'mcq' && q.options ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {q.options.map((opt, idx) => {
                      const isSelected = chosen === idx;
                      const isCorrectOption = rev && q.correctAnswerIndex === idx;
                      const isWrongSelection = rev && isSelected && !rev.isCorrect;

                      let cls = 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200';
                      if (isCorrectOption) cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200';
                      else if (isWrongSelection) cls = 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-900 dark:text-rose-200';

                      return (
                        <button
                          key={idx}
                          onClick={() => handleSubmitMcq(q, idx)}
                          className={`text-left px-4 py-2.5 text-sm rounded-lg border transition-colors ${cls}`}
                        >
                          <span className="font-mono text-xs mr-2 text-slate-400">{String.fromCharCode(65 + idx)}.</span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                ) : isCodingChallenge ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {q.starterCode && (
                        <button
                          onClick={() => handleToggleEditor(q)}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          {isEditorOpen ? 'Close Editor' : 'Open Code Editor'}
                        </button>
                      )}
                      {q.hints && q.hints.length > 0 && (
                        <button
                          onClick={() => setRevealedHints((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-blue-700 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          {showHints ? 'Hide Hints' : 'Show Hints'}
                        </button>
                      )}
                      {q.solutionCode && (
                        <button
                          onClick={() => setRevealedSolutions((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                          className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 inline-flex items-center gap-1.5"
                        >
                          {showSol ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showSol ? 'Hide Solution' : 'Reveal Solution'}
                        </button>
                      )}
                      <button
                        onClick={() =>
                          setRevealed((prev) => ({
                            ...prev,
                            [q.id]: {
                              isCorrect: true,
                              explanation: q.answerExplanation,
                              sampleAnswer: q.sampleAnswer ?? null,
                            },
                          }))
                        }
                        className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Reveal Model Answer
                      </button>
                      <button
                        onClick={() => handleMarkConceptual(q, true)}
                        className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                      >
                        Mark Mastered
                      </button>
                      <button
                        onClick={() => handleMarkConceptual(q, false)}
                        className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      >
                        Review Again Later
                      </button>
                    </div>

                    {showHints && q.hints && (
                      <ul className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1 list-disc list-inside">
                        {q.hints.map((h, i) => <li key={i}>{h}</li>)}
                      </ul>
                    )}

                    {isEditorOpen && q.starterCode && (
                      <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Language:</span>
                            <select
                              value={activeLang}
                              onChange={(e) => handleChallengeLangChange(q, e.target.value as SupportedLanguage)}
                              aria-label="Challenge language"
                              className="h-8 px-2.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                            >
                              {supportedLangs.map((l) => (
                                <option key={l} value={l}>{LANGUAGE_LABELS[l]}</option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleResetChallengeStarter(q)}
                              disabled={submittingId === q.id}
                              className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Reset to Starter Code
                            </button>
                            <button
                              onClick={() => handleSubmitChallenge(q)}
                              disabled={submittingId === q.id}
                              className="px-4 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5"
                            >
                              {submittingId === q.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                              Run & Submit Tests
                            </button>
                          </div>
                        </div>

                        <CodeSurface
                          value={currentCode}
                          onChange={(val) => setChallengeCode((prev) => ({ ...prev, [codeKey]: val }))}
                          language={activeLang}
                          theme={settings.theme}
                          fontSize={settings.editorFontSize}
                          tabSize={settings.editorTabSize}
                          wordWrap={settings.wordWrap}
                          height="240px"
                        />

                        {cResult && (
                          <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                              <span className={cResult.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                                {cResult.passed
                                  ? `Accepted — Passed ${cResult.passedCount} / ${cResult.totalCount} test cases`
                                  : `Passed ${cResult.passedCount} / ${cResult.totalCount} test cases`}
                              </span>
                            </div>
                            <div className="divide-y divide-slate-200 dark:divide-slate-800">
                              {cResult.testResults.map((tc) => (
                                <div key={tc.index} className="p-3 text-xs space-y-1">
                                  <div className="flex items-center gap-1.5 font-medium">
                                    {tc.passed ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                                    )}
                                    <span>
                                      Test {tc.index} {tc.isHidden ? '(Hidden)' : ''} — {tc.passed ? 'Passed' : tc.timedOut ? 'Timed Out' : 'Failed'}
                                    </span>
                                  </div>
                                  {!tc.isHidden && (
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] pl-5">
                                      <div><span className="font-sans text-slate-500">Input: </span>{tc.input}</div>
                                      <div><span className="font-sans text-slate-500">Expected: </span>{tc.expectedOutput}</div>
                                      <div><span className="font-sans text-slate-500">Actual: </span>{tc.actualOutput || '(empty)'}</div>
                                    </div>
                                  )}
                                  {tc.stderr && (
                                    <pre className="ml-5 p-2 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-mono text-[11px] overflow-x-auto">
                                      {tc.stderr}
                                    </pre>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {showSol && q.solutionCode && (
                      <div className="p-3.5 rounded-md bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Reference Solution ({LANGUAGE_LABELS[activeLang]})
                        </p>
                        <pre className="p-3 rounded bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
                          {q.solutionCode[activeLang] || q.solutionCode.python || 'No reference solution available for this language.'}
                        </pre>
                        {q.answerExplanation && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                            <span className="font-semibold">Approach: </span>
                            {q.answerExplanation}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() =>
                        setRevealed((prev) => ({
                          ...prev,
                          [q.id]: {
                            isCorrect: true,
                            explanation: q.answerExplanation,
                            sampleAnswer: q.sampleAnswer ?? null,
                          },
                        }))
                      }
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Reveal Model Answer
                    </button>
                    <button
                      onClick={() => handleMarkConceptual(q, true)}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      Mark Mastered
                    </button>
                    <button
                      onClick={() => handleMarkConceptual(q, false)}
                      className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                    >
                      Review Again Later
                    </button>
                  </div>
                )}

                {rev && (
                  <div className="p-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    {rev.sampleAnswer && (
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                        <span className="font-semibold">Model Answer: </span>
                        {rev.sampleAnswer}
                      </p>
                    )}
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Explanation: </span>
                      {rev.explanation}
                    </p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {!loading && filteredQuestions.length > 0 && <PaginationBar />}
    </div>
  );
}
