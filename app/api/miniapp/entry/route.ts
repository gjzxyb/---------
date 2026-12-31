import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser } from "@/lib/miniapp/server";
import { resolveEvaluationEntry } from "@/lib/miniapp/entries";

export async function GET(request: Request) {
  try {
    const { user } = await requireMiniappUser(request);
    return miniappJson(
      await resolveEvaluationEntry(
        user.id,
        new URL(request.url).searchParams.get("scene") ?? "",
      ),
    );
  } catch (error) {
    return miniappError(error);
  }
}
