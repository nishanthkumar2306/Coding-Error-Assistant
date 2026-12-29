import { CheckCircle2, ChevronLeft, ChevronRight, Eye, EyeOff, FileDown, HelpCircle, Loader2, Play, RotateCcw, Search, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CodeSurface } from '../components/CodeSurface';
import { api } from '../lib/api';
import { LANGUAGE_LABELS } from '../lib/samples';
import type { PracticeProblem, PracticeSubmissionResult, SupportedLanguage, UserSettings } from '../types';

interface PracticePageProps {
  settings: UserSettings;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onActivityChange: () => void;
  onPracticeResult: (problemTitle: string, result: PracticeSubmissionResult) => void;
  onExportReport: () => void;
}

export function PracticePage({
  settings,
  onNotify,
  onActivityChange,
  onPracticeResult,
  onExportReport,
}: PracticePageProps) {
  const [problems, setProblems] = useState<PracticeProblem[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [difficulty, setDifficulty] = useState('All');
  const [topic, setTopic] = useState('All');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 15;
  const [selected, setSelected] = useState<PracticeProblem | null>(null);
  const [lang, setLang] = useState<SupportedLanguage>('python');
  const [solutionCode, setSolutionCode] = useState('');
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PracticeSubmissionResult | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProblems = async (keepSelection = true) => {
    setLoading(true);
    try {
      const res = await api.getPractice({ difficulty, topic });
      setProblems(res.problems);
      setTopics(res.topics);
      if (res.problems.length > 0) {
        const next = keepSelection && selected
          ? res.problems.find((p) => p.id === selected.id) || res.problems[0]
          : res.problems[0];
        if (!selected || next.id !== selected.id) {
          setSelected(next);
          const defaultLang = next.supportedLanguages.includes(lang) ? lang : next.supportedLanguages[0] || 'python';
          setLang(defaultLang);
          setSolutionCode(next.starterCode[defaultLang] || '');
          setResult(null);
          setShowHint(false);
          setShowSolution(false);
        } else {
          setSelected(next);
        }
      } else {
        setSelected(null);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load practice problems');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
    loadProblems(false);
  }, [difficulty, topic]);

  const filteredProblems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return problems;
    return problems.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.topic.toLowerCase().includes(q) ||
        p.difficulty.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [problems, search]);

  const totalPages = Math.max(1, Math.ceil(filteredProblems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedProblems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProblems.slice(start, start + PAGE_SIZE);
  }, [filteredProblems, safePage]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const handleSelectProblem = (p: PracticeProblem) => {
    setSelected(p);
    const nextLang = p.supportedLanguages.includes(lang) ? lang : p.supportedLanguages[0] || 'python';
    setLang(nextLang);
    setSolutionCode(p.starterCode[nextLang] || '');
    setResult(null);
    setShowHint(false);
    setShowSolution(false);
  };

  const handleLangChange = (nextLang: SupportedLanguage) => {
    setLang(nextLang);
    if (selected) {
      setSolutionCode(selected.starterCode[nextLang] || '');
    }
    setResult(null);
    setShowSolution(false);
  };

  const handleResetStarter = () => {
    if (!selected) return;
    setSolutionCode(selected.starterCode[lang] || '');
    setResult(null);
    onNotify('info', `Reset editor to starter code for "${selected.title}".`);
  };

  const handleSubmit = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await api.submitPractice(selected.id, lang, solutionCode);
      setResult(res);
      onPracticeResult(selected.title, res);
      onActivityChange();
      await loadProblems(true);
      onNotify(
        res.passed ? 'success' : 'info',
        res.passed
          ? `All ${res.totalCount} test cases passed for "${selected.title}"!`
          : `${res.passedCount} of ${res.totalCount} test cases passed.`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Coding Practice
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Solve curated exercises tested directly inside the isolated execution sandbox.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search exercises..."
              aria-label="Search practice problems"
              className="h-9 pl-8 pr-3 w-48 sm:w-56 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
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
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            aria-label="Filter by topic"
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          >
            <option value="All">All Topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
      </div>

      {loading && !selected ? (
        <div className="h-64 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      ) : !selected ? (
        <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-sm text-slate-500 dark:text-slate-400">
          No problems match the selected filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Problem list */}
          <div className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Exercises ({filteredProblems.length})</span>
              <span className="font-normal tabular-nums">
                Page {safePage} of {totalPages}
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[580px] overflow-y-auto">
              {pagedProblems.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  No exercises match &ldquo;{search}&rdquo;.
                </div>
              ) : (
                pagedProblems.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => handleSelectProblem(p)}
                    className={`w-full text-left p-4 transition-colors ${
                      selected.id === p.id
                        ? 'bg-blue-50 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{p.title}</p>
                      {p.solved && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-label="Solved" />
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {p.difficulty} · {p.topic} · {p.testCaseCount} tests
                    </p>
                  </button>
                ))
              )}
            </div>
            {totalPages > 1 && (
              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/40">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Prev
                </button>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredProblems.length)} of {filteredProblems.length}
                </span>
                <button
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={safePage >= totalPages}
                  className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 inline-flex items-center gap-1"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Workspace */}
          <div className="xl:col-span-8 space-y-4">
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selected.difficulty} · {selected.topic}
                    {selected.solved ? ' · Solved' : ''}
                  </p>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{selected.title}</h3>
                </div>
                <select
                  value={lang}
                  onChange={(e) => handleLangChange(e.target.value as SupportedLanguage)}
                  aria-label="Solution language"
                  className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {selected.supportedLanguages.map((l) => (
                    <option key={l} value={l}>{LANGUAGE_LABELS[l]}</option>
                  ))}
                </select>
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{selected.description}</p>
              {selected.constraints && (
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">Constraints</p>
                  <p className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap">{selected.constraints}</p>
                </div>
              )}
              {selected.examples && selected.examples.length > 0 ? (
                <div className="space-y-2">
                  {selected.examples.map((ex, i) => (
                    <div key={i} className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
                      <p className="font-sans text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Example {i + 1}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-[11px]">
                        <div>
                          <span className="font-sans text-slate-500 dark:text-slate-400 block mb-0.5">Input</span>
                          <pre className="whitespace-pre-wrap text-slate-900 dark:text-slate-100">{ex.input}</pre>
                        </div>
                        <div>
                          <span className="font-sans text-slate-500 dark:text-slate-400 block mb-0.5">Output</span>
                          <pre className="whitespace-pre-wrap text-slate-900 dark:text-slate-100">{ex.output}</pre>
                        </div>
                      </div>
                      {ex.explanation && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-0.5">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">Explanation: </span>
                          {ex.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Sample Input</p>
                    <pre className="whitespace-pre-wrap text-slate-900 dark:text-slate-100">{selected.sampleInput}</pre>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <p className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Expected Output</p>
                    <pre className="whitespace-pre-wrap text-slate-900 dark:text-slate-100">{selected.expectedOutput}</pre>
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    onClick={() => setShowHint((v) => !v)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    {showHint ? 'Hide Hints' : 'Show Hints'}
                  </button>
                  <button
                    onClick={() => setShowSolution((v) => !v)}
                    className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
                  >
                    {showSolution ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showSolution ? 'Hide Solution' : 'Reveal Solution'}
                  </button>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {selected.attempts} attempt(s) · Best {selected.bestPassedCount}/{selected.testCaseCount}
                </span>
              </div>
              {showHint && (
                <ul className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 space-y-1 list-disc list-inside">
                  {selected.hints.map((h, i) => <li key={i}>{h}</li>)}
                </ul>
              )}
              {showSolution && (
                <div className="p-3.5 rounded-md bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                    Reference Solution ({LANGUAGE_LABELS[lang]})
                  </p>
                  <pre className="p-3 rounded bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
                    {selected.solutionCode?.[lang] || 'No reference solution available for this language.'}
                  </pre>
                  {selected.solutionExplanation && (
                    <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      <span className="font-semibold">Approach: </span>
                      {selected.solutionExplanation}
                    </p>
                  )}
                </div>
              )}
            </div>

            <CodeSurface
              value={solutionCode}
              onChange={setSolutionCode}
              language={lang}
              theme={settings.theme}
              fontSize={settings.editorFontSize}
              tabSize={settings.editorTabSize}
              wordWrap={settings.wordWrap}
              height="300px"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                onClick={handleResetStarter}
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
                Reset to Starter Code
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || !solutionCode.trim()}
                className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Run & Submit Tests
              </button>
            </div>

            {result && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
                  <span
                    className={`text-sm font-semibold ${
                      result.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {result.passed ? 'Accepted — All test cases passed' : `${result.passedCount} / ${result.totalCount} test cases passed`}
                  </span>
                  <button
                    onClick={onExportReport}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    Export .md
                  </button>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {result.testResults.map((tc) => (
                    <div key={tc.index} className="p-4 text-xs space-y-1.5">
                      <div className="flex items-center gap-2 font-medium">
                        {tc.passed ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        )}
                        <span className="text-slate-900 dark:text-slate-100">
                          Test {tc.index} {tc.isHidden ? '(Hidden)' : ''} — {tc.passed ? 'Passed' : tc.timedOut ? 'Timed Out' : 'Failed'}
                        </span>
                      </div>
                      {!tc.isHidden && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px] pl-6">
                          <div><span className="text-slate-500 font-sans">Input: </span>{tc.input}</div>
                          <div><span className="text-slate-500 font-sans">Expected: </span>{tc.expectedOutput}</div>
                          <div><span className="text-slate-500 font-sans">Actual: </span>{tc.actualOutput || '(empty)'}</div>
                        </div>
                      )}
                      {tc.stderr && (
                        <pre className="ml-6 p-2 rounded bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 font-mono text-[11px] overflow-x-auto">
                          {tc.stderr}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
                {result.solutionExplanation && (
                  <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs text-slate-800 dark:text-slate-200">
                    <span className="font-semibold">Solution Explanation: </span>
                    {result.solutionExplanation}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
