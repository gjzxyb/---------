import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { unbind } from "@/lib/miniapp/server";

export async function DELETE(request: Request) {
  try { await unbind(request); return miniappJson({ unbound: true }); } catch (error) { return miniappError(error); }
}
