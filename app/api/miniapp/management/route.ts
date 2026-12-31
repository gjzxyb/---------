import { z } from "zod";

import { prisma } from "@/lib/db";
import { MiniappError } from "@/lib/miniapp/core";
import { createEvaluationEntry } from "@/lib/miniapp/entries";
import { requireMiniappManager } from "@/lib/miniapp/management";
import {
  loadReminderSettings,
  saveReminderSettings,
} from "@/lib/miniapp/reminders";
import { miniappError, miniappJson } from "@/lib/miniapp/response";
import { generateEntryCode } from "@/lib/miniapp/wechat";

export async function GET(request: Request) {
  try {
    const user = await requireMiniappManager(request);
    const [settings, targets, deliveries] = await Promise.all([
      user.canConfigure ? loadReminderSettings() : null,
      prisma.evaluationAssignment.findMany({
        where: user.canConfigure
          ? {}
          : { teachingClass: { teacherId: user.id } },
        distinct: ["taskId", "teachingClassId"],
        select: {
          taskId: true,
          teachingClassId: true,
          task: { select: { name: true, term: true } },
          teachingClass: {
            select: { name: true, teacher: { select: { name: true } } },
          },
        },
        orderBy: { assignedAt: "desc" },
      }),
      user.canConfigure
        ? prisma.miniappReminderDelivery.groupBy({
            by: ["status"],
            _count: { _all: true },
          })
        : [],
    ]);
    return miniappJson({ settings, targets, deliveries });
  } catch (error) {
    return miniappError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireMiniappManager(request);
    if (!user.canConfigure)
      throw new MiniappError(403, "FORBIDDEN", "仅学校管理员可配置提醒。");
    return miniappJson(
      await saveReminderSettings(user.id, await request.json()),
    );
  } catch (error) {
    return miniappError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireMiniappManager(request);
    const parsed = z
      .object({ taskId: z.string().min(1), teachingClassId: z.string().min(1) })
      .safeParse(await request.json());
    if (!parsed.success)
      throw new MiniappError(
        400,
        "INVALID_TARGET",
        "请选择有评教派发的教学班。",
      );
    const entry = await createEvaluationEntry(
      parsed.data.taskId,
      parsed.data.teachingClassId,
      user.canConfigure ? undefined : user.id,
    );
    const settings = await loadReminderSettings();
    const png = await generateEntryCode(entry.code, settings.envVersion);
    return new Response(png, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "Content-Disposition": 'attachment; filename="evaluation-code.png"',
      },
    });
  } catch (error) {
    return miniappError(error);
  }
}
