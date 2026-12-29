import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { CapabilitiesResponse, LanguageCapability, SupportedLanguage } from '../src/types.ts';

export const SANDBOX_TIME_LIMIT_MS = 3500;
export const SANDBOX_MEMORY_LIMIT_MB = 128;
export const SANDBOX_OUTPUT_LIMIT_BYTES = 64 * 1024;
export const GEMINI_MODEL = 'gemini-helium';

interface ProbeResult {
  available: boolean;
  version: string | null;
  command: string;
}

function probeSingleCommand(cmd: string, args: string[]): ProbeResult {
  try {
    const out = execFileSync(cmd, args, {
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf-8',
      env: process.env,
    });
    const firstLine = out.trim().split(/\r?\n/)[0] || '';
    return { available: true, version: firstLine.slice(0, 80), command: cmd };
  } catch (err: unknown) {
    // Some compilers like javac -version write to stderr on older JDKs
    if (err && typeof err === 'object' && 'stderr' in err && typeof (err as { stderr: unknown }).stderr === 'string') {
      const status = 'status' in err ? (err as { status: unknown }).status : null;
      const stderrText = ((err as { stderr: string }).stderr || '').trim().split(/\r?\n/)[0];
      if (
        status === 0 &&
        stderrText &&
        !stderrText.includes('ENOENT') &&
        !stderrText.includes('not found') &&
        !stderrText.includes('is not recognized')
      ) {
        return { available: true, version: stderrText.slice(0, 80), command: cmd };
      }
    }
    return { available: false, version: null, command: cmd };
  }
}

function probeCommand(cmd: string, args: string[], fallbacks: string[] = []): ProbeResult {
  const isWin = process.platform === 'win32';
  const candidates = [cmd, ...fallbacks];
  if (isWin) {
    const expanded: string[] = [];
    for (const c of candidates) {
      expanded.push(c);
      if (!path.isAbsolute(c) && !c.toLowerCase().endsWith('.exe')) {
        expanded.push(`${c}.exe`);
      }
    }
    for (const candidate of expanded) {
      const res = probeSingleCommand(candidate, args);
      if (res.available) return res;
    }
    return { available: false, version: null, command: cmd };
  }
  for (const candidate of candidates) {
    const res = probeSingleCommand(candidate, args);
    if (res.available) return res;
  }
  return { available: false, version: null, command: cmd };
}

let cachedCapabilities: CapabilitiesResponse | null = null;
let cachedCommands: Record<'python' | 'gcc' | 'gpp' | 'javac' | 'java' | 'rscript', string> = {
  python: 'python3',
  gcc: 'gcc',
  gpp: 'g++',
  javac: 'javac',
  java: 'java',
  rscript: 'Rscript',
};

export function getToolchainCommand(key: keyof typeof cachedCommands): string {
  return cachedCommands[key];
}

export function detectToolchains(): CapabilitiesResponse {
  const pythonProbe = probeCommand('python3', ['--version'], ['python']);
  const nodeProbe = probeCommand(process.execPath, ['-v']);
  const gccProbe = probeCommand('gcc', ['--version']);
  const gppProbe = probeCommand('g++', ['--version']);
  const javacProbe = probeCommand('javac', ['-version']);
  const javaProbe = probeCommand('java', ['-version']);
  const rProbe = probeCommand('Rscript', ['--version']);
  const timeoutProbe = probeCommand('timeout', ['--version']);
  const prlimitProbe = probeCommand('prlimit', ['--version']);

  cachedCommands = {
    python: pythonProbe.command,
    gcc: gccProbe.command,
    gpp: gppProbe.command,
    javac: javacProbe.command,
    java: javaProbe.command,
    rscript: rProbe.command,
  };

  const languages: LanguageCapability[] = [
    {
      language: 'python',
      label: 'Python',
      extension: '.py',
      monacoLanguage: 'python',
      toolchainAvailable: pythonProbe.available,
      toolchainName: 'Python 3 AST & Interpreter',
      toolchainVersion: pythonProbe.version,
      analysisLevel: pythonProbe.available ? 'full' : 'limited',
      executionSupported: pythonProbe.available,
      notes: pythonProbe.available
        ? 'Full AST syntax parsing, scope/undefined-variable detection, complexity analysis, code review, and isolated execution.'
        : 'Python 3 runtime (python3/python) is not installed on this server; only basic static checks are available.',
    },
    {
      language: 'javascript',
      label: 'JavaScript',
      extension: '.js',
      monacoLanguage: 'javascript',
      toolchainAvailable: nodeProbe.available,
      toolchainName: 'Node.js Checker & Runtime',
      toolchainVersion: nodeProbe.version,
      analysisLevel: nodeProbe.available ? 'full' : 'limited',
      executionSupported: nodeProbe.available,
      notes: nodeProbe.available
        ? 'Real Node.js syntax checking (--check), static bug/security analysis, complexity estimation, and isolated execution.'
        : 'Node.js runtime unavailable.',
    },
    {
      language: 'c',
      label: 'C',
      extension: '.c',
      monacoLanguage: 'c',
      toolchainAvailable: gccProbe.available,
      toolchainName: 'GCC C Compiler',
      toolchainVersion: gccProbe.version,
      analysisLevel: gccProbe.available ? 'full' : 'limited',
      executionSupported: gccProbe.available,
      notes: gccProbe.available
        ? 'Real GCC compilation diagnostics (-fsyntax-only -Wall -Wextra -pedantic), security checks, and isolated execution.'
        : 'GCC compiler is not installed on this server; only structural static checks are available.',
    },
    {
      language: 'cpp',
      label: 'C++',
      extension: '.cpp',
      monacoLanguage: 'cpp',
      toolchainAvailable: gppProbe.available,
      toolchainName: 'G++ C++ Compiler',
      toolchainVersion: gppProbe.version,
      analysisLevel: gppProbe.available ? 'full' : 'limited',
      executionSupported: gppProbe.available,
      notes: gppProbe.available
        ? 'Real G++ C++17 compilation diagnostics (-fsyntax-only -Wall -Wextra), static checks, and isolated execution.'
        : 'G++ compiler is not installed on this server; only structural static checks are available.',
    },
    {
      language: 'java',
      label: 'Java',
      extension: '.java',
      monacoLanguage: 'java',
      toolchainAvailable: javacProbe.available,
      toolchainName: 'javac Compiler',
      toolchainVersion: javacProbe.version,
      analysisLevel: javacProbe.available ? 'full' : 'limited',
      executionSupported: javacProbe.available,
      notes: javacProbe.available
        ? 'Real javac compilation checks and isolated JVM execution.'
        : 'javac is not installed on this host. Structural/bracket/pattern analysis works, but full compilation and execution are disabled.',
    },
    {
      language: 'r',
      label: 'R',
      extension: '.R',
      monacoLanguage: 'r',
      toolchainAvailable: rProbe.available,
      toolchainName: 'Rscript Runtime',
      toolchainVersion: rProbe.version,
      analysisLevel: rProbe.available ? 'full' : 'limited',
      executionSupported: rProbe.available,
      notes: rProbe.available
        ? 'Real R syntax checking and isolated execution.'
        : 'Rscript is not installed on this host. Structural/pattern analysis works, but R parsing and execution are disabled.',
    },
  ];

  const hasLimits = timeoutProbe.available && prlimitProbe.available;
  const limitations: string[] = [
    'Subprocess isolation uses a dedicated temporary directory, stripped environment variables, wall-clock timeout, output buffer cap, and POSIX resource limits (prlimit/timeout).',
    'Kernel-level container/seccomp/network-namespace isolation is not enabled inside this single-container host; high-risk system/network calls are statically blocked before execution.',
  ];
  if (!hasLimits) {
    limitations.push('POSIX prlimit/timeout binary missing; fallback Node timer termination is used.');
  }

  cachedCapabilities = {
    languages,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    geminiModel: GEMINI_MODEL,
    sandbox: {
      enabled: true,
      isolationMethod: hasLimits
        ? 'Isolated temp dir + stripped env + timeout + prlimit (CPU, file size, process count)'
        : 'Isolated temp dir + stripped env + wall-clock timeout + output cap',
      timeLimitMs: SANDBOX_TIME_LIMIT_MS,
      memoryLimitMb: SANDBOX_MEMORY_LIMIT_MB,
      outputLimitBytes: SANDBOX_OUTPUT_LIMIT_BYTES,
      limitations,
    },
    database: {
      engine: 'SQLite (node:sqlite DatabaseSync)',
      persistent: true,
    },
  };

  return cachedCapabilities;
}

export function getCapabilities(): CapabilitiesResponse {
  if (!cachedCapabilities) {
    return detectToolchains();
  }
  return {
    ...cachedCapabilities,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
  };
}

export function getLanguageCapability(language: SupportedLanguage): LanguageCapability {
  const caps = getCapabilities();
  return caps.languages.find((l) => l.language === language)!;
}

export function ensureDataDir(): string {
  const dbPath = path.resolve(process.env.SQLITE_DB_PATH || './data/assistant.sqlite');
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dbPath;
}
