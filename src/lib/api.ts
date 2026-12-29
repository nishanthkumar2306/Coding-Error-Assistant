import type {
  AnalysisResult,
  CapabilitiesResponse,
  ChatMessage,
  ChatSessionSummary,
  DashboardData,
  ExplainResult,
  FixResult,
  InterviewQuestion,
  PracticeProblem,
  PracticeSubmissionResult,
  RunResult,
  SupportedLanguage,
  UserSettings,
} from '../types';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error) ||
      `Request failed (${res.status})`;
    const details =
      data && typeof data === 'object' && 'details' in data && Array.isArray(data.details)
        ? `: ${data.details.join('; ')}`
        : '';
    throw new Error(`${message}${details}`);
  }
  return data as T;
}

export const api = {
  getCapabilities: () => requestJson<CapabilitiesResponse>('/api/capabilities'),

  analyze: (code: string, language: SupportedLanguage) =>
    requestJson<AnalysisResult>('/api/analyze', {
      method: 'POST',
      body: JSON.stringify({ code, language }),
    }),

  run: (code: string, language: SupportedLanguage, stdin: string) =>
    requestJson<RunResult>('/api/run', {
      method: 'POST',
      body: JSON.stringify({ code, language, stdin }),
    }),

  fix: (code: string, language: SupportedLanguage, preferredEngine?: 'free' | 'gemini') =>
    requestJson<FixResult>('/api/fix', {
      method: 'POST',
      body: JSON.stringify({ code, language, preferredEngine }),
    }),

  acceptFix: (fixId: number) =>
    requestJson<{ accepted: boolean; fixId: number }>('/api/fix/accept', {
      method: 'POST',
      body: JSON.stringify({ fixId }),
    }),

  explain: (code: string, language: SupportedLanguage, preferredEngine?: 'free' | 'gemini') =>
    requestJson<ExplainResult>('/api/explain', {
      method: 'POST',
      body: JSON.stringify({ code, language, preferredEngine }),
    }),

  sendChat: (payload: {
    sessionId?: number;
    message: string;
    code: string;
    language: SupportedLanguage;
    preferredEngine?: 'free' | 'gemini';
  }) =>
    requestJson<{ sessionId: number; userMessage: ChatMessage; reply: ChatMessage; engineNote: string }>(
      '/api/debug-chat',
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  getChatSessions: () => requestJson<{ sessions: ChatSessionSummary[] }>('/api/chat/sessions'),

  getChatSession: (id: number) =>
    requestJson<{
      session: { id: number; title: string; language: SupportedLanguage; codeSnapshot: string | null; updatedAt: string };
      messages: ChatMessage[];
    }>(`/api/chat/sessions/${id}`),

  getPractice: (filters?: { difficulty?: string; topic?: string }) => {
    const params = new URLSearchParams();
    if (filters?.difficulty && filters.difficulty !== 'All') params.set('difficulty', filters.difficulty);
    if (filters?.topic && filters.topic !== 'All') params.set('topic', filters.topic);
    const qs = params.toString();
    return requestJson<{ problems: PracticeProblem[]; topics: string[] }>(`/api/practice${qs ? `?${qs}` : ''}`);
  },

  submitPractice: (problemId: string, language: SupportedLanguage, code: string) =>
    requestJson<PracticeSubmissionResult>('/api/practice/submit', {
      method: 'POST',
      body: JSON.stringify({ problemId, language, code }),
    }),

  getInterview: (filters?: { topic?: string; difficulty?: string; kind?: string }) => {
    const params = new URLSearchParams();
    if (filters?.topic && filters.topic !== 'All') params.set('topic', filters.topic);
    if (filters?.difficulty && filters.difficulty !== 'All') params.set('difficulty', filters.difficulty);
    if (filters?.kind && filters.kind !== 'All') params.set('kind', filters.kind);
    const qs = params.toString();
    return requestJson<{ questions: InterviewQuestion[]; topics: string[] }>(`/api/interview${qs ? `?${qs}` : ''}`);
  },

  submitInterviewChallenge: (problemId: string, language: SupportedLanguage, code: string) =>
    requestJson<PracticeSubmissionResult>('/api/interview/submit', {
      method: 'POST',
      body: JSON.stringify({ problemId, language, code }),
    }),

  attemptInterview: (payload: { questionId: string; selectedIndex?: number | null; selfMarkedCorrect?: boolean }) =>
    requestJson<{
      questionId: string;
      isCorrect: boolean;
      correctAnswerIndex: number | null;
      answerExplanation: string;
      sampleAnswer: string | null;
    }>('/api/interview/attempt', { method: 'POST', body: JSON.stringify(payload) }),

  getDashboard: () => requestJson<DashboardData>('/api/dashboard'),

  getSettings: () => requestJson<UserSettings>('/api/settings'),

  updateSettings: (partial: Partial<UserSettings>) =>
    requestJson<UserSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(partial) }),

  clearHistory: () => requestJson<{ cleared: boolean }>('/api/history', { method: 'DELETE' }),
};
