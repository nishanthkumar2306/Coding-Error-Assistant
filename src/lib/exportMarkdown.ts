import { LANGUAGE_LABELS } from './samples';
import type {
  AnalysisResult,
  PracticeSubmissionResult,
  ReviewResult,
  RunResult,
  SupportedLanguage,
} from '../types';

export interface PracticeReportEntry {
  problemTitle: string;
  result: PracticeSubmissionResult;
}

export interface MarkdownReportInput {
  code: string;
  language: SupportedLanguage;
  analysis: AnalysisResult | null;
  review?: ReviewResult | null;
  runResult: RunResult | null;
  practiceEntry: PracticeReportEntry | null;
  generatedAt?: Date;
}

function makeCodeFence(content: string, langTag = ''): string {
  // Use a fence longer than any backtick run inside the content so markdown stays valid.
  const matches = content.match(/`+/g);
  const maxRun = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  const body = content.endsWith('\n') ? content.slice(0, -1) : content;
  return `${fence}${langTag}\n${body}\n${fence}`;
}

function escapeTableCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function buildMarkdownReport(input: MarkdownReportInput): string {
  const {
    code,
    language,
    analysis,
    review,
    runResult,
    practiceEntry,
    generatedAt = new Date(),
  } = input;

  const langLabel = LANGUAGE_LABELS[language] || language;
  const lines: string[] = [];

  lines.push('# Coding Error Assistant Report');
  lines.push('');
  lines.push(`- **Generated:** ${generatedAt.toISOString()}`);
  lines.push(`- **Language:** ${langLabel}`);
  lines.push(
    `- **Included Sections:** ${[
      'Source Code',
      analysis ? 'Code Analysis' : null,
      review ? 'Code Review Findings' : null,
      runResult || practiceEntry ? 'Test & Execution Results' : null,
    ]
      .filter(Boolean)
      .join(', ')}`,
  );
  lines.push('');

  // Quick summary table
  lines.push('## Summary');
  lines.push('');
  lines.push('| Section | Status | Key Metrics |');
  lines.push('| :--- | :--- | :--- |');
  lines.push(
    analysis
      ? `| Code Analysis | ${analysis.errorCount > 0 ? 'Issues Found' : 'Clean'} | ${analysis.errorCount} error(s), ${analysis.warningCount} warning(s), ${escapeTableCell(analysis.structure.complexity.time)} |`
      : '| Code Analysis | Not run | — |',
  );
  if (review) {
    lines.push(
      `| Code Review | ${review.totalFindings > 0 ? 'Findings Logged' : 'Clean'} | ${review.totalFindings} finding(s) (${review.engine}) |`,
    );
  }
  lines.push(
    runResult
      ? `| Program Execution | ${
          runResult.blockedReason
            ? 'Blocked'
            : runResult.timedOut
            ? 'Timed Out'
            : runResult.exitCode === 0
            ? 'Exited 0'
            : `Exit ${runResult.exitCode ?? 'null'}`
        } | ${runResult.durationMs} ms${runResult.truncated ? ' (output truncated)' : ''} |`
      : '| Program Execution | Not run | — |',
  );
  lines.push(
    practiceEntry
      ? `| Practice Tests | ${practiceEntry.result.passed ? 'All Passed' : 'Partial / Failed'} | ${practiceEntry.result.passedCount}/${practiceEntry.result.totalCount} passed (${escapeTableCell(practiceEntry.problemTitle)}) |`
      : '| Practice Tests | Not run | — |',
  );
  lines.push('');

  // Source Code
  lines.push('## Source Code');
  lines.push('');
  if (code.trim()) {
    lines.push(makeCodeFence(code, language));
  } else {
    lines.push('_No source code is currently loaded in the editor._');
  }
  lines.push('');

  // Code Analysis
  lines.push('## Code Analysis');
  lines.push('');
  if (!analysis) {
    lines.push('_No code analysis has been run for the current snippet yet._');
    lines.push('');
  } else {
    lines.push(`- **Engine:** ${analysis.engineSummary}`);
    lines.push(`- **Support Level:** ${analysis.supportLevel}`);
    lines.push(`- **Analyzed At:** ${analysis.analyzedAt}`);
    lines.push(`- **Errors:** ${analysis.errorCount} | **Warnings:** ${analysis.warningCount}`);
    lines.push(
      `- **Complexity:** Time \`${analysis.structure.complexity.time}\`, Space \`${analysis.structure.complexity.space}\` (${analysis.structure.complexity.basis})`,
    );
    lines.push(`- **Complexity Rationale:** ${analysis.structure.complexity.rationale}`);
    if (analysis.limitations) {
      lines.push(`- **Limitations:** ${analysis.limitations}`);
    }
    lines.push('');

    if (analysis.errors.length === 0) {
      lines.push('No syntax, compiler, scope, logical, or security issues were detected.');
      lines.push('');
    } else {
      lines.push('### Detected Issues');
      lines.push('');
      for (const err of analysis.errors) {
        const location = `Line ${err.line}${err.column ? `, Col ${err.column}` : ''}`;
        lines.push(`#### [${err.severity.toUpperCase()}] ${err.category} — ${location}`);
        lines.push('');
        lines.push(`**Message:** ${err.message}  `);
        lines.push(`**Source:** ${err.source}`);
        lines.push('');
        if (err.codeSnippet) {
          lines.push(makeCodeFence(err.codeSnippet, language));
          lines.push('');
        }
        lines.push(`- **What happened:** ${err.explanation.whatHappened}`);
        lines.push(`- **Why it happened:** ${err.explanation.whyItHappened}`);
        lines.push(`- **How to solve it:** ${err.explanation.howToSolve}`);
        lines.push(`- **What to learn:** ${err.explanation.whatToLearn}`);
        if (err.correctedExample) {
          lines.push('');
          lines.push('**Example corrected line:**');
          lines.push('');
          lines.push(makeCodeFence(err.correctedExample, language));
        }
        lines.push('');
      }
    }
  }

  // Code Review Findings (optional, only rendered when provided)
  if (review) {
    lines.push('## Code Review Findings');
    lines.push('');
    lines.push(`- **Engine:** ${review.engine === 'gemini' ? 'Static analyzers + Gemini AI' : 'Static analyzers'}`);
    lines.push(`- **Summary:** ${review.summary}`);
    lines.push(`- **Total Findings:** ${review.totalFindings}`);
    const cats = Object.entries(review.countsByCategory);
    if (cats.length > 0) {
      lines.push(`- **By Category:** ${cats.map(([cat, count]) => `${cat}: ${count}`).join(', ')}`);
    }
    lines.push('');

    if (review.findings.length === 0) {
      lines.push('No code review findings were flagged.');
      lines.push('');
    } else {
      lines.push('| Severity | Category | Line | Finding | Recommendation |');
      lines.push('| :--- | :--- | ---: | :--- | :--- |');
      for (const f of review.findings) {
        const sev = f.severity === 'error' ? 'Critical' : f.severity === 'warning' ? 'Warning' : 'Improvement';
        lines.push(
          `| ${sev} | ${escapeTableCell(f.category)} | ${f.line} | ${escapeTableCell(f.title)} | ${escapeTableCell(f.recommendation)} |`,
        );
      }
      lines.push('');
      lines.push('### Detailed Review Evidence');
      lines.push('');
      for (const f of review.findings) {
        const sev = f.severity === 'error' ? 'Critical' : f.severity === 'warning' ? 'Warning' : 'Improvement';
        lines.push(`#### ${f.title} (${sev} · ${f.category} · Line ${f.line})`);
        lines.push('');
        lines.push(makeCodeFence(f.evidence, language));
        lines.push('');
        lines.push(`**Recommendation:** ${f.recommendation}`);
        lines.push('');
      }
    }
  }

  // Test & Execution Results
  lines.push('## Execution & Test Results');
  lines.push('');

  lines.push('### Program Execution');
  lines.push('');
  if (!runResult) {
    lines.push('_No program execution has been run for the current snippet yet._');
    lines.push('');
  } else {
    lines.push(`- **Executed:** ${runResult.executed ? 'Yes' : 'No'}`);
    lines.push(`- **Duration:** ${runResult.durationMs} ms`);
    lines.push(`- **Exit Code:** ${runResult.exitCode !== null ? runResult.exitCode : 'N/A'}`);
    lines.push(`- **Timed Out:** ${runResult.timedOut ? 'Yes' : 'No'}`);
    lines.push(`- **Output Truncated:** ${runResult.truncated ? 'Yes' : 'No'}`);
    if (runResult.blockedReason) {
      lines.push(`- **Blocked Reason:** ${runResult.blockedReason}`);
    }
    lines.push(`- **Sandbox Note:** ${runResult.securityNote}`);
    lines.push('');
    if (runResult.stdout) {
      lines.push('**stdout:**');
      lines.push('');
      lines.push(makeCodeFence(runResult.stdout));
      lines.push('');
    }
    if (runResult.stderr) {
      lines.push('**stderr:**');
      lines.push('');
      lines.push(makeCodeFence(runResult.stderr));
      lines.push('');
    }
    if (!runResult.stdout && !runResult.stderr && !runResult.blockedReason) {
      lines.push('_Program completed with no stdout or stderr output._');
      lines.push('');
    }
    if (runResult.detectedRuntimeError) {
      lines.push(
        `**Parsed Runtime Error:** ${runResult.detectedRuntimeError.message} (Line ${runResult.detectedRuntimeError.line}) — ${runResult.detectedRuntimeError.suggestedSolution}`,
      );
      lines.push('');
    }
  }

  lines.push('### Practice Test Suite Results');
  lines.push('');
  if (!practiceEntry) {
    lines.push('_No coding practice test suite has been submitted in this session yet._');
    lines.push('');
  } else {
    const { problemTitle, result } = practiceEntry;
    lines.push(`- **Problem:** ${problemTitle} (\`${result.problemId}\`)`);
    lines.push(`- **Language:** ${LANGUAGE_LABELS[result.language] || result.language}`);
    lines.push(`- **Result:** ${result.passed ? 'Accepted — All tests passed' : 'Failed / Partial'}`);
    lines.push(`- **Score:** ${result.passedCount} / ${result.totalCount} test cases passed`);
    lines.push('');
    lines.push('| Test | Visibility | Status | Input | Expected | Actual |');
    lines.push('| ---: | :--- | :--- | :--- | :--- | :--- |');
    for (const tc of result.testResults) {
      const status = tc.passed ? 'Passed' : tc.timedOut ? 'Timed Out' : 'Failed';
      lines.push(
        `| ${tc.index} | ${tc.isHidden ? 'Hidden' : 'Public'} | ${status} | ${escapeTableCell(tc.input)} | ${escapeTableCell(tc.expectedOutput)} | ${escapeTableCell(tc.actualOutput || '(empty)')} |`,
      );
    }
    lines.push('');
    const stderrCases = result.testResults.filter((tc) => tc.stderr);
    if (stderrCases.length > 0) {
      lines.push('**Test Case Error Output:**');
      lines.push('');
      for (const tc of stderrCases) {
        lines.push(`Test ${tc.index}:`);
        lines.push('');
        lines.push(makeCodeFence(tc.stderr));
        lines.push('');
      }
    }
    if (result.solutionExplanation) {
      lines.push(`**Solution Explanation:** ${result.solutionExplanation}`);
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}

export function buildReportFilename(language: SupportedLanguage, date = new Date()): string {
  const stamp = date.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `coding-report-${language}-${stamp}.md`;
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
