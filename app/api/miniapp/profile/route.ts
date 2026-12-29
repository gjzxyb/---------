import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser } from "@/lib/miniapp/server";

export async function GET(request: Request) {
  try { const auth = await requireMiniappUser(request as never); return miniappJson({ user: auth.user }); } catch (error) { return miniappError(error); }
}
