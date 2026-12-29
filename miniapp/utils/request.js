/* eslint-disable @typescript-eslint/no-require-imports */
const { apiBaseUrl } = require('../config');

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const token = wx.getStorageSync('miniappToken');
    wx.request({
      url: `${apiBaseUrl}${path}`,
      method: options.method || 'GET',
      data: options.data || {},
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success(response) {
        const body = response.data || {};
        if (response.statusCode === 401) {
          wx.removeStorageSync('miniappToken');
          wx.removeStorageSync('miniappUser');
        }
        if (response.statusCode >= 400 || !body.ok) {
          reject(new Error(body.error?.message || '请求失败，请稍后重试。'));
          return;
        }
        resolve(body.data);
      },
      fail: reject,
    });
  });
}

function loginCode() {
  return new Promise((resolve, reject) => {
    wx.login({ success: result => result.code ? resolve(result.code) : reject(new Error('微信登录凭证获取失败。')), fail: reject });
  });
}

function saveAuth(data) {
  wx.setStorageSync('miniappToken', data.token);
  wx.setStorageSync('miniappUser', data.user);
  const app = getApp();
  app.globalData.user = data.user;
}

module.exports = { request, loginCode, saveAuth };
