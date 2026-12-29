import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getLanguageCapability, getToolchainCommand } from './config.ts';
import type { AnalysisResult, CodeStructure, DetectedError, SupportedLanguage } from '../src/types.ts';

function spawnWithInput(
  cmd: string,
  args: string[],
  stdin: string,
  timeoutMs = 5000,
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  return new Promise((resolve) => {
    const tempDir = os.tmpdir();
    const minimalEnv: Record<string, string> = {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: tempDir,
      TMPDIR: tempDir,
      TEMP: tempDir,
      TMP: tempDir,
      LANG: 'C.UTF-8',
      PYTHONDONTWRITEBYTECODE: '1',
    };
    if (process.env.LOCALAPPDATA) minimalEnv.LOCALAPPDATA = process.env.LOCALAPPDATA;
    if (process.env.APPDATA) minimalEnv.APPDATA = process.env.APPDATA;
    if (process.env.SystemRoot) minimalEnv.SystemRoot = process.env.SystemRoot;

    const child = spawn(cmd, args, {
      shell: false,
      env: minimalEnv,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stdout.on('data', (c: Buffer) => out.push(c));
    child.stderr.on('data', (c: Buffer) => err.push(c));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ stdout: '', stderr: e.message, exitCode: -1 });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        stdout: Buffer.concat(out).toString('utf-8'),
        stderr: Buffer.concat(err).toString('utf-8'),
        exitCode: code,
      });
    });
    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

function getLine(lines: string[], n: number): string {
  return n >= 1 && n <= lines.length ? lines[n - 1] : '';
}

function checkBalancedBrackets(code: string, language: SupportedLanguage): DetectedError[] {
  const errors: DetectedError[] = [];
  const stack: Array<{ ch: string; line: number; col: number }> = [];
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
  const lines = code.split('\n');
  let inSingle = false;
  let inDouble = false;
  let inBlockComment = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      const next = line[j + 1];
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          j++;
        }
        continue;
      }
      if (!inSingle && !inDouble) {
        if (language !== 'r' && ch === '/' && next === '/') break;
        if (language === 'r' && ch === '#') break;
        if (language !== 'r' && ch === '/' && next === '*') {
          inBlockComment = true;
          j++;
          continue;
        }
      }
      if (ch === '\\') {
        j++;
        continue;
      }
      if (ch === "'" && !inDouble) {
        inSingle = !inSingle;
        continue;
      }
      if (ch === '"' && !inSingle) {
        inDouble = !inDouble;
        continue;
      }
      if (inSingle || inDouble) continue;

      if (ch === '(' || ch === '[' || ch === '{') {
        stack.push({ ch, line: i + 1, col: j + 1 });
      } else if (ch in pairs) {
        const top = stack[stack.length - 1];
        if (!top || top.ch !== pairs[ch]) {
          errors.push({
            id: `brk-${i + 1}-${j + 1}`,
            category: 'Syntax Error',
            severity: 'error',
            message: `Unmatched closing bracket '${ch}'`,
            line: i + 1,
            column: j + 1,
            codeSnippet: line,
            rootCause: `Found '${ch}' with no matching opening '${pairs[ch]}'.`,
            explanation: {
              whatHappened: `There is an extra or mismatched '${ch}' on line ${i + 1}.`,
              whyItHappened: 'Opening and closing brackets must always pair up in LIFO (last-in, first-out) order.',
              whichPartCausedIt: line.trim(),
              howToSolve: `Remove the stray '${ch}' or add its matching '${pairs[ch]}' earlier.`,
              whatToLearn: 'Consistent indentation helps catch bracket mismatches immediately.',
            },
            suggestedSolution: `Fix the bracket pairing around line ${i + 1}, column ${j + 1}.`,
            source: 'static',
          });
        } else {
          stack.pop();
        }
      }
    }
  }

  for (const unclosed of stack) {
    const line = getLine(lines, unclosed.line);
    const closer = unclosed.ch === '(' ? ')' : unclosed.ch === '[' ? ']' : '}';
    errors.push({
      id: `brk-open-${unclosed.line}-${unclosed.col}`,
      category: 'Syntax Error',
      severity: 'error',
      message: `Unclosed opening bracket '${unclosed.ch}'`,
      line: unclosed.line,
      column: unclosed.col,
      codeSnippet: line,
      rootCause: `'${unclosed.ch}' opened on line ${unclosed.line} is never closed with '${closer}'.`,
      explanation: {
        whatHappened: `The opening '${unclosed.ch}' on line ${unclosed.line} has no closing '${closer}'.`,
        whyItHappened: 'Every opening delimiter requires a matching closing delimiter before the file ends.',
        whichPartCausedIt: line.trim(),
        howToSolve: `Add a matching '${closer}' at the end of the corresponding block or expression.`,
        whatToLearn: 'Pair delimiters as you type them to prevent syntax errors.',
      },
      suggestedSolution: `Insert '${closer}' to close the '${unclosed.ch}' opened on line ${unclosed.line}.`,
      source: 'static',
    });
  }

  return errors;
}

function extractGenericStructure(code: string, language: SupportedLanguage): CodeStructure {
  const lines = code.split('\n');
  const variables: CodeStructure['variables'] = [];
  const functions: CodeStructure['functions'] = [];
  const loops: CodeStructure['loops'] = [];
  const imports: CodeStructure['imports'] = [];
  let maxLoopDepth = 0;
  let currentBraceDepth = 0;
  const loopStack: number[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    const ln = i + 1;

    if (!trimmed || trimmed.startsWith('//') || (language === 'r' && trimmed.startsWith('#'))) continue;

    // Imports
    if (language === 'javascript') {
      const imp = trimmed.match(/^(?:import\s+.+\s+from\s+['"]([^'"]+)['"]|const\s+\w+\s*=\s*require\(['"]([^'"]+)['"]\))/);
      if (imp) imports.push({ name: imp[1] || imp[2], line: ln });
      const fn = trimmed.match(/^(?:async\s+)?function\s+(\w+)\s*\(([^)]*)\)/);
      if (fn) functions.push({ name: fn[1], line: ln, params: fn[2].split(',').map((s) => s.trim()).filter(Boolean) });
      const arrow = trimmed.match(/^(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
      if (arrow) functions.push({ name: arrow[1], line: ln, params: arrow[2].split(',').map((s) => s.trim()).filter(Boolean) });
      const v = trimmed.match(/^(?:const|let|var)\s+(\w+)\s*=/);
      if (v && !arrow) variables.push({ name: v[1], line: ln, scope: currentBraceDepth > 0 ? 'local' : 'module', kind: 'declaration' });
    } else if (language === 'c' || language === 'cpp') {
      const inc = trimmed.match(/^#include\s*[<"]([^>"]+)[>"]/);
      if (inc) imports.push({ name: inc[1], line: ln });
      const fn = trimmed.match(/^(?:static\s+|inline\s+|unsigned\s+|const\s+)*(?:void|int|long|double|float|char|bool|string|std::string|auto)\s+(\w+)\s*\(([^)]*)\)\s*\{?/);
      if (fn && !['if', 'for', 'while', 'switch'].includes(fn[1])) {
        functions.push({ name: fn[1], line: ln, params: fn[2].split(',').map((s) => s.trim()).filter(Boolean) });
      }
      const v = trimmed.match(/^(?:int|long|double|float|char|bool|string|auto|const\s+\w+)\s+(\w+)\s*(?:=|;|\[)/);
      if (v && !fn) variables.push({ name: v[1], line: ln, scope: currentBraceDepth > 0 ? 'local' : 'global', kind: 'declaration' });
    } else if (language === 'java') {
      const imp = trimmed.match(/^import\s+([^;]+);/);
      if (imp) imports.push({ name: imp[1], line: ln });
      const fn = trimmed.match(/^(?:public|private|protected)?\s*(?:static\s+)?[\w<>[\]]+\s+(\w+)\s*\(([^)]*)\)\s*\{?/);
      if (fn && !['if', 'for', 'while', 'switch', 'new'].includes(fn[1])) {
        functions.push({ name: fn[1], line: ln, params: fn[2].split(',').map((s) => s.trim()).filter(Boolean) });
      }
    } else if (language === 'r') {
      const imp = trimmed.match(/^(?:library|require)\s*\(([^)]+)\)/);
      if (imp) imports.push({ name: imp[1].replace(/['"]/g, ''), line: ln });
      const fn = trimmed.match(/^(\w+)\s*(?:<-|=)\s*function\s*\(([^)]*)\)/);
      if (fn) functions.push({ name: fn[1], line: ln, params: fn[2].split(',').map((s) => s.trim()).filter(Boolean) });
      const v = trimmed.match(/^(\w+)\s*<-\s*/);
      if (v && !fn) variables.push({ name: v[1], line: ln, scope: 'global', kind: 'assignment' });
    }

    // Loops
    const loopMatch = trimmed.match(/^(?:for|while|repeat)\b/);
    if (loopMatch) {
      loopStack.push(currentBraceDepth);
      const depth = loopStack.length;
      if (depth > maxLoopDepth) maxLoopDepth = depth;
      loops.push({ type: loopMatch[0], line: ln, nestingDepth: depth });
    }

    const opens = (trimmed.match(/\{/g) || []).length;
    const closes = (trimmed.match(/\}/g) || []).length;
    currentBraceDepth = Math.max(0, currentBraceDepth + opens - closes);
    while (loopStack.length > 0 && currentBraceDepth <= loopStack[loopStack.length - 1] && closes > 0) {
      loopStack.pop();
    }
  }

  let hasRecursion = false;
  for (const fn of functions) {
    const callRe = new RegExp(`\\b${fn.name}\\s*\\(`);
    const occurrences = code.split('\n').slice(fn.line).filter((l) => callRe.test(l)).length;
    if (occurrences > 0 && fn.name !== 'main') {
      hasRecursion = true;
    }
  }

  let time = 'O(1)';
  if (hasRecursion) time = 'O(n) to O(2^n) (recursive heuristic)';
  else if (maxLoopDepth === 1) time = 'O(n)';
  else if (maxLoopDepth === 2) time = 'O(n^2)';
  else if (maxLoopDepth >= 3) time = `O(n^${maxLoopDepth})`;

  return {
    variables,
    functions,
    loops,
    imports,
    lineCount: lines.length,
    nonEmptyLines: lines.filter((l) => l.trim().length > 0).length,
    complexity: {
      time,
      space: hasRecursion ? 'O(n) call stack' : variables.length > 0 ? 'O(1) to O(n)' : 'O(1)',
      basis: 'Heuristic Estimate',
      rationale: hasRecursion
        ? 'Structural scan detected a possible recursive self-call inside a function body.'
        : maxLoopDepth > 0
        ? `Structural scan estimated max loop nesting depth of ${maxLoopDepth}.`
        : 'Structural scan found no explicit loop headers or recursion.',
      maxLoopDepth,
      hasRecursion,
    },
  };
}

const PYTHON_BUILTINS_AND_KEYWORDS = new Set([
  'True', 'False', 'None', 'and', 'or', 'not', 'in', 'is', 'if', 'elif', 'else',
  'for', 'while', 'def', 'class', 'return', 'import', 'from', 'as', 'try', 'except',
  'finally', 'with', 'pass', 'break', 'continue', 'lambda', 'yield', 'global',
  'nonlocal', 'assert', 'raise', 'del', 'async', 'await',
  'abs', 'all', 'any', 'bool', 'bytes', 'callable', 'chr', 'classmethod', 'complex',
  'dict', 'dir', 'divmod', 'enumerate', 'eval', 'exec', 'filter', 'float', 'format',
  'frozenset', 'getattr', 'globals', 'hasattr', 'hash', 'hex', 'id', 'input', 'int',
  'isinstance', 'issubclass', 'iter', 'len', 'list', 'locals', 'map', 'max', 'min',
  'next', 'object', 'oct', 'open', 'ord', 'pow', 'print', 'property', 'range', 'repr',
  'reversed', 'round', 'set', 'setattr', 'slice', 'sorted', 'staticmethod', 'str',
  'sum', 'super', 'tuple', 'type', 'vars', 'zip', '__name__', '__file__', '__doc__',
]);

function stripPythonCommentAndStrings(line: string): { noComment: string; noStrings: string } {
  let inSingle = false;
  let inDouble = false;
  let noComment = '';
  let noStrings = '';

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && (inSingle || inDouble)) {
      noComment += ch + (line[i + 1] || '');
      noStrings += '  ';
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      noComment += ch;
      noStrings += ' ';
      continue;
    }
    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      noComment += ch;
      noStrings += ' ';
      continue;
    }
    if (ch === '#' && !inSingle && !inDouble) {
      break;
    }
    noComment += ch;
    noStrings += inSingle || inDouble ? ' ' : ch;
  }

  return { noComment, noStrings };
}

function collectPythonDefinedNames(lines: string[]): Set<string> {
  const defined = new Set<string>(PYTHON_BUILTINS_AND_KEYWORDS);
  for (const raw of lines) {
    const { noComment, noStrings } = stripPythonCommentAndStrings(raw);
    const trimmed = noComment.trim();
    if (!trimmed) continue;

    // Function definitions + parameters
    const defMatch = trimmed.match(/^(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/);
    if (defMatch) {
      defined.add(defMatch[1]);
      for (const part of defMatch[2].split(',')) {
        const param = part.split('=')[0].split(':')[0].replace(/^\*+/, '').trim();
        if (/^[A-Za-z_]\w*$/.test(param)) defined.add(param);
      }
      continue;
    }

    // Class definitions
    const clsMatch = trimmed.match(/^class\s+(\w+)\b/);
    if (clsMatch) {
      defined.add(clsMatch[1]);
      continue;
    }

    // Imports
    const impFrom = trimmed.match(/^from\s+[\w.]+\s+import\s+(.+)$/);
    if (impFrom) {
      for (const item of impFrom[1].split(',')) {
        const parts = item.trim().split(/\s+as\s+/);
        const name = (parts[1] || parts[0]).trim();
        if (/^[A-Za-z_]\w*$/.test(name)) defined.add(name);
      }
      continue;
    }
    const imp = trimmed.match(/^import\s+(.+)$/);
    if (imp) {
      for (const item of imp[1].split(',')) {
        const parts = item.trim().split(/\s+as\s+/);
        const name = (parts[1] || parts[0].split('.')[0]).trim();
        if (/^[A-Za-z_]\w*$/.test(name)) defined.add(name);
      }
      continue;
    }

    // For-loop targets
    const forMatch = trimmed.match(/^(?:async\s+)?for\s+(.+?)\s+in\s+/);
    if (forMatch) {
      for (const m of forMatch[1].matchAll(/\b([A-Za-z_]\w*)\b/g)) {
        defined.add(m[1]);
      }
      continue;
    }

    // Except / with aliases
    const asMatch = trimmed.match(/\bas\s+([A-Za-z_]\w*)\b/);
    if (asMatch) defined.add(asMatch[1]);

    // Assignments (ignoring ==, !=, <=, >=, comparisons)
    const cleanTrim = noStrings.trim();
    const assignMatch = cleanTrim.match(/^([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?::[^=]+)?=(?!=)/);
    if (assignMatch && !/^(if|elif|while|assert|return|print)\b/.test(cleanTrim)) {
      for (const m of assignMatch[1].matchAll(/\b([A-Za-z_]\w*)\b/g)) {
        defined.add(m[1]);
      }
    }
  }
  return defined;
}

export function analyzePythonStaticFallback(code: string): DetectedError[] {
  const errors: DetectedError[] = checkBalancedBrackets(code, 'python');
  const lines = code.split('\n');
  const defined = collectPythonDefinedNames(lines);
  const reportedUndef = new Set<string>();

  const checkUndefinedInExpr = (expr: string, lineNo: number, fullLine: string) => {
    const { noStrings } = stripPythonCommentAndStrings(expr);
    // Strip keyword arg names like `sep=` or `end=`
    const withoutKwargs = noStrings.replace(/\b([A-Za-z_]\w*)\s*=(?!=)/g, ' ');
    for (const m of withoutKwargs.matchAll(/\b([A-Za-z_]\w*)\b/g)) {
      const name = m[1];
      const start = m.index ?? 0;
      const prevChar = start > 0 ? withoutKwargs[start - 1] : '';
      if (prevChar === '.') continue; // attribute access like bucket.append
      if (defined.has(name)) continue;
      const key = `${lineNo}:${name}`;
      if (reportedUndef.has(key)) continue;
      reportedUndef.add(key);

      const isCall = withoutKwargs.slice(start + name.length).trimStart().startsWith('(');
      errors.push({
        id: `py-fb-undef-${lineNo}-${name}`,
        category: isCall ? 'Missing Function' : 'Undefined Variable',
        severity: 'error',
        message: `NameError: name '${name}' is not defined`,
        line: lineNo,
        column: fullLine.indexOf(name) >= 0 ? fullLine.indexOf(name) + 1 : 1,
        codeSnippet: fullLine,
        rootCause: `The identifier '${name}' is referenced before it has been assigned, imported, or defined in scope.`,
        explanation: {
          whatHappened: `Line ${lineNo} references '${name}', which is not defined anywhere in this snippet.`,
          whyItHappened: 'Common causes include typos, missing variable declarations, or forgetting an import.',
          whichPartCausedIt: fullLine.trim(),
          howToSolve: `Define or import '${name}' before line ${lineNo}, or fix its spelling.`,
          whatToLearn: 'Python resolves names using the LEGB rule (Local, Enclosing, Global, Built-in).',
        },
        suggestedSolution: `Define '${name}' before using it on line ${lineNo}.`,
        source: 'static',
      });
    }
  };

  lines.forEach((raw, idx) => {
    const ln = idx + 1;
    const { noComment, noStrings } = stripPythonCommentAndStrings(raw);
    const trimmed = noComment.trim();
    if (!trimmed) return;

    // 1. Missing colon on block headers: def, if, elif, else, for, while, class, try, except, finally, with
    const headerMatch = trimmed.match(/^(?:async\s+)?(def|if|elif|else|for|while|class|try|except|finally|with)\b/);
    if (headerMatch) {
      const endsWithContinuation = /[\\(\[,]$/.test(trimmed);
      const isInlineExpr = headerMatch[1] === 'if' && /\belse\b/.test(trimmed) && !trimmed.endsWith(':');
      if (!trimmed.endsWith(':') && !endsWithContinuation && !isInlineExpr) {
        errors.push({
          id: `py-fb-colon-${ln}`,
          category: 'Syntax Error',
          severity: 'error',
          message: `SyntaxError: expected ':' at end of '${headerMatch[1]}' statement`,
          line: ln,
          column: raw.trimEnd().length + 1,
          codeSnippet: raw,
          rootCause: `Missing colon ':' at the end of a '${headerMatch[1]}' compound statement header.`,
          explanation: {
            whatHappened: `Line ${ln} starts a '${headerMatch[1]}' block header without a trailing colon ':'.`,
            whyItHappened: 'Python requires every block header line to end with ":" so the parser knows where the indented block begins.',
            whichPartCausedIt: trimmed,
            howToSolve: `Add ':' to the end of line ${ln}.`,
            whatToLearn: 'Every def, class, if, elif, else, for, while, try, except, finally, and with header ends with ":".',
          },
          suggestedSolution: `Append ':' to the end of line ${ln}.`,
          correctedExample: `${raw.trimEnd()}:`,
          source: 'static',
        });
      }
    }

    // 2. Mutable default arguments in def lines (e.g., def add_item(item, bucket=[]):)
    if (/^(?:async\s+)?def\s+(\w+)\s*\(/.test(trimmed)) {
      const fnNameMatch = trimmed.match(/^(?:async\s+)?def\s+(\w+)/);
      const fnName = fnNameMatch ? fnNameMatch[1] : 'function';
      const mutMatch = noStrings.match(/=\s*(\[\s*\]|\{\s*\}|set\s*\(\s*\)|list\s*\(\s*\)|dict\s*\(\s*\))/);
      if (mutMatch) {
        errors.push({
          id: `py-fb-mutdef-${ln}`,
          category: 'Logical Mistake',
          severity: 'warning',
          message: `Mutable default argument in function '${fnName}'`,
          line: ln,
          column: (mutMatch.index ?? 0) + 1,
          codeSnippet: raw,
          rootCause: 'Default parameter values are evaluated once when the function is defined, not on each call.',
          explanation: {
            whatHappened: `Function '${fnName}' on line ${ln} uses a mutable default argument (${mutMatch[1]}).`,
            whyItHappened: 'All calls omitting this argument share and mutate the same object in memory.',
            whichPartCausedIt: trimmed,
            howToSolve: 'Use None as the default value and initialize a fresh list/dict/set inside the function body.',
            whatToLearn: 'Mutable defaults are a classic Python gotcha that cause state to leak across calls.',
          },
          suggestedSolution: 'Replace the default with None and initialize it inside the function (`if param is None: param = []`).',
          source: 'static',
        });
      }
    }

    // 3. Python 2 print "..." statement without parentheses
    const py2PrintMatch = trimmed.match(/^print\s+(?!\()(.+)$/);
    if (py2PrintMatch && !/^print\s*=/.test(trimmed)) {
      const indent = raw.match(/^\s*/)?.[0] || '';
      const arg = py2PrintMatch[1].trim();
      errors.push({
        id: `py-fb-py2print-${ln}`,
        category: 'Syntax Error',
        severity: 'error',
        message: "SyntaxError: Missing parentheses in call to 'print'",
        line: ln,
        column: raw.indexOf('print') + 1,
        codeSnippet: raw,
        rootCause: 'Python 2 style print statement used without parentheses in Python 3.',
        explanation: {
          whatHappened: `Line ${ln} uses Python 2 \`print\` syntax without parentheses.`,
          whyItHappened: 'In Python 3, `print()` is a built-in function and always requires parentheses around its arguments.',
          whichPartCausedIt: trimmed,
          howToSolve: `Wrap the printed expression in parentheses: \`print(${arg})\`.`,
          whatToLearn: 'Always write print(...) as a function call in Python 3.',
        },
        suggestedSolution: `Change to print(${arg}).`,
        correctedExample: `${indent}print(${arg})`,
        source: 'static',
      });
      checkUndefinedInExpr(arg, ln, raw);
    }

    // 4. == None / != None comparison instead of is None / is not None
    if (/[^=!<>]==\s*None\b|\bNone\s*==[^=]|!=\s*None\b|\bNone\s*!=/.test(noStrings)) {
      const isNot = /!=\s*None\b|\bNone\s*!=/.test(noStrings);
      errors.push({
        id: `py-fb-none-${ln}`,
        category: 'Style / Quality',
        severity: 'info',
        message: isNot
          ? "Use 'is not None' instead of '!= None'"
          : "Use 'is None' / 'is not None' instead of '== None'",
        line: ln,
        column: raw.indexOf('None') >= 0 ? raw.indexOf('None') + 1 : 1,
        codeSnippet: raw,
        rootCause: 'PEP 8 recommends identity checks (`is` / `is not`) when comparing with the singleton None.',
        explanation: {
          whatHappened: `Line ${ln} compares against \`None\` using \`${isNot ? '!=' : '=='}\`.`,
          whyItHappened: 'Custom `__eq__` methods can behave unexpectedly with `None`; `is` checks exact identity.',
          whichPartCausedIt: trimmed,
          howToSolve: `Replace \`${isNot ? '!= None' : '== None'}\` with \`${isNot ? 'is not None' : 'is None'}\`.`,
          whatToLearn: 'In Python, None is a singleton, so always compare using `is` / `is not`.',
        },
        suggestedSolution: `Replace \`${isNot ? '!= None' : '== None'}\` with \`${isNot ? 'is not None' : 'is None'}\`.`,
        correctedExample: isNot
          ? raw.replace(/!=\s*None\b/, 'is not None')
          : raw.replace(/==\s*None\b/, 'is None'),
        source: 'static',
      });
    }

    // 5. Undefined variables in print(...) calls
    for (const pm of noStrings.matchAll(/\bprint\s*\(([^)]*)\)/g)) {
      const origStart = (pm.index ?? 0) + pm[0].indexOf('(') + 1;
      const origEnd = origStart + pm[1].length;
      checkUndefinedInExpr(noComment.slice(origStart, origEnd), ln, raw);
    }

    // 6. Undefined variables in if / elif / while conditions
    const condMatch = trimmed.match(/^(?:if|elif|while)\s+(.+?)\s*:?\s*$/);
    if (condMatch) {
      checkUndefinedInExpr(condMatch[1], ln, raw);
    }
  });

  return errors;
}

async function analyzePython(code: string): Promise<{ errors: DetectedError[]; structure: CodeStructure; engineSummary: string }> {
  const helperPath = path.resolve(process.cwd(), 'server', 'pythonHelper.py');
  const preferredCmd = getToolchainCommand('python');
  const candidates = Array.from(new Set([preferredCmd, 'python3', 'python']));
  let res: { stdout: string; stderr: string; exitCode: number | null } = {
    stdout: '',
    stderr: 'not executed',
    exitCode: -1,
  };
  let usedCmd = preferredCmd;

  for (const cmd of candidates) {
    const attempt = await spawnWithInput(cmd, [helperPath], code, 5000);
    if (attempt.exitCode === 0 && attempt.stdout.trim()) {
      res = attempt;
      usedCmd = cmd;
      break;
    }
    res = attempt;
  }

  if (res.exitCode !== 0 || !res.stdout.trim()) {
    return {
      errors: analyzePythonStaticFallback(code),
      structure: extractGenericStructure(code, 'python'),
      engineSummary: 'Fallback static analyzer (pythonHelper unavailable)',
    };
  }

  try {
    const parsed = JSON.parse(res.stdout) as {
      errors: Omit<DetectedError, 'id'>[];
      structure: CodeStructure;
      parsed?: boolean;
    };
    const astErrors: DetectedError[] = parsed.errors.map((e, i) => ({ ...e, id: `py-${e.line}-${i}` }));

    // When ast.parse stops at the first SyntaxError, supplement with static checks so
    // errors on other lines (mutable defaults, Python 2 print, == None, undefined vars) are not missed.
    if (parsed.parsed === false) {
      const staticErrors = analyzePythonStaticFallback(code);
      const seenKeys = new Set(
        astErrors.map((e) => `${e.line}:${e.category}:${e.message.toLowerCase().slice(0, 28)}`),
      );
      for (const se of staticErrors) {
        const key = `${se.line}:${se.category}:${se.message.toLowerCase().slice(0, 28)}`;
        const sameLineSyntax = se.category === 'Syntax Error' && astErrors.some((e) => e.line === se.line && e.category === 'Syntax Error');
        if (!seenKeys.has(key) && !sameLineSyntax) {
          seenKeys.add(key);
          astErrors.push(se);
        }
      }
      astErrors.sort((a, b) => a.line - b.line);
    }

    return {
      errors: astErrors,
      structure: parsed.structure,
      engineSummary: `${usedCmd} AST parser + scope analyzer + static quality rules`,
    };
  } catch {
    return {
      errors: analyzePythonStaticFallback(code),
      structure: extractGenericStructure(code, 'python'),
      engineSummary: 'Fallback static analyzer (pythonHelper output invalid)',
    };
  }
}

async function analyzeJavaScript(code: string): Promise<{ errors: DetectedError[]; structure: CodeStructure; engineSummary: string }> {
  const errors: DetectedError[] = [];
  const lines = code.split('\n');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cea-js-'));
  const filePath = path.join(tmpDir, 'check.js');

  try {
    fs.writeFileSync(filePath, code, 'utf-8');
    const checkRes = await spawnWithInput(process.execPath, ['--check', filePath], '', 4000);
    if (checkRes.exitCode !== 0 && checkRes.stderr) {
      const lineMatch = checkRes.stderr.match(/check\.js:(\d+)/);
      const lineNo = lineMatch ? Math.max(1, Number(lineMatch[1])) : 1;
      const errLine = checkRes.stderr.split('\n').find((l) => /SyntaxError|Error:/.test(l)) || 'SyntaxError';
      const snippet = getLine(lines, lineNo);
      errors.push({
        id: `js-syn-${lineNo}`,
        category: 'Syntax Error',
        severity: 'error',
        message: errLine.trim(),
        line: lineNo,
        column: null,
        codeSnippet: snippet,
        rootCause: `Node.js parser rejected line ${lineNo}: ${errLine.trim()}.`,
        explanation: {
          whatHappened: `JavaScript syntax check failed on line ${lineNo}.`,
          whyItHappened: errLine.trim(),
          whichPartCausedIt: snippet.trim() || `Line ${lineNo}`,
          howToSolve: 'Verify matching braces, parentheses, quotes, commas, and valid statement structure near this line.',
          whatToLearn: 'Running `node --check` validates JavaScript grammar without executing your code.',
        },
        suggestedSolution: 'Fix the syntax error indicated on this line and re-analyze.',
        source: 'compiler',
      });
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  // Static bug & security checks
  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const trimmed = line.trim();
    if (trimmed.startsWith('//')) return;

    if (/\beval\s*\(/.test(line) || /\bnew\s+Function\s*\(/.test(line)) {
      errors.push({
        id: `js-sec-eval-${ln}`,
        category: 'Security Warning',
        severity: 'warning',
        message: 'Avoid dynamic code execution with eval() or new Function()',
        line: ln,
        column: line.indexOf('eval') >= 0 ? line.indexOf('eval') + 1 : 1,
        codeSnippet: line,
        rootCause: 'Dynamic code evaluation executes strings as JavaScript, creating code-injection risks.',
        explanation: {
          whatHappened: `Line ${ln} uses eval() or new Function().`,
          whyItHappened: 'Passing untrusted data into dynamic code execution lets attackers run arbitrary code.',
          whichPartCausedIt: trimmed,
          howToSolve: 'Use `JSON.parse()` for structured data or explicit object lookups/switch statements.',
          whatToLearn: 'Static code is faster, easier to debug, and safer than dynamically evaluated strings.',
        },
        suggestedSolution: 'Replace eval() with JSON.parse() or explicit functions.',
        source: 'static',
      });
    }
    if (/\binnerHTML\s*=/.test(line)) {
      errors.push({
        id: `js-sec-xss-${ln}`,
        category: 'Security Warning',
        severity: 'warning',
        message: 'Direct assignment to innerHTML risks cross-site scripting (XSS)',
        line: ln,
        column: line.indexOf('innerHTML') + 1,
        codeSnippet: line,
        rootCause: 'innerHTML parses strings as live HTML markup.',
        explanation: {
          whatHappened: `Line ${ln} assigns to innerHTML directly.`,
          whyItHappened: 'Untrusted input containing `<script>` or event handlers can execute in users’ browsers.',
          whichPartCausedIt: trimmed,
          howToSolve: 'Use `textContent` for plain text or sanitize HTML before rendering.',
          whatToLearn: 'Always escape or use safe DOM bindings when rendering dynamic content.',
        },
        suggestedSolution: 'Replace `.innerHTML =` with `.textContent =` when displaying text.',
        source: 'static',
      });
    }
    if (/\bvar\s+/.test(trimmed)) {
      errors.push({
        id: `js-var-${ln}`,
        category: 'Style / Quality',
        severity: 'info',
        message: "Prefer 'let' or 'const' instead of 'var'",
        line: ln,
        column: 1,
        codeSnippet: line,
        rootCause: '`var` is function-scoped and hoisted, which causes subtle closure and redeclaration bugs.',
        explanation: {
          whatHappened: `Line ${ln} declares a variable with \`var\`.`,
          whyItHappened: 'Modern JavaScript uses block-scoped `const` and `let` for clearer scope.',
          whichPartCausedIt: trimmed,
          howToSolve: 'Use `const` for bindings that are not reassigned, and `let` otherwise.',
          whatToLearn: 'Block scoping reduces accidental variable shadowing.',
        },
        suggestedSolution: 'Replace `var` with `const` or `let`.',
        correctedExample: line.replace(/\bvar\b/, 'let'),
        source: 'static',
      });
    }
    if (/[^=!]==[^=]/.test(line) && !/===/.test(line)) {
      errors.push({
        id: `js-eq-${ln}`,
        category: 'Logical Mistake',
        severity: 'warning',
        message: "Loose equality '==' performs implicit type coercion",
        line: ln,
        column: line.indexOf('==') + 1,
        codeSnippet: line,
        rootCause: 'In JavaScript, `==` converts mismatched types before comparing (e.g., `0 == "0"` is true).',
        explanation: {
          whatHappened: `Line ${ln} uses \`==\` instead of strict equality \`===\`.`,
          whyItHappened: 'Coercion rules can hide type mismatches and create surprising bugs.',
          whichPartCausedIt: trimmed,
          howToSolve: 'Replace `==` with `===` (and `!=` with `!==`).',
          whatToLearn: 'Strict equality checks both value and type.',
        },
        suggestedSolution: 'Use `===` for predictable equality comparisons.',
        correctedExample: line.replace(/([^=!])==([^=])/, '$1===$2'),
        source: 'static',
      });
    }
    if (/\bif\s*\([^)]*[^=!<>]=[^=][^)]*\)/.test(line)) {
      errors.push({
        id: `js-assign-if-${ln}`,
        category: 'Logical Mistake',
        severity: 'warning',
        message: 'Assignment (=) inside if-condition — did you mean ===?',
        line: ln,
        column: 1,
        codeSnippet: line,
        rootCause: 'A single `=` assigns a value instead of comparing two expressions.',
        explanation: {
          whatHappened: `Line ${ln} appears to assign a variable inside an \`if (...)\` condition.`,
          whyItHappened: 'In JavaScript, assignment returns the assigned value, so the condition evaluates truthiness instead of equality.',
          whichPartCausedIt: trimmed,
          howToSolve: 'Change `=` to `===` if you intended a comparison.',
          whatToLearn: 'Use `=` for assignment and `===` for equality checks.',
        },
        suggestedSolution: 'Replace `=` with `===` inside the `if` condition.',
        source: 'static',
      });
    }
  });

  return {
    errors,
    structure: extractGenericStructure(code, 'javascript'),
    engineSummary: 'Node.js syntax checker (--check) + JavaScript static bug/security rules',
  };
}

async function analyzeCCpp(
  code: string,
  language: 'c' | 'cpp',
): Promise<{ errors: DetectedError[]; structure: CodeStructure; engineSummary: string }> {
  const compiler = getToolchainCommand(language === 'c' ? 'gcc' : 'gpp');
  const compilerLabel = language === 'c' ? 'GCC' : 'G++';
  const ext = language === 'c' ? 'c' : 'cpp';
  const stdFlag = language === 'c' ? '-std=c11' : '-std=c++17';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `cea-${ext}-`));
  const filePath = path.join(tmpDir, `main.${ext}`);
  const errors: DetectedError[] = [];
  const lines = code.split('\n');

  try {
    fs.writeFileSync(filePath, code, 'utf-8');
    const res = await spawnWithInput(
      compiler,
      [stdFlag, '-fsyntax-only', '-Wall', '-Wextra', '-fno-diagnostics-color', filePath],
      '',
      7000,
    );
    const diagLines = (res.stderr || '').split('\n');
    for (let i = 0; i < diagLines.length; i++) {
      const m = diagLines[i].match(/^[^:]+:(\d+):(?:(\d+):)?\s*(fatal error|error|warning|note):\s*(.+)$/);
      if (!m) continue;
      const lineNo = Math.max(1, Number(m[1]));
      const colNo = m[2] ? Number(m[2]) : null;
      const sevRaw = m[3];
      const msg = m[4].trim();
      if (sevRaw === 'note') continue;

      const severity: DetectedError['severity'] = sevRaw === 'warning' ? 'warning' : 'error';
      let category: DetectedError['category'] = severity === 'warning' ? 'Style / Quality' : 'Compilation Error';
      let how = `Inspect line ${lineNo} and fix the compiler diagnostic: ${msg}.`;
      let learn = `${compiler.toUpperCase()} checks types, declarations, and syntax before your program can run.`;

      if (/undeclared|was not declared in this scope/i.test(msg)) {
        category = 'Undefined Variable';
        how = 'Declare the variable/function with its type, fix a typo, or include the required header file.';
        learn = 'In C/C++, every identifier must be declared before it is referenced.';
      } else if (/expected ';'/i.test(msg)) {
        category = 'Syntax Error';
        how = `Add the missing semicolon ';' at the end of line ${Math.max(1, lineNo - 1)} or line ${lineNo}.`;
        learn = 'Every statement and declaration in C/C++ must terminate with a semicolon.';
      } else if (/incompatible|invalid conversion|cannot convert/i.test(msg)) {
        category = 'Type Error';
        how = 'Match the variable/argument types or add an explicit, safe cast.';
        learn = 'C/C++ enforces static types at compile time to catch mismatched data early.';
      } else if (/implicit declaration of function/i.test(msg)) {
        category = 'Missing Function';
        how = 'Include the standard header (e.g., `#include <stdio.h>` or `#include <stdlib.h>`) or declare a function prototype.';
      } else if (/No such file or directory/i.test(msg)) {
        category = 'Import Error';
        how = 'Check the spelling of the `#include` header name.';
      } else if (/division by zero/i.test(msg)) {
        category = 'Runtime Error';
        how = 'Avoid dividing by zero and guard dynamic denominators with a conditional check.';
      }

      const snippet = getLine(lines, lineNo);
      errors.push({
        id: `${ext}-${lineNo}-${errors.length}`,
        category,
        severity,
        message: msg,
        line: lineNo,
        column: colNo,
        codeSnippet: snippet,
        rootCause: msg,
        explanation: {
          whatHappened: `${compiler.toUpperCase()} reported a ${sevRaw} on line ${lineNo}${colNo ? `, column ${colNo}` : ''}.`,
          whyItHappened: msg,
          whichPartCausedIt: snippet.trim() || `Line ${lineNo}`,
          howToSolve: how,
          whatToLearn: learn,
        },
        suggestedSolution: how,
        source: 'compiler',
      });
    }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }

  // Static C/C++ security checks
  lines.forEach((line, idx) => {
    const ln = idx + 1;
    if (/\bgets\s*\(/.test(line)) {
      errors.push({
        id: `${ext}-gets-${ln}`,
        category: 'Security Warning',
        severity: 'error',
        message: 'Unsafe function gets() causes buffer overflow vulnerabilities',
        line: ln,
        column: line.indexOf('gets') + 1,
        codeSnippet: line,
        rootCause: '`gets()` never checks the size of the destination buffer and was removed in C11.',
        explanation: {
          whatHappened: `Line ${ln} calls \`gets()\`.`,
          whyItHappened: 'Input longer than the buffer overwrites adjacent stack memory.',
          whichPartCausedIt: line.trim(),
          howToSolve: 'Replace `gets(buf)` with `fgets(buf, sizeof(buf), stdin)`.',
          whatToLearn: 'Always use bounds-checked input functions in C/C++.',
        },
        suggestedSolution: 'Use fgets(buffer, sizeof(buffer), stdin) instead of gets(buffer).',
        correctedExample: line.replace(/\bgets\s*\(\s*([^)]+)\s*\)/, 'fgets($1, sizeof($1), stdin)'),
        source: 'static',
      });
    }
    if (/\bstrcpy\s*\(/.test(line)) {
      errors.push({
        id: `${ext}-strcpy-${ln}`,
        category: 'Security Warning',
        severity: 'warning',
        message: 'Unbounded strcpy() may overflow destination buffer',
        line: ln,
        column: line.indexOf('strcpy') + 1,
        codeSnippet: line,
        rootCause: '`strcpy()` does not accept a maximum buffer capacity.',
        explanation: {
          whatHappened: `Line ${ln} uses \`strcpy()\`.`,
          whyItHappened: 'Copying a source string longer than the destination buffer corrupts memory.',
          whichPartCausedIt: line.trim(),
          howToSolve: 'Prefer `strncpy()` (with explicit null-termination) or `snprintf()`, or `std::string` in C++.',
          whatToLearn: 'Always bound string copies to destination capacity.',
        },
        suggestedSolution: 'Use strncpy() or std::string instead of strcpy().',
        source: 'static',
      });
    }
  });

  return {
    errors,
    structure: extractGenericStructure(code, language),
    engineSummary: `${compilerLabel} compiler (${stdFlag} -fsyntax-only -Wall -Wextra) + static security checks`,
  };
}

function analyzeJavaOrR(code: string, language: 'java' | 'r'): { errors: DetectedError[]; structure: CodeStructure; engineSummary: string } {
  const errors = checkBalancedBrackets(code, language);
  const lines = code.split('\n');

  if (language === 'java') {
    if (!/\bclass\s+\w+/.test(code)) {
      errors.push({
        id: 'java-no-class',
        category: 'Syntax Error',
        severity: 'warning',
        message: 'No class declaration detected in Java source',
        line: 1,
        column: 1,
        codeSnippet: lines[0] || '',
        rootCause: 'Java requires all executable methods to live inside a class.',
        explanation: {
          whatHappened: 'No `class` declaration was found.',
          whyItHappened: 'Standard Java programs must declare a class wrapper.',
          whichPartCausedIt: 'Top level of file',
          howToSolve: 'Wrap your code in `public class Main { public static void main(String[] args) { ... } }`.',
          whatToLearn: 'Java is strictly class-based.',
        },
        suggestedSolution: 'Add a `class Main` declaration.',
        source: 'static',
      });
    }
    lines.forEach((line, idx) => {
      const t = line.trim();
      if (!t || t.startsWith('//') || t.startsWith('/*') || t.startsWith('*')) return;
      if (/\bSystem\.out\.print(?:ln)?\s*\([^)]*\)(?!\s*;)/.test(t)) {
        errors.push({
          id: `java-semi-${idx + 1}`,
          category: 'Syntax Error',
          severity: 'error',
          message: "Missing semicolon ';' at end of statement",
          line: idx + 1,
          column: line.length + 1,
          codeSnippet: line,
          rootCause: 'Java statements must end with `;`.',
          explanation: {
            whatHappened: `Line ${idx + 1} appears to be missing a semicolon.`,
            whyItHappened: 'Every call statement in Java ends with `;`.',
            whichPartCausedIt: t,
            howToSolve: `Add ';' at the end of line ${idx + 1}.`,
            whatToLearn: 'Check statement endings before compiling Java code.',
          },
          suggestedSolution: `Append ';' to line ${idx + 1}.`,
          correctedExample: line.trimEnd() + ';',
          source: 'static',
        });
      }
      if (/==\s*"[^"]*"|"[^"]*"\s*==/.test(t)) {
        errors.push({
          id: `java-str-eq-${idx + 1}`,
          category: 'Logical Mistake',
          severity: 'warning',
          message: "Comparing Java String with '==' checks reference identity, not content",
          line: idx + 1,
          column: 1,
          codeSnippet: line,
          rootCause: '`==` compares object references in Java.',
          explanation: {
            whatHappened: `Line ${idx + 1} compares a String using \`==\`.`,
            whyItHappened: 'Two separate String instances with identical characters may return `false` for `==`.',
            whichPartCausedIt: t,
            howToSolve: 'Use `"value".equals(str)` to compare string content safely.',
            whatToLearn: 'Always use `.equals()` for object value equality in Java.',
          },
          suggestedSolution: 'Replace `==` with `.equals(...)` for String comparison.',
          source: 'static',
        });
      }
    });
  } else {
    lines.forEach((line, idx) => {
      const t = line.trim();
      if (!t || t.startsWith('#')) return;
      if (/\bT\b|\bF\b/.test(t) && !/["'].*[TF].*["']/.test(t)) {
        errors.push({
          id: `r-tf-${idx + 1}`,
          category: 'Style / Quality',
          severity: 'info',
          message: "Prefer 'TRUE'/'FALSE' instead of shorthand 'T'/'F'",
          line: idx + 1,
          column: 1,
          codeSnippet: line,
          rootCause: 'In R, `T` and `F` are regular variables that can be overwritten, whereas `TRUE` and `FALSE` are reserved keywords.',
          explanation: {
            whatHappened: `Line ${idx + 1} may use shorthand boolean \`T\` or \`F\`.`,
            whyItHappened: 'Overwriting `T <- 0` silently breaks code relying on `T` meaning true.',
            whichPartCausedIt: t,
            howToSolve: 'Write out `TRUE` and `FALSE` explicitly.',
            whatToLearn: 'Reserved boolean keywords prevent subtle shadowing bugs in R.',
          },
          suggestedSolution: 'Use TRUE / FALSE instead of T / F.',
          source: 'static',
        });
      }
    });
  }

  const cap = getLanguageCapability(language);
  return {
    errors,
    structure: extractGenericStructure(code, language),
    engineSummary:
      language === 'java'
        ? cap.toolchainAvailable
          ? 'Structural static analyzer (javac available for execution)'
          : 'Structural static analyzer (javac compiler is not installed on this host)'
        : cap.toolchainAvailable
        ? 'Structural static analyzer (Rscript available for execution)'
        : 'Structural static analyzer (Rscript runtime is not installed on this host)',
  };
}

function runStaticQualityChecks(
  code: string,
  structure: CodeStructure,
): DetectedError[] {
  const extra: DetectedError[] = [];
  const lines = code.split('\n');

  // Deep loop nesting warning
  if (structure.complexity.maxLoopDepth >= 3) {
    const deepLoop = structure.loops.find((l) => l.nestingDepth >= 3);
    const ln = deepLoop?.line || 1;
    extra.push({
      id: `qual-nest-${ln}`,
      category: 'Style / Quality',
      severity: 'warning',
      message: `Deep loop nesting (${structure.complexity.maxLoopDepth} levels)`,
      line: ln,
      column: 1,
      codeSnippet: getLine(lines, ln),
      rootCause: `Nested loops reach depth ${structure.complexity.maxLoopDepth} (${structure.complexity.time}).`,
      explanation: {
        whatHappened: `Detected ${structure.complexity.maxLoopDepth} levels of nested loops starting near line ${ln}.`,
        whyItHappened: 'Deeply nested loops multiply iteration counts and can become slow on large inputs.',
        whichPartCausedIt: getLine(lines, ln).trim() || `Line ${ln}`,
        howToSolve: 'Consider pre-computing lookup maps/sets or factoring inner loops into helper functions.',
        whatToLearn: 'Lowering nesting depth often reduces both time complexity and cognitive load.',
      },
      suggestedSolution: 'Consider refactoring nested loops using a hash map/set or helper function.',
      source: 'static',
    });
  }

  // Code duplication: identical non-trivial lines repeated >= 3 times
  const lineCounts = new Map<string, number[]>();
  lines.forEach((raw, idx) => {
    const t = raw.trim();
    if (
      t.length >= 16 &&
      !t.startsWith('#') &&
      !t.startsWith('//') &&
      !t.startsWith('import ') &&
      !t.startsWith('#include')
    ) {
      const arr = lineCounts.get(t) || [];
      arr.push(idx + 1);
      lineCounts.set(t, arr);
    }
  });
  for (const [snippet, lns] of lineCounts.entries()) {
    if (lns.length >= 3) {
      extra.push({
        id: `qual-dup-${lns[0]}`,
        category: 'Style / Quality',
        severity: 'info',
        message: `Code duplication: repeated statement appears ${lns.length} times (lines ${lns.join(', ')})`,
        line: lns[0],
        column: 1,
        codeSnippet: snippet,
        rootCause: 'The same non-trivial statement is repeated multiple times across the snippet.',
        explanation: {
          whatHappened: `The statement on line ${lns[0]} is duplicated ${lns.length} times.`,
          whyItHappened: 'Duplicated logic makes future edits error-prone because every copy must stay in sync.',
          whichPartCausedIt: snippet.slice(0, 80),
          howToSolve: 'Extract the repeated logic into a helper function or loop.',
          whatToLearn: 'Keeping a single source of truth (DRY principle) simplifies maintenance.',
        },
        suggestedSolution: 'Extract repeated logic into a helper function or loop.',
        source: 'static',
      });
    }
  }

  // Redundant boolean literal comparison
  lines.forEach((line, idx) => {
    const t = line.trim();
    if (t.startsWith('#') || t.startsWith('//')) return;
    if (/==\s*(True|False|true|false)\b/.test(t)) {
      extra.push({
        id: `qual-bool-${idx + 1}`,
        category: 'Style / Quality',
        severity: 'info',
        message: 'Redundant comparison against boolean literal',
        line: idx + 1,
        column: 1,
        codeSnippet: line,
        rootCause: 'Comparing a boolean directly with True/False adds noise without changing behavior.',
        explanation: {
          whatHappened: `Line ${idx + 1} explicitly compares against a boolean literal.`,
          whyItHappened: 'Conditions already evaluate truthiness directly.',
          whichPartCausedIt: t,
          howToSolve: 'Use the boolean expression directly (e.g., `if is_valid:` or `if not is_valid:`).',
          whatToLearn: 'Idiomatic boolean expressions are easier to scan and read.',
        },
        suggestedSolution: 'Simplify `== True`/`== False` to use the boolean expression directly.',
        source: 'static',
      });
    }
  });

  // Long functions (> 40 lines)
  for (const fn of structure.functions) {
    if (fn.endLine && fn.endLine - fn.line > 40) {
      extra.push({
        id: `qual-longfn-${fn.line}`,
        category: 'Style / Quality',
        severity: 'info',
        message: `Function '${fn.name}' spans ${fn.endLine - fn.line + 1} lines`,
        line: fn.line,
        column: 1,
        codeSnippet: getLine(lines, fn.line),
        rootCause: 'Long functions are harder to read, test, and debug.',
        explanation: {
          whatHappened: `Function '${fn.name}' is ${fn.endLine - fn.line + 1} lines long.`,
          whyItHappened: 'Combining multiple responsibilities inside a single function increases complexity.',
          whichPartCausedIt: getLine(lines, fn.line).trim() || fn.name,
          howToSolve: 'Consider splitting large functions into smaller, single-purpose helpers.',
          whatToLearn: 'Focused functions are easier to reuse and unit-test.',
        },
        suggestedSolution: `Split '${fn.name}' into smaller helper functions.`,
        source: 'static',
      });
    }
  }

  return extra;
}

export async function analyzeCode(
  code: string,
  language: SupportedLanguage,
): Promise<Omit<AnalysisResult, 'analysisId' | 'analyzedAt'>> {
  const cap = getLanguageCapability(language);
  let result: { errors: DetectedError[]; structure: CodeStructure; engineSummary: string };

  if (language === 'python' && cap.toolchainAvailable) {
    result = await analyzePython(code);
  } else if (language === 'python') {
    result = {
      errors: analyzePythonStaticFallback(code),
      structure: extractGenericStructure(code, 'python'),
      engineSummary: `Fallback static analyzer (${cap.toolchainName} unavailable)`,
    };
  } else if (language === 'javascript' && cap.toolchainAvailable) {
    result = await analyzeJavaScript(code);
  } else if ((language === 'c' || language === 'cpp') && cap.toolchainAvailable) {
    result = await analyzeCCpp(code, language);
  } else if (language === 'java' || language === 'r') {
    result = analyzeJavaOrR(code, language);
  } else {
    result = {
      errors: checkBalancedBrackets(code, language),
      structure: extractGenericStructure(code, language),
      engineSummary: `Structural fallback analyzer (${cap.toolchainName} unavailable)`,
    };
  }

  // Merge static quality rules (previously in standalone Code Reviewer)
  const qualityFindings = runStaticQualityChecks(code, result.structure);
  const existingKeys = new Set(result.errors.map((e) => `${e.line}:${e.message.toLowerCase()}`));
  for (const q of qualityFindings) {
    const key = `${q.line}:${q.message.toLowerCase()}`;
    if (!existingKeys.has(key)) {
      result.errors.push(q);
    }
  }

  const errorCount = result.errors.filter((e) => e.severity === 'error').length;
  const warningCount = result.errors.filter((e) => e.severity === 'warning').length;

  return {
    language,
    engineSummary: result.engineSummary,
    supportLevel: cap.analysisLevel,
    limitations: cap.toolchainAvailable
      ? null
      : `${cap.toolchainName} is not installed on this server. Only structural and pattern-based static checks were performed.`,
    errorCount,
    warningCount,
    errors: result.errors,
    structure: result.structure,
  };
}
