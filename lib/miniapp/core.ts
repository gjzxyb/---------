import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";

import { getScaleOptions } from "../evaluation/scale-options";
import { evaluationSubmissionSchema } from "../evaluation/validation";

export class MiniappError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly questionId?: string,
  ) {
    super(message);
  }
}

const code = z.string().trim().min(1).max(256);
const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(1).max(1024);
export const miniappPasswordFields = {
  currentPassword: password,
  newPassword: password,
  confirmPassword: password,
};

export const miniappLoginSchema = z.union([
  z.strictObject({ code }),
  z.strictObject({
    code,
    email,
    password,
    newPassword: password.optional(),
    confirmPassword: password.optional(),
  }),
]);

export const createMiniappSessionToken = () => randomBytes(32).toString("hex");
export const hashMiniappSessionToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function isMiniappSessionActive(session: { expiresAt: Date }, now = new Date()) {
  return session.expiresAt > now;
}

export function evaluationAvailability(
  task: { status: string; startsAt: Date | null; endsAt: Date | null },
  assignmentStatus: string,
  responseStatus: string | null | undefined,
  now = new Date(),
) {
  if (assignmentStatus === "SUBMITTED" || responseStatus === "SUBMITTED") return "SUBMITTED";
  if (assignmentStatus === "EXPIRED") return "EXPIRED";
  if (task.status !== "OPEN") return "CLOSED";
  if (task.startsAt && task.startsAt > now) return "UPCOMING";
  if (task.endsAt && task.endsAt < now) return "EXPIRED";
  return assignmentStatus === "IN_PROGRESS" || responseStatus === "DRAFT" ? "IN_PROGRESS" : "PENDING";
}

export function validateMiniappAnswers(
  assignmentId: string,
  input: unknown,
  questions: readonly { id: string; type: string; maxScore: number | null; required: boolean }[],
  submit: boolean,
) {
  const parsed = Array.isArray(input) && input.length === 0
    ? { success: true as const, data: { answers: [] } }
    : evaluationSubmissionSchema.safeParse({ assignmentId, answers: input });
  if (!parsed.success) throw new MiniappError(400, "INVALID_ANSWERS", "答案格式有误，请检查后重试。");

  const byId = new Map(questions.map((question) => [question.id, question]));
  for (const answer of parsed.data.answers) {
    const question = byId.get(answer.questionId);
    if (!question) throw new MiniappError(409, "QUESTION_CHANGED", "问卷已更新，请重新打开。");
    const valid = "score" in answer
      ? question.type === "SCALE" && getScaleOptions(question.maxScore).some(({ value }) => value === answer.score)
      : question.type === "TEXT";
    if (!valid) throw new MiniappError(400, "INVALID_ANSWERS", "请检查选项或填写内容。", question.id);
  }

  if (submit) {
    const answered = new Set(parsed.data.answers.map(({ questionId }) => questionId));
    const missing = questions.find(({ required, id }) => required && !answered.has(id));
    if (missing) throw new MiniappError(400, "REQUIRED_ANSWER", "请填写所有必答题。", missing.id);
    if (!answered.size) throw new MiniappError(400, "REQUIRED_ANSWER", "请至少填写一道题。");
  }
  return parsed.data.answers;
}
