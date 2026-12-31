import { randomBytes } from "node:crypto";

import { prisma } from "@/lib/db";
import { MiniappError } from "./core";

export async function createEvaluationEntry(
  taskId: string,
  teachingClassId: string,
  teacherId?: string,
) {
  const assignment = await prisma.evaluationAssignment.findFirst({
    where: {
      taskId,
      teachingClassId,
      ...(teacherId ? { teachingClass: { teacherId } } : {}),
    },
    select: { id: true },
  });
  if (!assignment)
    throw new MiniappError(404, "TASK_NOT_FOUND", "未找到有评教派发的教学班。");
  return prisma.miniappEvaluationEntry.upsert({
    where: { taskId_teachingClassId: { taskId, teachingClassId } },
    update: {},
    create: { code: randomBytes(12).toString("hex"), taskId, teachingClassId },
  });
}

export async function resolveEvaluationEntry(userId: string, code: string) {
  if (!/^[a-f0-9]{24}$/.test(code))
    throw new MiniappError(
      400,
      "INVALID_ENTRY",
      "评教码无效，请扫描老师提供的小程序码。",
    );
  const entry = await prisma.miniappEvaluationEntry.findUnique({
    where: { code },
  });
  if (!entry)
    throw new MiniappError(404, "ENTRY_NOT_FOUND", "评教入口不存在。");
  const assignment = await prisma.evaluationAssignment.findUnique({
    where: {
      taskId_evaluatorId_teachingClassId: {
        taskId: entry.taskId,
        evaluatorId: userId,
        teachingClassId: entry.teachingClassId,
      },
    },
    select: { id: true },
  });
  if (!assignment)
    throw new MiniappError(
      404,
      "NO_ASSIGNMENT",
      "你尚未获得该教学班的评教任务，请联系管理员。",
    );
  return { assignmentId: assignment.id };
}
