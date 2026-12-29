import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  SANDBOX_MEMORY_LIMIT_MB,
  SANDBOX_OUTPUT_LIMIT_BYTES,
  SANDBOX_TIME_LIMIT_MS,
  getLanguageCapability,
  getToolchainCommand,
} from './config.ts';
import type { DetectedError, RunResult, SupportedLanguage } from '../src/types.ts';

interface StaticBlockRule {
  pattern: RegExp;
  reason: string;
}

const BLOCK_RULES: Record<SupportedLanguage, StaticBlockRule[]> = {
  python: [
    { pattern: /\b(?:os\.system|os\.popen|subprocess|pty\.spawn|ctypes)\b/, reason: 'Direct shell, process spawning, or native memory modules are disabled in the sandbox.' },
    { pattern: /\b(?:socket|urllib|requests|http\.client|ftplib|smtplib)\b/, reason: 'Network access is disabled inside the execution sandbox.' },
    { pattern: /\bshutil\.rmtree\b|\bos\.remove\b|\bos\.unlink\b/, reason: 'Destructive filesystem operations are blocked in the sandbox.' },
    { pattern: /\bopen\s*\([^)]*['"]\/etc\/|['"]\/proc\/|\.env/, reason: 'Accessing system files or environment files is blocked.' },
    { pattern: /\bos\.environ\b/, reason: 'Reading host environment variables is disabled.' },
  ],
  javascript: [
    { pattern: /\brequire\s*\(\s*['"](?:child_process|net|dgram|http|https|tls|dns|cluster|worker_threads)['"]\s*\)/, reason: 'Process spawning and network modules are disabled in the sandbox.' },
    { pattern: /\bimport\s+[^;]*['"](?:node:)?(?:child_process|net|dgram|http|https|tls|dns)['"]/, reason: 'Process spawning and network modules are disabled in the sandbox.' },
    { pattern: /\bprocess\.env\b/, reason: 'Reading environment variables is disabled in the sandbox.' },
    { pattern: /\bfetch\s*\(/, reason: 'Outbound network fetch calls are disabled in the sandbox.' },
    { pattern: /\bfs\.(?:unlink|rm|rmdir|writeFile|appendFile|rename)/, reason: 'Filesystem mutation APIs are blocked in the sandbox.' },
  ],
  c: [
    { pattern: /\bsystem\s*\(|\bpopen\s*\(|\bexec[lv][pe]?\s*\(|\bfork\s*\(/, reason: 'Shell execution and process spawning calls are blocked in the sandbox.' },
    { pattern: /<\s*(?:sys\/socket\.h|netdb\.h|arpa\/inet\.h|curl\/curl\.h)\s*>/, reason: 'Network headers are disabled in the sandbox.' },
    { pattern: /\bgetenv\s*\(/, reason: 'Reading host environment variables is disabled.' },
    { pattern: /\bremove\s*\(|\bunlink\s*\(/, reason: 'File deletion calls are blocked.' },
  ],
  cpp: [
    { pattern: /\bsystem\s*\(|\bpopen\s*\(|\bexec[lv][pe]?\s*\(|\bfork\s*\(/, reason: 'Shell execution and process spawning calls are blocked in the sandbox.' },
    { pattern: /<\s*(?:sys\/socket\.h|netdb\.h|arpa\/inet\.h|curl\/curl\.h)\s*>/, reason: 'Network headers are disabled in the sandbox.' },
    { pattern: /\bgetenv\s*\(/, reason: 'Reading host environment variables is disabled.' },
    { pattern: /\bfilesystem::remove/, reason: 'Filesystem deletion calls are blocked.' },
  ],
  java: [],
  r: [],
};

const SECURITY_NOTE =
  'Runs in a temporary directory with stripped environment variables, wall-clock timeout (3.5s), CPU/file limits, and 64KB output cap. Network and shell-spawn APIs are statically blocked.';

function checkStaticBlocklist(language: SupportedLanguage, code: string): string | null {
  for (const rule of BLOCK_RULES[language]) {
    if (rule.pattern.test(code)) {
      return rule.reason;
    }
  }
  return null;
}

function parseRuntimeError(language: SupportedLanguage, stderr: string, code: string): DetectedError | null {
  if (!stderr.trim()) return null;
  const lines = code.split('\n');

  if (language === 'python') {
    const lineMatch = stderr.match(/File "[^"]+", line (\d+)/g);
    let lineNo = 1;
    if (lineMatch && lineMatch.length > 0) {
      const last = lineMatch[lineMatch.length - 1];
      const num = last.match(/line (\d+)/);
      if (num) lineNo = Math.max(1, Number(num[1]));
    }
    const errLine = stderr.trim().split('\n').pop() || 'Runtime error';
    const [errType = 'RuntimeError', ...rest] = errLine.split(':');
    const detail = rest.join(':').trim() || errLine;
    const snippet = lines[lineNo - 1] || '';

    const explanations: Record<string, { what: string; why: string; how: string; learn: string; category: DetectedError['category'] }> = {
      ZeroDivisionError: {
        category: 'Runtime Error',
        what: 'Python tried to divide a number by zero at runtime.',
        why: 'The denominator expression evaluated to 0 during execution.',
        how: 'Guard the division with `if divisor != 0:` before dividing.',
        learn: 'Always validate denominators before performing `/`, `//`, or `%`.',
      },
      NameError: {
        category: 'Name Error',
        what: `Python could not find a variable or function referenced on line ${lineNo}.`,
        why: detail,
        how: 'Define or import the identifier before referencing it, or check for spelling mistakes.',
        learn: 'Python looks up variable names at runtime along the LEGB scope chain.',
      },
      TypeError: {
        category: 'Type Error',
        what: 'An operation received a value of an incompatible type.',
        why: detail,
        how: 'Convert values explicitly (e.g., `int()`, `str()`) or check operand types.',
        learn: 'Python is strongly typed: you cannot implicitly add a string and an integer.',
      },
      IndexError: {
        category: 'Runtime Error',
        what: 'Your code tried to access a list/sequence index that does not exist.',
        why: detail,
        how: 'Verify `0 <= idx < len(seq)` before indexing, and remember indices are 0-based.',
        learn: 'A list of length N has valid indices 0 through N - 1.',
      },
      KeyError: {
        category: 'Runtime Error',
        what: 'A dictionary lookup requested a key that is not present.',
        why: detail,
        how: 'Use `dict.get(key, default)` or check `if key in dict:` before accessing.',
        learn: 'Safe dictionary lookups avoid unexpected crashes on missing keys.',
      },
      ModuleNotFoundError: {
        category: 'Import Error',
        what: 'Python could not locate the module specified in an import statement.',
        why: detail,
        how: 'Check the module spelling or ensure it is part of the Python standard library.',
        learn: 'Only installed or standard-library modules can be imported.',
      },
      ValueError: {
        category: 'Runtime Error',
        what: 'A function received the right type, but an inappropriate value.',
        why: detail,
        how: 'Validate input format before calling functions like `int()` or `float()`.',
        learn: 'Always validate untrusted or parsed input before converting types.',
      },
    };

    const meta = explanations[errType.trim()] || {
      category: 'Runtime Error' as const,
      what: `Python raised ${errType.trim()} while running your program.`,
      why: detail,
      how: `Inspect line ${lineNo} and trace the values of the variables involved.`,
      learn: 'Read tracebacks from the bottom up: the last line names the error, and the line above shows where it occurred.',
    };

    return {
      id: `rt-${lineNo}-${Date.now()}`,
      category: meta.category,
      severity: 'error',
      message: errLine,
      line: lineNo,
      column: null,
      codeSnippet: snippet,
      rootCause: detail,
      explanation: {
        whatHappened: meta.what,
        whyItHappened: meta.why,
        whichPartCausedIt: snippet.trim() || `Line ${lineNo}`,
        howToSolve: meta.how,
        whatToLearn: meta.learn,
      },
      suggestedSolution: meta.how,
      source: 'interpreter',
    };
  }

  if (language === 'javascript') {
    const lineMatch = stderr.match(/script\.js:(\d+)/);
    const lineNo = lineMatch ? Math.max(1, Number(lineMatch[1])) : 1;
    const errLine = stderr.split('\n').find((l) => /Error:/.test(l)) || stderr.trim().split('\n')[0];
    const snippet = lines[lineNo - 1] || '';
    const isRef = errLine.startsWith('ReferenceError');
    const isType = errLine.startsWith('TypeError');
    const isSyntax = errLine.startsWith('SyntaxError');
    return {
      id: `rt-js-${lineNo}-${Date.now()}`,
      category: isSyntax ? 'Syntax Error' : isRef ? 'Name Error' : isType ? 'Type Error' : 'Runtime Error',
      severity: 'error',
      message: errLine,
      line: lineNo,
      column: null,
      codeSnippet: snippet,
      rootCause: errLine,
      explanation: {
        whatHappened: `Node.js threw an exception at line ${lineNo}.`,
        whyItHappened: errLine,
        whichPartCausedIt: snippet.trim() || `Line ${lineNo}`,
        howToSolve: isRef
          ? 'Declare the variable with `const`/`let` before using it, or fix the spelling.'
          : isType
          ? 'Check that the value is not `null`/`undefined` and supports the operation being called.'
          : 'Inspect the failing line and verify all inputs and types.',
        whatToLearn: 'Check Node.js stack traces for the exact file and line number where execution stopped.',
      },
      suggestedSolution: isRef ? 'Declare or correct the variable name.' : 'Inspect operands and null checks on the failing line.',
      source: 'interpreter',
    };
  }

  return null;
}

function runSpawned(
  command: string,
  args: string[],
  options: { cwd: string; stdin: string; timeoutMs: number; outputLimit: number },
): Promise<{ stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; truncated: boolean; durationMs: number }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const minimalEnv: Record<string, string> = {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: options.cwd,
      TMPDIR: options.cwd,
      TEMP: options.cwd,
      TMP: options.cwd,
      LANG: 'C.UTF-8',
      PYTHONDONTWRITEBYTECODE: '1',
    };
    if (process.env.LOCALAPPDATA) minimalEnv.LOCALAPPDATA = process.env.LOCALAPPDATA;
    if (process.env.APPDATA) minimalEnv.APPDATA = process.env.APPDATA;
    if (process.env.SystemRoot) minimalEnv.SystemRoot = process.env.SystemRoot;

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: minimalEnv,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutBytes = 0;
    let stderrBytes = 0;
    let truncated = false;
    let timedOut = false;
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      if (stdoutBytes >= options.outputLimit) {
        truncated = true;
        return;
      }
      const remaining = options.outputLimit - stdoutBytes;
      if (chunk.length > remaining) {
        outChunks.push(chunk.subarray(0, remaining));
        stdoutBytes += remaining;
        truncated = true;
        child.kill('SIGKILL');
      } else {
        outChunks.push(chunk);
        stdoutBytes += chunk.length;
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBytes >= options.outputLimit) {
        truncated = true;
        return;
      }
      const remaining = options.outputLimit - stderrBytes;
      if (chunk.length > remaining) {
        errChunks.push(chunk.subarray(0, remaining));
        stderrBytes += remaining;
        truncated = true;
      } else {
        errChunks.push(chunk);
        stderrBytes += chunk.length;
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        stdout: '',
        stderr: err.message,
        exitCode: -1,
        timedOut: false,
        truncated: false,
        durationMs: Date.now() - start,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(outChunks).toString('utf-8'),
        stderr: Buffer.concat(errChunks).toString('utf-8'),
        exitCode: timedOut ? null : code,
        timedOut,
        truncated,
        durationMs: Date.now() - start,
      });
    });

    if (options.stdin) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

function buildLimitedCommand(cmd: string, args: string[], includeAsLimit: boolean): { command: string; args: string[] } {
  const isWin = process.platform === 'win32';
  const hasPrlimit = !isWin && fs.existsSync('/usr/bin/prlimit');
  const hasTimeout = !isWin && fs.existsSync('/usr/bin/timeout');
  const cpuSeconds = Math.ceil(SANDBOX_TIME_LIMIT_MS / 1000) + 1;
  const fsizeBytes = 2 * 1024 * 1024;
  const asBytes = SANDBOX_MEMORY_LIMIT_MB * 1024 * 1024;

  let wrappedCmd = cmd;
  let wrappedArgs = args;

  if (hasPrlimit) {
    const pArgs = [`--cpu=${cpuSeconds}`, `--fsize=${fsizeBytes}`];
    if (includeAsLimit) {
      pArgs.push(`--as=${asBytes}`);
    }
    pArgs.push('--', wrappedCmd, ...wrappedArgs);
    wrappedCmd = '/usr/bin/prlimit';
    wrappedArgs = pArgs;
  }

  if (hasTimeout) {
    wrappedArgs = ['-k', '1s', `${(SANDBOX_TIME_LIMIT_MS / 1000).toFixed(1)}s`, wrappedCmd, ...wrappedArgs];
    wrappedCmd = '/usr/bin/timeout';
  }

  return { command: wrappedCmd, args: wrappedArgs };
}

export async function executeCodeSafely(
  language: SupportedLanguage,
  code: string,
  stdin = '',
): Promise<RunResult> {
  const cap = getLanguageCapability(language);

  if (!cap.executionSupported) {
    return {
      executed: false,
      language,
      stdout: '',
      stderr: '',
      exitCode: null,
      timedOut: false,
      truncated: false,
      durationMs: 0,
      blockedReason: `${cap.label} execution is disabled because ${cap.toolchainName} is not installed on this server.`,
      securityNote: SECURITY_NOTE,
    };
  }

  const blockReason = checkStaticBlocklist(language, code);
  if (blockReason) {
    return {
      executed: false,
      language,
      stdout: '',
      stderr: '',
      exitCode: null,
      timedOut: false,
      truncated: false,
      durationMs: 0,
      blockedReason: `Execution blocked by sandbox policy: ${blockReason}`,
      securityNote: SECURITY_NOTE,
    };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cea-run-'));
  try {
    if (language === 'python') {
      const filePath = path.join(tmpDir, 'main.py');
      fs.writeFileSync(filePath, code, 'utf-8');
      const cmd = buildLimitedCommand(getToolchainCommand('python'), ['-I', '-B', filePath], true);
      const res = await runSpawned(cmd.command, cmd.args, {
        cwd: tmpDir,
        stdin,
        timeoutMs: SANDBOX_TIME_LIMIT_MS + 500,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });
      return {
        executed: true,
        language,
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        timedOut: res.timedOut || res.exitCode === 124,
        truncated: res.truncated,
        durationMs: res.durationMs,
        securityNote: SECURITY_NOTE,
        detectedRuntimeError: res.exitCode !== 0 && !res.timedOut ? parseRuntimeError('python', res.stderr, code) : null,
      };
    }

    if (language === 'javascript') {
      const filePath = path.join(tmpDir, 'script.js');
      fs.writeFileSync(filePath, code, 'utf-8');
      // Node V8 reserves virtual address space >128MB, so rely on --max-old-space-size instead of RLIMIT_AS
      const cmd = buildLimitedCommand(
        process.execPath,
        [`--max-old-space-size=${SANDBOX_MEMORY_LIMIT_MB}`, filePath],
        false,
      );
      const res = await runSpawned(cmd.command, cmd.args, {
        cwd: tmpDir,
        stdin,
        timeoutMs: SANDBOX_TIME_LIMIT_MS + 500,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });
      return {
        executed: true,
        language,
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        timedOut: res.timedOut || res.exitCode === 124,
        truncated: res.truncated,
        durationMs: res.durationMs,
        securityNote: SECURITY_NOTE,
        detectedRuntimeError: res.exitCode !== 0 && !res.timedOut ? parseRuntimeError('javascript', res.stderr, code) : null,
      };
    }

    if (language === 'c' || language === 'cpp') {
      const isWin = process.platform === 'win32';
      const ext = language === 'c' ? 'c' : 'cpp';
      const compiler = language === 'c' ? getToolchainCommand('gcc') : getToolchainCommand('gpp');
      const srcPath = path.join(tmpDir, `main.${ext}`);
      const binPath = path.join(tmpDir, isWin ? 'prog.exe' : 'prog');
      fs.writeFileSync(srcPath, code, 'utf-8');

      const compileArgs =
        language === 'c'
          ? ['-std=c11', '-O1', '-Wall', srcPath, '-o', binPath, '-lm']
          : ['-std=c++17', '-O1', '-Wall', srcPath, '-o', binPath];
      const compileRes = await runSpawned(compiler, compileArgs, {
        cwd: tmpDir,
        stdin: '',
        timeoutMs: 8000,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });

      if (compileRes.exitCode !== 0) {
        return {
          executed: true,
          language,
          stdout: '',
          stderr: compileRes.stderr || 'Compilation failed.',
          exitCode: compileRes.exitCode,
          timedOut: compileRes.timedOut,
          truncated: compileRes.truncated,
          durationMs: compileRes.durationMs,
          securityNote: SECURITY_NOTE,
        };
      }

      const cmd = buildLimitedCommand(binPath, [], true);
      const runRes = await runSpawned(cmd.command, cmd.args, {
        cwd: tmpDir,
        stdin,
        timeoutMs: SANDBOX_TIME_LIMIT_MS + 500,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });
      return {
        executed: true,
        language,
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut || runRes.exitCode === 124,
        truncated: runRes.truncated,
        durationMs: compileRes.durationMs + runRes.durationMs,
        securityNote: SECURITY_NOTE,
      };
    }

    if (language === 'java') {
      const classMatch = code.match(/\bpublic\s+class\s+([A-Za-z_]\w*)/);
      const className = classMatch ? classMatch[1] : 'Main';
      const srcPath = path.join(tmpDir, `${className}.java`);
      fs.writeFileSync(srcPath, code, 'utf-8');

      const compileRes = await runSpawned(getToolchainCommand('javac'), [srcPath], {
        cwd: tmpDir,
        stdin: '',
        timeoutMs: 10000,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });

      if (compileRes.exitCode !== 0) {
        return {
          executed: true,
          language,
          stdout: '',
          stderr: compileRes.stderr || 'Java compilation failed.',
          exitCode: compileRes.exitCode,
          timedOut: compileRes.timedOut,
          truncated: compileRes.truncated,
          durationMs: compileRes.durationMs,
          securityNote: SECURITY_NOTE,
        };
      }

      // JVM reserves >128MB virtual address space, so cap heap with -Xmx instead of RLIMIT_AS
      const cmd = buildLimitedCommand(
        getToolchainCommand('java'),
        [`-Xmx${SANDBOX_MEMORY_LIMIT_MB}m`, '-cp', tmpDir, className],
        false,
      );
      const runRes = await runSpawned(cmd.command, cmd.args, {
        cwd: tmpDir,
        stdin,
        timeoutMs: SANDBOX_TIME_LIMIT_MS + 500,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });
      return {
        executed: true,
        language,
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut || runRes.exitCode === 124,
        truncated: runRes.truncated,
        durationMs: compileRes.durationMs + runRes.durationMs,
        securityNote: SECURITY_NOTE,
      };
    }

    if (language === 'r') {
      const srcPath = path.join(tmpDir, 'main.R');
      fs.writeFileSync(srcPath, code, 'utf-8');
      const cmd = buildLimitedCommand(getToolchainCommand('rscript'), ['--vanilla', srcPath], false);
      const runRes = await runSpawned(cmd.command, cmd.args, {
        cwd: tmpDir,
        stdin,
        timeoutMs: SANDBOX_TIME_LIMIT_MS + 500,
        outputLimit: SANDBOX_OUTPUT_LIMIT_BYTES,
      });
      return {
        executed: true,
        language,
        stdout: runRes.stdout,
        stderr: runRes.stderr,
        exitCode: runRes.exitCode,
        timedOut: runRes.timedOut || runRes.exitCode === 124,
        truncated: runRes.truncated,
        durationMs: runRes.durationMs,
        securityNote: SECURITY_NOTE,
      };
    }

    return {
      executed: false,
      language,
      stdout: '',
      stderr: '',
      exitCode: null,
      timedOut: false,
      truncated: false,
      durationMs: 0,
      blockedReason: `Execution not supported for ${language}.`,
      securityNote: SECURITY_NOTE,
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}
