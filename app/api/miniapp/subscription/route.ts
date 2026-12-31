import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { requireMiniappUser } from "@/lib/miniapp/server";
import {
  recordSubscription,
  subscriptionStatus,
} from "@/lib/miniapp/reminders";

export async function GET(request: Request) {
  try {
    const { session } = await requireMiniappUser(request);
    return miniappJson(await subscriptionStatus(session.bindingId));
  } catch (error) {
    return miniappError(error);
  }
}

export async function POST(request: Request) {
  try {
    const { session } = await requireMiniappUser(request);
    return miniappJson(
      await recordSubscription(session.bindingId, await request.json()),
    );
  } catch (error) {
    return miniappError(error);
  }
}
