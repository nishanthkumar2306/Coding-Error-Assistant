import { ArrowRight, Code2, ShieldAlert, Wrench, BookOpen } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DashboardData, SupportedLanguage } from '../types';
import { LANGUAGE_LABELS } from '../lib/samples';

interface DashboardPageProps {
  data: DashboardData | null;
  loading: boolean;
  onNavigate: (page: string) => void;
  onOpenSample: (lang: SupportedLanguage, buggy: boolean) => void;
}

export function DashboardPage({ data, loading, onNavigate, onOpenSample }: DashboardPageProps) {
  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 h-72 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
          <div className="h-72 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        </div>
      </div>
    );
  }

  const { stats, languageUsage, activityTimeline, recentActivity } = data;
  const kpis = [
    { label: 'Programs Analyzed', value: stats.totalAnalyzed, sub: 'Saved in SQLite history' },
    { label: 'Errors Detected', value: stats.errorsDetected, sub: `${stats.errorsFixed} accepted fix(es)` },
    { label: 'Practice Completed', value: `${stats.practiceCompleted} / ${stats.totalPracticeProblems}`, sub: `${stats.practiceAccuracy}% pass accuracy` },
    { label: 'Interview Accuracy', value: `${stats.interviewAccuracy}%`, sub: `${stats.interviewAttempted} question(s) answered` },
  ];

  const isEmpty = stats.totalAnalyzed === 0 && stats.practiceCompleted === 0 && stats.interviewAttempted === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Learning Dashboard
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real-time metrics computed directly from your SQLite analysis, fix, practice, and interview records.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onOpenSample('python', true)}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            Try Buggy Python Demo
          </button>
          <button
            onClick={() => onNavigate('editor')}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            Open Code Editor
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
            <p className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {kpi.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
          </div>
        ))}
      </div>

      {isEmpty && (
        <div className="p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Your workspace starts fresh with zero fabricated metrics
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Analyze a program, accept a code fix, solve a coding exercise, or answer an interview question. Every number and chart on this dashboard updates immediately from real saved activity.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => onNavigate('practice')}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Start Practice
            </button>
            <button
              onClick={() => onNavigate('interview')}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Interview Prep
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              7-Day Coding Activity
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Analyses · Accepted fixes · Practice runs
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityTimeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid #334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Area type="monotone" dataKey="analyses" stroke="#2563eb" fill="rgba(37,99,235,0.16)" strokeWidth={2} name="Analyses" />
                <Area type="monotone" dataKey="fixes" stroke="#16a34a" fill="rgba(22,163,74,0.14)" strokeWidth={2} name="Accepted Fixes" />
                <Area type="monotone" dataKey="practice" stroke="#d97706" fill="rgba(217,119,6,0.12)" strokeWidth={2} name="Practice Submissions" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Most-Used Languages
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">By analyses</span>
          </div>
          {languageUsage.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400 text-center px-4">
              Analyze code in any language to populate this breakdown.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={languageUsage.map((l) => ({
                    name: LANGUAGE_LABELS[l.language as SupportedLanguage] || l.language,
                    count: l.count,
                  }))}
                  layout="vertical"
                  margin={{ left: 10, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="rgba(148,163,184,0.2)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={76} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="count" fill="#2563eb" radius={[0, 4, 4, 0]} name="Analyses" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recent Activity</h3>
            <button
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              View Analytics
            </button>
          </div>
          {recentActivity.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No recent events recorded yet. Run your first code analysis or practice exercise.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentActivity.slice(0, 8).map((item) => (
                <div key={item.id} className="px-5 py-3 flex items-center justify-between gap-4 text-sm">
                  <div className="min-w-0">
                    <p className="text-slate-900 dark:text-slate-100 truncate">{item.summary}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.action}
                      {item.language ? ` · ${item.language}` : ''}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {item.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Quick Workflows</h3>
          <div className="space-y-2">
            {[
              { id: 'editor', title: 'Write & Run Code', desc: 'Monaco editor with isolated sandbox', icon: Code2 },
              { id: 'analyzer', title: 'Inspect Detected Errors', desc: 'Root causes and beginner explanations', icon: ShieldAlert },
              { id: 'fixer', title: 'Review Side-by-Side Fixes', desc: 'Accept or reject suggested edits', icon: Wrench },
              { id: 'practice', title: 'Solve Practice Problems', desc: 'Automated test cases and hints', icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className="w-full text-left p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-center gap-3"
                >
                  <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
