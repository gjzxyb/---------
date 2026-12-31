import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const nodeRequire = createRequire(import.meta.url);
const request = vi.fn();
const storage = new Map<string, unknown>();
const wx = {
  getStorageSync: vi.fn((key: string) => storage.get(key)),
  setStorageSync: vi.fn((key: string, value: unknown) =>
    storage.set(key, value),
  ),
  removeStorageSync: vi.fn((key: string) => storage.delete(key)),
  redirectTo: vi.fn(),
  reLaunch: vi.fn(),
  switchTab: vi.fn(),
  showToast: vi.fn(),
  showModal: vi.fn(),
  requestSubscribeMessage: vi.fn(),
};

function loadPage(path: string) {
  // Miniapp page methods are registered dynamically by the WeChat runtime.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let page: any;
  runInNewContext(
    readFileSync(resolve(process.cwd(), "miniapp/pages", `${path}.js`), "utf8"),
    {
      Page: (definition: object) => {
        page = definition;
      },
      wx,
      require: (id: string) =>
        id.endsWith("/entry")
          ? nodeRequire("../../miniapp/utils/entry.js")
          : { request, saveAuth: vi.fn() },
    },
  );
  page.setData = (data: object) => Object.assign(page.data, data);
  return page;
}

beforeEach(() => {
  vi.clearAllMocks();
  request.mockReset();
  storage.clear();
  storage.set("miniappToken", "test-session");
});

describe("miniapp page entry points", () => {
  it("preserves a scanned scene through login and opens only the resolved assignment", async () => {
    storage.delete("miniappToken");
    const page = loadPage("entry/index");
    const scene = "0123456789abcdef01234567";
    page.onLoad({ scene });
    expect(wx.redirectTo).toHaveBeenCalledWith({ url: "/pages/login/index" });
    expect(storage.get("miniappPendingEntry")).toMatchObject({ scene });
    const login = loadPage("login/index");
    login.enterApp();
    expect(wx.reLaunch).toHaveBeenCalledWith({
      url: `/pages/entry/index?scene=${scene}`,
    });
    storage.set("miniappToken", "test-session");
    request
      .mockResolvedValueOnce({ assignmentId: "my-assignment" })
      .mockResolvedValueOnce({ id: "my-assignment" });
    await page.open();
    expect(request).toHaveBeenLastCalledWith(
      "/api/miniapp/evaluations/my-assignment",
    );
    expect(wx.redirectTo).toHaveBeenLastCalledWith({
      url: "/pages/evaluation/detail?id=my-assignment",
    });
    expect(storage.has("miniappPendingEntry")).toBe(false);
  });

  it("shows a missing-assignment error and offers a retry", async () => {
    const page = loadPage("entry/index");
    storage.set("miniappPendingEntry", { scene: "0123456789abcdef01234567" });
    request.mockRejectedValue(new Error("你尚未获得评教任务"));
    await page.open();
    expect(page.data.error).toContain("尚未获得");
    expect(wx.redirectTo).not.toHaveBeenCalled();
    expect(storage.has("miniappPendingEntry")).toBe(true);
  });

  it("keeps enrolled and searchable classes separate and posts enrollment changes", async () => {
    const page = loadPage("courses/index");
    page.onQuery({ detail: { value: "数学" } });
    request.mockResolvedValue({
      terms: ["秋"],
      enrolled: [{ id: "old" }],
      available: [{ id: "new" }],
    });
    await page.load();
    expect(request).toHaveBeenCalledWith(
      `/api/miniapp/courses?q=${encodeURIComponent("数学")}&term=`,
    );
    expect(page.data.enrolled[0].id).toBe("old");
    expect(page.data.available[0].id).toBe("new");
    await page.change("new", true);
    expect(request).toHaveBeenCalledWith("/api/miniapp/courses", {
      method: "POST",
      data: { teachingClassId: "new" },
    });
    await page.change("old", false);
    expect(request).toHaveBeenCalledWith("/api/miniapp/courses", {
      method: "DELETE",
      data: { teachingClassId: "old" },
    });
  });

  it("submits the selected CLASS and updated name to the same profile endpoint", async () => {
    const page = loadPage("profile/index");
    page.setData({
      editName: "新同学",
      classes: [{ id: "class", name: "行政班" }],
      classIndex: 0,
    });
    request.mockResolvedValue({
      user: { name: "新同学", class: { id: "class" } },
    });
    await page.saveProfile();
    expect(request).toHaveBeenCalledWith("/api/miniapp/profile", {
      method: "PATCH",
      data: { name: "新同学", organizationId: "class" },
    });
    expect(page.data.user.name).toBe("新同学");
    expect(page.data.profileSaving).toBe(false);
  });

  it("calls native consent from a user action and records its template-specific result", async () => {
    const page = loadPage("profile/index");
    page.setData({ subscription: { enabled: true, templateId: "template" } });
    request.mockResolvedValue({ available: true });
    page.subscribe();
    const options = wx.requestSubscribeMessage.mock.calls[0][0];
    expect(options.tmplIds).toEqual(["template"]);
    await options.success({ template: "accept" });
    expect(request).toHaveBeenCalledWith("/api/miniapp/subscription", {
      method: "POST",
      data: { templateId: "template", accepted: true },
    });
    expect(page.data.subscription.available).toBe(true);
    expect(page.data.subscribing).toBe(false);
  });
});
