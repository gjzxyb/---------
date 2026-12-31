import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser } from "@/lib/miniapp/server";
import { loadProfile, updateProfile } from "@/lib/miniapp/student-services";

export async function GET(request: Request) {
  try { const auth = await requireMiniappUser(request); return miniappJson(await loadProfile(auth.user.id)); } catch (error) { return miniappError(error); }
}

export async function PATCH(request: Request) {
  try {
    const { user } = await requireMiniappUser(request);
    return miniappJson(await updateProfile(user.id, await request.json()));
  } catch (error) { return miniappError(error); }
}
