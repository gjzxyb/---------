import { MiniappError } from "./core";

export function miniappJson<T>(data: T, status = 200) {
  return Response.json({ ok: true, data }, { status });
}

export function miniappError(error: unknown) {
  if (error instanceof MiniappError) return Response.json({ ok: false, error: { code: error.code, message: error.message, questionId: error.questionId } }, { status: error.status });
  console.error("miniapp api error", error);
  return Response.json({ ok: false, error: { code: "INTERNAL_ERROR", message: "服务暂时不可用，请稍后重试。" } }, { status: 500 });
}
