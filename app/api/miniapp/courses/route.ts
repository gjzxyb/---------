import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser } from "@/lib/miniapp/server";
import { changeEnrollment, loadCourses } from "@/lib/miniapp/student-services";

export async function GET(request: Request) {
  try {
    const { user } = await requireMiniappUser(request);
    const params = new URL(request.url).searchParams;
    return miniappJson(
      await loadCourses(user.id, {
        q: (params.get("q") ?? "").trim(),
        term: (params.get("term") ?? "").trim(),
      }),
    );
  } catch (error) {
    return miniappError(error);
  }
}

async function mutate(request: Request, enroll: boolean) {
  try {
    const { user } = await requireMiniappUser(request);
    return miniappJson(
      await changeEnrollment(user.id, await request.json(), enroll),
    );
  } catch (error) {
    return miniappError(error);
  }
}

export async function POST(request: Request) {
  return mutate(request, true);
}
export async function DELETE(request: Request) {
  return mutate(request, false);
}
