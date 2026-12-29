import { INTERVIEW_CHALLENGES } from './data/interviewChallenges.ts';
import { INTERVIEW_MCQS } from './data/interviewMcqs.ts';
import { INTERVIEW_QA } from './data/interviewQa.ts';
import { PRACTICE_PROBLEMS } from './data/practiceProblems.ts';
import type { SeedInterviewQuestion, SeedPracticeProblem } from './data/types.ts';

export type { SeedInterviewQuestion, SeedPracticeProblem };
export { PRACTICE_PROBLEMS, INTERVIEW_MCQS, INTERVIEW_CHALLENGES, INTERVIEW_QA };

// Combined 300 Interview Prep rows for SQLite `interview_questions` table
// (100 MCQs + 100 Technical Q&As + 100 Coding Challenges = 300; + 100 Practice Problems = 400 total items)
export const INTERVIEW_QUESTIONS: SeedInterviewQuestion[] = [
  ...INTERVIEW_MCQS,
  ...INTERVIEW_QA,
  ...INTERVIEW_CHALLENGES.map((c) => ({
    id: c.id,
    kind: 'coding_challenge' as const,
    topic: c.topic,
    difficulty: c.difficulty,
    title: c.title,
    question: `${c.title}: ${c.description}`,
    constraints: c.constraints,
    examples: c.examples,
    sampleInput: c.sampleInput,
    expectedOutput: c.expectedOutput,
    hints: c.hints,
    starterCode: c.starterCode,
    solutionCode: c.solutionCode,
    testCases: c.testCases,
    supportedLanguages: c.supportedLanguages,
    answerExplanation: c.solutionExplanation,
    sampleAnswer: c.solutionExplanation,
  })),
];
