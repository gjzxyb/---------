import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { loadEvaluation, requireMiniappUser, saveEvaluation } from "@/lib/miniapp/server";

type Context = { params: Promise<{ assignmentId: string }> };

export async function GET(request: Request, context: Context) {
  try { const auth = await requireMiniappUser(request as never); const { assignmentId } = await context.params; return miniappJson(await loadEvaluation(auth.user.id, assignmentId)); } catch (error) { return miniappError(error); }
}

export async function POST(request: Request, context: Context) {
  try { const auth = await requireMiniappUser(request as never); const { assignmentId } = await context.params; const body = await request.json() as { answers?: unknown; submit?: boolean }; return miniappJson(await saveEvaluation(auth.user.id, assignmentId, body.answers ?? [], body.submit === true)); } catch (error) { return miniappError(error); }
}
