export type SupportedLanguage = 'python' | 'javascript' | 'c' | 'cpp' | 'java' | 'r';

export type SupportLevel = 'full' | 'syntax_only' | 'limited';

export type ErrorSeverity = 'error' | 'warning' | 'info';

export type AnalysisEngine = 'ast' | 'compiler' | 'interpreter' | 'static' | 'rule-based' | 'gemini';

export interface LanguageCapability {
  language: SupportedLanguage;
  label: string;
  extension: string;
  monacoLanguage: string;
  toolchainAvailable: boolean;
  toolchainName: string;
  toolchainVersion: string | null;
  analysisLevel: SupportLevel;
  executionSupported: boolean;
  notes: string;
}

export interface CapabilitiesResponse {
  languages: LanguageCapability[];
  geminiConfigured: boolean;
  geminiModel: string;
  sandbox: {
    enabled: boolean;
    isolationMethod: string;
    timeLimitMs: number;
    memoryLimitMb: number;
    outputLimitBytes: number;
    limitations: string[];
  };
  database: {
    engine: string;
    persistent: boolean;
  };
}

export interface DetectedError {
  id: string;
  category:
    | 'Syntax Error'
    | 'Compilation Error'
    | 'Runtime Error'
    | 'Name Error'
    | 'Type Error'
    | 'Import Error'
    | 'Undefined Variable'
    | 'Missing Function'
    | 'Logical Mistake'
    | 'Security Warning'
    | 'Style / Quality';
  severity: ErrorSeverity;
  message: string;
  line: number;
  column: number | null;
  codeSnippet: string;
  rootCause: string;
  explanation: {
    whatHappened: string;
    whyItHappened: string;
    whichPartCausedIt: string;
    howToSolve: string;
    whatToLearn: string;
  };
  suggestedSolution: string;
  correctedExample?: string;
  source: AnalysisEngine;
}

export interface CodeStructure {
  variables: Array<{ name: string; line: number; scope: string; kind: string }>;
  functions: Array<{ name: string; line: number; params: string[]; endLine?: number }>;
  loops: Array<{ type: string; line: number; nestingDepth: number }>;
  imports: Array<{ name: string; line: number }>;
  lineCount: number;
  nonEmptyLines: number;
  complexity: {
    time: string;
    space: string;
    basis: 'AST-Verified Structural Bound' | 'Heuristic Estimate';
    rationale: string;
    maxLoopDepth: number;
    hasRecursion: boolean;
  };
}

export interface AnalysisResult {
  analysisId: number;
  language: SupportedLanguage;
  engineSummary: string;
  supportLevel: SupportLevel;
  limitations: string | null;
  errorCount: number;
  warningCount: number;
  errors: DetectedError[];
  structure: CodeStructure;
  analyzedAt: string;
}

export interface RunResult {
  executed: boolean;
  language: SupportedLanguage;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  truncated: boolean;
  durationMs: number;
  blockedReason?: string;
  securityNote: string;
  detectedRuntimeError?: DetectedError | null;
}

export interface FixModification {
  line: number;
  type: 'replace' | 'insert' | 'delete';
  title: string;
  reason: string;
  before: string;
  after: string;
}

export interface DiffLine {
  type: 'unchanged' | 'added' | 'removed';
  oldLineNumber: number | null;
  newLineNumber: number | null;
  content: string;
}

export interface FixResult {
  fixId: number | null;
  language: SupportedLanguage;
  originalCode: string;
  correctedCode: string;
  hasChanges: boolean;
  engine: 'rule-based' | 'gemini';
  engineNote: string;
  modifications: FixModification[];
  diffLines: DiffLine[];
  verified: boolean;
  verificationMessage: string;
}

export interface ReviewFinding {
  id: string;
  category:
    | 'Readability'
    | 'Maintainability'
    | 'Performance'
    | 'Code Duplication'
    | 'Naming Conventions'
    | 'Unnecessary Operations'
    | 'Potential Bugs'
    | 'Security';
  severity: ErrorSeverity;
  line: number;
  title: string;
  evidence: string;
  recommendation: string;
}

export interface ReviewResult {
  language: SupportedLanguage;
  totalFindings: number;
  countsByCategory: Record<string, number>;
  findings: ReviewFinding[];
  summary: string;
  engine: 'static' | 'gemini';
}

export interface LineExplanation {
  line: number;
  code: string;
  explanation: string;
  category: 'import' | 'definition' | 'control' | 'loop' | 'assignment' | 'call' | 'return' | 'comment' | 'blank' | 'other';
}

export interface ExplainResult {
  language: SupportedLanguage;
  overview: string;
  executionFlow: string[];
  lineByLine: LineExplanation[];
  variables: Array<{ name: string; line: number; scope: string; role: string }>;
  functions: Array<{ name: string; line: number; params: string[]; purpose: string }>;
  loops: Array<{ type: string; line: number; purpose: string; nestingDepth: number }>;
  algorithmSummary: string;
  complexity: {
    time: string;
    space: string;
    basis: 'AST-Verified Structural Bound' | 'Heuristic Estimate';
    rationale: string;
  };
  engine: 'ast-and-rules' | 'gemini';
  engineNote: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  source: 'user' | 'rule-based' | 'gemini';
  createdAt: string;
}

export interface ChatSessionSummary {
  id: number;
  title: string;
  language: SupportedLanguage;
  updatedAt: string;
  messageCount: number;
}

export interface PracticeTestCase {
  input: string;
  expectedOutput: string;
  isHidden?: boolean;
}

export interface PracticeProblem {
  id: string;
  title: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  topic: string;
  description: string;
  constraints?: string;
  examples?: Array<{ input: string; output: string; explanation?: string }>;
  sampleInput: string;
  expectedOutput: string;
  hints: string[];
  starterCode: Record<SupportedLanguage, string>;
  solutionCode: Record<SupportedLanguage, string>;
  solutionExplanation: string;
  testCaseCount: number;
  supportedLanguages: SupportedLanguage[];
  solved: boolean;
  attempts: number;
  bestPassedCount: number;
}

export interface PracticeSubmissionResult {
  problemId: string;
  language: SupportedLanguage;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  testResults: Array<{
    index: number;
    isHidden: boolean;
    input: string;
    expectedOutput: string;
    actualOutput: string;
    stderr: string;
    passed: boolean;
    timedOut: boolean;
  }>;
  solutionExplanation?: string;
}

export interface InterviewQuestion {
  id: string;
  kind: 'mcq' | 'technical' | 'coding_challenge';
  topic: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  question: string;
  title?: string;
  codeContext?: string;
  options?: string[];
  correctAnswerIndex?: number;
  answerExplanation: string;
  sampleAnswer?: string;
  constraints?: string;
  examples?: Array<{ input: string; output: string; explanation?: string }>;
  sampleInput?: string;
  expectedOutput?: string;
  hints?: string[];
  starterCode?: Record<SupportedLanguage, string>;
  solutionCode?: Record<SupportedLanguage, string>;
  testCaseCount?: number;
  supportedLanguages?: SupportedLanguage[];
  attempted: boolean;
  lastCorrect: boolean | null;
}

export interface DashboardData {
  stats: {
    totalAnalyzed: number;
    errorsDetected: number;
    errorsFixed: number;
    practiceCompleted: number;
    totalPracticeProblems: number;
    practiceAccuracy: number;
    interviewAttempted: number;
    interviewAccuracy: number;
  };
  languageUsage: Array<{ language: string; count: number }>;
  errorCategories: Array<{ category: string; count: number }>;
  recentActivity: Array<{
    id: number;
    action: string;
    language: string | null;
    summary: string;
    createdAt: string;
  }>;
  activityTimeline: Array<{ date: string; analyses: number; fixes: number; practice: number }>;
  practiceByDifficulty: Array<{ difficulty: string; solved: number; total: number; accuracy: number }>;
}

export interface UserSettings {
  theme: 'light' | 'dark';
  defaultLanguage: SupportedLanguage;
  editorFontSize: number;
  editorTabSize: number;
  preferredEngine: 'free' | 'gemini';
  wordWrap: boolean;
}
