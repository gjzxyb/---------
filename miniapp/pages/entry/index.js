/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require("../../utils/request");
const { parseEntryScene } = require("../../utils/entry");

Page({
  data: { error: "", loading: true },
  onLoad(options) {
    const scene = parseEntryScene(options.scene || "");
    const assignment = /^[a-zA-Z0-9_-]{1,128}$/.test(options.assignment || "")
      ? options.assignment
      : "";
    if (!scene && !assignment) {
      this.setData({ error: "评教入口无效，请重新扫码。", loading: false });
      return;
    }
    wx.setStorageSync("miniappPendingEntry", { scene, assignment });
    this.open();
  },
  async open() {
    if (!wx.getStorageSync("miniappToken")) {
      wx.redirectTo({ url: "/pages/login/index" });
      return;
    }
    this.setData({ loading: true, error: "" });
    const pending = wx.getStorageSync("miniappPendingEntry");
    if (!pending) {
      this.setData({ loading: false, error: "请重新扫描评教码。" });
      return;
    }
    try {
      const result = pending.scene
        ? await request(
            `/api/miniapp/entry?scene=${encodeURIComponent(pending.scene)}`,
          )
        : { assignmentId: pending.assignment };
      // The detail endpoint checks ownership, including notification links forwarded to another account.
      await request(
        `/api/miniapp/evaluations/${encodeURIComponent(result.assignmentId)}`,
      );
      wx.removeStorageSync("miniappPendingEntry");
      wx.redirectTo({
        url: `/pages/evaluation/detail?id=${encodeURIComponent(result.assignmentId)}`,
      });
    } catch (error) {
      if (!wx.getStorageSync("miniappToken"))
        wx.redirectTo({ url: "/pages/login/index" });
      else this.setData({ error: error.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  home() {
    wx.removeStorageSync("miniappPendingEntry");
    wx.switchTab({ url: "/pages/home/index" });
  },
});
