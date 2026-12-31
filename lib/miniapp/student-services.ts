import { revalidatePath } from "next/cache";

import { prisma } from "@/lib/db";
import {
  invalidateDashboardCaches,
  invalidateStudentEvaluationCaches,
} from "@/lib/cache/app-cache";
import {
  profileUpdateSchema,
  studentClassUpdateSchema,
} from "@/lib/profile/validation";
import {
  canSelfUnenroll,
  filterAvailableTeachingClasses,
  selfEnrollmentSchema,
  type StudentCourseQuery,
} from "@/lib/student/self-enrollment";
import { MiniappError } from "./core";

async function refreshStudent(userId: string) {
  for (const path of [
    "/student/courses",
    "/student/evaluations",
    "/dashboard",
    "/profile",
  ])
    revalidatePath(path);
  await Promise.all([
    invalidateDashboardCaches(),
    invalidateStudentEvaluationCaches(userId),
  ]);
}

export async function loadCourses(userId: string, query: StudentCourseQuery) {
  const [classes, enrollments, assignments] = await Promise.all([
    prisma.teachingClass.findMany({
      orderBy: [{ term: "desc" }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        term: true,
        course: { select: { name: true, code: true } },
        teacher: { select: { name: true } },
      },
    }),
    prisma.enrollment.findMany({
      where: { studentId: userId },
      select: { teachingClassId: true },
    }),
    prisma.evaluationAssignment.findMany({
      where: { evaluatorId: userId },
      select: { teachingClassId: true },
    }),
  ]);
  const enrolledIds = new Set(enrollments.map((row) => row.teachingClassId));
  const assignedIds = new Set(assignments.map((row) => row.teachingClassId));
  return {
    terms: [...new Set(classes.map((row) => row.term))],
    enrolled: classes
      .filter((row) => enrolledIds.has(row.id))
      .map((row) => ({
        ...row,
        canUnenroll: canSelfUnenroll(assignedIds.has(row.id) ? 1 : 0),
      })),
    available: filterAvailableTeachingClasses(classes, {
      enrolledTeachingClassIds: enrolledIds,
      query,
    }),
  };
}

export async function changeEnrollment(
  userId: string,
  input: unknown,
  enroll: boolean,
) {
  const parsed = selfEnrollmentSchema.safeParse(input);
  if (!parsed.success)
    throw new MiniappError(400, "INVALID_CLASS", "请选择教学班。");
  const { teachingClassId } = parsed.data;
  // Retry serialization conflicts without applying duplicate writes or audit events.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await prisma.$transaction(
        async (tx) => {
          const teachingClass = await tx.teachingClass.findUnique({
            where: { id: teachingClassId },
            select: { id: true, name: true, term: true },
          });
          if (!teachingClass)
            throw new MiniappError(404, "CLASS_NOT_FOUND", "教学班不存在。");
          const where = {
            studentId_teachingClassId: { studentId: userId, teachingClassId },
          };
          const existing = await tx.enrollment.findUnique({ where });
          if ((enroll && existing) || (!enroll && !existing)) return;
          if (enroll) {
            await tx.enrollment.upsert({
              where,
              update: {},
              create: { studentId: userId, teachingClassId },
            });
          } else {
            const count = await tx.evaluationAssignment.count({
              where: { evaluatorId: userId, teachingClassId },
            });
            if (!canSelfUnenroll(count))
              throw new MiniappError(
                409,
                "HAS_ASSIGNMENTS",
                "你在该教学班已有评教派发，无法退课。",
              );
            await tx.enrollment.deleteMany({
              where: { studentId: userId, teachingClassId },
            });
          }
          await tx.auditLog.create({
            data: {
              actorId: userId,
              action: enroll ? "STUDENT_SELF_ENROLL" : "STUDENT_SELF_UNENROLL",
              entity: "TeachingClass",
              entityId: teachingClassId,
              metadata: {
                teachingClassName: teachingClass.name,
                term: teachingClass.term,
              },
            },
          });
        },
        { isolationLevel: "Serializable" },
      );
      await refreshStudent(userId);
      return { enrolled: enroll };
    } catch (error) {
      if (
        !(
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "P2034"
        )
      )
        throw error;
    }
  }
  throw new MiniappError(
    409,
    "COURSE_BUSY",
    "选课状态正在更新，请刷新后重试。",
  );
}

export async function loadProfile(userId: string) {
  const [user, classes] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        mustChangePassword: true,
        organization: { select: { id: true, name: true } },
        studentProfile: {
          select: { studentNo: true, grade: true, major: true },
        },
      },
    }),
    prisma.organization.findMany({
      where: { type: "CLASS" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, parent: { select: { name: true } } },
    }),
  ]);
  if (!user) throw new MiniappError(404, "USER_NOT_FOUND", "学生账号不存在。");
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      mustChangePassword: user.mustChangePassword,
      class: user.organization,
      studentNo: user.studentProfile?.studentNo ?? null,
      grade: user.studentProfile?.grade ?? null,
      major: user.studentProfile?.major ?? null,
    },
    classes,
  };
}

export async function updateProfile(userId: string, input: unknown) {
  const parsed = profileUpdateSchema
    .merge(studentClassUpdateSchema)
    .strict()
    .safeParse(input);
  if (!parsed.success)
    throw new MiniappError(
      400,
      "INVALID_PROFILE",
      parsed.error.issues[0]?.message ?? "资料不符合要求。",
    );
  await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findFirst({
      where: { id: parsed.data.organizationId, type: "CLASS" },
      select: { id: true },
    });
    if (!organization)
      throw new MiniappError(400, "INVALID_CLASS", "请选择现有行政班级。");
    await tx.user.update({ where: { id: userId }, data: parsed.data });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        action: "MINIAPP_UPDATE_PROFILE",
        entity: "User",
        entityId: userId,
      },
    });
  });
  await refreshStudent(userId);
  return loadProfile(userId);
}
