import { ArrowUpRight, FileDown, Loader2, ScanSearch, Wrench } from 'lucide-react';
import { useState } from 'react';
import type { AnalysisResult, ErrorSeverity } from '../types';

interface ErrorAnalyzerPageProps {
  analysis: AnalysisResult | null;
  analyzing: boolean;
  onAnalyze: () => Promise<void>;
  onJumpToLine: (line: number) => void;
  onNavigate: (page: string) => void;
  onExportReport: () => void;
}

export function ErrorAnalyzerPage({
  analysis,
  analyzing,
  onAnalyze,
  onJumpToLine,
  onNavigate,
  onExportReport,
}: ErrorAnalyzerPageProps) {
  const [filter, setFilter] = useState<'all' | ErrorSeverity>('all');

  const items = analysis?.errors.filter((e) => filter === 'all' || e.severity === filter) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Error Analyzer
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {analysis
              ? `${analysis.engineSummary} · ${analysis.errorCount} error(s), ${analysis.warningCount} warning(s)`
              : 'Detect syntax, compiler, runtime, scope, type, logical, and security issues.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {analysis && (
            <button
              onClick={onExportReport}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4" />
              Export .md
            </button>
          )}
          <button
            onClick={() => onNavigate('fixer')}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Wrench className="w-4 h-4" />
            Open Code Fixer
          </button>
          <button
            onClick={onAnalyze}
            disabled={analyzing}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanSearch className="w-4 h-4" />}
            Re-analyze Code
          </button>
        </div>
      </div>

      {analysis?.limitations && (
        <div className="p-4 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200">
          {analysis.limitations}
        </div>
      )}

      {!analysis ? (
        <div className="p-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">No analysis run yet</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Analyze the code currently in your editor to view detailed root causes and beginner-friendly explanations.
          </p>
          <button
            onClick={onAnalyze}
            disabled={analyzing}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white"
          >
            Analyze Current Code
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
              {(['all', 'error', 'warning', 'info'] as const).map((sev) => (
                <button
                  key={sev}
                  onClick={() => setFilter(sev)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    filter === sev
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {sev === 'all' ? `All (${analysis.errors.length})` : sev === 'error' ? `Errors (${analysis.errorCount})` : sev === 'warning' ? `Warnings (${analysis.warningCount})` : `Info (${analysis.errors.filter((e) => e.severity === 'info').length})`}
                </button>
              ))}
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Complexity ({analysis.structure.complexity.basis}): {analysis.structure.complexity.time}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="p-8 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-2">
              <p className="text-base font-medium text-emerald-700 dark:text-emerald-400">
                {filter === 'all' ? 'No issues detected' : `No ${filter} items detected`}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Your program passed {analysis.engineSummary} cleanly for this filter.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((err) => {
                const sevColor =
                  err.severity === 'error'
                    ? 'text-rose-700 dark:text-rose-400'
                    : err.severity === 'warning'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-blue-700 dark:text-blue-400';

                return (
                  <article
                    key={err.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
                  >
                    <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className={`font-semibold ${sevColor}`}>
                            {err.severity === 'error' ? 'Error' : err.severity === 'warning' ? 'Warning' : 'Info'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{err.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Line {err.line}
                            {err.column ? `, Col ${err.column}` : ''}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Source: {err.source}</span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 break-words">
                          {err.message}
                        </h3>
                      </div>
                      <button
                        onClick={() => onJumpToLine(err.line)}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        Go to Line {err.line}
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="p-5 space-y-4">
                      {err.codeSnippet && (
                        <pre className="p-3 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs overflow-x-auto text-slate-800 dark:text-slate-200">
                          {err.line}: {err.codeSnippet}
                        </pre>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">What happened</p>
                          <p className="mt-1 text-slate-800 dark:text-slate-200">{err.explanation.whatHappened}</p>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Why it happened</p>
                          <p className="mt-1 text-slate-800 dark:text-slate-200">{err.explanation.whyItHappened}</p>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">How to solve it</p>
                          <p className="mt-1 text-slate-800 dark:text-slate-200">{err.explanation.howToSolve}</p>
                        </div>
                        <div>
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">What to learn</p>
                          <p className="mt-1 text-slate-800 dark:text-slate-200">{err.explanation.whatToLearn}</p>
                        </div>
                      </div>

                      {err.correctedExample && (
                        <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">Example corrected line</p>
                          <pre className="p-3 rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 font-mono text-xs overflow-x-auto text-emerald-900 dark:text-emerald-200">
                            {err.correctedExample}
                          </pre>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
