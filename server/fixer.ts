import { diffLines } from 'diff';
import { analyzeCode } from './analyzers.ts';
import { formatGeminiError, generateJsonWithGemini, isGeminiAvailable } from './gemini.ts';
import type { DiffLine, FixModification, FixResult, SupportedLanguage } from '../src/types.ts';

function computeSideBySideDiff(original: string, corrected: string): DiffLine[] {
  const parts = diffLines(original, corrected);
  const result: DiffLine[] = [];
  let oldLn = 1;
  let newLn = 1;

  for (const part of parts) {
    const rawLines = part.value.split('\n');
    if (rawLines[rawLines.length - 1] === '') rawLines.pop();
    for (const content of rawLines) {
      if (part.added) {
        result.push({ type: 'added', oldLineNumber: null, newLineNumber: newLn++, content });
      } else if (part.removed) {
        result.push({ type: 'removed', oldLineNumber: oldLn++, newLineNumber: null, content });
      } else {
        result.push({ type: 'unchanged', oldLineNumber: oldLn++, newLineNumber: newLn++, content });
      }
    }
  }
  return result;
}

function applyRuleBasedFixes(code: string, language: SupportedLanguage): { corrected: string; modifications: FixModification[] } {
  const lines = code.split('\n');
  const modifications: FixModification[] = [];

  for (let i = 0; i < lines.length; i++) {
    const before = lines[i];
    const trimmed = before.trim();
    const ln = i + 1;

    if (language === 'python') {
      // Missing colon on compound statement header
      if (
        /^\s*(def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(before) &&
        !trimmed.startsWith('#') &&
        !trimmed.split('#')[0].trimEnd().endsWith(':') &&
        !trimmed.includes(':')
      ) {
        const after = before.trimEnd() + ':';
        lines[i] = after;
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Added missing colon',
          reason: 'Python compound statement headers (if, for, while, def, class, etc.) must end with a colon `:`.',
          before,
          after,
        });
      }

      // Python 2 print statement
      const printMatch = lines[i].match(/^(\s*)print\s+(?!\()(['"].*|\w.*)$/);
      if (printMatch) {
        const after = `${printMatch[1]}print(${printMatch[2]})`;
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Converted Python 2 print to Python 3 function call',
          reason: 'In Python 3, print() requires parentheses around its arguments.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }

      // Single '=' inside if/elif/while condition
      if (/^\s*(if|elif|while)\s+.*[^=!<>]=[^=].*:/.test(lines[i])) {
        const after = lines[i].replace(/([^=!<>])=([^=])/, '$1==$2');
        if (after !== lines[i]) {
          modifications.push({
            line: ln,
            type: 'replace',
            title: "Replaced '=' with '==' in condition",
            reason: 'Use `==` for equality comparisons; `=` is for variable assignment.',
            before: lines[i],
            after,
          });
          lines[i] = after;
        }
      }

      // Bare except:
      if (/^\s*except\s*:\s*$/.test(lines[i])) {
        const indent = lines[i].match(/^\s*/)?.[0] || '';
        const after = `${indent}except Exception as err:`;
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Narrowed bare except clause',
          reason: 'Catching `Exception as err` avoids hiding system-exit signals while still capturing runtime errors.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }

      // == None / != None
      if (/==\s*None\b/.test(lines[i])) {
        const after = lines[i].replace(/==\s*None\b/g, 'is None');
        modifications.push({
          line: ln,
          type: 'replace',
          title: "Replaced '== None' with 'is None'",
          reason: 'PEP 8 recommends identity comparison `is` for the singleton `None`.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
      if (/!=\s*None\b/.test(lines[i])) {
        const after = lines[i].replace(/!=\s*None\b/g, 'is not None');
        modifications.push({
          line: ln,
          type: 'replace',
          title: "Replaced '!= None' with 'is not None'",
          reason: 'PEP 8 recommends identity comparison `is not` for the singleton `None`.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }

      // Mutable default list arg
      if (/^\s*def\s+\w+\s*\([^)]*=\s*\[\s*\][^)]*\)\s*:/.test(lines[i])) {
        const match = lines[i].match(/^(\s*)def\s+(\w+)\s*\(([^)]*)(\b\w+)\s*=\s*\[\s*\]([^)]*)\)\s*:/);
        if (match) {
          const indent = match[1];
          const param = match[4];
          const after = `${indent}def ${match[2]}(${match[3]}${param}=None${match[5]}):`;
          modifications.push({
            line: ln,
            type: 'replace',
            title: `Replaced mutable default list on '${param}'`,
            reason: 'Mutable default arguments are shared across calls in Python. Default to `None` and allocate a new list inside the body.',
            before: lines[i],
            after,
          });
          lines[i] = after;
          lines.splice(i + 1, 0, `${indent}    if ${param} is None:\n${indent}        ${param} = []`);
          i++;
        }
      }
    }

    if (language === 'javascript') {
      // var -> let
      if (/^\s*var\s+/.test(lines[i])) {
        const after = lines[i].replace(/\bvar\b/, 'let');
        modifications.push({
          line: ln,
          type: 'replace',
          title: "Replaced 'var' with block-scoped 'let'",
          reason: 'Block-scoped declarations avoid accidental hoisting and scope leakage.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
      // == -> ===
      if (/[^=!]==[^=]/.test(lines[i]) && !/===/.test(lines[i])) {
        const after = lines[i].replace(/([^=!])==([^=])/g, '$1===$2');
        modifications.push({
          line: ln,
          type: 'replace',
          title: "Replaced loose '==' with strict '==='",
          reason: 'Strict equality avoids unexpected implicit type coercion.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
      // != -> !==
      if (/[^!]!=[^=]/.test(lines[i]) && !/!==/.test(lines[i])) {
        const after = lines[i].replace(/([^!])!=([^=])/g, '$1!==$2');
        modifications.push({
          line: ln,
          type: 'replace',
          title: "Replaced loose '!=' with strict '!=='",
          reason: 'Strict inequality prevents implicit type coercion bugs.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
    }

    if (language === 'c' || language === 'cpp') {
      // gets(buf) -> fgets
      const getsMatch = lines[i].match(/\bgets\s*\(\s*([A-Za-z_]\w*)\s*\)/);
      if (getsMatch) {
        const after = lines[i].replace(getsMatch[0], `fgets(${getsMatch[1]}, sizeof(${getsMatch[1]}), stdin)`);
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Replaced unsafe gets() with fgets()',
          reason: '`gets()` has no bounds check and causes buffer overflows.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
      // Missing semicolon on simple printf/cout/return statements
      if (
        /^\s*(?:printf|cout\s*<<|return\b|scanf)\b/.test(lines[i]) &&
        !trimmed.endsWith(';') &&
        !trimmed.endsWith('{') &&
        !trimmed.endsWith('}') &&
        !trimmed.endsWith(',') &&
        !trimmed.startsWith('//')
      ) {
        const after = lines[i].trimEnd() + ';';
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Added missing semicolon',
          reason: 'C/C++ statements must terminate with a semicolon `;`.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
    }

    if (language === 'java') {
      if (/\bSystem\.out\.print(?:ln)?\s*\(.*\)\s*$/.test(trimmed) && !trimmed.endsWith(';')) {
        const after = lines[i].trimEnd() + ';';
        modifications.push({
          line: ln,
          type: 'replace',
          title: 'Added missing semicolon',
          reason: 'Java statements must end with `;`.',
          before: lines[i],
          after,
        });
        lines[i] = after;
      }
    }
  }

  // Balance unclosed parentheses / brackets at end of offending lines
  let corrected = lines.join('\n');
  const openParens = (corrected.match(/\(/g) || []).length;
  const closeParens = (corrected.match(/\)/g) || []).length;
  if (openParens > closeParens && openParens - closeParens <= 3) {
    const fixedLines = corrected.split('\n');
    for (let i = fixedLines.length - 1; i >= 0; i--) {
      const o = (fixedLines[i].match(/\(/g) || []).length;
      const c = (fixedLines[i].match(/\)/g) || []).length;
      if (o > c) {
        const missing = ')'.repeat(o - c);
        const before = fixedLines[i];
        // Insert before trailing colon or semicolon if present
        let after = before.trimEnd();
        if (after.endsWith(':')) after = after.slice(0, -1) + missing + ':';
        else if (after.endsWith(';')) after = after.slice(0, -1) + missing + ';';
        else after = after + missing;
        fixedLines[i] = after;
        modifications.push({
          line: i + 1,
          type: 'replace',
          title: `Closed missing parenthesis '${missing}'`,
          reason: 'Every opening `(` requires a matching closing `)`.',
          before,
          after,
        });
        break;
      }
    }
    corrected = fixedLines.join('\n');
  }

  // Auto-add missing C standard header when printf/scanf used without stdio.h
  if (language === 'c' && /\b(?:printf|scanf|fgets|puts)\s*\(/.test(corrected) && !/#include\s*<stdio\.h>/.test(corrected)) {
    corrected = '#include <stdio.h>\n' + corrected;
    modifications.unshift({
      line: 1,
      type: 'insert',
      title: 'Added missing #include <stdio.h>',
      reason: 'Standard I/O functions (printf, scanf, fgets) require `<stdio.h>`.',
      before: '',
      after: '#include <stdio.h>',
    });
  }

  if (language === 'cpp' && /\b(?:cout|cin|endl)\b/.test(corrected) && !/#include\s*<iostream>/.test(corrected)) {
    corrected = '#include <iostream>\n' + corrected;
    modifications.unshift({
      line: 1,
      type: 'insert',
      title: 'Added missing #include <iostream>',
      reason: 'Stream objects (cin, cout, endl) require `<iostream>`.',
      before: '',
      after: '#include <iostream>',
    });
  }

  return { corrected, modifications };
}

export async function suggestCodeFix(params: {
  code: string;
  language: SupportedLanguage;
  preferredEngine: 'free' | 'gemini';
}): Promise<Omit<FixResult, 'fixId'>> {
  const { code, language, preferredEngine } = params;
  const initialAnalysis = await analyzeCode(code, language);

  if (preferredEngine === 'gemini' && isGeminiAvailable()) {
    try {
      const errorList = initialAnalysis.errors
        .slice(0, 12)
        .map((e) => `- Line ${e.line}: [${e.category}] ${e.message}`)
        .join('\n');
      const aiResult = await generateJsonWithGemini<{
        correctedCode: string;
        modifications: Array<{ line: number; title: string; reason: string; before: string; after: string }>;
      }>({
        prompt: `Language: ${language}\n\nDetected issues:\n${errorList || 'None detected statically.'}\n\nOriginal code:\n\`\`\`${language}\n${code}\n\`\`\`\n\nReturn the minimal corrected version that preserves intent and fixes real bugs/errors. Do not add unrelated boilerplate.`,
        systemInstruction:
          'You are a careful programming mentor. Return strictly valid JSON matching the schema. Make minimal, accurate edits.',
        schema: {
          type: 'object',
          properties: {
            correctedCode: { type: 'string' },
            modifications: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  line: { type: 'integer' },
                  title: { type: 'string' },
                  reason: { type: 'string' },
                  before: { type: 'string' },
                  after: { type: 'string' },
                },
                required: ['line', 'title', 'reason', 'before', 'after'],
              },
            },
          },
          required: ['correctedCode', 'modifications'],
        },
      });

      const corrected = aiResult.correctedCode ?? code;
      const recheck = await analyzeCode(corrected, language);
      const hasChanges = corrected !== code;
      return {
        language,
        originalCode: code,
        correctedCode: corrected,
        hasChanges,
        engine: 'gemini',
        engineNote: 'Suggested using server-side Gemini AI. Review changes before accepting.',
        modifications: aiResult.modifications.map((m) => ({ ...m, type: 'replace' as const })),
        diffLines: computeSideBySideDiff(code, corrected),
        verified: recheck.errorCount < initialAnalysis.errorCount || (hasChanges && recheck.errorCount === 0),
        verificationMessage:
          recheck.errorCount === 0
            ? 'Re-analysis confirmed 0 errors in the suggested code.'
            : `Re-analysis found ${recheck.errorCount} remaining error(s) (down from ${initialAnalysis.errorCount}).`,
      };
    } catch (err) {
      const ruleFix = applyRuleBasedFixes(code, language);
      const recheck = await analyzeCode(ruleFix.corrected, language);
      return {
        language,
        originalCode: code,
        correctedCode: ruleFix.corrected,
        hasChanges: ruleFix.corrected !== code,
        engine: 'rule-based',
        engineNote: formatGeminiError(err),
        modifications: ruleFix.modifications,
        diffLines: computeSideBySideDiff(code, ruleFix.corrected),
        verified: recheck.errorCount < initialAnalysis.errorCount || (ruleFix.corrected !== code && recheck.errorCount === 0),
        verificationMessage:
          recheck.errorCount === 0
            ? 'Re-analysis confirmed 0 errors in the corrected code.'
            : `Re-analysis found ${recheck.errorCount} error(s) remaining (previously ${initialAnalysis.errorCount}).`,
      };
    }
  }

  const ruleFix = applyRuleBasedFixes(code, language);
  const recheck = await analyzeCode(ruleFix.corrected, language);
  const hasChanges = ruleFix.corrected !== code;

  return {
    language,
    originalCode: code,
    correctedCode: ruleFix.corrected,
    hasChanges,
    engine: 'rule-based',
    engineNote:
      preferredEngine === 'gemini'
        ? 'Gemini API is not configured on this server. Using free rule-based fixer.'
        : 'Generated by free deterministic rule-based code fixer (no external AI API called).',
    modifications: ruleFix.modifications,
    diffLines: computeSideBySideDiff(code, ruleFix.corrected),
    verified: hasChanges && (recheck.errorCount < initialAnalysis.errorCount || recheck.errorCount === 0),
    verificationMessage: !hasChanges
      ? initialAnalysis.errorCount === 0
        ? 'No automatic fixes were needed — your code passed analysis with 0 errors.'
        : 'Automatic rule-based fixer could not safely resolve the remaining issues. Inspect Error Analyzer or ask the Debugging Chat.'
      : recheck.errorCount === 0
      ? 'Re-analysis confirmed 0 errors after applying the suggested fixes.'
      : `Re-analysis reduced errors from ${initialAnalysis.errorCount} to ${recheck.errorCount}.`,
  };
}
