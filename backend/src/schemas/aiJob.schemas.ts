import { z } from "zod";
import {
  analyzeRequestSchema,
  coverLetterRequestSchema,
  cvAnalysisSchema,
  generateRequestSchema,
  interviewPrepRequestSchema,
  structuredCvSchema,
} from "./cv.schemas";

const analyzeCvJobInputSchema = z.object({
  cvData: structuredCvSchema.optional(),
  rawCvText: z.string().min(40).max(40_000).optional(),
  jobDescription: analyzeRequestSchema.shape.jobDescription,
}).refine((input) => Boolean(input.cvData || input.rawCvText), {
  message: "Provide structured CV data or extracted CV text.",
});

const profileImportInputSchema = z.object({
  type: z.enum(["url", "json", "text"]),
  url: z.string().url().max(2_000).optional(),
  content: z.string().max(20_000).optional(),
  jobDescription: z.string().max(30_000).optional(),
}).refine((input) => input.type === "url" ? Boolean(input.url) : Boolean(input.content), {
  message: "Profile import content is required.",
});

const interviewStartInputSchema = z.object({
  role: z.string().max(200).optional(),
  companyName: z.string().trim().max(160).optional(),
  level: z.string().max(100).optional(),
  type: z.enum(["technical", "behavioral", "system_design", "mixed"]).optional(),
  language: z.enum(["id", "en"]).default("id"),
  cvSkills: z.array(z.string().max(100)).max(50).optional(),
  jobDescription: z.string().max(30_000).optional(),
  questionCount: z.number().int().min(1).max(10).optional(),
});

const interviewEvaluateInputSchema = z.object({
  question: z.string().min(1).max(10_000),
  answer: z.string().max(20_000),
  audioAnswer: z.object({
    data: z.string().min(16).max(4_000_000),
    mimeType: z.string().regex(/^audio\/[a-z0-9.+-]+(?:;\s*codecs=[a-z0-9.,-]+)?$/i).max(100),
  }).optional(),
  category: z.enum(["technical", "behavioral", "system_design"]).optional(),
  targetSkillOrTopic: z.string().max(200).optional(),
  role: z.string().max(200).optional(),
  companyName: z.string().trim().max(160).optional(),
  jobDescription: z.string().max(30_000).optional(),
  conversationHistory: z.array(z.object({
    question: z.string().max(1_000),
    answer: z.string().max(3_000),
  })).max(8).optional(),
  remainingTurns: z.number().int().min(0).max(9).optional(),
  consecutiveProbeCount: z.number().int().min(0).max(2).optional(),
  language: z.enum(["id", "en"]).default("id"),
});

const bulkScreenInputSchema = z.object({
  requirementText: z.string().min(20).max(30_000),
  rawCvs: z.array(z.object({
    id: z.string().min(1).max(100),
    name: z.string().max(200),
    content: z.string().max(20_000),
  })).min(1).max(20),
});

const careerDevelopmentInputSchema = z.object({
  targetRole: z.string().trim().min(2).max(120),
  jobCount: z.number().int().min(1).max(200),
  skillDemand: z.array(z.object({
    skill: z.string().trim().min(1).max(100),
    count: z.number().int().min(1).max(200),
  })).max(40),
  skillGaps: z.array(z.string().max(100)).max(40),
  currentSkills: z.array(z.string().max(100)).max(100),
  experienceSummary: z.array(z.string().max(500)).max(10),
  existingProjects: z.array(z.string().max(300)).max(10),
  certificationCatalog: z.array(z.object({
    id: z.string().max(100),
    name: z.string().max(200),
    issuer: z.string().max(100),
    officialUrl: z.string().url().max(500),
    relatedSkills: z.array(z.string().max(100)).max(20),
  })).max(20),
});

const jobImportUrlInputSchema = z.object({
  url: z.string().url().max(2_000),
});

const jobImportTextInputSchema = z.object({
  text: z.string().min(30).max(30_000),
  sourceUrl: z.string().max(2_000).optional(),
});

const vaultExtractInputSchema = z.object({
  cvContent: z.string().min(30).max(40_000),
});

export const aiJobRequestSchema = z.discriminatedUnion("task", [
  z.object({ task: z.literal("cv.analyze"), input: analyzeCvJobInputSchema }),
  z.object({ task: z.literal("cv.generate"), input: generateRequestSchema }),
  z.object({ task: z.literal("cv.cover-letter"), input: coverLetterRequestSchema }),
  z.object({ task: z.literal("cv.interview-prep"), input: interviewPrepRequestSchema }),
  z.object({ task: z.literal("cv.interview-start"), input: interviewStartInputSchema }),
  z.object({ task: z.literal("cv.interview-evaluate"), input: interviewEvaluateInputSchema }),
  z.object({ task: z.literal("profile.import"), input: profileImportInputSchema }),
  z.object({ task: z.literal("jobs.bulk-screen"), input: bulkScreenInputSchema }),
  z.object({ task: z.literal("career-development.plan"), input: careerDevelopmentInputSchema }),
  z.object({ task: z.literal("jobs.import-url"), input: jobImportUrlInputSchema }),
  z.object({ task: z.literal("jobs.import-text"), input: jobImportTextInputSchema }),
  z.object({ task: z.literal("vault.extract-star"), input: vaultExtractInputSchema }),
]);

export type AiJobRequest = z.infer<typeof aiJobRequestSchema>;
export type AiJobTask = AiJobRequest["task"];
