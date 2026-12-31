import { z } from "zod";

export const reminderSettingsSchema = z
  .object({
    enabled: z.boolean(),
    leadHours: z.number().int().min(1).max(720),
    templateId: z.string().trim().max(256),
    fields: z.object({
      task: z.string().regex(/^thing[1-9]\d*$/),
      course: z.string().regex(/^thing[1-9]\d*$/),
      deadline: z.string().regex(/^time[1-9]\d*$/),
    }),
    envVersion: z.enum(["release", "trial", "develop"]),
  })
  .superRefine((value, context) => {
    if (value.enabled && !value.templateId)
      context.addIssue({
        code: "custom",
        message: "启用前请填写微信订阅消息模板 ID。",
        path: ["templateId"],
      });
    if (value.fields.task === value.fields.course)
      context.addIssue({
        code: "custom",
        message: "任务和课程需要使用不同模板字段。",
        path: ["fields"],
      });
  });

export type ReminderSettings = z.infer<typeof reminderSettingsSchema>;
export const defaultReminderSettings: ReminderSettings = {
  enabled: false,
  leadHours: 24,
  templateId: "",
  fields: { task: "thing1", course: "thing2", deadline: "time3" },
  envVersion: "release",
};

type ReminderAssignment = {
  status: string;
  response: { status: string } | null;
  evaluator: { role: string; status: string };
  task: { status: string; startsAt: Date | null; endsAt: Date | null };
};

export function reminderIsDue(
  assignment: ReminderAssignment,
  settings: ReminderSettings,
  now: Date,
) {
  const { task } = assignment;
  return (
    settings.enabled &&
    assignment.evaluator.role === "STUDENT" &&
    assignment.evaluator.status === "ACTIVE" &&
    ["PENDING", "IN_PROGRESS"].includes(assignment.status) &&
    assignment.response?.status !== "SUBMITTED" &&
    task.status === "OPEN" &&
    (!task.startsAt || task.startsAt <= now) &&
    task.endsAt !== null &&
    task.endsAt > now &&
    task.endsAt.getTime() - now.getTime() <= settings.leadHours * 3600000
  );
}

export function reminderData(
  settings: ReminderSettings,
  task: string,
  course: string,
  endsAt: Date,
) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(endsAt);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  const text = (value: string) =>
    Array.from(value.replace(/\s+/g, " ").trim()).slice(0, 20).join("");
  return {
    [settings.fields.task]: { value: text(task) },
    [settings.fields.course]: { value: text(course) },
    [settings.fields.deadline]: {
      value: `${values.year}-${values.month}-${values.day} ${values.hour}:${values.minute}`,
    },
  };
}
