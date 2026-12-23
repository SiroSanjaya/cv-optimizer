// Menjalankan job AI langsung di Vercel Function, tanpa worker BullMQ terpisah.
import { waitUntil } from "@vercel/functions";
import type { AiJobRequest } from "../../schemas/aiJob.schemas";
import { getRedisClient } from "../../utils/redis";
import { logger } from "../../utils/logger";
import { Errors } from "../../utils/AppError";
import { encryptJobValue, decryptJobValue } from "./jobEncryption";
import { processAiJob } from "./aiJobProcessor";
import { withAiCostContext } from "./aiCostContext";
import type { AiJobStatus } from "./aiTasks";

type Settle = (jobId: string, outcome: "consumed" | "released") => Promise<void>;

interface InlineJobRecord {
  userId: string;
  status: "active" | "completed" | "failed";
  startedAt: number;
  result?: ReturnType<typeof encryptJobValue>;
}

// Sedikit di bawah batas durasi function (300 detik), supaya kuota sempat dikembalikan.
export const INLINE_JOB_DEADLINE_MS = 280_000;
const RECORD_TTL_SECONDS = 10 * 60;
const FAILED_MESSAGE = "The AI task could not be completed. Please try again later.";

const recordKey = (jobId: string) => `cv-optimizer-ai:inline:${jobId}`;

async function saveRecord(jobId: string, record: InlineJobRecord): Promise<void> {
  await getRedisClient().set(recordKey(jobId), JSON.stringify(record), "EX", RECORD_TTL_SECONDS);
}

async function runJob(
  jobId: string,
  userId: string,
  request: AiJobRequest,
  startedAt: number,
  settle: Settle
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let outcome: "consumed" | "released" = "released";
  try {
    const result = await Promise.race([
      withAiCostContext(
        { userId, jobId, taskType: request.task },
        () => processAiJob(request, userId, jobId)
      ),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("AI job deadline exceeded.")), INLINE_JOB_DEADLINE_MS);
      }),
    ]);
    await saveRecord(jobId, {
      userId, startedAt, status: "completed", result: encryptJobValue(result),
    });
    outcome = "consumed";
  } catch (error) {
    logger.error("ai_job_failed", {
      task: request.task,
      message: error instanceof Error ? error.message : "unknown",
    });
    await saveRecord(jobId, { userId, startedAt, status: "failed" });
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    await settle(jobId, outcome);
  }
}

export async function startInlineAiJob(
  jobId: string,
  userId: string,
  request: AiJobRequest,
  settle: Settle
): Promise<void> {
  const startedAt = Date.now();
  await saveRecord(jobId, { userId, startedAt, status: "active" });
  waitUntil(
    runJob(jobId, userId, request, startedAt, settle).catch((error: unknown) => {
      logger.error("ai_job_settlement_failed", {
        jobId,
        message: error instanceof Error ? error.message : "unknown",
      });
    })
  );
}

export async function getInlineAiJobStatus(
  jobId: string,
  userId: string,
  settle: Settle
): Promise<AiJobStatus> {
  const raw = await getRedisClient().get(recordKey(jobId));
  const record = raw ? (JSON.parse(raw) as InlineJobRecord) : undefined;
  if (!record || record.userId !== userId) {
    throw Errors.notFound("AI job not found.");
  }
  if (record.status === "completed" && record.result) {
    return { jobId, status: "completed", result: decryptJobValue(record.result) };
  }
  // Function bisa mati di tengah jalan; jangan biarkan job "active" selamanya.
  if (record.status === "active" && Date.now() - record.startedAt <= 300_000) {
    return { jobId, status: "active" };
  }
  if (record.status === "active") await settle(jobId, "released");
  return { jobId, status: "failed", error: FAILED_MESSAGE };
}
