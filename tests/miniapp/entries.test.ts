import { createRequire } from "node:module";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  evaluationAssignment: { findFirst: vi.fn(), findUnique: vi.fn() },
  miniappEvaluationEntry: { upsert: vi.fn(), findUnique: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: db }));
import {
  createEvaluationEntry,
  resolveEvaluationEntry,
} from "../../lib/miniapp/entries";
const { parseEntryScene } = createRequire(import.meta.url)(
  "../../miniapp/utils/entry.js",
);
const scene = "0123456789abcdef01234567";

beforeEach(() => vi.resetAllMocks());

describe("shared evaluation QR entry", () => {
  it("uses a task and teaching class without embedding a student's identity", async () => {
    db.evaluationAssignment.findFirst.mockResolvedValue({ id: "assignment" });
    await createEvaluationEntry("task", "class", "teacher");
    expect(db.evaluationAssignment.findFirst).toHaveBeenCalledWith({
      where: {
        taskId: "task",
        teachingClassId: "class",
        teachingClass: { teacherId: "teacher" },
      },
      select: { id: true },
    });
    expect(db.miniappEvaluationEntry.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: {
          taskId: "task",
          teachingClassId: "class",
          code: expect.stringMatching(/^[a-f0-9]{24}$/),
        },
      }),
    );
  });

  it("resolves the same scene to each authenticated student's own assignment", async () => {
    db.miniappEvaluationEntry.findUnique.mockResolvedValue({
      taskId: "task",
      teachingClassId: "class",
    });
    db.evaluationAssignment.findUnique
      .mockResolvedValueOnce({ id: "a" })
      .mockResolvedValueOnce({ id: "b" });
    expect(await resolveEvaluationEntry("studentA", scene)).toEqual({
      assignmentId: "a",
    });
    expect(await resolveEvaluationEntry("studentB", scene)).toEqual({
      assignmentId: "b",
    });
    expect(db.evaluationAssignment.findUnique).toHaveBeenLastCalledWith({
      where: {
        taskId_evaluatorId_teachingClassId: {
          taskId: "task",
          teachingClassId: "class",
          evaluatorId: "studentB",
        },
      },
      select: { id: true },
    });
  });

  it("rejects invalid codes, missing entries and students without assignments", async () => {
    await expect(
      resolveEvaluationEntry("student", "invalid"),
    ).rejects.toMatchObject({ status: 400 });
    db.miniappEvaluationEntry.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ taskId: "task", teachingClassId: "class" });
    await expect(
      resolveEvaluationEntry("student", scene),
    ).rejects.toMatchObject({ code: "ENTRY_NOT_FOUND" });
    db.evaluationAssignment.findUnique.mockResolvedValue(null);
    await expect(
      resolveEvaluationEntry("student", scene),
    ).rejects.toMatchObject({ code: "NO_ASSIGNMENT" });
    db.evaluationAssignment.findFirst.mockResolvedValue(null);
    await expect(
      createEvaluationEntry("task", "class", "wrong-teacher"),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("parses official miniapp scan paths and rejects other pages and external links", () => {
    expect(parseEntryScene(scene)).toBe(scene);
    expect(
      parseEntryScene(`/pages/entry/index?scene=${scene}&scancode_time=1`),
    ).toBe(scene);
    expect(
      parseEntryScene(encodeURIComponent(`pages/entry/index?scene=${scene}`)),
    ).toBe(scene);
    expect(parseEntryScene(`https://example.com/?scene=${scene}`)).toBe("");
    expect(parseEntryScene(`pages/other/index?scene=${scene}`)).toBe("");
    expect(parseEntryScene("%broken")).toBe("");
  });
});
