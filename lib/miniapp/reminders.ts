import { prisma } from "@/lib/db";
import { MiniappError } from "./core";
import {
  defaultReminderSettings,
  reminderData,
  reminderIsDue,
  reminderSettingsSchema,
} from "./reminder-rules";
import { wechatAppId, wechatPost, prepareWechat } from "./wechat";

export async function loadReminderSettings() {
  const stored = await prisma.miniappReminderSettings.findUnique({
    where: { id: "global" },
  });
  return stored
    ? reminderSettingsSchema.parse(stored)
    : { ...defaultReminderSettings };
}

export async function saveReminderSettings(actorId: string, input: unknown) {
  const parsed = reminderSettingsSchema.safeParse(input);
  if (!parsed.success)
    throw new MiniappError(
      400,
      "INVALID_SETTINGS",
      parsed.error.issues[0]?.message ?? "提醒配置无效。",
    );
  return prisma.$transaction(async (tx) => {
    await tx.miniappReminderSettings.upsert({
      where: { id: "global" },
      create: { id: "global", ...parsed.data },
      update: parsed.data,
    });
    await tx.auditLog.create({
      data: {
        actorId,
        action: "MINIAPP_REMINDER_SETTINGS",
        entity: "MiniappReminderSettings",
        entityId: "global",
      },
    });
    return parsed.data;
  });
}

export async function subscriptionStatus(bindingId: string) {
  const settings = await loadReminderSettings();
  const grant = settings.templateId
    ? await prisma.miniappSubscription.findUnique({
        where: {
          bindingId_templateId: { bindingId, templateId: settings.templateId },
        },
      })
    : null;
  return {
    enabled: settings.enabled,
    templateId: settings.templateId,
    leadHours: settings.leadHours,
    available: grant?.available ?? false,
  };
}

export async function recordSubscription(bindingId: string, input: unknown) {
  const settings = await loadReminderSettings();
  if (
    !input ||
    typeof input !== "object" ||
    !("templateId" in input) ||
    input.templateId !== settings.templateId ||
    !("accepted" in input) ||
    typeof input.accepted !== "boolean" ||
    !settings.enabled
  )
    throw new MiniappError(
      400,
      "INVALID_SUBSCRIPTION",
      "订阅配置已变化，请刷新后重试。",
    );
  await prisma.miniappSubscription.upsert({
    where: {
      bindingId_templateId: { bindingId, templateId: settings.templateId },
    },
    create: {
      bindingId,
      templateId: settings.templateId,
      available: input.accepted,
    },
    update: { available: input.accepted },
  });
  return subscriptionStatus(bindingId);
}

export async function dispatchReminders(now = new Date()) {
  const settings = await loadReminderSettings();
  const counts = { sent: 0, failed: 0, skipped: 0 };
  if (!settings.enabled) return counts;
  const appId = wechatAppId();
  await prepareWechat();
  const cutoff = new Date(now.getTime() + settings.leadHours * 3600000);
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.evaluationAssignment.findMany({
      take: 100,
      orderBy: [{ task: { endsAt: "asc" } }, { id: "asc" }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      where: {
        status: { in: ["PENDING", "IN_PROGRESS"] },
        task: {
          status: "OPEN",
          endsAt: { gt: now, lte: cutoff },
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        },
        evaluator: { role: "STUDENT", status: "ACTIVE" },
        OR: [
          { response: null },
          { response: { status: { not: "SUBMITTED" } } },
        ],
      },
      include: {
        task: true,
        teachingClass: { include: { course: true } },
        evaluator: {
          select: {
            miniappBindings: {
              where: { appId },
              select: { id: true, openId: true },
            },
          },
        },
      },
    });
    if (!rows.length) break;
    for (const assignment of rows) {
      const binding = assignment.evaluator.miniappBindings[0];
      const endsAt = assignment.task.endsAt!;
      if (!binding) {
        counts.skipped++;
        continue;
      }
      const delivery = await claimDelivery(
        assignment.id,
        binding.id,
        settings.templateId,
        endsAt,
      );
      if (!delivery) {
        counts.skipped++;
        continue;
      }
      try {
        // Reload immediately before sending to honor submissions, closures and unbinding.
        const [current, currentBinding, currentSettings] = await Promise.all([
          prisma.evaluationAssignment.findUnique({
            where: { id: assignment.id },
            include: {
              task: true,
              response: true,
              evaluator: { select: { role: true, status: true } },
            },
          }),
          prisma.miniappWechatBinding.findUnique({
            where: { id: binding.id },
            select: { id: true },
          }),
          loadReminderSettings(),
        ]);
        const sendTime = new Date();
        if (
          !currentBinding ||
          currentSettings.templateId !== settings.templateId ||
          !current ||
          !reminderIsDue(current, currentSettings, sendTime) ||
          current.task.endsAt?.getTime() !== endsAt.getTime()
        ) {
          await prisma.$transaction(async (tx) => {
            await tx.miniappReminderDelivery.delete({
              where: { id: delivery.id },
            });
            if (currentBinding)
              await tx.miniappSubscription.updateMany({
                where: {
                  bindingId: binding.id,
                  templateId: settings.templateId,
                  updatedAt: delivery.claimedAt,
                },
                data: { available: true },
              });
          });
          counts.skipped++;
          continue;
        }
        const response = await wechatPost("cgi-bin/message/subscribe/send", {
          touser: binding.openId,
          template_id: settings.templateId,
          page: `pages/entry/index?assignment=${encodeURIComponent(assignment.id)}`,
          miniprogram_state: currentSettings.envVersion,
          lang: "zh_CN",
          data: reminderData(
            currentSettings,
            current.task.name,
            assignment.teachingClass.course.name,
            endsAt,
          ),
        });
        if (!response.ok) throw new Error("Unconfirmed delivery");
        const result = (await response.json()) as { errcode?: number };
        const sent = result.errcode === 0;
        const status =
          typeof result.errcode === "number" ? "REJECTED" : "UNKNOWN";
        await prisma.miniappReminderDelivery.update({
          where: { id: delivery.id },
          data: {
            status: sent ? "SENT" : status,
            errorCode: result.errcode ?? null,
          },
        });
        if (sent) counts.sent++;
        else counts.failed++;
      } catch {
        // A timeout or crash can happen after WeChat accepted a send. Never resend it automatically.
        await prisma.miniappReminderDelivery.update({
          where: { id: delivery.id },
          data: { status: "UNKNOWN" },
        });
        counts.failed++;
      }
    }
    cursor = rows[rows.length - 1].id;
  }
  return counts;
}

async function claimDelivery(
  assignmentId: string,
  bindingId: string,
  templateId: string,
  endsAt: Date,
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const claimedAt = new Date();
      const claimed = await tx.miniappSubscription.updateMany({
        where: { bindingId, templateId, available: true },
        data: { available: false, updatedAt: claimedAt },
      });
      if (!claimed.count) return null;
      const previous = await tx.miniappReminderDelivery.findUnique({
        where: {
          assignmentId_templateId_endsAt: { assignmentId, templateId, endsAt },
        },
      });
      if (previous?.status === "REJECTED") {
        const delivery = await tx.miniappReminderDelivery.update({
          where: { id: previous.id },
          data: { status: "CLAIMED", errorCode: null },
        });
        return { ...delivery, claimedAt };
      }
      const delivery = await tx.miniappReminderDelivery.create({
        data: { assignmentId, bindingId, templateId, endsAt },
      });
      return { ...delivery, claimedAt };
    });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    )
      return null;
    throw error;
  }
}
