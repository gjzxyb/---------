import { createHash } from "node:crypto";

import { verifyPassword, hashPassword } from "../auth/password";
import {
  isLoginLimited,
  recordAndCheckLoginFailure,
  resetLoginFailures,
  withEvaluationSubmissionLock,
} from "../cache/safety";
import {
  invalidateDashboardCaches,
  invalidateReportCaches,
  invalidateStudentEvaluationCaches,
  invalidateTeacherResultCaches,
} from "../cache/app-cache";
import { loadAdminSettings } from "../admin/settings-store";
import { prisma } from "../db";
import { getScaleOptions } from "../evaluation/scale-options";
import { passwordChangeSchema } from "../profile/validation";
import {
  createMiniappSessionToken,
  evaluationAvailability,
  hashMiniappSessionToken,
  isMiniappSessionActive,
  MiniappError,
  miniappLoginSchema,
  validateMiniappAnswers,
} from "./core";

const SESSION_DAYS = 30;

function appId() {
  const value = process.env.WECHAT_MINIAPP_APP_ID ?? process.env.MINIAPP_APP_ID;
  if (!value) throw new MiniappError(503, "MINIAPP_NOT_CONFIGURED", "小程序登录尚未配置。");
  return value;
}

async function getWechatIdentity(code: string) {
  const secret = process.env.WECHAT_MINIAPP_APP_SECRET ?? process.env.MINIAPP_APP_SECRET;
  if (!secret) throw new MiniappError(503, "MINIAPP_NOT_CONFIGURED", "小程序登录尚未配置。");
  const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
  url.search = new URLSearchParams({
    appid: appId(),
    secret,
    js_code: code,
    grant_type: "authorization_code",
  }).toString();
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new MiniappError(502, "WECHAT_UNAVAILABLE", "微信登录服务暂时不可用。");
  const result = (await response.json()) as { openid?: string; unionid?: string; errcode?: number };
  if (!result.openid || result.errcode) throw new MiniappError(401, "WECHAT_LOGIN_FAILED", "微信登录凭证已失效，请重试。");
  return { appId: appId(), openId: result.openid, unionId: result.unionid ?? null };
}

async function createSession(bindingId: string, userId: string) {
  const token = createMiniappSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await prisma.miniappSession.create({
    data: {
      tokenHash: hashMiniappSessionToken(token),
      bindingId,
      credentialHash: createHash("sha256").update(`${userId}:${token}`).digest("hex"),
      expiresAt,
    },
  });
  return { token, expiresAt };
}

function studentSelect() {
  return {
    id: true,
    name: true,
    email: true,
    mustChangePassword: true,
    role: true,
    status: true,
    organization: { select: { id: true, name: true } },
    studentProfile: { select: { studentNo: true, grade: true, major: true } },
  } as const;
}

type StudentUser = {
  id: string;
  name: string;
  email: string;
  mustChangePassword: boolean;
  organization: { id: string; name: string } | null;
  studentProfile: { studentNo: string; grade: string | null; major: string | null } | null;
};

export function serializeStudent(user: StudentUser | null) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mustChangePassword: user.mustChangePassword,
    studentNo: user.studentProfile?.studentNo ?? null,
    grade: user.studentProfile?.grade ?? null,
    major: user.studentProfile?.major ?? null,
    class: user.organization,
  };
}

export async function firstLogin(input: unknown) {
  const parsed = miniappLoginSchema.safeParse(input);
  if (!parsed.success || !("email" in parsed.data)) throw new MiniappError(400, "INVALID_LOGIN", "请输入有效的邮箱和密码。");
  const identity = await getWechatIdentity(parsed.data.code);
  if (await isLoginLimited(parsed.data.email)) throw new MiniappError(429, "LOGIN_LIMITED", "登录尝试次数过多，请稍后再试。");
  const user = await prisma.user.findUnique({ where: { email: parsed.data.email }, select: { ...studentSelect(), passwordHash: true } });
  if (!user || user.role !== "STUDENT" || user.status !== "ACTIVE" || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    await recordAndCheckLoginFailure(parsed.data.email);
    throw new MiniappError(401, "INVALID_LOGIN", "邮箱或密码不正确。");
  }
  await resetLoginFailures(parsed.data.email);
  const settings = await loadAdminSettings();
  if (settings.requireFirstLoginPasswordChange && user.mustChangePassword) {
    const passwordUpdate = passwordChangeSchema.safeParse({ currentPassword: parsed.data.password, newPassword: parsed.data.newPassword ?? "", confirmPassword: parsed.data.confirmPassword ?? "" });
    if (!passwordUpdate.success) throw new MiniappError(403, "MUST_CHANGE_PASSWORD", "请先设置符合要求的新密码并确认。");
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(passwordUpdate.data.newPassword), mustChangePassword: false } });
    user.mustChangePassword = false;
  }
  const existing = await prisma.miniappWechatBinding.findUnique({ where: { appId_openId: { appId: identity.appId, openId: identity.openId } } });
  if (existing && existing.userId !== user.id) throw new MiniappError(409, "WECHAT_ALREADY_BOUND", "该微信已绑定其他学生账号。");
  const accountBinding = await prisma.miniappWechatBinding.findUnique({ where: { appId_userId: { appId: identity.appId, userId: user.id } } });
  if (accountBinding && accountBinding.openId !== identity.openId) throw new MiniappError(409, "WECHAT_ALREADY_BOUND", "当前学生账号已经绑定其他微信，请先解除原绑定。");
  const binding = await prisma.miniappWechatBinding.upsert({
    where: { appId_userId: { appId: identity.appId, userId: user.id } },
    update: {},
    create: { appId: identity.appId, openId: identity.openId, userId: user.id },
  });
  const session = await createSession(binding.id, user.id);
  return { ...session, user: serializeStudent(user) };
}

export async function quickLogin(input: unknown) {
  const parsed = miniappLoginSchema.safeParse(input);
  if (!parsed.success) throw new MiniappError(400, "INVALID_LOGIN", "微信登录凭证无效。");
  const identity = await getWechatIdentity(parsed.data.code);
  const binding = await prisma.miniappWechatBinding.findUnique({
    where: { appId_openId: { appId: identity.appId, openId: identity.openId } },
    include: { user: { select: studentSelect() } },
  });
  if (!binding || binding.user.role !== "STUDENT" || binding.user.status !== "ACTIVE") throw new MiniappError(401, "BINDING_REQUIRED", "请先使用邮箱和密码绑定微信。");
  if ((await loadAdminSettings()).requireFirstLoginPasswordChange && binding.user.mustChangePassword) throw new MiniappError(403, "MUST_CHANGE_PASSWORD", "请先使用邮箱和密码完成首次改密。");
  const session = await createSession(binding.id, binding.user.id);
  return { ...session, user: serializeStudent(binding.user) };
}

export async function requireMiniappUser(request: Pick<Request, "headers">) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) throw new MiniappError(401, "UNAUTHORIZED", "登录状态已失效，请重新登录。");
  const session = await prisma.miniappSession.findUnique({
    where: { tokenHash: hashMiniappSessionToken(token) },
    include: { binding: { include: { user: { select: studentSelect() } } } },
  });
  if (!session || !isMiniappSessionActive(session) || session.binding.user.status !== "ACTIVE" || session.binding.user.role !== "STUDENT") {
    throw new MiniappError(401, "UNAUTHORIZED", "登录状态已失效，请重新登录。");
  }
  return { token, session, user: session.binding.user };
}

export async function logout(request: Pick<Request, "headers">) {
  const { token } = await requireMiniappUser(request);
  await prisma.miniappSession.deleteMany({ where: { tokenHash: hashMiniappSessionToken(token) } });
}

export async function unbind(request: Pick<Request, "headers">) {
  const { session } = await requireMiniappUser(request);
  await prisma.miniappWechatBinding.delete({ where: { id: session.bindingId } });
}

async function loadAssignments(userId: string) {
  return prisma.evaluationAssignment.findMany({
    where: { evaluatorId: userId },
    orderBy: { assignedAt: "desc" },
    include: {
      response: { select: { status: true, submittedAt: true, updatedAt: true } },
      task: { select: { name: true, term: true, status: true, startsAt: true, endsAt: true } },
      teachingClass: { select: { name: true, course: { select: { name: true, code: true } }, teacher: { select: { name: true } } } },
    },
  });
}

function serializeAssignment(assignment: Awaited<ReturnType<typeof loadAssignments>>[number]) {
  return {
    id: assignment.id,
    status: evaluationAvailability(assignment.task, assignment.status, assignment.response?.status),
    assignedAt: assignment.assignedAt,
    submittedAt: assignment.response?.submittedAt ?? assignment.submittedAt,
    course: assignment.teachingClass.course,
    className: assignment.teachingClass.name,
    teacher: assignment.teachingClass.teacher.name,
    task: { name: assignment.task.name, term: assignment.task.term, startsAt: assignment.task.startsAt, endsAt: assignment.task.endsAt },
  };
}

export async function loadDashboard(userId: string) {
  const [assignments, courses] = await Promise.all([
    loadAssignments(userId),
    prisma.enrollment.findMany({
      where: { studentId: userId },
      orderBy: { createdAt: "desc" },
      include: { teachingClass: { include: { course: true, teacher: { select: { name: true } }, organization: { select: { name: true } } } } },
    }),
  ]);
  const rows = assignments.map(serializeAssignment);
  return {
    counts: {
      pending: rows.filter(({ status }) => ["PENDING", "IN_PROGRESS"].includes(status)).length,
      inProgress: rows.filter(({ status }) => status === "IN_PROGRESS").length,
      completed: rows.filter(({ status }) => status === "SUBMITTED").length,
    },
    assignments: rows,
    courses: courses.map(({ teachingClass }) => ({ id: teachingClass.id, course: teachingClass.course, className: teachingClass.name, term: teachingClass.term, teacher: teachingClass.teacher.name, organization: teachingClass.organization?.name ?? null })),
  };
}

async function findAssignment(userId: string, assignmentId: string) {
  const assignment = await prisma.evaluationAssignment.findFirst({
    where: { id: assignmentId, evaluatorId: userId },
    include: { response: { include: { answers: true } }, task: { include: { template: { include: { questions: { orderBy: { sortOrder: "asc" } } } } } }, teachingClass: { include: { course: true, teacher: { select: { name: true } } } } },
  });
  if (!assignment) throw new MiniappError(404, "ASSIGNMENT_NOT_FOUND", "评教任务不存在。");
  return assignment;
}

export async function loadEvaluation(userId: string, assignmentId: string) {
  const assignment = await findAssignment(userId, assignmentId);
  return {
    id: assignment.id,
    status: evaluationAvailability(assignment.task, assignment.status, assignment.response?.status),
    course: assignment.teachingClass.course,
    className: assignment.teachingClass.name,
    teacher: assignment.teachingClass.teacher.name,
    task: { name: assignment.task.name, term: assignment.task.term, startsAt: assignment.task.startsAt, endsAt: assignment.task.endsAt },
    questions: assignment.task.template.questions.map((question) => ({ id: question.id, type: question.type, title: question.title, description: question.description, required: question.required, options: question.type === "SCALE" ? getScaleOptions(question.maxScore) : [] })),
    answers: assignment.response?.answers.map(({ questionId, score, text }) => ({ questionId, score, text })) ?? [],
  };
}

export async function saveEvaluation(userId: string, assignmentId: string, input: unknown, submit: boolean) {
  const result = await withEvaluationSubmissionLock(userId, assignmentId, async () => {
    const assignment = await findAssignment(userId, assignmentId);
    const answers = validateMiniappAnswers(assignmentId, input, assignment.task.template.questions, submit);
    if (assignment.task.status !== "OPEN" || (assignment.task.startsAt && assignment.task.startsAt > new Date()) || (assignment.task.endsAt && assignment.task.endsAt < new Date())) throw new MiniappError(409, "TASK_CLOSED", "当前任务不在可编辑时间内。");
    if (assignment.response?.status === "SUBMITTED" || assignment.status === "SUBMITTED") throw new MiniappError(409, "ALREADY_SUBMITTED", "该评教已提交，不能重复提交。");
    await prisma.$transaction(async (tx) => {
      const response = assignment.response
        ? await tx.evaluationResponse.update({ where: { id: assignment.response.id }, data: { status: submit ? "SUBMITTED" : "DRAFT", submittedAt: submit ? new Date() : null } })
        : await tx.evaluationResponse.create({ data: { assignmentId, status: submit ? "SUBMITTED" : "DRAFT", submittedAt: submit ? new Date() : null } });
      await tx.answer.deleteMany({ where: { responseId: response.id } });
      if (answers.length) await tx.answer.createMany({ data: answers.map((answer) => ({ responseId: response.id, questionId: answer.questionId, score: "score" in answer ? answer.score : null, text: "text" in answer ? answer.text : null })) });
      await tx.evaluationAssignment.update({ where: { id: assignmentId }, data: { status: submit ? "SUBMITTED" : "IN_PROGRESS", submittedAt: submit ? new Date() : null } });
    });
    return { status: submit ? "SUBMITTED" : "DRAFT" };
  });
  await Promise.all([invalidateDashboardCaches(), invalidateReportCaches(), invalidateStudentEvaluationCaches(userId), invalidateTeacherResultCaches()]);
  return result;
}

export async function changePassword(userId: string, input: unknown) {
  const value = passwordChangeSchema.safeParse(input);
  if (!value.success) throw new MiniappError(400, "INVALID_PASSWORD", "密码不符合要求。");
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user || !(await verifyPassword(value.data.currentPassword, user.passwordHash))) throw new MiniappError(401, "INVALID_PASSWORD", "当前密码不正确。");
  await prisma.user.update({ where: { id: userId }, data: { passwordHash: await hashPassword(value.data.newPassword), mustChangePassword: false } });
}
