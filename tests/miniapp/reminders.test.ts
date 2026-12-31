import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  settings: { findUnique: vi.fn(), upsert: vi.fn() },
  assignments: { findMany: vi.fn(), findUnique: vi.fn() },
  bindings: { findUnique: vi.fn() },
  grants: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
  deliveries: {
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findUnique: vi.fn(),
  },
  audit: { create: vi.fn() },
  transaction: vi.fn(),
  post: vi.fn(),
  prepare: vi.fn(),
}));
const db = {
  miniappReminderSettings: mocks.settings,
  evaluationAssignment: mocks.assignments,
  miniappWechatBinding: mocks.bindings,
  miniappSubscription: mocks.grants,
  miniappReminderDelivery: mocks.deliveries,
  auditLog: mocks.audit,
};
vi.mock("@/lib/db", () => ({
  prisma: {
    miniappReminderSettings: mocks.settings,
    evaluationAssignment: mocks.assignments,
    miniappWechatBinding: mocks.bindings,
    miniappSubscription: mocks.grants,
    miniappReminderDelivery: mocks.deliveries,
    auditLog: mocks.audit,
    $transaction: mocks.transaction,
  },
}));
vi.mock("../../lib/miniapp/wechat", () => ({
  wechatAppId: () => "test-app",
  wechatPost: mocks.post,
  prepareWechat: mocks.prepare,
}));
import {
  dispatchReminders,
  loadReminderSettings,
  recordSubscription,
  saveReminderSettings,
} from "../../lib/miniapp/reminders";
import {
  defaultReminderSettings,
  reminderData,
  reminderIsDue,
  reminderSettingsSchema,
} from "../../lib/miniapp/reminder-rules";

const now = new Date("2026-12-31T08:00:00Z");
const settings = {
  ...defaultReminderSettings,
  enabled: true,
  templateId: "test-template",
};
const task = {
  name: "期末评教",
  status: "OPEN",
  startsAt: null,
  endsAt: new Date("2026-12-31T09:00:00Z"),
};
const assignment = {
  id: "assignment",
  status: "PENDING",
  task,
  response: null,
  teachingClass: { course: { name: "课程" } },
  evaluator: {
    role: "STUDENT",
    status: "ACTIVE",
    miniappBindings: [{ id: "binding", openId: "test-open-id" }],
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(now);
  mocks.settings.findUnique.mockResolvedValue(settings);
  mocks.transaction.mockImplementation((callback) => callback(db));
  mocks.assignments.findMany.mockImplementation((query) =>
    Promise.resolve(query.cursor ? [] : [assignment]),
  );
  mocks.assignments.findUnique.mockResolvedValue(assignment);
  mocks.bindings.findUnique.mockResolvedValue({ id: "binding" });
  mocks.grants.updateMany.mockResolvedValue({ count: 1 });
  mocks.deliveries.create.mockResolvedValue({ id: "delivery" });
  mocks.deliveries.findUnique.mockResolvedValue(null);
  mocks.post.mockResolvedValue({
    ok: true,
    json: async () => ({ errcode: 0 }),
  });
});
afterEach(() => vi.useRealTimers());

describe("reminder configuration and eligibility", () => {
  it("starts disabled, requires a template and validates all mappings and lead hours", async () => {
    mocks.settings.findUnique.mockResolvedValue(null);
    expect((await loadReminderSettings()).enabled).toBe(false);
    expect(
      reminderSettingsSchema.safeParse({ ...settings, templateId: "" }).success,
    ).toBe(false);
    expect(
      reminderSettingsSchema.safeParse({ ...settings, leadHours: 0 }).success,
    ).toBe(false);
    expect(
      reminderSettingsSchema.safeParse({
        ...settings,
        fields: { ...settings.fields, course: settings.fields.task },
      }).success,
    ).toBe(false);
    expect(
      reminderSettingsSchema.safeParse({
        ...settings,
        fields: { ...settings.fields, deadline: "thing3" },
      }).success,
    ).toBe(false);
    await saveReminderSettings("admin", { ...settings, leadHours: 72 });
    expect(mocks.settings.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: { ...settings, leadHours: 72 } }),
    );
    expect(mocks.audit.create).toHaveBeenCalled();
  });

  it("formats Beijing time and limits template things to twenty Unicode characters", () => {
    const data = reminderData(
      settings,
      "题".repeat(30),
      "课😀".repeat(20),
      task.endsAt,
    );
    expect(data.time3.value).toBe("2026-12-31 17:00");
    expect(Array.from(data.thing1.value)).toHaveLength(20);
    expect(Array.from(data.thing2.value)).toHaveLength(20);
  });

  it("only reminds active students with open, unfinished and due assignments", () => {
    expect(reminderIsDue(assignment, settings, now)).toBe(true);
    expect(
      reminderIsDue({ ...assignment, status: "SUBMITTED" }, settings, now),
    ).toBe(false);
    expect(
      reminderIsDue(
        { ...assignment, response: { status: "SUBMITTED" } },
        settings,
        now,
      ),
    ).toBe(false);
    expect(
      reminderIsDue(
        { ...assignment, task: { ...task, status: "CLOSED" } },
        settings,
        now,
      ),
    ).toBe(false);
    expect(
      reminderIsDue(
        {
          ...assignment,
          task: { ...task, startsAt: new Date(now.getTime() + 1) },
        },
        settings,
        now,
      ),
    ).toBe(false);
    expect(
      reminderIsDue(
        { ...assignment, task: { ...task, endsAt: now } },
        settings,
        now,
      ),
    ).toBe(false);
    expect(
      reminderIsDue(
        { ...assignment, evaluator: { role: "STUDENT", status: "GRADUATED" } },
        settings,
        now,
      ),
    ).toBe(false);
    expect(
      reminderIsDue(
        assignment,
        { ...settings, leadHours: 1 },
        new Date(now.getTime() - 1),
      ),
    ).toBe(false);
  });

  it("accepts only the current enabled subscription template", async () => {
    mocks.grants.findUnique.mockResolvedValue({ available: true });
    await expect(
      recordSubscription("binding", { templateId: "old", accepted: true }),
    ).rejects.toMatchObject({ status: 400 });
    const status = await recordSubscription("binding", {
      templateId: settings.templateId,
      accepted: true,
    });
    expect(status.available).toBe(true);
    expect(mocks.grants.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: {
          bindingId: "binding",
          templateId: settings.templateId,
          available: true,
        },
      }),
    );
  });
});

describe("deadline reminder dispatch", () => {
  it("does nothing when disabled", async () => {
    mocks.settings.findUnique.mockResolvedValue({
      ...settings,
      enabled: false,
    });
    expect(await dispatchReminders(now)).toEqual({
      sent: 0,
      failed: 0,
      skipped: 0,
    });
    expect(mocks.assignments.findMany).not.toHaveBeenCalled();
  });

  it("sends using the configured template, deadline window and authenticated entry", async () => {
    expect(await dispatchReminders(now)).toEqual({
      sent: 1,
      failed: 0,
      skipped: 0,
    });
    expect(mocks.assignments.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: [{ task: { endsAt: "asc" } }, { id: "asc" }],
      }),
    );
    expect(mocks.post).toHaveBeenCalledWith(
      "cgi-bin/message/subscribe/send",
      expect.objectContaining({
        template_id: "test-template",
        page: "pages/entry/index?assignment=assignment",
      }),
    );
    expect(mocks.deliveries.update).toHaveBeenCalledWith({
      where: { id: "delivery" },
      data: { status: "SENT", errorCode: 0 },
    });
  });

  it("skips when there is no subscription authorization", async () => {
    mocks.grants.updateMany.mockResolvedValue({ count: 0 });
    expect(await dispatchReminders(now)).toEqual({
      sent: 0,
      failed: 0,
      skipped: 1,
    });
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("uses a unique assignment, template and deadline claim to skip duplicate work", async () => {
    mocks.deliveries.create.mockRejectedValue({ code: "P2002" });
    expect(await dispatchReminders(now)).toEqual({
      sent: 0,
      failed: 0,
      skipped: 1,
    });
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.deliveries.create).toHaveBeenCalledWith({
      data: {
        assignmentId: "assignment",
        bindingId: "binding",
        templateId: "test-template",
        endsAt: task.endsAt,
      },
    });
  });

  it.each([
    { ...assignment, status: "SUBMITTED" },
    { ...assignment, task: { ...task, status: "CLOSED" } },
    {
      ...assignment,
      evaluator: { ...assignment.evaluator, status: "INACTIVE" },
    },
  ])("checks the latest assignment state before sending", async (current) => {
    mocks.assignments.findUnique.mockResolvedValue(current);
    expect((await dispatchReminders(now)).skipped).toBe(1);
    expect(mocks.post).not.toHaveBeenCalled();
    expect(mocks.deliveries.delete).toHaveBeenCalled();
    expect(mocks.grants.updateMany).toHaveBeenLastCalledWith({
      where: {
        bindingId: "binding",
        templateId: "test-template",
        updatedAt: now,
      },
      data: { available: true },
    });
  });

  it("cancels without sending if the account was unbound", async () => {
    mocks.bindings.findUnique.mockResolvedValue(null);
    expect((await dispatchReminders(now)).skipped).toBe(1);
    expect(mocks.post).not.toHaveBeenCalled();
  });

  it("records exhausted WeChat consent without retrying", async () => {
    mocks.post.mockResolvedValue({
      ok: true,
      json: async () => ({ errcode: 43101 }),
    });
    expect((await dispatchReminders(now)).failed).toBe(1);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.deliveries.update).toHaveBeenCalledWith({
      where: { id: "delivery" },
      data: { status: "REJECTED", errorCode: 43101 },
    });
  });

  it("records an ambiguous network failure without resending", async () => {
    mocks.post.mockRejectedValue(new Error("Timeout"));
    expect((await dispatchReminders(now)).failed).toBe(1);
    expect(mocks.post).toHaveBeenCalledTimes(1);
    expect(mocks.deliveries.update).toHaveBeenCalledWith({
      where: { id: "delivery" },
      data: { status: "UNKNOWN" },
    });
  });
  it("retries an explicitly rejected delivery only after a new subscription grant", async () => {
    mocks.deliveries.findUnique.mockResolvedValue({
      id: "delivery",
      status: "REJECTED",
    });
    mocks.deliveries.update.mockResolvedValue({ id: "delivery" });
    expect((await dispatchReminders(now)).sent).toBe(1);
    expect(mocks.deliveries.create).not.toHaveBeenCalled();
    expect(mocks.deliveries.update).toHaveBeenCalledWith({
      where: { id: "delivery" },
      data: { status: "CLAIMED", errorCode: null },
    });
  });
  it("treats an incomplete WeChat response as unconfirmed", async () => {
    mocks.post.mockResolvedValue({ ok: true, json: async () => ({}) });
    expect((await dispatchReminders(now)).failed).toBe(1);
    expect(mocks.deliveries.update).toHaveBeenCalledWith({
      where: { id: "delivery" },
      data: { status: "UNKNOWN", errorCode: null },
    });
  });
});
