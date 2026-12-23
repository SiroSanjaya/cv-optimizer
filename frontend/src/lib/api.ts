import axios from "axios";
import { clearSessionCvSkills, clearSessionProfile } from "./sessionProfile";
import type {
  CvAnalysis,
  StructuredCv,
  CoverLetterResult,
  InterviewQuestion,
} from "../types/cv";

const configuredApiUrl = String(import.meta.env.VITE_API_URL || "").trim().replace(/\/$/, "");
const useSameOriginProxy = configuredApiUrl === "same-origin";
const isBrowserProduction = typeof window !== "undefined" && window.location.protocol === "https:";
const configuredUrlTargetsLocalMachine =
  /^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)/i.test(
    configuredApiUrl
  );
const API_BASE_URL =
  useSameOriginProxy
    ? ""
    : configuredApiUrl && !(isBrowserProduction && configuredUrlTargetsLocalMachine)
      ? configuredApiUrl
      : isBrowserProduction
        ? ""
        : "http://localhost:4000";
const PRODUCT_SESSION_KEY = "satsetcv_product_session";
const PRODUCT_ANALYTICS_CONSENT_KEY = "satsetcv_product_analytics_consent";

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

const publicApi = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: false,
});

// Automatically attach token from localStorage if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("auth_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export interface User {
  id: string;
  email: string;
  name?: string | null;
  picture?: string | null;
  applicationCount?: number;
  cvVersionCount?: number;
  credits?: number;
  usedCredits?: number;
  bonusCredits?: number;
}

export interface AdminDashboardData {
  generatedAt: string;
  periodDays: number;
  periodStart: string;
  totalUsers: number;
  ratesConfigured: boolean;
  costRates: {
    inputUsdPerMillion: number;
    outputUsdPerMillion: number;
  } | null;
  ai: {
    requestCount: number;
    failedCount: number;
    failureRate: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
    averageLatencyMs: number;
    usersWithAiUsage: number;
  };
  currentMonth: {
    quotaPerUser: number;
    usersWithUsageRecord: number;
    monthlyCreditsConsumed: number;
    bonusCreditsConsumed: number;
    bonusCreditsRemaining: number;
  };
  daily: Array<{
    day: string;
    requests: number;
    failures: number;
    estimatedCostUsd: number;
  }>;
  byTaskType: Array<{
    taskType: string;
    requests: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  usersByCost: Array<{
    userId: string | null;
    requests: number;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  }>;
  funnelEvents: Array<{ eventName: string; count: number }>;
  betaEffectiveness: {
    sampleSize: {
      completedAnalyses: number;
      completedWorkflows: number;
      exportedSessions: number;
      acceptedOutputs: number;
      submittedApplications: number;
    };
    medianMinutes: {
      analysis: number | null;
      actionableScore: number | null;
      completeWorkflow: number | null;
    };
    baseline: {
      medianMinutesBefore: number | null;
      medianApplicationsPerHourBefore: number | null;
      baselineResponses: number;
    };
    aiOutputUsabilityRate: number | null;
    applicationOutcomes: {
      byStatus: Record<string, number>;
      totalSubmitted: number;
      interviewReached: number;
      interviewRate: number | null;
    };
  };
}

export interface CareerDevelopmentAnalysis {
  targetRole: string;
  jobCount: number;
  skillDemand: Array<{ skill: string; count: number }>;
  skillGaps: string[];
  certifications: Array<{
    id: string;
    name: string;
    issuer: string;
    officialUrl: string;
    relatedSkills: string[];
  }>;
}

export type CareerMilestoneStatus = "not_started" | "in_progress" | "completed";

export interface CareerDevelopmentPlan {
  targetRole: string;
  jobCount: number;
  generatedAt: string;
  skillDemand: Array<{ skill: string; count: number }>;
  skillGaps: string[];
  learningRecommendations: Array<{
    id: string;
    skill: string;
    priority: "high" | "medium" | "low";
    rationale: string;
    steps: string[];
  }>;
  portfolioProjects: Array<{
    id: string;
    title: string;
    rationale: string;
    skills: string[];
    scope: string[];
  }>;
  certifications: Array<{
    id: string;
    name: string;
    issuer: string;
    officialUrl: string;
    relatedSkills: string[];
    rationale: string;
  }>;
  progress: Record<string, CareerMilestoneStatus>;
}

export type ApplicationStatus =
  | "saved"
  | "preparing_documents"
  | "applied"
  | "hr_screening"
  | "assessment_test"
  | "hr_interview"
  | "technical_interview"
  | "user_interview"
  | "technical_test"
  | "final_interview"
  | "offer"
  | "hired"
  | "rejected"
  | "ghosted"
  | "withdrawn";

export interface ApplicationItem {
  id: string;
  userId?: string;
  cvVersionId?: string | null;
  company?: string | null;
  position?: string | null;
  jobDescription: string;
  jobUrl?: string | null;
  matchScore?: number | null;
  hireProb?: number | null;
  status: ApplicationStatus;
  appliedAt: string;
  notes?: string | null;
  nextFollowUpAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApplicationMetrics {
  total: number;
  interviewing: number;
  offers: number;
  rejected: number;
  avgMatchScore: number | null;
  byStatus: Record<string, number>;
}

export type ProductEventName =
  | "landing_viewed"
  | "optimize_opened"
  | "analysis_completed"
  | "optimization_completed"
  | "cv_exported"
  | "tracker_saved"
  | "optimization_restarted"
  | "workflow_started"
  | "analysis_actionable"
  | "ai_output_accepted"
  | "application_submitted";

export interface BetaFeedback {
  feedbackDetail: string;
  qualityReviewConsent: true;
  applicationFrequency:
    | "three_plus_weekly"
    | "one_to_two_weekly"
    | "monthly"
    | "exploring";
  valueRating: number;
  mainValue:
    | "cv_tailoring"
    | "match_analysis"
    | "cover_letter"
    | "application_tracker"
    | "job_search";
  reuseIntent: "yes" | "maybe" | "no";
  willingnessToPay:
    | "free_only"
    | "under_25k"
    | "25k_to_50k"
    | "50k_to_100k"
    | "over_100k"
    | "one_time"
    | "not_sure";
  mainBlocker:
    | "too_much_effort"
    | "results_not_trustworthy"
    | "job_sources"
    | "missing_workflow"
    | "price"
    | "other";
  baselineMinutesBefore?: number;
  estimatedApplicationsPerHourBefore?: number;
  workflowMinutesWithApp?: number;
  outputAcceptance?: "as_is" | "small_edit" | "large_edit" | "discard";
  applicationOutcome?: "hr_screening" | "interview" | "rejected" | "no_response" | "not_applied";
}

export function getProductSessionId(): string {
  const savedId = localStorage.getItem(PRODUCT_SESSION_KEY);
  if (savedId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(savedId)) {
    return savedId;
  }
  const sessionId = crypto.randomUUID();
  localStorage.setItem(PRODUCT_SESSION_KEY, sessionId);
  return sessionId;
}

export function hasProductAnalyticsConsent(): boolean {
  try {
    return localStorage.getItem(PRODUCT_ANALYTICS_CONSENT_KEY) === "yes";
  } catch (error) {
    console.warn("Could not read anonymous product analytics consent.", error);
    return false;
  }
}

export async function trackProductEvent(
  eventName: ProductEventName,
  metadata?: Record<string, string | number | boolean | null>
): Promise<void> {
  try {
    if (!hasProductAnalyticsConsent()) return;
    await publicApi.post("/api/feedback/events", {
      eventName,
      sessionId: getProductSessionId(),
      ...(metadata ? { metadata } : {}),
    });
  } catch (error) {
    console.warn("Could not record anonymous product usage event.", error);
  }
}

export async function submitBetaFeedback(
  feedback: BetaFeedback,
  analyticsConsent: boolean
): Promise<{
  feedbackEligible: boolean;
  alreadyRewarded: boolean;
  bonusGranted: number;
  bonusCredits?: number;
  tip: string;
}> {
  try {
    const response = await api.post("/api/feedback", {
      ...feedback,
      sessionId: getProductSessionId(),
    });
    if (analyticsConsent) {
      localStorage.setItem(PRODUCT_ANALYTICS_CONSENT_KEY, "yes");
    } else {
      localStorage.removeItem(PRODUCT_ANALYTICS_CONSENT_KEY);
    }
    return response.data;
  } catch (error) {
    throw new Error(extractErrorMessage(error, "Gagal mengirim feedback."));
  }
}

export async function deleteProductData(): Promise<void> {
  const sessionId = localStorage.getItem(PRODUCT_SESSION_KEY);
  if (sessionId) {
    try {
      await publicApi.delete(`/api/feedback/${encodeURIComponent(sessionId)}`);
    } catch (error) {
      throw new Error(extractErrorMessage(error, "Gagal menghapus data penggunaan."));
    }
  }
  localStorage.removeItem(PRODUCT_SESSION_KEY);
  localStorage.removeItem(PRODUCT_ANALYTICS_CONSENT_KEY);
}

export interface RecommendedJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary?: string;
  type?: string;
  source: "Kalibrr" | "Remotive" | "Arbeitnow" | "Jooble" | "RemoteOK" | "Himalayas" | "Adzuna";
  url: string;
  description: string;
  skills: string[];
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: "IDR" | "USD" | "EUR" | "GBP" | "AUD" | "SGD" | "MYR";
  salaryPeriod?: "hourly" | "monthly" | "annual" | "unknown";
  industry?: string;
  experienceLevel?: "internship" | "entry" | "mid" | "senior" | "lead";
  postedAt?: string;
  postedAtDate?: string;
  applicationDeadline?: string;
  logo?: string;
  remote?: boolean;
  responseRate?: number;
  visaSponsorship?: "available" | "unavailable" | "not_mentioned";
  matchScore?: number;
  matchingSkills?: string[];
  missingSkills?: string[];
  matchReasons?: string[];
  applyRecommendation?: "apply" | "consider" | "low_priority";
  recommendationReason?: string;
}

export interface JobApplicationContext {
  position: string;
  company: string;
  jobDescription: string;
  jobUrl?: string;
  source?: string;
  location?: string;
  salary?: string;
  matchScore?: number;
}

export interface JobSourceStatus {
  label: string;
  status: "available" | "no_results" | "failed" | "not_configured";
  receivedCount: number;
}

export interface CareerProfile {
  id?: string;
  structuredCv: StructuredCv;
  languages: string[];
  targetRoles: string[];
  preferredIndustries: string[];
  preferredLocations: string[];
  employmentPreferences: Array<"remote" | "hybrid" | "onsite">;
  expectedSalaryMin: number | null;
  expectedSalaryMax: number | null;
  salaryCurrency: "IDR" | "USD";
  updatedAt?: string;
}

export interface CvVersionItem {
  id: string;
  label: string | null;
  structured: StructuredCv;
  createdAt: string;
}

export interface SavedJob extends Omit<RecommendedJob, "id"> {
  id: string;
  externalId: string;
  savedAt: string;
}


export interface AnalyzeResponse {
  success: true;
  cv: StructuredCv;
  analysis: CvAnalysis;
  cvVersionId: string;
}

export interface GenerateResponse {
  success: true;
  cv: StructuredCv;
  cvVersionId: string;
}

interface AiJobSubmission {
  success: true;
  jobId: string;
  status: "waiting";
}

interface AiJobStatusResponse {
  success: true;
  jobId: string;
  status: "waiting" | "active" | "delayed" | "completed" | "failed";
  result?: unknown;
  error?: string;
}

interface ApiErrorBody {
  success: false;
  error: string;
}

async function waitForAiJob<T>(
  submission: Promise<{ data: AiJobSubmission }>,
  timeoutMs = 5 * 60_000
): Promise<T> {
  const { data: job } = await submission;
  const deadline = Date.now() + timeoutMs;
  let intervalMs = 1_000;

  while (Date.now() < deadline) {
    await new Promise((resolve) =>
      window.setTimeout(resolve, Math.min(intervalMs, deadline - Date.now()))
    );
    const { data: status } = await api.get<AiJobStatusResponse>(
      `/api/ai/jobs/${encodeURIComponent(job.jobId)}`,
      { timeout: 15_000 }
    );

    if (status.status === "completed") {
      if (status.result === undefined) {
        throw new Error("The AI task completed without returning a result.");
      }
      return status.result as T;
    }
    if (status.status === "failed") {
      throw new Error(status.error || "The AI task could not be completed.");
    }

    intervalMs = Math.min(Math.round(intervalMs * 1.5), 5_000);
  }

  throw new Error("The AI task is taking longer than expected. Please try again later.");
}

export function extractErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const body = err.response?.data as ApiErrorBody | undefined;
    if (body?.error) return body.error;
    if (err.code === "ECONNABORTED") return "The request timed out. Please try again.";
    if (!err.response) return "Can't reach the server. Please check your connection.";
  }
  return fallback;
}

// ----------------- CV APIs -----------------
export async function analyzeCv(
  cvSource: File | StructuredCv,
  jobDescription: string
): Promise<AnalyzeResponse> {
  try {
    if (cvSource instanceof File) {
      const formData = new FormData();
      formData.append("cv", cvSource);
      formData.append("jobDescription", jobDescription);

      return await waitForAiJob<AnalyzeResponse>(api.post<AiJobSubmission>("/api/cv/analyze", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 60_000,
      }));
    } else {
      return await waitForAiJob<AnalyzeResponse>(api.post<AiJobSubmission>(
        "/api/cv/analyze",
        { cvData: cvSource, jobDescription },
        { timeout: 60_000 }
      ));
    }
  } catch (err) {
    throw new Error(extractErrorMessage(err, "We couldn't analyze your CV. Please try again."));
  }
}

export async function generateTailoredCv(
  cvData: StructuredCv,
  jobDescription: string,
  analysis: CvAnalysis
): Promise<GenerateResponse> {
  try {
    return await waitForAiJob<GenerateResponse>(api.post<AiJobSubmission>(
      "/api/cv/generate",
      { cvData, jobDescription, analysis },
      { timeout: 90_000 }
    ));
  } catch (err) {
    throw new Error(extractErrorMessage(err, "We couldn't generate your tailored CV. Please try again."));
  }
}

export async function generateCoverLetter(
  cvData: StructuredCv,
  jobDescription: string,
  options?: {
    language?: "id" | "en";
    tone?: "professional" | "modern";
    companyName?: string;
    targetRole?: string;
    hiringManager?: string;
    motivation?: string;
  }
): Promise<{ success: true; coverLetter: CoverLetterResult }> {
  try {
    return await waitForAiJob<{ success: true; coverLetter: CoverLetterResult }>(api.post<AiJobSubmission>(
      "/api/cv/cover-letter",
      {
        cvData,
        jobDescription,
        language: options?.language || "id",
        tone: options?.tone || "professional",
        companyName: options?.companyName,
        targetRole: options?.targetRole,
        hiringManager: options?.hiringManager,
        motivation: options?.motivation,
      },
      { timeout: 60_000 }
    ));
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal membuat surat lamaran. Silakan coba lagi."));
  }
}

export async function generateInterviewPrep(
  cvData: StructuredCv,
  jobDescription: string
): Promise<{ success: true; questions: InterviewQuestion[] }> {
  try {
    return await waitForAiJob<{ success: true; questions: InterviewQuestion[] }>(api.post<AiJobSubmission>(
      "/api/cv/interview-prep",
      { cvData, jobDescription },
      { timeout: 60_000 }
    ));
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat prediksi interview. Silakan coba lagi."));
  }
}

export async function downloadCvFile(
  cv: StructuredCv,
  format: "pdf" | "docx",
  pdfOptions?: {
    template: "executive" | "classic" | "tech";
    density: "spacious" | "compact";
  }
): Promise<Blob> {
  try {
    const body = format === "pdf" ? { cv, ...pdfOptions } : { cv };
    const { data } = await api.post(`/api/cv/${format}`, body, {
      responseType: "blob",
      timeout: 30_000,
    });
    return data;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "We couldn't prepare your download. Please try again."));
  }
}

export async function downloadCoverLetterPdf(input: {
  subject: string;
  recipient: string;
  content: string;
  applicantName: string;
  email?: string;
  phone?: string;
}): Promise<Blob> {
  try {
    const { data } = await api.post("/api/cv/cover-letter/pdf", input, {
      responseType: "blob",
      timeout: 30_000,
    });
    return data;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "We couldn't prepare your cover letter PDF. Please try again."));
  }
}

// ----------------- Profile Import APIs -----------------
export async function importProfile(params: {
  type: "url" | "json" | "text";
  url?: string;
  content?: string;
  jobDescription?: string;
}): Promise<AnalyzeResponse> {
  try {
    return await waitForAiJob<AnalyzeResponse>(api.post<AiJobSubmission>("/api/profile/import", params, {
      timeout: 45_000,
    }));
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to import profile."));
  }
}

export async function getCareerProfile(): Promise<CareerProfile | null> {
  try {
    const { data } = await api.get<{ success: boolean; profile: CareerProfile | null }>(
      "/api/profile"
    );
    return data.profile;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat profil karier."));
  }
}

export async function saveCareerProfile(
  profile: Omit<CareerProfile, "id" | "updatedAt">
): Promise<CareerProfile> {
  try {
    const { data } = await api.put<{ success: boolean; profile: CareerProfile }>(
      "/api/profile",
      profile
    );
    return data.profile;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menyimpan profil karier."));
  }
}

export async function getCvVersions(): Promise<CvVersionItem[]> {
  try {
    const { data } = await api.get<{ success: boolean; versions: CvVersionItem[] }>(
      "/api/profile/cv-versions"
    );
    return data.versions;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat versi CV."));
  }
}

export async function analyzeCareerDevelopment(
  targetRole: string
): Promise<{ analysis: CareerDevelopmentAnalysis; sources: Array<{
  label: string;
  status: string;
  receivedCount: number;
}> }> {
  try {
    const { data } = await api.post("/api/career-development/analyze", { targetRole });
    return data;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menganalisis kebutuhan skill."));
  }
}

export async function getCareerDevelopmentPlan(): Promise<CareerDevelopmentPlan | null> {
  try {
    const { data } = await api.get<{ success: boolean; plan: CareerDevelopmentPlan | null }>(
      "/api/career-development/plan"
    );
    return data.plan;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat roadmap karier."));
  }
}

export async function generateCareerDevelopmentPlan(
  targetRole: string
): Promise<CareerDevelopmentPlan> {
  try {
    const response = await waitForAiJob<{ success: boolean; plan: CareerDevelopmentPlan }>(
      api.post<AiJobSubmission>("/api/career-development/plan", { targetRole }, {
        timeout: 45_000,
      })
    );
    return response.plan;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal membuat roadmap karier."));
  }
}

export async function updateCareerDevelopmentProgress(
  milestoneId: string,
  status: CareerMilestoneStatus
): Promise<CareerDevelopmentPlan> {
  try {
    const { data } = await api.patch<{ success: boolean; plan: CareerDevelopmentPlan }>(
      "/api/career-development/progress",
      { milestoneId, status }
    );
    return data.plan;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menyimpan progress roadmap."));
  }
}

// ----------------- Auth APIs -----------------
export async function fetchCurrentUser(): Promise<User | null> {
  try {
    const { data } = await api.get<{ success: boolean; user: User | null }>("/api/auth/me");
    return data.user;
  } catch {
    return null;
  }
}

export async function fetchAdminDashboard(days = 30): Promise<AdminDashboardData> {
  try {
    const { data } = await api.get<{ success: boolean; dashboard: AdminDashboardData }>(
      "/api/admin/dashboard",
      { params: { days } }
    );
    return data.dashboard;
  } catch (error) {
    throw new Error(extractErrorMessage(error, "Gagal memuat dashboard admin."));
  }
}

export async function googleLogin(credentialOrToken: string): Promise<{ user: User; token: string }> {
  try {
    const { data } = await api.post<{ success: boolean; user: User; token: string }>("/api/auth/google", {
      credential: credentialOrToken,
    });
    if (data.token) {
      clearSessionCvSkills();
      localStorage.setItem("auth_token", data.token);
    }
    return data;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Google sign in failed."));
  }
}

export async function logoutUser(): Promise<void> {
  try {
    await api.post("/api/auth/logout");
  } finally {
    localStorage.removeItem("auth_token");
    clearSessionProfile();
  }
}

export async function deleteMyAccount(): Promise<void> {
  try {
    await api.delete("/api/profile/account");
    localStorage.removeItem("auth_token");
    clearSessionProfile();
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to delete your account."));
  }
}

// ----------------- Application Tracker APIs -----------------
export async function getApplications(status?: string): Promise<ApplicationItem[]> {
  try {
    const { data } = await api.get<{ success: boolean; applications: ApplicationItem[] }>(
      "/api/applications",
      { params: { status } }
    );
    return data.applications;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to fetch applications."));
  }
}

export async function getApplicationMetrics(): Promise<ApplicationMetrics> {
  try {
    const { data } = await api.get<{ success: boolean; metrics: ApplicationMetrics }>(
      "/api/applications/metrics"
    );
    return data.metrics;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to fetch metrics."));
  }
}

export async function createApplication(app: {
  company: string;
  position: string;
  cvVersionId?: string;
  jobDescription?: string;
  jobUrl?: string;
  matchScore?: number;
  hireProb?: number;
  status?: ApplicationStatus;
  notes?: string;
  nextFollowUpAt?: string;
}): Promise<ApplicationItem> {
  try {
    const { data } = await api.post<{ success: boolean; application: ApplicationItem }>(
      "/api/applications",
      app
    );
    return data.application;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to create application."));
  }
}

export async function updateApplication(
  id: string,
  updates: Partial<ApplicationItem>
): Promise<ApplicationItem> {
  try {
    const { data } = await api.patch<{ success: boolean; application: ApplicationItem }>(
      `/api/applications/${id}`,
      updates
    );
    return data.application;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to update application."));
  }
}

export async function deleteApplication(id: string): Promise<void> {
  try {
    await api.delete(`/api/applications/${id}`);
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to delete application."));
  }
}

// ----------------- Jobs Recommendations APIs -----------------
export async function getJobRecommendations(params?: {
  keyword?: string;
  company?: string;
  industry?: string;
  locationQuery?: string;
  location?: "indonesia" | "malaysia" | "singapore" | "australia" | "remote" | "all";
  category?: string;
  skills?: string[];
  experienceLevel?: RecommendedJob["experienceLevel"];
  employmentType?: string;
  salaryMin?: number;
  salaryMax?: number;
  salaryCurrency?: string;
  salaryPeriod?: "hourly" | "monthly" | "annual";
}): Promise<{ query: any; jobs: RecommendedJob[]; sources: JobSourceStatus[] }> {
  try {
    const { data } = await api.get<{
      success: boolean;
      query: any;
      jobs: RecommendedJob[];
      sources: JobSourceStatus[];
    }>(
      "/api/jobs/recommendations",
      {
        params: {
          keyword: params?.keyword,
          company: params?.company,
          industry: params?.industry,
          locationQuery: params?.locationQuery,
          location: params?.location,
          category: params?.category,
          skills: params?.skills?.join(","),
          experienceLevel: params?.experienceLevel,
          employmentType: params?.employmentType,
          salaryMin: params?.salaryMin,
          salaryMax: params?.salaryMax,
          salaryCurrency: params?.salaryCurrency,
          salaryPeriod: params?.salaryPeriod,
        },
      }
    );
    return {
      query: data?.query ?? null,
      jobs: Array.isArray(data?.jobs) ? data.jobs : [],
      sources: Array.isArray(data?.sources) ? data.sources : [],
    };
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Failed to fetch job recommendations."));
  }
}

export async function getSavedJobs(): Promise<SavedJob[]> {
  try {
    const { data } = await api.get<{ success: boolean; jobs: SavedJob[] }>("/api/jobs/saved");
    return Array.isArray(data?.jobs) ? data.jobs : [];
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat lowongan tersimpan."));
  }
}

export async function saveJob(job: RecommendedJob): Promise<SavedJob> {
  try {
    const { data } = await api.post<{ success: boolean; job: SavedJob }>("/api/jobs/saved", {
      externalId: job.id,
      source: job.source,
      title: job.title,
      company: job.company,
      location: job.location,
      salary: job.salary,
      salaryMin: job.salaryMin,
      salaryMax: job.salaryMax,
      salaryCurrency: job.salaryCurrency,
      salaryPeriod: job.salaryPeriod,
      type: job.type,
      industry: job.industry,
      experienceLevel: job.experienceLevel,
      url: job.url,
      description: job.description,
      skills: job.skills,
      matchingSkills: job.matchingSkills,
      missingSkills: job.missingSkills,
      matchReasons: job.matchReasons,
      matchScore: job.matchScore,
      applyRecommendation: job.applyRecommendation,
      postedAtDate: job.postedAtDate,
      applicationDeadline: job.applicationDeadline,
    });
    return data.job;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menyimpan lowongan."));
  }
}

export async function removeSavedJob(externalId: string): Promise<void> {
  try {
    await api.delete(`/api/jobs/saved/${encodeURIComponent(externalId)}`);
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menghapus lowongan tersimpan."));
  }
}

// ----------------- AI Mock Interview APIs -----------------
export interface MockInterviewQuestion {
  id: string;
  question: string;
  category: "technical" | "behavioral" | "system_design";
  targetSkillOrTopic: string;
  context?: string;
  hint: string;
  keyConceptsExpected: string[];
}

export interface InterviewPersonalityProfile {
  problemSolvingStyle: string;
  communicationStyle: string;
  ownershipScore: number;
  collaborationScore: number;
  composureScore: number;
  observedTraits: string[];
  personalitySummary: string;
}

export interface InterviewGrammarCorrection {
  original: string;
  corrected: string;
  explanation: string;
}

export interface InterviewVocabularyUpgrade {
  casualPhrase: string;
  professionalPhrase: string;
  contextTip: string;
}

export interface InterviewAnswerMistake {
  mistake: string;
  betterApproach: string;
}

export interface InterviewLanguageCoaching {
  grammarScore: number;
  vocabularyScore: number;
  fluencyScore: number;
  grammarCorrections: InterviewGrammarCorrection[];
  vocabularyUpgrades: InterviewVocabularyUpgrade[];
  answerMistakes: InterviewAnswerMistake[];
  polishedUserAnswer: string;
}

export interface InterviewEvaluation {
  score: number;
  transcript?: string;
  readiness?: {
    overall: number;
    technical: number;
    behavioral: number;
    communication: number;
    roleFit: number;
  };
  hiringEstimate?: {
    probability: number;
    confidence: "low" | "medium" | "high";
    recommendation: "strongly_promising" | "promising" | "needs_practice" | "not_ready";
  };
  personalityProfile?: InterviewPersonalityProfile;
  languageCoaching?: InterviewLanguageCoaching;
  starRubric: {
    situation: { present: boolean; note: string };
    task: { present: boolean; note: string };
    action: { present: boolean; note: string };
    result: { present: boolean; note: string };
  };
  technicalAccuracy: {
    score: number;
    feedback: string;
  };
  matchedKeywords: string[];
  missingKeywords: string[];
  strengths: string[];
  improvements: string[];
  idealAnswer: string;
  interviewerResponse?: string;
  nextTurnType: "probe" | "new_topic" | "complete";
  nextQuestion: Omit<MockInterviewQuestion, "id"> | null;
}

export async function startMockInterviewSession(params: {
  role?: string;
  companyName?: string;
  level?: string;
  type?: "technical" | "behavioral" | "system_design" | "mixed";
  language?: "id" | "en";
  cvSkills?: string[];
  jobDescription?: string;
  questionCount?: number;
}): Promise<MockInterviewQuestion[]> {
  try {
    const data = await waitForAiJob<{ success: boolean; questions: MockInterviewQuestion[] }>(api.post<AiJobSubmission>(
      "/api/cv/interview/start",
      params
    ));
    return data.questions;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memulai sesi latihan wawancara."));
  }
}

export async function evaluateMockInterviewAnswer(params: {
  question: string;
  answer: string;
  audioAnswer?: {
    data: string;
    mimeType: string;
  };
  category?: string;
  targetSkillOrTopic?: string;
  role?: string;
  companyName?: string;
  jobDescription?: string;
  conversationHistory?: Array<{ question: string; answer: string }>;
  remainingTurns?: number;
  consecutiveProbeCount?: number;
  language?: "id" | "en";
}): Promise<InterviewEvaluation> {
  try {
    const data = await waitForAiJob<{ success: boolean; evaluation: InterviewEvaluation }>(api.post<AiJobSubmission>(
      "/api/cv/interview/evaluate",
      params
    ));
    return data.evaluation;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal mengevaluasi jawaban wawancara."));
  }
}

// ----------------- HR / Recruiter Portal APIs -----------------
export interface TalentCandidate {
  id: string;
  name: string;
  email?: string;
  headline: string;
  location: string;
  yearsOfExperience: number;
  expectedSalary?: string;
  skills: string[];
  summary: string;
  matchScore: number;
  matchingSkills: string[];
  missingSkills: string[];
  aiFitSummary: string;
  recentCompany?: string;
  isOpenToWork: boolean;
}

export interface BulkScreenResultItem {
  id: string;
  candidateName: string;
  role: string;
  matchScore: number;
  recommendation: "Shortlisted" | "Review Further" | "Not Recommended";
  keyStrengths: string[];
  missingQualifications: string[];
  summaryReason: string;
}

export async function searchTalentByRequirements(params: {
  requirementText: string;
  minExp?: number;
  location?: string;
}): Promise<{ candidates: TalentCandidate[]; extractedRequirements: { role: string; skills: string[] } }> {
  try {
    const { data } = await api.post<{ success: boolean; candidates: TalentCandidate[]; extractedRequirements: any }>(
      "/api/jobs/talent/search",
      params
    );
    return data;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal mencari kandidat talent."));
  }
}

export async function bulkScreenCvs(params: {
  requirementText: string;
  rawCvs: { id: string; name: string; content: string }[];
}): Promise<BulkScreenResultItem[]> {
  try {
    const data = await waitForAiJob<{ success: boolean; results: BulkScreenResultItem[] }>(api.post<AiJobSubmission>(
      "/api/jobs/talent/bulk-screen",
      params
    ));
    return data.results;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal melakukan screening CV massal."));
  }
}

export async function generateInterviewInvitation(params: {
  candidateName: string;
  jobTitle: string;
  companyName: string;
  interviewType: "HR Screening" | "Technical Challenge" | "User Interview";
  dateSchedule?: string;
  platform?: "Google Meet" | "Zoom" | "Office";
}): Promise<{ emailSubject: string; emailBody: string; whatsappMessage: string }> {
  try {
    const { data } = await api.post<{ success: boolean; template: any }>(
      "/api/jobs/talent/invite-template",
      params
    );
    return data.template;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal membuat template undangan wawancara."));
  }
}

export async function generateRecruiterPitch(params: {
  candidateName: string;
  targetRole: string;
  targetCompany: string;
  candidateSkills: string[];
  portfolioUrl?: string;
}): Promise<{ linkedinNote: string; coldEmailSubject: string; coldEmailBody: string }> {
  try {
    const { data } = await api.post<{ success: boolean; pitch: any }>(
      "/api/jobs/outreach-pitch",
      params
    );
    return data.pitch;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal membuat pesan outreach ke recruiter."));
  }
}

export async function analyzeCustomJob(params: {
  jobText: string;
  candidateSkills?: string[];
}): Promise<{
  title: string;
  company: string;
  location: string;
  salary: string;
  skills: string[];
  matchScore: number | null;
  matchingSkills: string[];
  missingSkills: string[];
  overview: string;
}> {
  try {
    const { data } = await api.post<{ success: boolean; job: any }>(
      "/api/jobs/analyze-custom",
      params
    );
    return data.job;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menganalisis lowongan kustom."));
  }
}

// ==========================================
// STAR Story Vault (Master Experience Bank)
// ==========================================

export type StarCategory =
  | "technical"
  | "leadership"
  | "architecture"
  | "process_improvement"
  | "crisis_handling"
  | "other";

export interface VaultStoryItem {
  id: string;
  userId: string;
  company: string;
  role: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  category: StarCategory;
  skillsUsed: string[];
  situation: string;
  task: string;
  action: string;
  result: string;
  polishedBullet?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateVaultStoryInput {
  company: string;
  role: string;
  periodStart?: string;
  periodEnd?: string;
  category: StarCategory;
  skillsUsed: string[];
  situation: string;
  task: string;
  action: string;
  result: string;
  polishedBullet?: string;
}

export async function getVaultStories(params?: {
  category?: string;
  search?: string;
}): Promise<VaultStoryItem[]> {
  try {
    const { data } = await api.get<{
      success: boolean;
      count: number;
      stories: VaultStoryItem[];
    }>("/api/vault", { params });
    return data.stories;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat STAR Story Vault."));
  }
}

export async function createVaultStory(
  input: CreateVaultStoryInput
): Promise<VaultStoryItem> {
  try {
    const { data } = await api.post<{
      success: boolean;
      story: VaultStoryItem;
    }>("/api/vault", input);
    return data.story;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menambahkan STAR story."));
  }
}

export async function updateVaultStory(
  id: string,
  input: Partial<CreateVaultStoryInput>
): Promise<VaultStoryItem> {
  try {
    const { data } = await api.put<{
      success: boolean;
      story: VaultStoryItem;
    }>(`/api/vault/${id}`, input);
    return data.story;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memperbarui STAR story."));
  }
}

export async function deleteVaultStory(id: string): Promise<void> {
  try {
    await api.delete(`/api/vault/${id}`);
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal menghapus STAR story."));
  }
}

export async function extractVaultStoriesFromCv(
  cvContent: string
): Promise<CreateVaultStoryInput[]> {
  try {
    const result = await waitForAiJob<{ success: boolean; count: number; extracted: CreateVaultStoryInput[] }>(
      api.post<AiJobSubmission>("/api/ai/jobs", {
        task: "vault.extract-star",
        input: { cvContent },
      })
    );
    return result.extracted;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal mengekstrak STAR stories dari CV."));
  }
}

export async function matchVaultStoriesForJob(
  jobDescription: string
): Promise<{
  matchedStories: Array<{
    story: VaultStoryItem;
    relevanceScore: number;
    matchedSkills: string[];
  }>;
  totalVaultStories: number;
}> {
  try {
    const { data } = await api.post<{
      success: boolean;
      matchedStories: Array<{
        story: VaultStoryItem;
        relevanceScore: number;
        matchedSkills: string[];
      }>;
      totalVaultStories: number;
    }>("/api/vault/match-for-job", { jobDescription });
    return {
      matchedStories: data.matchedStories,
      totalVaultStories: data.totalVaultStories,
    };
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal mencocokkan STAR stories dengan lowongan."));
  }
}

// ─── Job Importer ─────────────────────────────────────────────────────────────

export interface ImportedJob {
  company: string;
  position: string;
  location: string;
  jobType: string;
  salaryRange: string;
  jobDescription: string;
  skills: string[];
  requirements: string[];
  sourceUrl: string;
  sourcePlatform: string;
  importedAt: string;
}

export async function importJobFromUrl(url: string): Promise<ImportedJob> {
  try {
    const result = await waitForAiJob<{ success: boolean; job: ImportedJob }>(
      api.post<AiJobSubmission>("/api/ai/jobs", {
        task: "jobs.import-url",
        input: { url },
      })
    );
    return result.job;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal mengimpor lowongan dari URL. Coba salin teks JD secara manual."));
  }
}

export async function importJobFromText(text: string, sourceUrl?: string): Promise<ImportedJob> {
  try {
    const result = await waitForAiJob<{ success: boolean; job: ImportedJob }>(
      api.post<AiJobSubmission>("/api/ai/jobs", {
        task: "jobs.import-text",
        input: { text, sourceUrl },
      })
    );
    return result.job;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memproses teks job description."));
  }
}

// ─── Career Outcome Intelligence ──────────────────────────────────────────────

export interface OutcomeMetrics {
  total: number;
  responseRate: number;
  interviewRate: number;
  offerRate: number;
  avgMatchScore: number | null;
  byStatus: Record<string, number>;
  topPerformingPositions: Array<{
    position: string;
    count: number;
    interviewCount: number;
    responseRate: number;
  }>;
  topPerformingSkills: Array<{
    skill: string;
    appearances: number;
    interviewsGenerated: number;
  }>;
  recentTrend: Array<{
    month: string;
    applied: number;
    interviewed: number;
    offered: number;
  }>;
  cvVersionPerformance: Array<{
    cvVersionId: string;
    label: string;
    applications: number;
    interviewCount: number;
    interviewRate: number;
  }>;
  insights: string[];
}

export async function getOutcomeMetrics(): Promise<OutcomeMetrics> {
  try {
    const { data } = await api.get<{ success: boolean; metrics: OutcomeMetrics }>("/api/jobs/outcome-metrics");
    return data.metrics;
  } catch (err) {
    throw new Error(extractErrorMessage(err, "Gagal memuat career outcome metrics."));
  }
}
