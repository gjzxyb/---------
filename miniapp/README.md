# 智慧评教微信小程序

这是现有 Next.js 系统的原生微信小程序客户端，接口地址由 `config.js` 配置。客户端只使用 `/api/miniapp/*` 新接口，WEB 页面和原有 Server Actions 不需要修改。

## 本地开发

1. 在微信开发者工具打开 `miniapp` 目录。
2. 将 `config.js` 的 `apiBaseUrl` 改成可从开发者工具访问的 HTTPS 地址。真机调试需要把该域名加入微信公众平台的 request 合法域名。
3. 在现有数据库执行 `npx prisma migrate deploy`，然后为服务端设置 `WECHAT_MINIAPP_APP_ID` 和 `WECHAT_MINIAPP_APP_SECRET`。
4. 首次进入小程序用现有学生邮箱和密码绑定微信，之后使用微信快捷登录。

## 接口约定

所有接口返回 `{ ok: true, data }` 或 `{ ok: false, error }`。登录返回的 token 只保存在小程序本地存储，服务端数据库保存 SHA-256 摘要。评教草稿和正式提交写入现有评教表，提交接口在服务端使用现有 Redis 提交锁。
