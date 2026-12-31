/* eslint-disable @typescript-eslint/no-require-imports */
const { request, loginCode, saveAuth } = require('../../utils/request');

Page({
  data: { email: '', password: '', newPassword: '', confirmPassword: '', error: '', loading: false, showForm: false, mustChangePassword: false },
  onLoad() { this.quickLogin(); },
  onEmail(event) { this.setData({ email: event.detail.value }); },
  onPassword(event) { this.setData({ password: event.detail.value }); },
  onNewPassword(event) { this.setData({ newPassword: event.detail.value }); },
  onConfirmPassword(event) { this.setData({ confirmPassword: event.detail.value }); },
  enterApp() {
    const pending = wx.getStorageSync('miniappPendingEntry');
    if (pending) {
      const query = pending.scene ? `scene=${encodeURIComponent(pending.scene)}` : `assignment=${encodeURIComponent(pending.assignment)}`;
      wx.reLaunch({ url: `/pages/entry/index?${query}` });
    } else wx.switchTab({ url: '/pages/home/index' });
  },
  async quickLogin() {
    this.setData({ loading: true, error: '' });
    try {
      const code = await loginCode();
      const data = await request('/api/miniapp/auth/quick-login', { method: 'POST', data: { code } });
      saveAuth(data);
      this.enterApp();
    } catch (error) {
      this.setData({ showForm: true, error: error.message });
    } finally { this.setData({ loading: false }); }
  },
  async bindWechat() {
    if (!this.data.email || !this.data.password) { this.setData({ error: '请输入邮箱和密码。' }); return; }
    this.setData({ loading: true, error: '' });
    try {
      const code = await loginCode();
      const data = await request('/api/miniapp/auth/login', { method: 'POST', data: { code, email: this.data.email, password: this.data.password, newPassword: this.data.newPassword, confirmPassword: this.data.confirmPassword } });
      saveAuth(data);
      this.enterApp();
    } catch (error) { this.setData({ error: error.message, mustChangePassword: error.message.includes('新密码') || error.message.includes('改密') }); } finally { this.setData({ loading: false }); }
  },
});
