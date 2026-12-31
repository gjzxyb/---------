/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require('../../utils/request');
const { parseEntryScene } = require('../../utils/entry');

Page({
  data: { user: {}, counts: { pending: 0, inProgress: 0, completed: 0 }, pending: [], courses: [], term: '' },
  onShow() { this.load(); },
  async load() {
    if (!wx.getStorageSync('miniappToken')) { wx.redirectTo({ url: '/pages/login/index' }); return; }
    try {
      const data = await request('/api/miniapp/dashboard');
      const app = getApp(); app.globalData.user = data.user || app.globalData.user;
      const assignments = data.assignments.map(item => ({ ...item, deadlineText: this.deadlineText(item.task.endsAt) }));
      this.setData({ user: app.globalData.user || {}, counts: data.counts, pending: assignments.filter(item => ['PENDING', 'IN_PROGRESS'].includes(item.status)), courses: data.courses, term: assignments[0]?.task.term || '' });
    } catch (error) { if (!wx.getStorageSync('miniappToken')) wx.redirectTo({ url: '/pages/login/index' }); else wx.showToast({ title: error.message, icon: 'none' }); }
  },
  openEvaluation(event) { wx.navigateTo({ url: `/pages/evaluation/detail?id=${event.currentTarget.dataset.id}` }); },
  openEvaluations() { wx.switchTab({ url: '/pages/evaluations/index' }); },
  openCourses() { wx.navigateTo({ url: '/pages/courses/index' }); },
  scanEvaluation() {
    wx.scanCode({
      success: result => {
        const scene = parseEntryScene(result.path || result.result || '');
        if (!scene) { wx.showToast({ title: '请扫描本系统的评教小程序码', icon: 'none' }); return; }
        wx.navigateTo({ url: `/pages/entry/index?scene=${encodeURIComponent(scene)}` });
      },
      fail: error => { if (!(error.errMsg || '').includes('cancel')) wx.showToast({ title: '扫码失败，请重试', icon: 'none' }); },
    });
  },
  deadlineText(value) { if (!value) return '未设置截止时间'; const days = Math.ceil((new Date(value).getTime() - Date.now()) / 86400000); if (days <= 0) return '即将截止'; if (days <= 3) return `剩余 ${days} 天`; return new Date(value).toLocaleDateString('zh-CN'); },
});
