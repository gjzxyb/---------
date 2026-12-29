/* eslint-disable @typescript-eslint/no-require-imports */
const { request, saveAuth } = require('../../utils/request');

Page({
  data: { user: { class: {} }, currentPassword: '', newPassword: '', confirmPassword: '', saving: false, message: '' },
  onShow() { const user = wx.getStorageSync('miniappUser') || { class: {} }; this.setData({ user }); },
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
