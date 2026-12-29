import { Loader2, Plus, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { LANGUAGE_LABELS } from '../lib/samples';
import type { ChatMessage, ChatSessionSummary, SupportedLanguage } from '../types';

interface DebugChatPageProps {
  code: string;
  language: SupportedLanguage;
  preferredEngine: 'free' | 'gemini';
  geminiConfigured: boolean;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
  onActivityChange: () => void;
}

const STARTER_PROMPTS = [
  'Why am I getting this error?',
  'Why is my output incorrect?',
  'Explain this code simply',
  'How can I optimize this program?',
];

export function DebugChatPage({
  code,
  language,
  preferredEngine,
  geminiConfigured,
  onNotify,
  onActivityChange,
}: DebugChatPageProps) {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<number | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [engine, setEngine] = useState<'free' | 'gemini'>(preferredEngine);
  const [engineNote, setEngineNote] = useState<string>('');
  const [sending, setSending] = useState(false);

  const loadSessions = async () => {
    try {
      const res = await api.getChatSessions();
      setSessions(res.sessions);
    } catch {
      // ignore initial empty load error
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  useEffect(() => {
    setEngine(preferredEngine);
  }, [preferredEngine]);

  const openSession = async (id: number) => {
    try {
      const res = await api.getChatSession(id);
      setActiveSessionId(id);
      setMessages(res.messages);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load chat session');
    }
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;
    setSending(true);
    setInput('');
    try {
      const res = await api.sendChat({
        sessionId: activeSessionId,
        message: text,
        code,
        language,
        preferredEngine: engine,
      });
      setActiveSessionId(res.sessionId);
      setMessages((prev) => [...prev, res.userMessage, res.reply]);
      setEngineNote(res.engineNote);
      loadSessions();
      onActivityChange();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Chat request failed');
      setInput(text);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            AI Debugging Chat
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Ask questions grounded in your current {LANGUAGE_LABELS[language]} editor code and real analyzer findings.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            <button
              onClick={() => setEngine('free')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                engine === 'free'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Free Mentor
            </button>
            <button
              onClick={() => setEngine('gemini')}
              disabled={!geminiConfigured}
              title={geminiConfigured ? 'Use server-side Gemini AI' : 'Gemini API key not configured on server'}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                engine === 'gemini'
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Gemini AI
            </button>
          </div>
          <button
            onClick={() => {
              setActiveSessionId(undefined);
              setMessages([]);
              setEngineNote('');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Chat
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 items-stretch">
        {/* Session sidebar */}
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">Saved Sessions</h3>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Conversations are saved automatically to SQLite once you send a message.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
              {sessions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => openSession(s.id)}
                  className={`w-full text-left p-2.5 rounded-md border text-xs transition-colors ${
                    activeSessionId === s.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100'
                      : 'border-transparent hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <p className="font-medium truncate">{s.title}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {s.language} · {s.messageCount} msg(s)
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Conversation panel */}
        <div className="lg:col-span-3 flex flex-col rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden min-h-[520px]">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              Attached context: {LANGUAGE_LABELS[language]} · {code.split('\n').length} line(s) from editor
            </span>
            <span>{engine === 'gemini' && geminiConfigured ? 'Mode: Server Gemini AI' : 'Mode: Free rule-based mentor'}</span>
          </div>

          <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[420px]">
            {messages.length === 0 ? (
              <div className="space-y-4 py-8 text-center">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Start debugging your {LANGUAGE_LABELS[language]} program
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Every reply explicitly indicates whether it came from the free rule-based analyzer or the optional Gemini AI model.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      onClick={() => handleSend(prompt)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-lg px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.content}
                  </div>
                  <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {msg.role === 'user'
                      ? 'You'
                      : msg.source === 'gemini'
                      ? 'Gemini AI Mentor'
                      : 'Free Rule-Based Mentor'}
                  </span>
                </div>
              ))
            )}
            {sending && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analyzing code context and preparing reply...
              </div>
            )}
          </div>

          {engineNote && (
            <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950">
              {engineNote}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask why an error happened, how to optimize, or explain a concept..."
              className="flex-1 h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="h-10 px-4 text-sm font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
