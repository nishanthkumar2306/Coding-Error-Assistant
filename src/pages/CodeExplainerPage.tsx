import { BookOpenText, Loader2 } from 'lucide-react';
import type { ExplainResult } from '../types';

interface CodeExplainerPageProps {
  explanation: ExplainResult | null;
  loading: boolean;
  onExplain: () => Promise<void>;
}

export function CodeExplainerPage({ explanation, loading, onExplain }: CodeExplainerPageProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Code Explainer
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Line-by-line walkthrough, execution flow, variables, functions, loops, and complexity bounds.
          </p>
        </div>
        <button
          onClick={onExplain}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <BookOpenText className="w-4 h-4" />}
          Explain Current Code
        </button>
      </div>

      {!explanation ? (
        <div className="p-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">No explanation generated yet</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Generate a clear structural and line-by-line breakdown for the program currently in your Code Editor.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Program Overview</h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">{explanation.engineNote}</span>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{explanation.overview}</p>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{explanation.algorithmSummary}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Time Complexity</p>
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">{explanation.complexity.time}</p>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{explanation.complexity.basis}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">{explanation.complexity.rationale}</p>
            </div>
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Space Complexity</p>
              <p className="text-xl font-semibold font-mono text-slate-900 dark:text-slate-100">{explanation.complexity.space}</p>
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">{explanation.complexity.basis}</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Includes auxiliary storage and recursion stack when applicable.
              </p>
            </div>
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Execution Flow</p>
              <ol className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-decimal list-inside">
                {explanation.executionFlow.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Variables ({explanation.variables.length})
              </h3>
              {explanation.variables.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No tracked variables.</p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {explanation.variables.map((v, i) => (
                    <li key={i} className="flex items-start justify-between gap-2">
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">{v.name}</span>
                      <span className="text-slate-500 dark:text-slate-400 text-right">
                        Line {v.line} · {v.scope}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Functions ({explanation.functions.length})
              </h3>
              {explanation.functions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No user-defined functions.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {explanation.functions.map((f, i) => (
                    <li key={i}>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {f.name}({f.params.join(', ')}) <span className="text-slate-400 font-sans">· Line {f.line}</span>
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{f.purpose}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Loops ({explanation.loops.length})
              </h3>
              {explanation.loops.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No loops detected.</p>
              ) : (
                <ul className="space-y-2.5 text-xs">
                  {explanation.loops.map((l, i) => (
                    <li key={i}>
                      <p className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {l.type} <span className="text-slate-400 font-sans">· Line {l.line} · Depth {l.nestingDepth}</span>
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">{l.purpose}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Line-by-Line Explanation</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
                  <tr>
                    <th className="px-4 py-2.5 font-medium w-14">Line</th>
                    <th className="px-4 py-2.5 font-medium">Source</th>
                    <th className="px-4 py-2.5 font-medium">Explanation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {explanation.lineByLine.map((row) => (
                    <tr key={row.line} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2 font-mono tabular-nums text-slate-400 align-top">{row.line}</td>
                      <td className="px-4 py-2 font-mono whitespace-pre text-slate-900 dark:text-slate-100 align-top max-w-md overflow-x-auto">
                        {row.code || ' '}
                      </td>
                      <td className="px-4 py-2 text-slate-600 dark:text-slate-300 align-top">{row.explanation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
