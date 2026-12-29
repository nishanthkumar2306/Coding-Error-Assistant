import Editor, { type OnMount } from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import type { SupportedLanguage } from '../types';

const MONACO_LANG_MAP: Record<SupportedLanguage, string> = {
  python: 'python',
  javascript: 'javascript',
  c: 'c',
  cpp: 'cpp',
  java: 'java',
  r: 'r',
};

interface CodeSurfaceProps {
  value: string;
  onChange?: (val: string) => void;
  language: SupportedLanguage;
  theme: 'light' | 'dark';
  fontSize?: number;
  tabSize?: number;
  wordWrap?: boolean;
  readOnly?: boolean;
  height?: string;
  highlightLine?: number | null;
}

export function CodeSurface({
  value,
  onChange,
  language,
  theme,
  fontSize = 14,
  tabSize = 4,
  wordWrap = true,
  readOnly = false,
  height = '440px',
  highlightLine = null,
}: CodeSurfaceProps) {
  const editorRef = useRef<Parameters<OnMount>[0] | null>(null);

  const handleMount: OnMount = (editor) => {
    editorRef.current = editor;
    if (highlightLine && highlightLine > 0) {
      editor.revealLineInCenter(highlightLine);
      editor.setPosition({ lineNumber: highlightLine, column: 1 });
    }
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (editor && highlightLine && highlightLine > 0) {
      editor.revealLineInCenter(highlightLine);
      editor.setPosition({ lineNumber: highlightLine, column: 1 });
      editor.focus();
    }
  }, [highlightLine]);

  return (
    <div className="w-full overflow-hidden rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950" style={{ height }}>
      <Editor
        height={height}
        language={MONACO_LANG_MAP[language] || 'plaintext'}
        value={value}
        theme={theme === 'dark' ? 'vs-dark' : 'light'}
        onChange={(v) => onChange?.(v ?? '')}
        onMount={handleMount}
        options={{
          fontSize,
          tabSize,
          wordWrap: wordWrap ? 'on' : 'off',
          readOnly,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          lineNumbers: 'on',
          fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
          fontLigatures: false,
          automaticLayout: true,
          padding: { top: 14, bottom: 14 },
          renderLineHighlight: 'all',
          roundedSelection: false,
          overviewRulerBorder: false,
        }}
        loading={
          <div className="flex h-full items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Loading editor...
          </div>
        }
      />
    </div>
  );
}
