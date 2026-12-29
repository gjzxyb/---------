import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { changePassword, requireMiniappUser } from "@/lib/miniapp/server";

export async function POST(request: Request) {
  try { const context = await requireMiniappUser(request as never); await changePassword(context.user.id, await request.json()); return miniappJson({ changed: true }); } catch (error) { return miniappError(error); }
}
