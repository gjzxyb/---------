"use client";

import { useEffect, useState } from "react";
import type { ReminderSettings } from "@/lib/miniapp/reminder-rules";

type Target = {
  taskId: string;
  teachingClassId: string;
  task: { name: string; term: string };
  teachingClass: { name: string; teacher: { name: string } };
};
type ManagementData = {
  settings: ReminderSettings | null;
  targets: Target[];
  deliveries: { status: string; _count: { _all: number } }[];
};
const statusNames: Record<string, string> = {
  CLAIMED: "发送中或执行中断",
  SENT: "已发送",
  REJECTED: "微信拒绝",
  UNKNOWN: "发送结果未确认",
};

export default function Management() {
  const [data, setData] = useState<ManagementData | null>(null);
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch("/api/miniapp/management")
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok || !body.ok)
          throw new Error(body.error?.message ?? "加载失败");
        setData(body.data);
        setSettings(body.data.settings);
      })
      .catch((error) => setMessage(error.message));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/miniapp/management", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const body = await response.json();
      if (!response.ok || !body.ok)
        throw new Error(body.error?.message ?? "保存失败");
      setSettings(body.data);
      setMessage("提醒配置已保存。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  async function downloadCode() {
    const row = data?.targets[Number(target)];
    if (target === "" || !row) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/miniapp/management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: row.taskId,
          teachingClassId: row.teachingClassId,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error?.message ?? "生成失败");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "evaluation-code.png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("评教码已下载，可发送给该教学班全体学生。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "生成失败");
    } finally {
      setBusy(false);
    }
  }

  const control =
    "mt-2 block w-full rounded border border-slate-500 bg-transparent p-3";
  return (
    <main className="mx-auto w-full max-w-2xl space-y-8 p-6">
      <h1 className="text-2xl font-semibold">小程序管理</h1>
      <a href="/dashboard" className="underline">
        返回工作台
      </a>
      <p role="status" aria-live="polite">
        {message || (!data ? "正在加载…" : "")}
      </p>
      {settings && (
        <form
          onSubmit={save}
          className="space-y-4 rounded border border-slate-500 p-5"
        >
          <h2 className="text-xl font-semibold">评教截止提醒</h2>
          <label className="block">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={(event) =>
                setSettings({ ...settings, enabled: event.target.checked })
              }
            />{" "}
            启用微信订阅提醒
          </label>
          <label className="block">
            提前小时数
            <input
              className={control}
              type="number"
              min={1}
              max={720}
              required
              value={settings.leadHours}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  leadHours: Number(event.target.value),
                })
              }
            />
          </label>
          <label className="block">
            微信模板 ID
            <input
              className={control}
              value={settings.templateId}
              onChange={(event) =>
                setSettings({ ...settings, templateId: event.target.value })
              }
            />
          </label>
          <p>
            请在微信公众平台选择包含两个“事物”和一个“时间”字段的订阅模板，并填写其实际字段名。时间使用北京时间。
          </p>
          {(
            [
              ["task", "任务名称字段"],
              ["course", "课程名称字段"],
              ["deadline", "截止时间字段"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="block">
              {label}
              <input
                className={control}
                required
                value={settings.fields[key]}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    fields: { ...settings.fields, [key]: event.target.value },
                  })
                }
              />
            </label>
          ))}
          <label className="block">
            小程序版本
            <select
              className={control}
              value={settings.envVersion}
              onChange={(event) =>
                setSettings({
                  ...settings,
                  envVersion: event.target
                    .value as ReminderSettings["envVersion"],
                })
              }
            >
              <option value="release">正式版</option>
              <option value="trial">体验版</option>
              <option value="develop">开发版</option>
            </select>
          </label>
          <p>
            学生需主动订阅。一次订阅最多安排一条提醒，多个任务按截止顺序处理。发送进程需按运行说明启动。
          </p>
          <button
            className="rounded bg-blue-700 px-5 py-3 text-white"
            disabled={busy}
          >
            保存提醒配置
          </button>
          <div>
            {data?.deliveries.map((row) => (
              <p key={row.status}>
                {statusNames[row.status] ?? row.status} {row._count._all} 条
              </p>
            ))}
          </div>
        </form>
      )}
      {data && (
        <section className="space-y-4 rounded border border-slate-500 p-5">
          <h2 className="text-xl font-semibold">全班评教码</h2>
          <label className="block">
            评教任务与教学班
            <select
              className={control}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            >
              <option value="">请选择</option>
              {data.targets.map((row, index) => (
                <option
                  key={`${row.taskId}-${row.teachingClassId}`}
                  value={index}
                >
                  {row.task.term} · {row.task.name} · {row.teachingClass.name} ·{" "}
                  {row.teachingClass.teacher.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            学生扫码并登录后进入本人评教，无派发记录的学生会收到提示。教师可生成本人教学班的评教码。
          </p>
          <button
            className="rounded bg-blue-700 px-5 py-3 text-white"
            disabled={busy || target === ""}
            onClick={downloadCode}
          >
            下载评教码
          </button>
        </section>
      )}
    </main>
  );
}
