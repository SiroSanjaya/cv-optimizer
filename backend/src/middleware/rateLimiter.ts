import rateLimit from "express-rate-limit";
import type { Request } from "express";
import { RedisStore } from "rate-limit-redis";
import { getRedisClient } from "../utils/redis";
import { verifyToken } from "../services/auth/jwt";
import { extractToken } from "./auth.middleware";

const windowMinutes = Number(process.env.RATE_LIMIT_WINDOW_MINUTES ?? 15);
const maxRequests = Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 300);

if (!Number.isFinite(windowMinutes) || windowMinutes < 1) {
  throw new Error("RATE_LIMIT_WINDOW_MINUTES must be a positive number.");
}
if (!Number.isInteger(maxRequests) || maxRequests < 1) {
  throw new Error("RATE_LIMIT_MAX_REQUESTS must be a positive integer.");
}

function sharedStore(prefix: string) {
  if (process.env.NODE_ENV !== "production") return undefined;
  return new RedisStore({
    prefix,
    sendCommand: (...args: string[]) =>
      getRedisClient().call(args[0], ...args.slice(1)) as Promise<string | number>,
  });
}

// User yang login dihitung per akun (token harus valid), pengunjung anonim per IP.
function clientKey(req: Request): string {
  const token = extractToken(req);
  const payload = token ? verifyToken(token) : null;
  return payload ? `user:${payload.userId}` : `ip:${req.ip}`;
}

// Cek status job AI punya jatah sendiri supaya tidak menghabiskan jatah request biasa.
function isAiJobPoll(req: Request): boolean {
  return req.method === "GET" && req.path.startsWith("/api/ai/jobs/");
}

const apiStore = sharedStore("rate:api:");
const pollStore = sharedStore("rate:poll:");
const aiStore = sharedStore("rate:ai:");
const feedbackStore = sharedStore("rate:feedback:");
const betaFeedbackStore = sharedStore("rate:beta-feedback:");

export const apiRateLimiter = rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  max: maxRequests,
  keyGenerator: clientKey,
  skip: isAiJobPoll,
  ...(apiStore ? { store: apiStore } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please slow down and try again shortly.",
  },
});

export const aiPollRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  keyGenerator: clientKey,
  skip: (req) => !isAiJobPoll(req),
  ...(pollStore ? { store: pollStore } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many requests. Please slow down and try again shortly.",
  },
});

export const aiSubmitRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => req.userPayload?.userId ?? "unauthenticated",
  ...(aiStore ? { store: aiStore } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "AI task limit reached. Please wait before submitting another task.",
    code: "RATE_LIMITED",
  },
});

export const feedbackRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  ...(feedbackStore ? { store: feedbackStore } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Too many feedback requests. Please try again later.",
  },
});

export const betaFeedbackRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => req.userPayload?.userId ?? "unauthenticated",
  ...(betaFeedbackStore ? { store: betaFeedbackStore } : {}),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: "Kamu sudah mengirim beberapa feedback. Coba lagi nanti.",
    code: "RATE_LIMITED",
  },
});
