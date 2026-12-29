const { request, loginCode, saveAuth } = require('../../utils/request');

Page({
  data: { email: '', password: '', error: '', loading: false, showForm: false },
  onLoad() { this.quickLogin(); },
  onEmail(event) { this.setData({ email: event.detail.value }); },
  onPassword(event) { this.setData({ password: event.detail.value }); },
  async quickLogin() {
    this.setData({ loading: true, error: '' });
    try {
      const code = await loginCode();
      const data = await request('/api/miniapp/auth/quick-login', { method: 'POST', data: { code } });
      saveAuth(data);
      wx.switchTab({ url: '/pages/home/index' });
    } catch (error) {
      this.setData({ showForm: true, error: error.message });
    } finally { this.setData({ loading: false }); }
  },
  async bindWechat() {
    if (!this.data.email || !this.data.password) { this.setData({ error: '请输入邮箱和密码。' }); return; }
    this.setData({ loading: true, error: '' });
    try {
      const code = await loginCode();
      const data = await request('/api/miniapp/auth/login', { method: 'POST', data: { code, email: this.data.email, password: this.data.password } });
      saveAuth(data);
      wx.switchTab({ url: '/pages/home/index' });
    } catch (error) { this.setData({ error: error.message }); } finally { this.setData({ loading: false }); }
  },
});
