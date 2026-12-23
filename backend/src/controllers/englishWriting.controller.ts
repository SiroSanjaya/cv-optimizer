import { Request, Response, NextFunction } from "express";
import { reviewWriting, writingRequestSchema, WRITING_SCENARIOS } from "../services/ai/englishWriting.service";
import { Errors } from "../utils/AppError";

export function listWritingScenarios(_req: Request, res: Response) {
  res.json({ success: true, scenarios: WRITING_SCENARIOS });
}

export async function submitWriting(req: Request, res: Response, next: NextFunction) {
  try {
    const body = writingRequestSchema.safeParse(req.body);
    if (!body.success) throw Errors.validation("Tulisan harus 20 sampai 2000 karakter.");
    const feedback = await reviewWriting(body.data.scenarioId, body.data.answer);
    if (!feedback) throw Errors.validation("Skenario tidak ditemukan.");
    res.json({ success: true, feedback });
  } catch (err) {
    next(err);
  }
}
