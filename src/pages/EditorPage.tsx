import {
  AlignLeft,
  Check,
  Copy,
  Download,
  Loader2,
  Play,
  ScanSearch,
  Trash2,
  Upload,
  Wrench,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { CodeSurface } from '../components/CodeSurface';
import {
  BUGGY_DEMO_SAMPLES,
  DEFAULT_CODE_SAMPLES,
  LANGUAGE_EXTENSIONS,
  LANGUAGE_LABELS,
  formatCodeSimple,
} from '../lib/samples';
import type { AnalysisResult, CapabilitiesResponse, RunResult, SupportedLanguage, UserSettings } from '../types';

interface EditorPageProps {
  code: string;
  language: SupportedLanguage;
  settings: UserSettings;
  capabilities: CapabilitiesResponse | null;
  highlightLine: number | null;
  lastAnalysis: AnalysisResult | null;
  lastRun: RunResult | null;
  analyzing: boolean;
  running: boolean;
  onCodeChange: (code: string) => void;
  onLanguageChange: (lang: SupportedLanguage) => void;
  onAnalyze: () => Promise<void>;
  onRun: (stdin: string) => Promise<void>;
  onNavigate: (page: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function EditorPage({
  code,
  language,
  settings,
  capabilities,
  highlightLine,
  lastAnalysis,
  lastRun,
  analyzing,
  running,
  onCodeChange,
  onLanguageChange,
  onAnalyze,
  onRun,
  onNavigate,
  onNotify,
}: EditorPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stdin, setStdin] = useState('');
  const [copied, setCopied] = useState(false);

  const langCap = capabilities?.languages.find((l) => l.language === language);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onNotify('success', 'Code copied to clipboard.');
      setTimeout(() => setCopied(false), 1600);
    } catch {
      onNotify('error', 'Clipboard copy failed.');
    }
  };

  const handleFormat = () => {
    const formatted = formatCodeSimple(code, language);
    onCodeChange(formatted);
    onNotify('info', 'Applied basic indentation formatting.');
  };

  const handleDownload = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `program${LANGUAGE_EXTENSIONS[language]}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 100_000) {
      onNotify('error', 'File exceeds the 100KB editor limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onCodeChange(reader.result);
        const ext = file.name.toLowerCase();
        if (ext.endsWith('.py')) onLanguageChange('python');
        else if (ext.endsWith('.js')) onLanguageChange('javascript');
        else if (ext.endsWith('.cpp') || ext.endsWith('.cc')) onLanguageChange('cpp');
        else if (ext.endsWith('.c')) onLanguageChange('c');
        else if (ext.endsWith('.java')) onLanguageChange('java');
        else if (ext.endsWith('.r')) onLanguageChange('r');
        onNotify('success', `Loaded ${file.name}.`);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Code Editor
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {langCap ? (
              <>
                {langCap.toolchainName}
                <span className="mx-1.5">·</span>
                {langCap.toolchainAvailable ? 'Full analysis & execution available' : 'Static analysis only (runtime unavailable on host)'}
              </>
            ) : (
              'Write, upload, analyze, and execute code.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as SupportedLanguage)}
            aria-label="Programming language"
            className="h-9 px-3 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            {(['python', 'javascript', 'c', 'cpp', 'java', 'r'] as SupportedLanguage[]).map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABELS[lang]}
              </option>
            ))}
          </select>

          <button
            onClick={() => onCodeChange(DEFAULT_CODE_SAMPLES[language])}
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Load Sample
          </button>
          <button
            onClick={() => onCodeChange(BUGGY_DEMO_SAMPLES[language])}
            className="h-9 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Load Buggy Sample
          </button>
        </div>
      </div>

      {langCap && !langCap.toolchainAvailable && (
        <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200">
          {langCap.notes}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={handleFormat}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <AlignLeft className="w-3.5 h-3.5" />
            Format
          </button>
          <button
            onClick={handleCopy}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload
          </button>
          <input ref={fileInputRef} type="file" accept=".py,.js,.c,.cpp,.cc,.h,.java,.r,.R,.txt" onChange={handleUpload} className="hidden" />
          <button
            onClick={handleDownload}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </button>
          <button
            onClick={() => onCodeChange('')}
            className="px-3 py-1.5 text-xs font-medium rounded-md text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => onRun(stdin)}
            disabled={running || !code.trim()}
            className="px-4 py-1.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            Run Code
          </button>
          <button
            onClick={onAnalyze}
            disabled={analyzing || !code.trim()}
            className="px-4 py-1.5 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <ScanSearch className="w-4 h-4" />}
            Analyze Code
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5 items-stretch">
        <div className="xl:col-span-2 flex flex-col gap-3">
          <CodeSurface
            value={code}
            onChange={onCodeChange}
            language={language}
            theme={settings.theme}
            fontSize={settings.editorFontSize}
            tabSize={settings.editorTabSize}
            wordWrap={settings.wordWrap}
            highlightLine={highlightLine}
            height="460px"
          />

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <label htmlFor="stdin-box" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
              Standard Input (stdin) — passed safely to your program when clicking Run Code
            </label>
            <textarea
              id="stdin-box"
              rows={2}
              value={stdin}
              onChange={(e) => setStdin(e.target.value)}
              placeholder="Optional input lines (for input(), scanf, cin, fs.readFileSync(0)...)"
              className="w-full px-3 py-2 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          {/* Output console */}
          <div className="flex-1 flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Execution Output</h3>
              {lastRun && (
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {lastRun.durationMs}ms{lastRun.exitCode !== null ? ` · exit ${lastRun.exitCode}` : ''}
                </span>
              )}
            </div>
            <div className="p-4 flex-1 overflow-auto font-mono text-xs space-y-3 min-h-[210px] bg-slate-50 dark:bg-slate-950">
              {!lastRun ? (
                <p className="text-slate-500 dark:text-slate-400 font-sans">
                  Click Run Code to execute in an isolated temporary directory with CPU, timeout, and output caps.
                </p>
              ) : lastRun.blockedReason ? (
                <div className="text-amber-700 dark:text-amber-300 font-sans leading-relaxed">
                  {lastRun.blockedReason}
                </div>
              ) : (
                <>
                  {lastRun.timedOut && (
                    <div className="text-rose-600 dark:text-rose-400 font-sans font-medium">
                      Execution terminated: time limit exceeded. Check for infinite loops.
                    </div>
                  )}
                  {lastRun.stdout && (
                    <div>
                      <p className="font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">stdout</p>
                      <pre className="whitespace-pre-wrap break-words text-slate-900 dark:text-slate-100">{lastRun.stdout}</pre>
                    </div>
                  )}
                  {lastRun.stderr && (
                    <div>
                      <p className="font-sans text-[11px] font-medium text-rose-600 dark:text-rose-400 mb-1">stderr</p>
                      <pre className="whitespace-pre-wrap break-words text-rose-700 dark:text-rose-300">{lastRun.stderr}</pre>
                    </div>
                  )}
                  {!lastRun.stdout && !lastRun.stderr && !lastRun.timedOut && (
                    <p className="text-slate-500 dark:text-slate-400 font-sans">Program exited with no output.</p>
                  )}
                  {lastRun.truncated && (
                    <p className="text-amber-600 dark:text-amber-400 font-sans">
                      Output truncated at 64KB sandbox cap.
                    </p>
                  )}
                </>
              )}
            </div>
            <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
              {lastRun?.securityNote || 'Isolated temp directory · stripped environment · 3.5s timeout · 64KB output limit.'}
            </div>
          </div>

          {/* Quick analysis summary */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Latest Analysis</h3>
              {lastAnalysis && (
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {lastAnalysis.errorCount} err · {lastAnalysis.warningCount} warn
                </span>
              )}
            </div>
            {!lastAnalysis ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click Analyze Code to inspect syntax, scope, logical issues, and complexity bounds.
              </p>
            ) : (
              <>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {lastAnalysis.engineSummary}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => onNavigate('analyzer')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    Open Error Analyzer
                  </button>
                  <button
                    onClick={() => onNavigate('fixer')}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Wrench className="w-3 h-3" />
                    Suggest Fix
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
