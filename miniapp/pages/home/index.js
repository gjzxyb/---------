/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require('../../utils/request');

Page({
  data: { user: {}, counts: { pending: 0, inProgress: 0, completed: 0 }, pending: [], completed: [], courses: [], term: '' },
  onShow() { this.load(); },
  async load() {
    if (!wx.getStorageSync('miniappToken')) { wx.redirectTo({ url: '/pages/login/index' }); return; }
    try {
      const data = await request('/api/miniapp/dashboard');
      const app = getApp(); app.globalData.user = data.user || app.globalData.user;
      this.setData({ user: app.globalData.user || {}, counts: data.counts, pending: data.assignments.filter(item => ['PENDING', 'IN_PROGRESS'].includes(item.status)), completed: data.assignments.filter(item => item.status === 'SUBMITTED').slice(0, 3), courses: data.courses, term: data.assignments[0]?.task.term || '' });
    } catch (error) { if (!wx.getStorageSync('miniappToken')) wx.redirectTo({ url: '/pages/login/index' }); else wx.showToast({ title: error.message, icon: 'none' }); }
  },
  openEvaluation(event) { wx.navigateTo({ url: `/pages/evaluation/detail?id=${event.currentTarget.dataset.id}` }); },
});
