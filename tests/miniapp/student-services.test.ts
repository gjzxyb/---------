import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  teachingClass: { findMany: vi.fn(), findUnique: vi.fn() },
  enrollment: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    upsert: vi.fn(),
    deleteMany: vi.fn(),
  },
  evaluationAssignment: { findMany: vi.fn(), count: vi.fn() },
  organization: { findMany: vi.fn(), findFirst: vi.fn() },
  user: { findUnique: vi.fn(), update: vi.fn() },
  auditLog: { create: vi.fn() },
  transaction: vi.fn(),
  revalidate: vi.fn(),
  dashboard: vi.fn(),
  evaluations: vi.fn(),
}));
const db = { ...mocks, $transaction: mocks.transaction };
vi.mock("@/lib/db", () => ({
  prisma: { ...mocks, $transaction: mocks.transaction },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/cache/app-cache", () => ({
  invalidateDashboardCaches: mocks.dashboard,
  invalidateStudentEvaluationCaches: mocks.evaluations,
}));
import {
  changeEnrollment,
  loadCourses,
  loadProfile,
  updateProfile,
} from "../../lib/miniapp/student-services";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation((callback) => callback(db));
  mocks.teachingClass.findUnique.mockResolvedValue({
    id: "class",
    name: "教学班",
    term: "2026",
  });
  mocks.enrollment.findUnique.mockResolvedValue(null);
  mocks.evaluationAssignment.count.mockResolvedValue(0);
});

describe("miniapp course selection", () => {
  it("filters existing enrollments and searches available classes using the shared rule", async () => {
    mocks.teachingClass.findMany.mockResolvedValue([
      {
        id: "one",
        name: "一班",
        term: "秋",
        course: { name: "英语", code: "EN" },
        teacher: { name: "教师甲" },
      },
      {
        id: "two",
        name: "二班",
        term: "秋",
        course: { name: "数学", code: "MATH" },
        teacher: { name: "教师乙" },
      },
      {
        id: "three",
        name: "三班",
        term: "春",
        course: { name: "数学", code: "MATH" },
        teacher: { name: "教师乙" },
      },
    ]);
    mocks.enrollment.findMany.mockResolvedValue([{ teachingClassId: "one" }]);
    mocks.evaluationAssignment.findMany.mockResolvedValue([
      { teachingClassId: "one" },
    ]);
    const data = await loadCourses("student", { q: "math", term: "秋" });
    expect(data.available.map((row) => row.id)).toEqual(["two"]);
    expect(data.enrolled[0].canUnenroll).toBe(false);
    expect(mocks.evaluationAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { evaluatorId: "student" } }),
    );
  });

  it("enrolls the authenticated student and invalidates both clients' cached data", async () => {
    await changeEnrollment(
      "student",
      { teachingClassId: "class", studentId: "other" },
      true,
    );
    expect(mocks.enrollment.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { studentId: "student", teachingClassId: "class" },
      }),
    );
    expect(mocks.evaluations).toHaveBeenCalledWith("student");
    expect(mocks.revalidate).toHaveBeenCalledWith("/student/courses");
  });

  it("makes repeated enrollment and unenrollment idempotent", async () => {
    mocks.enrollment.findUnique
      .mockResolvedValueOnce({ id: "enrollment" })
      .mockResolvedValueOnce(null);
    await changeEnrollment("student", { teachingClassId: "class" }, true);
    await changeEnrollment("student", { teachingClassId: "class" }, false);
    expect(mocks.enrollment.upsert).not.toHaveBeenCalled();
    expect(mocks.enrollment.deleteMany).not.toHaveBeenCalled();
    expect(mocks.auditLog.create).not.toHaveBeenCalled();
  });

  it("blocks removal only when the current student has an assignment", async () => {
    mocks.enrollment.findUnique.mockResolvedValue({ id: "enrollment" });
    mocks.evaluationAssignment.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    await expect(
      changeEnrollment("student", { teachingClassId: "class" }, false),
    ).rejects.toMatchObject({ code: "HAS_ASSIGNMENTS" });
    expect(mocks.enrollment.deleteMany).not.toHaveBeenCalled();
    await changeEnrollment("student", { teachingClassId: "class" }, false);
    expect(mocks.evaluationAssignment.count).toHaveBeenCalledWith({
      where: { evaluatorId: "student", teachingClassId: "class" },
    });
    expect(mocks.enrollment.deleteMany).toHaveBeenCalledWith({
      where: { studentId: "student", teachingClassId: "class" },
    });
  });

  it("retries serialization conflicts and stops after three attempts", async () => {
    mocks.transaction
      .mockRejectedValueOnce({ code: "P2034" })
      .mockImplementation((callback) => callback(db));
    await changeEnrollment("student", { teachingClassId: "class" }, true);
    expect(mocks.transaction).toHaveBeenCalledTimes(2);
    mocks.transaction.mockRejectedValue({ code: "P2034" });
    await expect(
      changeEnrollment("student", { teachingClassId: "class" }, true),
    ).rejects.toMatchObject({ code: "COURSE_BUSY" });
    expect(mocks.transaction).toHaveBeenCalledTimes(5);
  });

  it("rejects missing and deleted teaching classes", async () => {
    await expect(changeEnrollment("student", {}, true)).rejects.toMatchObject({
      status: 400,
    });
    mocks.teachingClass.findUnique.mockResolvedValue(null);
    await expect(
      changeEnrollment("student", { teachingClassId: "deleted" }, true),
    ).rejects.toMatchObject({ status: 404 });
  });
});

describe("miniapp profile editing", () => {
  it("returns the existing account and CLASS choices", async () => {
    mocks.user.findUnique.mockResolvedValue({
      id: "student",
      name: "同学",
      organization: { id: "class", name: "行政班" },
      studentProfile: { studentNo: "TEST001" },
    });
    mocks.organization.findMany.mockResolvedValue([
      { id: "class", name: "行政班" },
    ]);
    const data = await loadProfile("student");
    expect(data.user.class?.id).toBe("class");
    expect(data.user.studentNo).toBe("TEST001");
    expect(mocks.organization.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { type: "CLASS" } }),
    );
  });

  it("validates name, disallows extra fields and rejects non-CLASS organizations", async () => {
    await expect(
      updateProfile("student", { name: "a", organizationId: "class" }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      updateProfile("student", {
        name: "同学",
        organizationId: "class",
        role: "SUPER_ADMIN",
      }),
    ).rejects.toMatchObject({ status: 400 });
    mocks.organization.findFirst.mockResolvedValue(null);
    await expect(
      updateProfile("student", { name: "同学", organizationId: "department" }),
    ).rejects.toMatchObject({ code: "INVALID_CLASS" });
    expect(mocks.user.update).not.toHaveBeenCalled();
  });

  it("updates the same user record and refreshes WEB data", async () => {
    mocks.organization.findFirst.mockResolvedValue({ id: "class" });
    mocks.organization.findMany.mockResolvedValue([]);
    mocks.user.findUnique.mockResolvedValue({
      id: "student",
      name: "新姓名",
      organization: { id: "class" },
    });
    const result = await updateProfile("student", {
      name: " 新姓名 ",
      organizationId: "class",
    });
    expect(mocks.user.update).toHaveBeenCalledWith({
      where: { id: "student" },
      data: { name: "新姓名", organizationId: "class" },
    });
    expect(result.user.name).toBe("新姓名");
    expect(mocks.revalidate).toHaveBeenCalledWith("/profile");
  });
});
