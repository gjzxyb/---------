/* eslint-disable @typescript-eslint/no-require-imports */
const { request } = require('../../utils/request');

Page({
  data: { filters: [{ key: 'all', label: '全部' }, { key: 'pending', label: '待评教' }, { key: 'completed', label: '已完成' }], active: 'all', rows: [], allRows: [] },
  onShow() { this.load(); },
  async load() {
    if (!wx.getStorageSync('miniappToken')) { wx.redirectTo({ url: '/pages/login/index' }); return; }
    try {
      const data = await request('/api/miniapp/dashboard');
      const allRows = data.assignments.map(item => ({ ...item, statusLabel: this.statusLabel(item.status), dateLabel: this.dateLabel(item) }));
      this.setData({ allRows }); this.applyFilter(this.data.active, allRows);
    } catch (error) { wx.showToast({ title: error.message, icon: 'none' }); }
  },
  statusLabel(status) { return ({ PENDING: '待评教', IN_PROGRESS: '进行中', SUBMITTED: '已完成', EXPIRED: '已截止', CLOSED: '未开放', UPCOMING: '未开始' })[status] || status; },
  dateLabel(item) { if (item.status === 'SUBMITTED') return item.submittedAt ? `提交于 ${new Date(item.submittedAt).toLocaleDateString('zh-CN')}` : '已提交'; return item.task.endsAt ? `截止 ${new Date(item.task.endsAt).toLocaleDateString('zh-CN')}` : '未设置截止时间'; },
  selectFilter(event) { this.applyFilter(event.currentTarget.dataset.key, this.data.allRows); },
  applyFilter(active, rows) { const visible = active === 'pending' ? rows.filter(item => ['PENDING', 'IN_PROGRESS'].includes(item.status)) : active === 'completed' ? rows.filter(item => item.status === 'SUBMITTED') : rows; this.setData({ active, rows: visible }); },
  openEvaluation(event) { wx.navigateTo({ url: `/pages/evaluation/detail?id=${event.currentTarget.dataset.id}` }); },
});
