import { Check, Copy, Loader2, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { FixResult } from '../types';

interface CodeFixerPageProps {
  fix: FixResult | null;
  loading: boolean;
  geminiConfigured: boolean;
  onGenerateFix: (engine?: 'free' | 'gemini') => Promise<void>;
  onAcceptFix: (fix: FixResult) => Promise<void>;
  onRejectFix: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function CodeFixerPage({
  fix,
  loading,
  geminiConfigured,
  onGenerateFix,
  onAcceptFix,
  onRejectFix,
  onNotify,
}: CodeFixerPageProps) {
  const [copied, setCopied] = useState(false);
  const [accepting, setAccepting] = useState(false);

  const handleCopy = async () => {
    if (!fix) return;
    await navigator.clipboard.writeText(fix.correctedCode);
    setCopied(true);
    onNotify('success', 'Corrected code copied to clipboard.');
    setTimeout(() => setCopied(false), 1600);
  };

  const handleAccept = async () => {
    if (!fix) return;
    setAccepting(true);
    try {
      await onAcceptFix(fix);
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Code Fixer
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Preview suggested edits side by side before accepting. Your original code is never replaced automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => onGenerateFix('free')}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            Generate Free Fix
          </button>
          <button
            onClick={() => onGenerateFix('gemini')}
            disabled={loading || !geminiConfigured}
            title={geminiConfigured ? 'Use optional server-side Gemini AI' : 'Gemini API key is not configured on the server'}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            AI Fix (Optional)
          </button>
        </div>
      </div>

      {!fix ? (
        <div className="p-10 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-3">
          <p className="text-base font-medium text-slate-900 dark:text-slate-100">Ready to generate a reviewable fix</p>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-xl mx-auto">
            Click Generate Free Fix to run deterministic syntax, style, and safety repairs against the code in your editor, then inspect every changed line before applying.
          </p>
        </div>
      ) : (
        <>
          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Engine: {fix.engine === 'gemini' ? 'Gemini AI' : 'Rule-based fixer'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{fix.modifications.length} modification(s)</span>
                <span aria-hidden="true">·</span>
                <span className={fix.verified ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-600 dark:text-slate-400'}>
                  {fix.verificationMessage}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{fix.engineNote}</p>
            </div>

            {fix.hasChanges && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={handleCopy}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy Fixed'}
                </button>
                <button
                  onClick={onRejectFix}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Reject
                </button>
                <button
                  onClick={handleAccept}
                  disabled={accepting}
                  className="px-4 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {accepting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Accept & Apply to Editor
                </button>
              </div>
            )}
          </div>

          {/* Side-by-side Diff */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-400">
              <div className="px-4 py-2.5 md:border-r border-slate-200 dark:border-slate-800">Original Code</div>
              <div className="px-4 py-2.5">Suggested Corrected Code</div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 font-mono text-xs overflow-x-auto">
              <div className="md:border-r border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950">
                {fix.diffLines
                  .filter((d) => d.type !== 'added')
                  .map((d, idx) => (
                    <div
                      key={`old-${idx}`}
                      className={`px-3 py-1 flex gap-3 whitespace-pre ${
                        d.type === 'removed'
                          ? 'bg-rose-100/80 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="w-8 text-right select-none text-slate-400 tabular-nums shrink-0">
                        {d.oldLineNumber}
                      </span>
                      <span>{d.type === 'removed' ? '- ' : '  '}{d.content}</span>
                    </div>
                  ))}
              </div>
              <div className="bg-slate-50/60 dark:bg-slate-950">
                {fix.diffLines
                  .filter((d) => d.type !== 'removed')
                  .map((d, idx) => (
                    <div
                      key={`new-${idx}`}
                      className={`px-3 py-1 flex gap-3 whitespace-pre ${
                        d.type === 'added'
                          ? 'bg-emerald-100/80 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <span className="w-8 text-right select-none text-slate-400 tabular-nums shrink-0">
                        {d.newLineNumber}
                      </span>
                      <span>{d.type === 'added' ? '+ ' : '  '}{d.content}</span>
                    </div>
                  ))}
              </div>
            </div>
          </div>

          {fix.modifications.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Modification Explanations</h3>
              </div>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {fix.modifications.map((m, idx) => (
                  <div key={idx} className="p-4 space-y-1.5 text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">Line {m.line}</span>
                      <span aria-hidden="true" className="text-slate-400">·</span>
                      <span className="font-medium text-slate-900 dark:text-slate-100">{m.title}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{m.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
