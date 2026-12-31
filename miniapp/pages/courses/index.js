/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require("../../utils/request");

Page({
  data: {
    q: "",
    terms: ["全部学期"],
    termIndex: 0,
    available: [],
    enrolled: [],
    loading: false,
    busyId: "",
    error: "",
  },
  onShow() {
    this.load();
  },
  onQuery(event) {
    this.setData({ q: event.detail.value });
  },
  onTerm(event) {
    this.setData({ termIndex: Number(event.detail.value) });
    this.load();
  },
  async load() {
    if (!wx.getStorageSync("miniappToken")) {
      wx.redirectTo({ url: "/pages/login/index" });
      return;
    }
    const version = (this.loadVersion || 0) + 1;
    this.loadVersion = version;
    const term = this.data.termIndex
      ? this.data.terms[this.data.termIndex]
      : "";
    this.setData({ loading: true, error: "" });
    try {
      const data = await request(
        `/api/miniapp/courses?q=${encodeURIComponent(this.data.q)}&term=${encodeURIComponent(term)}`,
      );
      if (version !== this.loadVersion) return;
      const terms = ["全部学期", ...data.terms];
      this.setData({
        ...data,
        terms,
        termIndex: Math.max(0, terms.indexOf(term)),
      });
    } catch (error) {
      if (version === this.loadVersion) this.setData({ error: error.message });
      if (!wx.getStorageSync("miniappToken"))
        wx.redirectTo({ url: "/pages/login/index" });
    } finally {
      if (version === this.loadVersion) this.setData({ loading: false });
    }
  },
  enroll(event) {
    this.change(event.currentTarget.dataset.id, true);
  },
  unenroll(event) {
    const id = event.currentTarget.dataset.id;
    wx.showModal({
      title: "确认退课",
      content: "确认退出该教学班吗？",
      success: (result) => {
        if (result.confirm) this.change(id, false);
      },
    });
  },
  async change(id, enroll) {
    if (this.data.busyId) return;
    this.setData({ busyId: id, error: "" });
    try {
      await request("/api/miniapp/courses", {
        method: enroll ? "POST" : "DELETE",
        data: { teachingClassId: id },
      });
      wx.showToast({
        title: enroll ? "选课成功" : "退课成功",
        icon: "success",
      });
      await this.load();
    } catch (error) {
      this.setData({ error: error.message });
    } finally {
      this.setData({ busyId: "" });
    }
  },
});
