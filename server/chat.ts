import { analyzeCode } from './analyzers.ts';
import { getDb, logActivity } from './db.ts';
import { explainCode } from './explainer.ts';
import { formatGeminiError, generateTextWithGemini, isGeminiAvailable } from './gemini.ts';
import type { ChatMessage, SupportedLanguage } from '../src/types.ts';

interface ConceptEntry {
  term: string;
  aliases?: string[];
  languages: string;
  definition: string;
  example: string;
}

const CONCEPT_DICTIONARY: ConceptEntry[] = [
  {
    term: 'public',
    languages: 'Java / C++',
    definition: 'An access modifier meaning the class, method, or field can be accessed from anywhere in the program (including other classes and packages). In Java, `main` must be `public` so the JVM can invoke it from outside the class.',
    example: 'public class Main {\n    public int count = 0;\n}',
  },
  {
    term: 'private',
    languages: 'Java / C++',
    definition: 'An access modifier restricting a field or method so it can only be accessed inside the declaring class itself. Used for encapsulation so internal state cannot be modified directly from outside.',
    example: 'class BankAccount {\n    private int balance = 0;\n}',
  },
  {
    term: 'static',
    languages: 'Java / C / C++',
    definition: 'Means a member belongs to the class itself rather than to any single object instance. You can call a `static` method without creating an object (e.g., `Math.max()`). In Java, `main` is `static` so the JVM can start your program before any objects exist.',
    example: 'static int square(int x) { return x * x; }',
  },
  {
    term: 'void',
    languages: 'Java / C / C++',
    definition: 'A return type indicating that a function or method does not return any value to its caller.',
    example: 'void greet() {\n    System.out.println("Hello");\n}',
  },
  {
    term: 'class',
    languages: 'Python / Java / JavaScript / C++',
    definition: 'A blueprint for creating objects that bundle data (fields/attributes) and behavior (methods) together.',
    example: 'class Student:\n    def __init__(self, name):\n        self.name = name',
  },
  {
    term: 'main',
    languages: 'Java / C / C++',
    definition: 'The entry-point function where program execution begins. C/C++ start in `int main()`, and Java starts in `public static void main(String[] args)`.',
    example: 'int main(void) {\n    return 0;\n}',
  },
  {
    term: 'int[]',
    aliases: ['int []', 'array of int', 'int array'],
    languages: 'Java',
    definition: 'Declares an array capable of holding a fixed number of `int` (integer) values, indexed starting from `0` up to `length - 1`.',
    example: 'int[] nums = {10, 20, 30};\nSystem.out.println(nums[0]); // 10',
  },
  {
    term: 'for',
    aliases: ['for loop'],
    languages: 'All languages',
    definition: 'A loop construct that repeats a block of code a known number of times or once for each element in a sequence/collection.',
    example: 'for i in range(5):\n    print(i)',
  },
  {
    term: 'while',
    aliases: ['while loop'],
    languages: 'All languages',
    definition: 'A loop that keeps executing its body as long as a boolean condition evaluates to true. Always ensure the loop updates state so it can terminate.',
    example: 'int i = 0;\nwhile (i < 5) { i++; }',
  },
  {
    term: 'return',
    languages: 'All languages',
    definition: 'Immediately exits the current function or method and sends an optional value back to the caller.',
    example: 'function add(a, b) {\n    return a + b;\n}',
  },
  {
    term: 'None',
    languages: 'Python',
    definition: 'Python’s singleton object representing the absence of a value (similar to `null` in Java/JS). Compare against it using `is None` or `is not None`.',
    example: 'result = None\nif result is None:\n    print("No value yet")',
  },
  {
    term: 'null',
    languages: 'Java / JavaScript / C (NULL) / C++ (nullptr)',
    definition: 'Represents an intentional absence of any object/value reference. Calling a method or accessing a property on `null` causes a runtime error (`NullPointerException` or `TypeError`).',
    example: 'const user = null;\nif (user !== null) console.log(user.name);',
  },
  {
    term: 'self',
    languages: 'Python',
    definition: 'The conventional first parameter of an instance method in Python; it refers to the specific object instance on which the method was called (similar to `this` in Java/JS/C++).',
    example: 'class Counter:\n    def __init__(self):\n        self.value = 0',
  },
  {
    term: 'const',
    languages: 'JavaScript / C / C++',
    definition: 'Declares a binding whose variable reference (or value in C/C++) cannot be reassigned after initialization. Prefer `const` by default in JavaScript.',
    example: 'const maxScore = 100;',
  },
  {
    term: 'let',
    languages: 'JavaScript',
    definition: 'Declares a block-scoped variable whose value can be reassigned later. Safer than `var` because it respects `{ ... }` block boundaries and avoids hoisting surprises.',
    example: 'let total = 0;\ntotal += 5;',
  },
  {
    term: 'var',
    languages: 'JavaScript',
    definition: 'Legacy JavaScript variable declaration that is function-scoped (not block-scoped) and hoisted to the top of its function. Prefer `const` or `let` in modern code.',
    example: 'var legacy = 10; // prefer: let legacy = 10;',
  },
  {
    term: 'async',
    languages: 'JavaScript / Python',
    definition: 'Marks a function as asynchronous so it can pause on `await` expressions without blocking the rest of the program. An `async` JS function always returns a Promise.',
    example: 'async function fetchData() {\n    return await getValue();\n}',
  },
  {
    term: 'await',
    languages: 'JavaScript / Python',
    definition: 'Pauses execution inside an `async` function until a Promise/coroutine finishes, then unwraps its resolved value (or throws if it rejects).',
    example: 'const data = await loadItems();',
  },
  {
    term: 'import',
    languages: 'Python / Java / JavaScript',
    definition: 'Brings code (classes, functions, or modules) defined in another file or library into the current file so you can reuse it.',
    example: 'import math\nprint(math.sqrt(16))',
  },
  {
    term: 'try',
    languages: 'Python / Java / JavaScript / C++',
    definition: 'Starts a block of code monitored for runtime exceptions. Must be paired with `except` (Python), `catch` (Java/JS/C++), or `finally` to handle errors gracefully.',
    example: 'try:\n    x = int("42")\nexcept ValueError:\n    x = 0',
  },
  {
    term: 'except',
    languages: 'Python',
    definition: 'Catches and handles an exception raised inside a `try` block. Always catch specific exception types (like `ValueError`) rather than using a bare `except:`.',
    example: 'except ValueError as err:\n    print("Invalid integer:", err)',
  },
  {
    term: 'catch',
    languages: 'Java / JavaScript / C++',
    definition: 'Catches and handles an exception thrown inside the preceding `try` block so your program can recover or report a clear error message.',
    example: 'try { parse(); } catch (err) { console.error(err); }',
  },
  {
    term: 'hashCode',
    aliases: ['hashcode', 'hashcode()'],
    languages: 'Java',
    definition: 'Returns an integer hash value used by hash-based collections like `HashMap` and `HashSet`. Contract: if `a.equals(b)` is true, then `a.hashCode()` MUST equal `b.hashCode()`.',
    example: '@Override\npublic int hashCode() { return Objects.hash(id); }',
  },
  {
    term: 'equals',
    aliases: ['equals()'],
    languages: 'Java',
    definition: 'Compares two objects for logical value equality (whereas `==` checks whether two references point to the same object in memory). Always compare Java `String` values with `.equals()`.',
    example: 'if (name.equals("Alice")) { ... }',
  },
  {
    term: '#include',
    aliases: ['include'],
    languages: 'C / C++',
    definition: 'A preprocessor directive that inserts the contents of a header file (like `<stdio.h>` or `<iostream>`) before compilation so the compiler knows the declarations of library functions.',
    example: '#include <stdio.h>',
  },
  {
    term: 'printf',
    languages: 'C / C++',
    definition: 'Standard C library function (from `<stdio.h>`) that prints formatted text to standard output using format specifiers like `%d` (int), `%f` (float), `%s` (string), and `%c` (char).',
    example: 'printf("Sum = %d\\n", a + b);',
  },
  {
    term: 'scanf',
    languages: 'C / C++',
    definition: 'Standard C library function (from `<stdio.h>`) that reads formatted input from stdin into variable addresses passed with `&`. Check its return value to verify input succeeded.',
    example: 'int x;\nif (scanf("%d", &x) == 1) printf("%d\\n", x);',
  },
  {
    term: 'pointer',
    aliases: ['pointers'],
    languages: 'C / C++',
    definition: 'A variable that stores the memory address of another variable. Declared with `*` (e.g., `int *p`), addressed with `&x`, and dereferenced with `*p`.',
    example: 'int x = 10;\nint *p = &x;\n*p = 20; // x is now 20',
  },
  {
    term: 'malloc',
    languages: 'C',
    definition: 'Allocates a block of raw bytes on the heap at runtime and returns a pointer to it (or `NULL` if allocation fails). Every `malloc` should be checked for `NULL` and released with `free()`.',
    example: 'int *arr = malloc(10 * sizeof(int));\nif (arr) { /* use arr */ free(arr); }',
  },
  {
    term: 'free',
    languages: 'C',
    definition: 'Releases heap memory previously allocated by `malloc`/`calloc`/`realloc` back to the allocator to prevent memory leaks. Do not access the pointer after calling `free()`.',
    example: 'free(arr);\narr = NULL;',
  },
  {
    term: 'std::cout',
    aliases: ['cout'],
    languages: 'C++',
    definition: 'The standard output stream object in `<iostream>` used with the insertion operator `<<` to print values to the console.',
    example: 'std::cout << "Hello, " << name << "\\n";',
  },
  {
    term: 'std::cin',
    aliases: ['cin'],
    languages: 'C++',
    definition: 'The standard input stream object in `<iostream>` used with the extraction operator `>>` to read whitespace-separated values from standard input.',
    example: 'int n;\nif (std::cin >> n) std::cout << n * 2 << "\\n";',
  },
  {
    term: 'vector',
    aliases: ['std::vector'],
    languages: 'C++ / R',
    definition: 'In C++, `std::vector<T>` is a dynamic, resizable array that manages its own memory automatically. In R, a vector is the fundamental 1D ordered collection of elements of the same type.',
    example: 'std::vector<int> nums = {1, 2, 3};\nnums.push_back(4);',
  },
  {
    term: 'dataframe',
    aliases: ['data.frame', 'data frame'],
    languages: 'R / Python (pandas)',
    definition: 'A two-dimensional table-like data structure with named columns (each holding a homogeneous vector/series of values) and rows representing observations.',
    example: 'df <- data.frame(name = c("A", "B"), score = c(90, 85))',
  },
  {
    term: '<-',
    aliases: ['left arrow', 'r assignment'],
    languages: 'R',
    definition: 'The idiomatic assignment operator in R. It evaluates the expression on the right and assigns the result to the variable name on the left.',
    example: 'x <- 42\ntotal <- x + 8',
  },
  {
    term: 'c()',
    aliases: ['combine'],
    languages: 'R',
    definition: 'Short for "combine": creates a vector by concatenating its arguments into a single ordered collection in R.',
    example: 'nums <- c(10, 20, 30, 40)\nmean(nums) # 25',
  },
];

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lookupConcept(question: string): ConceptEntry | null {
  const trimmed = question.trim();
  const normalized = trimmed.toLowerCase();

  // Strip common question phrasing around the concept
  const cleaned = normalized
    .replace(/^(?:what\s+(?:is|are|does)|explain|define|meaning\s+of|tell\s+me\s+about|how\s+does|what'?s)\s+(?:a\s+|an\s+|the\s+|keyword\s+|operator\s+|function\s+|method\s+)?/, '')
    .replace(/\s+(?:mean|do|work|stand\s+for|used\s+for)\s*\??$/, '')
    .replace(/[?.!`'"\s]+$/g, '')
    .replace(/^[`'"\s]+/g, '')
    .trim();

  // Direct exact match against term or alias (handles symbols like <-, c(), #include, int[], std::cout)
  for (const entry of CONCEPT_DICTIONARY) {
    const candidates = [entry.term.toLowerCase(), ...(entry.aliases || []).map((a) => a.toLowerCase())];
    if (candidates.includes(cleaned) || candidates.includes(normalized.replace(/[?.!]+$/, ''))) {
      return entry;
    }
    // Also match "c" when user specifically asks "what is c()" or "c() in R"
    if (entry.term === 'c()' && /\bc\s*\(\s*\)/.test(normalized)) {
      return entry;
    }
    if (entry.term === '<-' && normalized.includes('<-')) {
      return entry;
    }
  }

  // Secondary match only for concept-style questions (e.g. "what is public in java")
  if (/^(?:what|define|meaning|explain|tell\s+me\s+about)/.test(normalized)) {
    for (const entry of CONCEPT_DICTIONARY) {
      const candidates = [entry.term.toLowerCase(), ...(entry.aliases || []).map((a) => a.toLowerCase())];
      for (const c of candidates) {
        if (/^[a-z0-9_#:]+$/.test(c)) {
          const re = new RegExp(`(?:^|[^a-z0-9_])${escapeRegex(c)}(?:$|[^a-z0-9_])`, 'i');
          if (re.test(cleaned)) {
            return entry;
          }
        } else if (cleaned.includes(c)) {
          return entry;
        }
      }
    }
  }

  return null;
}

async function buildRuleBasedReply(params: {
  question: string;
  code: string;
  language: SupportedLanguage;
  analysis: Awaited<ReturnType<typeof analyzeCode>>;
}): Promise<string> {
  const { question, code, language, analysis } = params;
  const q = question.toLowerCase();

  // 1. Line-by-line explanation request — call the real code explainer service
  if (/line[- ]by[- ]line|every line|each line|break ?down.*line|step[- ]by[- ]step.*line/.test(q)) {
    if (!code.trim()) {
      return `[Free Rule-Based Mentor]\n\nI don't see any ${language} code attached yet. Paste your code in the Code Editor or attach it here, then ask "explain line by line" for a real line-by-line breakdown.`;
    }
    const explanation = await explainCode({
      code,
      language,
      preferredEngine: 'free',
    });
    const nonBlank = explanation.lineByLine.filter((l) => l.category !== 'blank');
    const maxLines = 40;
    const shown = nonBlank.slice(0, maxLines);
    const formatted = shown
      .map((l) => `Line ${l.line}: \`${l.code.trim()}\`\n  → ${l.explanation}`)
      .join('\n');
    const truncatedNote =
      nonBlank.length > maxLines
        ? `\n\n(...showing first ${maxLines} of ${nonBlank.length} non-empty lines; open the Code Explainer page to inspect the full file.)`
        : '';
    return `[Free Rule-Based Mentor — deterministic AST/structural line-by-line analysis]\n\n${explanation.overview}\n\n${formatted}${truncatedNote}\n\nComplexity (${explanation.complexity.basis}): ${explanation.complexity.time} time, ${explanation.complexity.space} space.`;
  }

  // 2. Concept dictionary lookup (e.g., "what is public", "what is <-", "what does hashCode mean")
  const concept = lookupConcept(question);
  if (concept) {
    return `[Free Rule-Based Mentor — Concept Dictionary]\n\n**\`${concept.term}\`** (${concept.languages})\n${concept.definition}\n\nExample:\n\`\`\`\n${concept.example}\n\`\`\``;
  }

  if (!code.trim() && !/concept|difference|what is|explain/.test(q)) {
    return `[Free Rule-Based Mentor]\n\nI don't see any ${language} code attached yet. Paste your snippet in the Code Editor or attach it here, and I can diagnose errors, explain lines, define programming keywords, or walk through optimizations.`;
  }

  const topErrors = analysis.errors.filter((e) => e.severity === 'error');
  const warnings = analysis.errors.filter((e) => e.severity === 'warning');

  if (/why.*error|fix|broken|not working|fail|bug|issue/.test(q)) {
    if (topErrors.length === 0 && warnings.length === 0) {
      return `[Free Rule-Based Mentor — ${analysis.engineSummary}]\n\nMy ${analysis.engineSummary} did not detect any syntax or static errors in your ${language} snippet. If your output is still wrong:\n\n1. Check boundary conditions (off-by-one loops, empty inputs, negative numbers).\n2. Print intermediate variable values inside your loop or function to trace where actual values diverge from expected values.\n3. Run the program with a small hand-calculated test case in the Code Editor.`;
    }
    const items = [...topErrors, ...warnings].slice(0, 4).map((e, i) => {
      return `${i + 1}. Line ${e.line} [${e.category}]: ${e.message}\n   Root cause: ${e.rootCause}\n   How to fix: ${e.suggestedSolution}`;
    });
    return `[Free Rule-Based Mentor — ${analysis.engineSummary}]\n\nBased on real static/compiler analysis (${analysis.engineSummary}), here are the issues found:\n\n${items.join('\n\n')}\n\nOpen the Code Fixer view if you want to preview side-by-side suggested edits before accepting them.`;
  }

  if (/optimiz|faster|complex|big o|performance/.test(q)) {
    const c = analysis.structure.complexity;
    return `[Free Rule-Based Mentor — Complexity Report (${c.basis})]\n- Estimated time: ${c.time}\n- Estimated space: ${c.space}\n- Rationale: ${c.rationale}\n\nConcrete next steps to consider:\n${
      c.maxLoopDepth >= 2
        ? '- Look for inner loops scanning a list repeatedly — replacing linear membership checks with a hash map/set often cuts O(n^2) down to O(n).'
        : '- Your code already avoids deeply nested loops. Focus on avoiding unnecessary repeated work inside the loop and verifying edge cases.'
    }\n\nNote: This is a rule-based structural analysis. Switch to Gemini AI mode in Settings (when configured) for algorithm-specific rewrites.`;
  }

  if (/explain|how does|walk through|understand/.test(q)) {
    if (!code.trim()) {
      return `[Free Rule-Based Mentor]\n\nPaste some ${language} code and ask "explain line by line", or ask about a specific concept such as "what is public", "what is pointer", or "what is <-".`;
    }
    const funcs = analysis.structure.functions.map((f) => `${f.name}(${f.params.join(', ')})`).join(', ') || 'none';
    const loops = analysis.structure.loops.length;
    return `[Free Rule-Based Mentor — Overview of your ${language} snippet (${analysis.structure.lineCount} lines)]\n- Functions defined: ${funcs}\n- Loops detected: ${loops} (max depth ${analysis.structure.complexity.maxLoopDepth})\n- Estimated time complexity: ${analysis.structure.complexity.time} (${analysis.structure.complexity.basis})\n- Static errors: ${topErrors.length}, warnings: ${warnings.length}\n\nAsk **"explain line by line"** to get the full line-by-line breakdown right here, or open the Code Explainer page.`;
  }

  if (/output|wrong|incorrect/.test(q)) {
    return `[Free Rule-Based Mentor]\n\nTo debug incorrect output in ${language}:\n1. Compare the exact expected output format (whitespace, trailing newline, case sensitivity) against what your program prints.\n2. Check loop bounds (\`< n\` vs \`<= n\`) and initial accumulator values (e.g., \`0\` for sums, \`1\` for products, \`nums[0]\` for max/min with negative inputs).\n3. Use the Run Code panel with custom stdin inputs to test edge cases.\n\n${
      topErrors.length > 0
        ? `Also note: analysis currently reports ${topErrors.length} error(s), starting on line ${topErrors[0].line}: ${topErrors[0].message}.`
        : 'No static errors were detected, so this is likely a logical/edge-case bug.'
    }`;
  }

  return `[Free Rule-Based Mentor — grounded in your ${language} code analysis (no LLM called)]\n\nI checked your snippet with ${analysis.engineSummary}:\n- Errors found: ${topErrors.length}\n- Warnings: ${warnings.length}\n- Complexity (${analysis.structure.complexity.basis}): ${analysis.structure.complexity.time}\n\nTry asking:\n- "Why am I getting this error?"\n- "Explain line by line"\n- "What is public?" / "What is pointer?" / "What is <-?"\n- "Why is my output incorrect?"\n- "How can I optimize this program?"\n\nNote: This is the deterministic free rule-based mentor. For open-ended questions or custom algorithm rewrites, enable Gemini AI mode in Settings.`;
}

export async function handleDebugChat(params: {
  sessionId?: number;
  message: string;
  code: string;
  language: SupportedLanguage;
  preferredEngine: 'free' | 'gemini';
}): Promise<{
  sessionId: number;
  reply: ChatMessage;
  userMessage: ChatMessage;
  engineNote: string;
}> {
  const db = getDb();
  let sessionId = params.sessionId;

  if (!sessionId) {
    const title = params.message.slice(0, 48).trim() || `${params.language} debugging session`;
    const res = db
      .prepare(`INSERT INTO chat_sessions (title, language, code_snapshot) VALUES (?, ?, ?)`)
      .run(title, params.language, params.code);
    sessionId = Number(res.lastInsertRowid);
  } else {
    db.prepare(`UPDATE chat_sessions SET language = ?, code_snapshot = ?, updated_at = datetime('now') WHERE id = ?`).run(
      params.language,
      params.code,
      sessionId,
    );
  }

  const userRes = db
    .prepare(`INSERT INTO chat_messages (session_id, role, content, source) VALUES (?, 'user', ?, 'user')`)
    .run(sessionId, params.message);

  const history = db
    .prepare(`SELECT role, content FROM chat_messages WHERE session_id = ? ORDER BY id ASC LIMIT 20`)
    .all(sessionId) as Array<{ role: string; content: string }>;

  const analysis = await analyzeCode(params.code, params.language);

  let replyText = '';
  let source: 'rule-based' | 'gemini' = 'rule-based';
  let engineNote = 'Answered using free deterministic debugging mentor (no external AI API called).';

  if (params.preferredEngine === 'gemini' && isGeminiAvailable()) {
    try {
      const errSummary = analysis.errors
        .slice(0, 10)
        .map((e) => `Line ${e.line} [${e.severity} ${e.category}]: ${e.message}`)
        .join('\n');
      const convContext = history
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Student' : 'Mentor'}: ${m.content}`)
        .join('\n\n');

      replyText = await generateTextWithGemini({
        prompt: `Language: ${params.language}\nAnalyzer engine: ${analysis.engineSummary}\n\nDetected issues:\n${errSummary || 'None'}\n\nSubmitted code:\n\`\`\`${params.language}\n${params.code.slice(0, 6000)}\n\`\`\`\n\nConversation:\n${convContext}\n\nAnswer the student's latest question clearly, concisely, and accurately grounded in the code and analysis above.`,
        systemInstruction:
          'You are Coding Error Assistant, a patient programming mentor. Never fabricate compiler output or claim code was executed unless stated. Keep answers practical and beginner-friendly.',
      });
      source = 'gemini';
      engineNote = 'Answered using server-side Gemini AI grounded in your code and analyzer output.';
    } catch (err) {
      replyText = await buildRuleBasedReply({ question: params.message, code: params.code, language: params.language, analysis });
      engineNote = formatGeminiError(err);
    }
  } else {
    replyText = await buildRuleBasedReply({ question: params.message, code: params.code, language: params.language, analysis });
    if (params.preferredEngine === 'gemini' && !isGeminiAvailable()) {
      engineNote = 'Gemini API is not configured on this server. Using free rule-based mentor.';
    }
  }

  const botRes = db
    .prepare(`INSERT INTO chat_messages (session_id, role, content, source) VALUES (?, 'assistant', ?, ?)`)
    .run(sessionId, replyText, source);

  logActivity('chat', params.language, `Asked debugging mentor about ${params.language} code (${source})`);

  return {
    sessionId,
    userMessage: {
      id: Number(userRes.lastInsertRowid),
      role: 'user',
      content: params.message,
      source: 'user',
      createdAt: new Date().toISOString(),
    },
    reply: {
      id: Number(botRes.lastInsertRowid),
      role: 'assistant',
      content: replyText,
      source,
      createdAt: new Date().toISOString(),
    },
    engineNote,
  };
}
