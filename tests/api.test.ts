import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeCode, analyzePythonStaticFallback } from '../server/analyzers.ts';
import { detectToolchains } from '../server/config.ts';
import { suggestCodeFix } from '../server/fixer.ts';
import { explainCode } from '../server/explainer.ts';
import { executeCodeSafely } from '../server/sandbox.ts';
import { handleDebugChat } from '../server/chat.ts';
import {
  INTERVIEW_CHALLENGES,
  INTERVIEW_MCQS,
  INTERVIEW_QA,
  PRACTICE_PROBLEMS,
} from '../server/seedData.ts';
import { getDb } from '../server/db.ts';
import { buildMarkdownReport, buildReportFilename } from '../src/lib/exportMarkdown.ts';

detectToolchains();

test('Python analyzer accepts clean code with 0 errors', async () => {
  const res = await analyzeCode('def add(a, b):\n    return a + b\n\nprint(add(2, 3))\n', 'python');
  assert.equal(res.errorCount, 0);
  assert.equal(res.structure.functions.length, 1);
  assert.equal(res.structure.complexity.basis, 'AST-Verified Structural Bound');
});

test('Python analyzer detects SyntaxError (missing colon)', async () => {
  const res = await analyzeCode('def greet(name)\n    print(name)\n', 'python');
  assert.ok(res.errorCount >= 1);
  assert.equal(res.errors[0].category, 'Syntax Error');
  assert.equal(res.errors[0].line, 1);
});

test('Python analyzer detects undefined variable (NameError)', async () => {
  const res = await analyzeCode('print(not_defined_xyz)\n', 'python');
  assert.ok(res.errors.some((e) => e.message.includes('not_defined_xyz')));
});

test('Python analyzer detects literal ZeroDivisionError', async () => {
  const res = await analyzeCode('x = 10 / 0\n', 'python');
  assert.ok(res.errors.some((e) => e.message.includes('ZeroDivisionError')));
});

test('Python analyzer detects bare except and mutable default arg', async () => {
  const code = 'def f(items=[]):\n    try:\n        return items[0]\n    except:\n        return None\n';
  const res = await analyzeCode(code, 'python');
  assert.ok(res.errors.some((e) => e.message.includes('Mutable default')));
  assert.ok(res.errors.some((e) => e.message.includes('Bare')));
});

test('JavaScript analyzer detects syntax error and loose equality', async () => {
  const syn = await analyzeCode('function broken( {\n', 'javascript');
  assert.ok(syn.errorCount >= 1);
  const lint = await analyzeCode('if (x == "5") { console.log(x); }\n', 'javascript');
  assert.ok(lint.errors.some((e) => e.message.includes('Loose equality')));
});

test('C compiler analyzer detects missing semicolon and gets() security issue', async () => {
  const res = await analyzeCode('int main(void) {\n  char b[10];\n  gets(b);\n  printf("hi")\n  return 0;\n}\n', 'c');
  assert.ok(res.errorCount >= 1);
  assert.ok(res.errors.some((e) => e.category === 'Security Warning' || e.message.includes('gets')));
});

test('Java honest fallback discloses missing javac compiler', async () => {
  const res = await analyzeCode('public class Main { public static void main(String[] args) { System.out.println("ok") } }', 'java');
  assert.ok(res.errors.some((e) => e.message.includes('semicolon')));
  assert.equal(res.supportLevel, 'limited');
});

test('Rule-based fixer repairs Python missing colon, print, and == None', async () => {
  const buggy = 'def greet(name)\n    print "hi"\nif x == None:\n    pass\n';
  const fix = await suggestCodeFix({ code: buggy, language: 'python', preferredEngine: 'free' });
  assert.equal(fix.hasChanges, true);
  assert.equal(fix.engine, 'rule-based');
  assert.ok(fix.correctedCode.includes('def greet(name):'));
  assert.ok(fix.correctedCode.includes('print("hi")'));
  assert.ok(fix.correctedCode.includes('is None'));
});

test('Rule-based fixer adds missing stdio.h and replaces gets() in C', async () => {
  const buggy = 'int main(void) {\n    char s[32];\n    gets(s);\n    printf("%s", s)\n    return 0;\n}\n';
  const fix = await suggestCodeFix({ code: buggy, language: 'c', preferredEngine: 'free' });
  assert.ok(fix.correctedCode.includes('#include <stdio.h>'));
  assert.ok(fix.correctedCode.includes('fgets(s, sizeof(s), stdin)'));
  assert.ok(fix.correctedCode.includes('printf("%s", s);'));
});

test('Error analyzer flags security and code duplication issues merged from reviewer', async () => {
  const code = 'const el = document.getElementById("a");\nel.innerHTML = userInput;\n' +
    'console.log("duplicate long line content here!");\n'.repeat(3);
  const res = await analyzeCode(code, 'javascript');
  assert.ok(res.errors.some((e) => e.category === 'Security Warning'));
  assert.ok(res.errors.some((e) => e.message.toLowerCase().includes('duplication')));
});

test('Code explainer returns line-by-line and verified complexity for Python', async () => {
  const exp = await explainCode({
    code: 'for i in range(5):\n    for j in range(5):\n        print(i, j)\n',
    language: 'python',
    preferredEngine: 'free',
  });
  assert.equal(exp.complexity.basis, 'AST-Verified Structural Bound');
  assert.equal(exp.complexity.time, 'O(n^2)');
  assert.equal(exp.lineByLine.length, 4);
});

test('Sandbox runs valid Python with stdin and captures stdout', async () => {
  const res = await executeCodeSafely('python', 'a, b = map(int, input().split())\nprint(a + b)\n', '19 23\n');
  assert.equal(res.executed, true);
  assert.equal(res.exitCode, 0);
  assert.equal(res.stdout.trim(), '42');
});

test('Sandbox catches Python runtime exception (ZeroDivisionError)', async () => {
  const res = await executeCodeSafely('python', 'print(1 / 0)\n');
  assert.equal(res.executed, true);
  assert.notEqual(res.exitCode, 0);
  assert.ok(res.detectedRuntimeError?.message.includes('ZeroDivisionError'));
});

test('Sandbox terminates infinite loop via timeout', async () => {
  const res = await executeCodeSafely('python', 'while True:\n    pass\n');
  assert.equal(res.executed, true);
  assert.equal(res.timedOut, true);
});

test('Sandbox caps large stdout output at 64KB', async () => {
  const res = await executeCodeSafely('python', 'print("A" * 200000)\n');
  assert.equal(res.executed, true);
  assert.equal(res.truncated, true);
  assert.ok(res.stdout.length <= 65536);
});

test('Sandbox blocks malicious os.system and process.env access', async () => {
  const py = await executeCodeSafely('python', 'import os\nos.system("id")\n');
  assert.equal(py.executed, false);
  assert.ok(py.blockedReason?.includes('disabled'));

  const js = await executeCodeSafely('javascript', 'console.log(process.env)\n');
  assert.equal(js.executed, false);
  assert.ok(js.blockedReason?.includes('disabled'));
});

test('Markdown report exports analysis, run output, and practice test results', async () => {
  const code = 'const msg = "```hello```";\nif (msg == "a|b") console.log(msg);\n';
  const analysisBase = await analyzeCode(code, 'javascript');
  const runResult = await executeCodeSafely('javascript', 'console.log(42);');

  const md = buildMarkdownReport({
    code,
    language: 'javascript',
    analysis: { analysisId: 1, analyzedAt: '2026-12-28T00:00:00.000Z', ...analysisBase },
    runResult,
    practiceEntry: {
      problemTitle: 'Sum of Two Integers',
      result: {
        problemId: 'sum-two-numbers',
        language: 'javascript',
        passed: true,
        passedCount: 2,
        totalCount: 2,
        testResults: [
          {
            index: 1,
            isHidden: false,
            input: '4 7',
            expectedOutput: '11',
            actualOutput: '11',
            stderr: '',
            passed: true,
            timedOut: false,
          },
          {
            index: 2,
            isHidden: true,
            input: '(hidden test input)',
            expectedOutput: '(hidden)',
            actualOutput: '(matched)',
            stderr: '',
            passed: true,
            timedOut: false,
          },
        ],
        solutionExplanation: 'Parse both integers and print their sum.',
      },
    },
    generatedAt: new Date('2026-12-28T00:18:00.000Z'),
  });

  assert.ok(md.includes('# Coding Error Assistant Report'));
  assert.ok(md.includes('## Code Analysis'));
  assert.ok(!md.includes('## Code Review Findings'));
  assert.ok(md.includes('## Execution & Test Results'));
  assert.ok(md.includes('### Practice Test Suite Results'));
  assert.ok(md.includes('````javascript'));
  assert.ok(md.includes('42'));
  assert.ok(md.includes('Sum of Two Integers'));
  assert.ok(md.includes('2 / 2 test cases passed'));
  assert.equal(
    buildReportFilename('javascript', new Date('2026-12-28T00:18:05.000Z')),
    'coding-report-javascript-2026-12-28T00-18-05.md',
  );
});

test('All practice problems hide solutions in solutionCode and keep TODO skeletons in starterCode', () => {
  const langs = ['python', 'javascript', 'c', 'cpp', 'java', 'r'] as const;
  assert.equal(PRACTICE_PROBLEMS.length, 100);
  for (const p of PRACTICE_PROBLEMS) {
    for (const lang of langs) {
      const starter = p.starterCode[lang];
      const solution = p.solutionCode[lang];
      assert.ok(starter && starter.trim().length > 0, `${p.id} (${lang}) missing starterCode`);
      assert.ok(solution && solution.trim().length > 0, `${p.id} (${lang}) missing solutionCode`);
      assert.ok(/TODO/.test(starter), `${p.id} (${lang}) starterCode must contain a TODO comment`);
      assert.notEqual(starter.trim(), solution.trim(), `${p.id} (${lang}) starterCode must not equal solutionCode`);
    }
  }
});

test('Free rule-based chat returns line-by-line breakdown and concept dictionary definitions', async () => {
  const lineReply = await handleDebugChat({
    message: 'explain line by line',
    code: 'x = 5\ny = x + 2\nprint(y)\n',
    language: 'python',
    preferredEngine: 'free',
  });
  assert.equal(lineReply.reply.source, 'rule-based');
  assert.ok(lineReply.reply.content.includes('Line 1:'));
  assert.ok(lineReply.reply.content.includes('Line 2:'));
  assert.ok(lineReply.reply.content.includes('Line 3:'));

  const queries: Array<[string, string]> = [
    ['what is public', 'access modifier'],
    ['what is int[]', 'array'],
    ['what is #include', 'preprocessor'],
    ['what is std::cout', 'output stream'],
    ['what is <-', 'assignment'],
    ['what is c()', 'combine'],
  ];
  for (const [q, expectedSubstring] of queries) {
    const res = await handleDebugChat({
      message: q,
      code: '',
      language: 'python',
      preferredEngine: 'free',
    });
    assert.equal(res.reply.source, 'rule-based');
    assert.ok(
      res.reply.content.toLowerCase().includes(expectedSubstring),
      `Expected "${q}" reply to include "${expectedSubstring}", got: ${res.reply.content}`,
    );
    assert.ok(res.reply.content.includes('Example:'), `Expected "${q}" reply to include an Example`);
  }
});

test('Sandbox compiles and runs C and C++ with stdin and handles missing Java/R honestly', async () => {
  const cRes = await executeCodeSafely(
    'c',
    '#include <stdio.h>\nint main(void){int a,b;if(scanf("%d %d",&a,&b)==2)printf("%d\\n",a+b);return 0;}\n',
    '11 31\n',
  );
  assert.equal(cRes.executed, true);
  assert.equal(cRes.exitCode, 0);
  assert.equal(cRes.stdout.trim(), '42');

  const cppRes = await executeCodeSafely(
    'cpp',
    '#include <iostream>\nint main(){int a,b;if(std::cin>>a>>b)std::cout<<(a*b)<<"\\n";return 0;}\n',
    '6 7\n',
  );
  assert.equal(cppRes.executed, true);
  assert.equal(cppRes.exitCode, 0);
  assert.equal(cppRes.stdout.trim(), '42');

  const javaRes = await executeCodeSafely(
    'java',
    'public class Main { public static void main(String[] args) { System.out.println("hi"); } }',
  );
  if (!javaRes.executed) {
    assert.ok(javaRes.blockedReason?.includes('javac'));
  }

  const rRes = await executeCodeSafely('r', 'cat(1 + 2, "\\n")\n');
  if (!rRes.executed) {
    assert.ok(rRes.blockedReason?.includes('Rscript'));
  }
});

test('Content bank has 400 unique items (100 per section, 50/30/20 split) and seeds SQLite idempotently', () => {
  const langs = ['python', 'javascript', 'c', 'cpp', 'java', 'r'] as const;

  const checkSplit = (name: string, items: Array<{ id: string; difficulty: string }>) => {
    assert.equal(items.length, 100, `${name} must have exactly 100 items`);
    const counts = { Beginner: 0, Intermediate: 0, Advanced: 0 };
    const ids = new Set<string>();
    for (const item of items) {
      assert.ok(!ids.has(item.id), `${name} has duplicate id: ${item.id}`);
      ids.add(item.id);
      assert.ok(item.difficulty in counts, `${name} has invalid difficulty: ${item.difficulty}`);
      counts[item.difficulty as keyof typeof counts] += 1;
    }
    assert.deepEqual(counts, { Beginner: 50, Intermediate: 30, Advanced: 20 }, `${name} difficulty split mismatch`);
  };

  checkSplit('PRACTICE_PROBLEMS', PRACTICE_PROBLEMS);
  checkSplit('INTERVIEW_MCQS', INTERVIEW_MCQS);
  checkSplit('INTERVIEW_QA', INTERVIEW_QA);
  checkSplit('INTERVIEW_CHALLENGES', INTERVIEW_CHALLENGES);

  // Check unique titles/questions within each section
  assert.equal(new Set(PRACTICE_PROBLEMS.map((p) => p.title.trim().toLowerCase())).size, 100, 'Duplicate practice titles');
  assert.equal(new Set(INTERVIEW_MCQS.map((q) => q.question.trim().toLowerCase())).size, 100, 'Duplicate MCQ questions');
  assert.equal(new Set(INTERVIEW_QA.map((q) => q.question.trim().toLowerCase())).size, 100, 'Duplicate Technical Q&A questions');
  assert.equal(new Set(INTERVIEW_CHALLENGES.map((c) => c.title.trim().toLowerCase())).size, 100, 'Duplicate interview challenge titles');

  // Verify MCQ structure
  for (const q of INTERVIEW_MCQS) {
    assert.equal(q.options.length, 4, `MCQ ${q.id} must have 4 options`);
    assert.equal(new Set(q.options).size, 4, `MCQ ${q.id} options must be distinct`);
    assert.ok(q.correctAnswerIndex >= 0 && q.correctAnswerIndex <= 3, `MCQ ${q.id} invalid correctAnswerIndex`);
  }

  // Verify Interview Challenges hide solutions behind solutionCode and use TODO starterCode in all 6 languages
  for (const c of INTERVIEW_CHALLENGES) {
    assert.ok(c.testCases.length >= 2, `Challenge ${c.id} must have at least 2 test cases`);
    for (const lang of langs) {
      const starter = c.starterCode[lang];
      const solution = c.solutionCode[lang];
      assert.ok(starter && starter.trim().length > 0, `Challenge ${c.id} (${lang}) missing starterCode`);
      assert.ok(solution && solution.trim().length > 0, `Challenge ${c.id} (${lang}) missing solutionCode`);
      assert.ok(/TODO/.test(starter), `Challenge ${c.id} (${lang}) starterCode must contain a TODO comment`);
      assert.notEqual(starter.trim(), solution.trim(), `Challenge ${c.id} (${lang}) starterCode must not equal solutionCode`);
    }
  }

  // Verify SQLite seeding idempotency
  const db = getDb();
  const practiceCount = (db.prepare('SELECT COUNT(*) as c FROM practice_problems').get() as { c: number }).c;
  const interviewTotal = (db.prepare('SELECT COUNT(*) as c FROM interview_questions').get() as { c: number }).c;
  const mcqCount = (db.prepare("SELECT COUNT(*) as c FROM interview_questions WHERE kind = 'mcq'").get() as { c: number }).c;
  const techCount = (db.prepare("SELECT COUNT(*) as c FROM interview_questions WHERE kind = 'technical'").get() as { c: number }).c;
  const challengeCount = (db.prepare("SELECT COUNT(*) as c FROM interview_questions WHERE kind = 'coding_challenge'").get() as { c: number }).c;

  assert.equal(practiceCount, 100);
  assert.equal(interviewTotal, 300);
  assert.equal(mcqCount, 100);
  assert.equal(techCount, 100);
  assert.equal(challengeCount, 100);
});

test('Python analyzer and fallback catch all 5 error classes in multi-error snippet', async () => {
  const snippet = [
    'def add_item(item, bucket=[]):',
    '    bucket.append(item)',
    '    return bucket',
    '',
    'def greet(name)',
    '    print "Hello " + name',
    '',
    'if total == None:',
    '    print(unknown_var)',
  ].join('\n');

  for (const [label, errors] of [
    ['analyzeCode', (await analyzeCode(snippet, 'python')).errors],
    ['fallback', analyzePythonStaticFallback(snippet)],
  ] as const) {
    assert.ok(
      errors.some((e) => e.line === 1 && e.message.toLowerCase().includes('mutable default')),
      `${label}: expected mutable default on line 1`,
    );
    assert.ok(
      errors.some((e) => e.line === 5 && e.category === 'Syntax Error' && e.message.includes(':')),
      `${label}: expected missing colon on line 5`,
    );
    assert.ok(
      errors.some((e) => e.line === 6 && e.message.toLowerCase().includes('print')),
      `${label}: expected Python 2 print error on line 6`,
    );
    assert.ok(
      errors.some((e) => e.line === 8 && e.message.includes('is None')),
      `${label}: expected == None check on line 8`,
    );
    assert.ok(
      errors.some((e) => e.line === 8 && e.message.includes('total')),
      `${label}: expected undefined variable 'total' on line 8`,
    );
    assert.ok(
      errors.some((e) => e.line === 9 && e.message.includes('unknown_var')),
      `${label}: expected undefined variable 'unknown_var' on line 9`,
    );
  }
});



