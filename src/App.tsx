import {
  BarChart3,
  BookOpen,
  BookOpenText,
  Briefcase,
  Code2,
  FileDown,
  LayoutDashboard,
  Menu,
  MessageSquareCode,
  Moon,
  Settings,
  ShieldAlert,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from './lib/api';
import {
  buildMarkdownReport,
  buildReportFilename,
  downloadMarkdownFile,
  type PracticeReportEntry,
} from './lib/exportMarkdown';
import { BUGGY_DEMO_SAMPLES, DEFAULT_CODE_SAMPLES } from './lib/samples';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { CodeExplainerPage } from './pages/CodeExplainerPage';
import { CodeFixerPage } from './pages/CodeFixerPage';
import { DashboardPage } from './pages/DashboardPage';
import { DebugChatPage } from './pages/DebugChatPage';
import { EditorPage } from './pages/EditorPage';
import { ErrorAnalyzerPage } from './pages/ErrorAnalyzerPage';
import { InterviewPage } from './pages/InterviewPage';
import { PracticePage } from './pages/PracticePage';
import { SettingsPage } from './pages/SettingsPage';
import type {
  AnalysisResult,
  CapabilitiesResponse,
  DashboardData,
  ExplainResult,
  FixResult,
  RunResult,
  SupportedLanguage,
  UserSettings,
} from './types';

type PageId =
  | 'dashboard'
  | 'editor'
  | 'analyzer'
  | 'fixer'
  | 'explainer'
  | 'chat'
  | 'practice'
  | 'interview'
  | 'analytics'
  | 'settings';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'editor', label: 'Code Editor', icon: Code2 },
  { id: 'analyzer', label: 'Error Analyzer', icon: ShieldAlert },
  { id: 'fixer', label: 'Code Fixer', icon: Wrench },
  { id: 'explainer', label: 'Code Explainer', icon: BookOpenText },
  { id: 'chat', label: 'Debugging Chat', icon: MessageSquareCode },
  { id: 'practice', label: 'Coding Practice', icon: BookOpen },
  { id: 'interview', label: 'Interview Prep', icon: Briefcase },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DEFAULT_SETTINGS: UserSettings = {
  theme: 'dark',
  defaultLanguage: 'python',
  editorFontSize: 14,
  editorTabSize: 4,
  preferredEngine: 'free',
  wordWrap: true,
};

export default function App() {
  const [page, setPage] = useState<PageId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState<CapabilitiesResponse | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);

  const [language, setLanguage] = useState<SupportedLanguage>('python');
  const [code, setCode] = useState<string>(DEFAULT_CODE_SAMPLES.python);
  const [highlightLine, setHighlightLine] = useState<number | null>(null);

  const [lastAnalysis, setLastAnalysis] = useState<AnalysisResult | null>(null);
  const [lastRun, setLastRun] = useState<RunResult | null>(null);
  const [lastFix, setLastFix] = useState<FixResult | null>(null);
  const [lastExplanation, setLastExplanation] = useState<ExplainResult | null>(null);
  const [lastPracticeEntry, setLastPracticeEntry] = useState<PracticeReportEntry | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [running, setRunning] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [explaining, setExplaining] = useState(false);

  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  }, []);

  // Sync Tailwind v4 class-based dark mode with <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const refreshDashboard = useCallback(async () => {
    try {
      const data = await api.getDashboard();
      setDashboard(data);
    } catch {
      // ignore transient error
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [caps, savedSettings] = await Promise.all([api.getCapabilities(), api.getSettings()]);
        setCapabilities(caps);
        setSettings(savedSettings);
        setLanguage(savedSettings.defaultLanguage);
        setCode(DEFAULT_CODE_SAMPLES[savedSettings.defaultLanguage]);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to connect to backend API.');
      }
      refreshDashboard();
    })();
  }, [notify, refreshDashboard]);

  const handleUpdateSettings = async (partial: Partial<UserSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
    try {
      const updated = await api.updateSettings(partial);
      setSettings(updated);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings');
    }
  };

  const handleLanguageChange = (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    setCode(DEFAULT_CODE_SAMPLES[nextLang]);
    setLastAnalysis(null);
    setLastRun(null);
    setLastFix(null);
    setLastExplanation(null);
    setHighlightLine(null);
  };

  const handleOpenSample = (lang: SupportedLanguage, buggy: boolean) => {
    setLanguage(lang);
    setCode(buggy ? BUGGY_DEMO_SAMPLES[lang] : DEFAULT_CODE_SAMPLES[lang]);
    setLastAnalysis(null);
    setLastFix(null);
    setLastRun(null);
    setHighlightLine(null);
    setPage('editor');
    if (buggy) {
      notify('info', `Loaded buggy ${lang} demo. Click Analyze Code to inspect real diagnostics.`);
    }
  };

  const handleAnalyze = async () => {
    if (!code.trim()) {
      notify('error', 'Please enter some code first.');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await api.analyze(code, language);
      setLastAnalysis(res);
      refreshDashboard();
      notify(
        res.errorCount > 0 ? 'info' : 'success',
        res.errorCount > 0
          ? `Found ${res.errorCount} error(s) and ${res.warningCount} warning(s).`
          : `Analysis complete — 0 errors (${res.warningCount} warning(s)).`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRun = async (stdin: string) => {
    if (!code.trim()) return;
    setRunning(true);
    try {
      const res = await api.run(code, language, stdin);
      setLastRun(res);
      refreshDashboard();
      if (res.blockedReason) {
        notify('info', 'Execution blocked by sandbox policy or missing toolchain.');
      } else if (res.timedOut) {
        notify('error', 'Execution timed out (3.5s limit).');
      } else if (res.exitCode !== 0) {
        notify('error', `Program exited with status ${res.exitCode}.`);
      } else {
        notify('success', `Executed cleanly in ${res.durationMs}ms.`);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Execution failed');
    } finally {
      setRunning(false);
    }
  };

  const handleGenerateFix = async (engine?: 'free' | 'gemini') => {
    if (!code.trim()) {
      notify('error', 'Please enter some code in the Code Editor first.');
      return;
    }
    setFixing(true);
    try {
      const res = await api.fix(code, language, engine ?? settings.preferredEngine);
      setLastFix(res);
      notify('info', res.hasChanges ? `Generated ${res.modifications.length} reviewable change(s).` : res.verificationMessage);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to generate fix');
    } finally {
      setFixing(false);
    }
  };

  const handleAcceptFix = async (fix: FixResult) => {
    setCode(fix.correctedCode);
    if (fix.fixId) {
      try {
        await api.acceptFix(fix.fixId);
      } catch {
        // non-blocking
      }
    }
    setLastFix(null);
    setLastAnalysis(null);
    refreshDashboard();
    notify('success', 'Applied corrected code to your editor.');
    setPage('editor');
  };

  const handleExplain = async () => {
    if (!code.trim()) {
      notify('error', 'Please enter some code first.');
      return;
    }
    setExplaining(true);
    try {
      const res = await api.explain(code, language, settings.preferredEngine);
      setLastExplanation(res);
      refreshDashboard();
      notify('success', 'Code explanation generated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Explanation failed');
    } finally {
      setExplaining(false);
    }
  };

  const handleJumpToLine = (line: number) => {
    setHighlightLine(line);
    setPage('editor');
  };

  const handleExportReport = useCallback(() => {
    if (!code.trim() && !lastAnalysis && !lastRun && !lastPracticeEntry) {
      notify('info', 'Run an analysis or test first before exporting a report.');
      return;
    }
    const markdown = buildMarkdownReport({
      code,
      language,
      analysis: lastAnalysis,
      runResult: lastRun,
      practiceEntry: lastPracticeEntry,
    });
    const filename = buildReportFilename(language);
    downloadMarkdownFile(filename, markdown);
    notify('success', `Exported ${filename}`);
  }, [code, language, lastAnalysis, lastRun, lastPracticeEntry, notify]);

  const handleClearHistory = async () => {
    try {
      await api.clearHistory();
      setLastAnalysis(null);
      setLastFix(null);
      setLastExplanation(null);
      setLastPracticeEntry(null);
      await refreshDashboard();
      notify('success', 'Saved history and analytics have been reset.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to clear history');
    }
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === page)!;

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile sidebar backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-60 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-150 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <button
            onClick={() => {
              setPage('dashboard');
              setMobileMenuOpen(false);
            }}
            className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            Coding Error Assistant
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setPage(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            {settings.preferredEngine === 'gemini' && capabilities?.geminiConfigured
              ? 'Gemini AI Mode'
              : 'Free Analysis Mode'}
          </p>
          <p>
            SQLite persistence · {capabilities?.languages.filter((l) => l.toolchainAvailable).length ?? 0}/6 compilers active
          </p>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span>Mentor Workspace</span>
              <span className="mx-2">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleExportReport}
              title="Export current analysis, review findings, and test execution results as Markdown"
              className="h-8 px-3 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Export Report</span>
            </button>
            <button
              onClick={() => handleUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
              aria-label="Toggle theme"
              className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setPage('editor');
                if (code.trim()) handleAnalyze();
              }}
              className="h-8 px-3 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Analyze Code
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {page === 'dashboard' && (
            <DashboardPage
              data={dashboard}
              loading={loadingDash}
              onNavigate={(p) => setPage(p as PageId)}
              onOpenSample={handleOpenSample}
            />
          )}
          {page === 'editor' && (
            <EditorPage
              code={code}
              language={language}
              settings={settings}
              capabilities={capabilities}
              highlightLine={highlightLine}
              lastAnalysis={lastAnalysis}
              lastRun={lastRun}
              analyzing={analyzing}
              running={running}
              onCodeChange={(c) => {
                setCode(c);
                setHighlightLine(null);
              }}
              onLanguageChange={handleLanguageChange}
              onAnalyze={handleAnalyze}
              onRun={handleRun}
              onNavigate={(p) => setPage(p as PageId)}
              onNotify={notify}
            />
          )}
          {page === 'analyzer' && (
            <ErrorAnalyzerPage
              analysis={lastAnalysis}
              analyzing={analyzing}
              onAnalyze={handleAnalyze}
              onJumpToLine={handleJumpToLine}
              onNavigate={(p) => setPage(p as PageId)}
              onExportReport={handleExportReport}
            />
          )}
          {page === 'fixer' && (
            <CodeFixerPage
              fix={lastFix}
              loading={fixing}
              geminiConfigured={Boolean(capabilities?.geminiConfigured)}
              onGenerateFix={handleGenerateFix}
              onAcceptFix={handleAcceptFix}
              onRejectFix={() => {
                setLastFix(null);
                notify('info', 'Suggested fix rejected. Original code preserved.');
              }}
              onNotify={notify}
            />
          )}
          {page === 'explainer' && (
            <CodeExplainerPage
              explanation={lastExplanation}
              loading={explaining}
              onExplain={handleExplain}
            />
          )}
          {page === 'chat' && (
            <DebugChatPage
              code={code}
              language={language}
              preferredEngine={settings.preferredEngine}
              geminiConfigured={Boolean(capabilities?.geminiConfigured)}
              onNotify={notify}
              onActivityChange={refreshDashboard}
            />
          )}
          {page === 'practice' && (
            <PracticePage
              settings={settings}
              onNotify={notify}
              onActivityChange={refreshDashboard}
              onPracticeResult={(problemTitle, result) => setLastPracticeEntry({ problemTitle, result })}
              onExportReport={handleExportReport}
            />
          )}
          {page === 'interview' && (
            <InterviewPage
              settings={settings}
              onNotify={notify}
              onActivityChange={refreshDashboard}
            />
          )}
          {page === 'analytics' && (
            <AnalyticsPage data={dashboard} onClearHistory={handleClearHistory} />
          )}
          {page === 'settings' && (
            <SettingsPage
              settings={settings}
              capabilities={capabilities}
              onUpdateSettings={handleUpdateSettings}
            />
          )}
        </main>
      </div>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-sm font-medium max-w-sm shadow-lg ${
            toast.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : toast.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100'
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
