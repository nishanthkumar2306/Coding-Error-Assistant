import { analyzeCode } from './analyzers.ts';
import { formatGeminiError, generateJsonWithGemini, isGeminiAvailable } from './gemini.ts';
import type { ExplainResult, LineExplanation, SupportedLanguage } from '../src/types.ts';

function classifyLine(line: string, language: SupportedLanguage): { category: LineExplanation['category']; explanation: string } {
  const t = line.trim();
  if (!t) return { category: 'blank', explanation: 'Blank line for visual readability.' };
  if (t.startsWith('//') || t.startsWith('/*') || t.startsWith('*') || ((language === 'python' || language === 'r') && t.startsWith('#'))) {
    return { category: 'comment', explanation: 'Comment documenting intent; ignored during execution.' };
  }
  if (/^(import |from .+ import |#include|library\(|require\()/.test(t)) {
    return { category: 'import', explanation: `Imports external library or module symbols needed by the program.` };
  }
  if (/^(def |class |async def |function |public class |private |protected |int main|void |struct )/.test(t)) {
    const fnMatch = t.match(/(?:def|function|class|void|int|double|float)\s+(\w+)/);
    return {
      category: 'definition',
      explanation: fnMatch
        ? `Defines reusable block or type '${fnMatch[1]}'.`
        : 'Declares a function, class, or type definition.',
    };
  }
  if (/^(for |while |repeat\b)/.test(t)) {
    return { category: 'loop', explanation: 'Starts a loop that repeats its body while the condition or iterable continues.' };
  }
  if (/^(if |elif |else|switch |case |try:|except|catch|finally)/.test(t)) {
    return { category: 'control', explanation: 'Controls conditional branching or error handling flow.' };
  }
  if (/^return\b/.test(t)) {
    return { category: 'return', explanation: 'Exits the current function and sends the result back to the caller.' };
  }
  if (/\b(?:print|console\.log|printf|cout|System\.out\.print|cat)\b/.test(t)) {
    return { category: 'call', explanation: 'Writes formatted output to standard output.' };
  }
  if (/^(?:const |let |var |int |long |double |float |char |bool |string |auto )?\w+\s*(?:=|<-)\s*/.test(t) && !/==|===|!=/.test(t.split(/=|<-/)[0])) {
    const lhs = t.split(/=|<-/)[0].trim();
    return { category: 'assignment', explanation: `Stores the evaluated right-hand value into '${lhs}'.` };
  }
  if (/\w+\s*\(.*\)/.test(t)) {
    return { category: 'call', explanation: 'Invokes a function or method.' };
  }
  return { category: 'other', explanation: 'Executes program statement or closes a code block.' };
}

export async function explainCode(params: {
  code: string;
  language: SupportedLanguage;
  preferredEngine: 'free' | 'gemini';
}): Promise<ExplainResult> {
  const { code, language, preferredEngine } = params;
  const analysis = await analyzeCode(code, language);
  const lines = code.split('\n');

  const lineByLine: LineExplanation[] = lines.map((line, i) => {
    const cls = classifyLine(line, language);
    return { line: i + 1, code: line, category: cls.category, explanation: cls.explanation };
  });

  const executionFlow: string[] = [];
  if (analysis.structure.imports.length > 0) {
    executionFlow.push(`Loads ${analysis.structure.imports.length} import(s)/header(s): ${analysis.structure.imports.map((i) => i.name).slice(0, 4).join(', ')}.`);
  }
  if (analysis.structure.functions.length > 0) {
    executionFlow.push(`Registers ${analysis.structure.functions.length} function definition(s): ${analysis.structure.functions.map((f) => f.name).slice(0, 5).join(', ')}.`);
  }
  if (analysis.structure.variables.length > 0) {
    executionFlow.push(`Initializes/binds ${analysis.structure.variables.length} variable or parameter symbol(s).`);
  }
  if (analysis.structure.loops.length > 0) {
    executionFlow.push(`Iterates through ${analysis.structure.loops.length} loop(s) with max nesting depth ${analysis.structure.complexity.maxLoopDepth}.`);
  }
  if (analysis.errorCount > 0) {
    executionFlow.push(`Static check detected ${analysis.errorCount} error(s) that may halt parsing, compilation, or runtime execution.`);
  } else {
    executionFlow.push('Completes execution sequentially without statically detected blocking errors.');
  }

  const variables = analysis.structure.variables.slice(0, 24).map((v) => ({
    name: v.name,
    line: v.line,
    scope: v.scope,
    role: `${v.kind} in ${v.scope} scope`,
  }));

  const functions = analysis.structure.functions.slice(0, 16).map((f) => ({
    name: f.name,
    line: f.line,
    params: f.params,
    purpose: f.params.length > 0 ? `Accepts parameter(s): ${f.params.join(', ')}.` : 'Takes no declared parameters.',
  }));

  const loops = analysis.structure.loops.slice(0, 16).map((l) => ({
    type: l.type,
    line: l.line,
    nestingDepth: l.nestingDepth,
    purpose: l.nestingDepth > 1 ? `Nested ${l.type} loop at depth ${l.nestingDepth}.` : `Top-level ${l.type} iteration.`,
  }));

  const algorithmSummary = analysis.structure.complexity.hasRecursion
    ? 'Program uses recursion (a function calls itself). Ensure a terminating base case prevents infinite recursion.'
    : analysis.structure.complexity.maxLoopDepth >= 2
    ? `Program uses nested loops (depth ${analysis.structure.complexity.maxLoopDepth}), typically indicating pair/matrix traversal or quadratic search.`
    : analysis.structure.complexity.maxLoopDepth === 1
    ? 'Program performs linear iteration over data or a counted range.'
    : 'Program executes straight-line statements and/or conditional branches with no loops.';

  let overview = `This ${language} program spans ${analysis.structure.lineCount} lines (${analysis.structure.nonEmptyLines} non-empty) with ${functions.length} function(s), ${loops.length} loop(s), and ${variables.length} tracked variable/parameter symbol(s).`;
  let engine: ExplainResult['engine'] = 'ast-and-rules';
  let engineNote =
    preferredEngine === 'gemini' && !isGeminiAvailable()
      ? 'Gemini API is not configured on this server. Using free AST/structural explainer.'
      : 'Generated using free deterministic AST/structural analysis (no external AI API called).';

  if (preferredEngine === 'gemini' && isGeminiAvailable()) {
    try {
      const ai = await generateJsonWithGemini<{
        overview: string;
        algorithmSummary: string;
        executionFlow: string[];
        complexityRationale: string;
      }>({
        prompt: `Explain this ${language} program clearly for a beginner programmer:\n\`\`\`${language}\n${code}\n\`\`\`\n\nObserved structure: ${functions.length} functions, ${loops.length} loops, max loop depth ${analysis.structure.complexity.maxLoopDepth}, recursion=${analysis.structure.complexity.hasRecursion}.`,
        systemInstruction:
          'You are a patient computer science mentor. Return concise, accurate JSON matching the schema. Never invent code behavior that is not in the source.',
        schema: {
          type: 'object',
          properties: {
            overview: { type: 'string' },
            algorithmSummary: { type: 'string' },
            executionFlow: { type: 'array', items: { type: 'string' } },
            complexityRationale: { type: 'string' },
          },
          required: ['overview', 'algorithmSummary', 'executionFlow', 'complexityRationale'],
        },
      });
      overview = ai.overview;
      engine = 'gemini';
      engineNote = 'High-level narrative generated via server-side Gemini AI; line-by-line & structural bounds come from AST/static analysis.';
      return {
        language,
        overview,
        executionFlow: ai.executionFlow.length ? ai.executionFlow : executionFlow,
        lineByLine,
        variables,
        functions,
        loops,
        algorithmSummary: ai.algorithmSummary,
        complexity: {
          time: analysis.structure.complexity.time,
          space: analysis.structure.complexity.space,
          basis: analysis.structure.complexity.basis,
          rationale: ai.complexityRationale || analysis.structure.complexity.rationale,
        },
        engine,
        engineNote,
      };
    } catch (err) {
      engineNote = formatGeminiError(err);
    }
  }

  return {
    language,
    overview,
    executionFlow,
    lineByLine,
    variables,
    functions,
    loops,
    algorithmSummary,
    complexity: {
      time: analysis.structure.complexity.time,
      space: analysis.structure.complexity.space,
      basis: analysis.structure.complexity.basis,
      rationale: analysis.structure.complexity.rationale,
    },
    engine,
    engineNote,
  };
}
