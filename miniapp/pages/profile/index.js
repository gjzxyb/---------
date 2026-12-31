/* eslint-disable @typescript-eslint/no-require-imports */
const { request, saveAuth } = require('../../utils/request');

Page({
  data: { user: { class: {} }, nameInitial: '', editName: '', classes: [], classLabels: [], classIndex: -1, profileSaving: false, profileMessage: '', subscription: null, subscribing: false, subscriptionMessage: '', currentPassword: '', newPassword: '', confirmPassword: '', saving: false, message: '' },
  onShow() {
    if (!wx.getStorageSync('miniappToken')) { wx.redirectTo({ url: '/pages/login/index' }); return; }
    const user = wx.getStorageSync('miniappUser') || { class: {} };
    this.setData({ user, nameInitial: (user.name || '同').slice(0, 1) });
    this.loadProfile(); this.loadSubscription();
  },
  async loadProfile() {
    try {
      const data = await request('/api/miniapp/profile');
      saveAuth({ token: wx.getStorageSync('miniappToken'), user: data.user });
      this.setData({ user: data.user, nameInitial: data.user.name.slice(0, 1), editName: data.user.name, classes: data.classes, classLabels: data.classes.map(item => `${item.parent ? item.parent.name + ' · ' : ''}${item.name}`), classIndex: data.classes.findIndex(item => item.id === data.user.class?.id) });
    } catch (error) { this.setData({ profileMessage: error.message }); if (!wx.getStorageSync('miniappToken')) wx.redirectTo({ url: '/pages/login/index' }); }
  },
  onName(event) { this.setData({ editName: event.detail.value }); },
  onClass(event) { this.setData({ classIndex: Number(event.detail.value) }); },
  async saveProfile() {
    if (this.data.profileSaving) return;
    const selected = this.data.classes[this.data.classIndex];
    if (!selected) { this.setData({ profileMessage: '请选择行政班级。' }); return; }
    this.setData({ profileSaving: true, profileMessage: '' });
    try {
      const data = await request('/api/miniapp/profile', { method: 'PATCH', data: { name: this.data.editName, organizationId: selected.id } });
      saveAuth({ token: wx.getStorageSync('miniappToken'), user: data.user });
      this.setData({ user: data.user, nameInitial: data.user.name.slice(0, 1), editName: data.user.name, profileMessage: '资料已保存，WEB 端刷新后可读取。' });
    } catch (error) { this.setData({ profileMessage: error.message }); }
    finally { this.setData({ profileSaving: false }); }
  },
  openCourses() { wx.navigateTo({ url: '/pages/courses/index' }); },
  async loadSubscription() {
    try { this.setData({ subscription: await request('/api/miniapp/subscription') }); }
    catch (error) { this.setData({ subscriptionMessage: error.message }); }
  },
  subscribe() {
    const config = this.data.subscription;
    if (!config?.enabled || this.data.subscribing) return;
    if (!wx.requestSubscribeMessage) { this.setData({ subscriptionMessage: '请更新微信后使用订阅提醒。' }); return; }
    this.setData({ subscribing: true, subscriptionMessage: '' });
    // Adapted from wechat-miniprogram/miniprogram-demo, MIT.
    wx.requestSubscribeMessage({
      tmplIds: [config.templateId],
      success: async result => {
        try {
          const accepted = result[config.templateId] === 'accept';
          const subscription = await request('/api/miniapp/subscription', { method: 'POST', data: { templateId: config.templateId, accepted } });
          this.setData({ subscription, subscriptionMessage: accepted ? '已登记一次提醒，实际送达取决于微信授权额度。' : '你未同意此次订阅。' });
        } catch (error) { this.setData({ subscriptionMessage: error.message }); }
        finally { this.setData({ subscribing: false }); }
      },
      fail: () => { this.setData({ subscribing: false, subscriptionMessage: '订阅授权未完成，请检查微信设置后重试。' }); },
    });
  },
  onCurrent(event) { this.setData({ currentPassword: event.detail.value }); },
  onNew(event) { this.setData({ newPassword: event.detail.value }); },
  onConfirm(event) { this.setData({ confirmPassword: event.detail.value }); },
  async changePassword() {
    this.setData({ saving: true, message: '' });
    try { await request('/api/miniapp/auth/change-password', { method: 'POST', data: { currentPassword: this.data.currentPassword, newPassword: this.data.newPassword, confirmPassword: this.data.confirmPassword } }); const user = { ...this.data.user, mustChangePassword: false }; saveAuth({ token: wx.getStorageSync('miniappToken'), user }); this.setData({ user, currentPassword: '', newPassword: '', confirmPassword: '', message: '密码已修改。' }); }
    catch (error) { this.setData({ message: error.message }); } finally { this.setData({ saving: false }); }
  },
  async logout() { try { await request('/api/miniapp/auth/logout', { method: 'POST' }); } catch {} wx.removeStorageSync('miniappToken'); wx.removeStorageSync('miniappUser'); wx.reLaunch({ url: '/pages/login/index' }); },
  unbindWechat() { wx.showModal({ title: '解除微信绑定', content: '解除后需要用邮箱和密码重新绑定，确认吗？', success: async result => { if (!result.confirm) return; try { await request('/api/miniapp/auth/unbind', { method: 'DELETE' }); wx.removeStorageSync('miniappToken'); wx.removeStorageSync('miniappUser'); wx.reLaunch({ url: '/pages/login/index' }); } catch (error) { this.setData({ message: error.message }); } } }); },
});
