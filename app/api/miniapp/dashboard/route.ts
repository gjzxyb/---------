import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { loadDashboard, requireMiniappUser } from "@/lib/miniapp/server";

export async function GET(request: Request) {
  try { const context = await requireMiniappUser(request as never); return miniappJson(await loadDashboard(context.user.id)); } catch (error) { return miniappError(error); }
}
