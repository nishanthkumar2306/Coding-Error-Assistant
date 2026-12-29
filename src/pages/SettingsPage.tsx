import { Moon, Sun } from 'lucide-react';
import { LANGUAGE_LABELS } from '../lib/samples';
import type { CapabilitiesResponse, SupportedLanguage, UserSettings } from '../types';

interface SettingsPageProps {
  settings: UserSettings;
  capabilities: CapabilitiesResponse | null;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
}

export function SettingsPage({ settings, capabilities, onUpdateSettings }: SettingsPageProps) {
  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Settings
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure editor preferences, theme, analysis mode, and inspect live server toolchain capabilities.
        </p>
      </div>

      {/* Appearance & Editor */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Color Theme</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Switches both the workspace UI and Monaco Editor theme.</p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0">
            <button
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                settings.theme === 'light'
                  ? 'bg-white text-slate-900'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              onClick={() => onUpdateSettings({ theme: 'dark' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 ${
                settings.theme === 'dark'
                  ? 'bg-slate-950 text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Default Language</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Selected automatically on workspace load.</p>
          </div>
          <select
            value={settings.defaultLanguage}
            onChange={(e) => onUpdateSettings({ defaultLanguage: e.target.value as SupportedLanguage })}
            className="h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            {(['python', 'javascript', 'c', 'cpp', 'java', 'r'] as SupportedLanguage[]).map((l) => (
              <option key={l} value={l}>{LANGUAGE_LABELS[l]}</option>
            ))}
          </select>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Editor Font Size & Tab Width</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Controls Monaco Editor readability.</p>
          </div>
          <div className="flex items-center gap-3">
            <select
              value={settings.editorFontSize}
              onChange={(e) => onUpdateSettings({ editorFontSize: Number(e.target.value) })}
              className="h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {[12, 13, 14, 15, 16, 18].map((sz) => (
                <option key={sz} value={sz}>{sz}px</option>
              ))}
            </select>
            <select
              value={settings.editorTabSize}
              onChange={(e) => onUpdateSettings({ editorTabSize: Number(e.target.value) })}
              className="h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {[2, 4].map((tb) => (
                <option key={tb} value={tb}>{tb} spaces</option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Preferred Analysis & Mentor Mode</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Free mode uses AST, compilers, and rule-based logic with zero external API calls.
              {capabilities?.geminiConfigured
                ? ' Server-side Gemini AI is available as an optional upgrade.'
                : ' Gemini AI is currently unconfigured on the server, so free mode runs automatically.'}
            </p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 shrink-0">
            <button
              onClick={() => onUpdateSettings({ preferredEngine: 'free' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                settings.preferredEngine === 'free'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Free Mode
            </button>
            <button
              onClick={() => onUpdateSettings({ preferredEngine: 'gemini' })}
              disabled={!capabilities?.geminiConfigured}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap disabled:opacity-40 ${
                settings.preferredEngine === 'gemini'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Optional Gemini AI
            </button>
          </div>
        </div>
      </div>

      {/* Live Toolchain Matrix */}
      {capabilities && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Installed Language Toolchains
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Probed dynamically from this host — unsupported compilers/runtimes are clearly disclosed.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Language</th>
                  <th className="px-5 py-2.5 font-medium">Toolchain</th>
                  <th className="px-5 py-2.5 font-medium">Analysis</th>
                  <th className="px-5 py-2.5 font-medium">Execution</th>
                  <th className="px-5 py-2.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {capabilities.languages.map((l) => (
                  <tr key={l.language}>
                    <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{l.label}</td>
                    <td className="px-5 py-3 font-mono text-slate-600 dark:text-slate-400">
                      {l.toolchainAvailable ? l.toolchainVersion || l.toolchainName : 'Not installed'}
                    </td>
                    <td className="px-5 py-3">
                      <span className={l.analysisLevel === 'full' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                        {l.analysisLevel === 'full' ? 'Full' : 'Static only'}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className={l.executionSupported ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-slate-500 dark:text-slate-400'}>
                        {l.executionSupported ? 'Enabled' : 'Disabled'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600 dark:text-slate-400 max-w-xs">{l.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sandbox Security Limitations */}
      {capabilities && (
        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Execution Sandbox & Known Security Limitations
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Method: {capabilities.sandbox.isolationMethod} · Time limit: {capabilities.sandbox.timeLimitMs}ms · Memory target: {capabilities.sandbox.memoryLimitMb}MB · Output cap: {Math.round(capabilities.sandbox.outputLimitBytes / 1024)}KB
          </p>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc list-inside">
            {capabilities.sandbox.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
          <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
            Persistence: {capabilities.database.engine} (persistent local file on server).
          </p>
        </div>
      )}
    </div>
  );
}
