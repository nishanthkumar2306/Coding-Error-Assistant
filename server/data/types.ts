import type { PracticeTestCase, SupportedLanguage } from '../../src/types.ts';

export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface ProblemExample {
  input: string;
  output: string;
  explanation?: string;
}

export interface SeedPracticeProblem {
  id: string;
  title: string;
  difficulty: Difficulty;
  topic: string;
  description: string;
  constraints: string;
  examples: ProblemExample[];
  sampleInput: string;
  expectedOutput: string;
  hints: string[];
  starterCode: Record<SupportedLanguage, string>;
  solutionCode: Record<SupportedLanguage, string>;
  testCases: PracticeTestCase[];
  solutionExplanation: string;
  supportedLanguages: SupportedLanguage[];
}

export interface SeedInterviewMcq {
  id: string;
  kind: 'mcq';
  topic: string;
  difficulty: Difficulty;
  question: string;
  codeContext?: string;
  options: [string, string, string, string];
  correctAnswerIndex: number;
  answerExplanation: string;
}

export interface SeedInterviewQa {
  id: string;
  kind: 'technical';
  topic: string;
  difficulty: Difficulty;
  question: string;
  sampleAnswer: string;
  answerExplanation: string;
}

export type SeedInterviewQuestion =
  | SeedInterviewMcq
  | SeedInterviewQa
  | {
      id: string;
      kind: 'coding_challenge';
      topic: string;
      difficulty: Difficulty;
      question: string;
      codeContext?: string;
      options?: string[];
      correctAnswerIndex?: number;
      answerExplanation: string;
      sampleAnswer?: string;
      title?: string;
      constraints?: string;
      examples?: ProblemExample[];
      sampleInput?: string;
      expectedOutput?: string;
      hints?: string[];
      starterCode?: Record<SupportedLanguage, string>;
      solutionCode?: Record<SupportedLanguage, string>;
      testCases?: PracticeTestCase[];
      supportedLanguages?: SupportedLanguage[];
    };
