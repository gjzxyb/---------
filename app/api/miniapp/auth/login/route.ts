import { firstLogin } from "@/lib/miniapp/server";
import { miniappError, miniappJson } from "@/lib/miniapp/response";

export async function POST(request: Request) {
  try { return miniappJson(await firstLogin(await request.json())); } catch (error) { return miniappError(error); }
}
