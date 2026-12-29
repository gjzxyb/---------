import { logout } from "@/lib/miniapp/server";
import { miniappError, miniappJson } from "@/lib/miniapp/response";

export async function POST(request: Request) {
  try { await logout(request); return miniappJson({}); } catch (error) { return miniappError(error); }
}
