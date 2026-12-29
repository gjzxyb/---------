import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser, unbind } from "@/lib/miniapp/server";

export async function DELETE(request: Request) {
  try { await unbind(request as never); return miniappJson({ unbound: true }); } catch (error) { return miniappError(error); }
}
