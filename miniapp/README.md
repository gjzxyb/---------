# 智慧评教微信小程序

这是现有 Next.js 系统的原生微信小程序客户端，接口地址由 `config.js` 配置。客户端只使用 `/api/miniapp/*` 新接口，WEB 页面和原有 Server Actions 不需要修改。

## 本地开发

1. 在微信开发者工具打开 `miniapp` 目录。
2. 将 `config.js` 的 `apiBaseUrl` 改成可从开发者工具访问的 HTTPS 地址。真机调试需要把该域名加入微信公众平台的 request 合法域名。
3. 在现有数据库执行 `npx prisma migrate deploy`，然后为服务端设置 `WECHAT_MINIAPP_APP_ID` 和 `WECHAT_MINIAPP_APP_SECRET`。
4. 首次进入小程序用现有学生邮箱和密码绑定微信，之后使用微信快捷登录。

## 接口约定

所有接口返回 `{ ok: true, data }` 或 `{ ok: false, error }`。登录返回的 token 只保存在小程序本地存储，服务端数据库保存 SHA-256 摘要。评教草稿和正式提交写入现有评教表，提交接口在服务端使用现有 Redis 提交锁。

## 课程与资料

首页和个人中心均可进入“我的课程与选退课”。关键词覆盖课程名称、代码、教师、教学班与学期。选课沿用 WEB 后端的教学班存在性检查和幂等写入，当前后端没有容量、选课时间或同课程跨教学班互斥配置。当前学生在教学班已有任何评教派发时禁止退课。其他学生的派发不影响本人退课。

个人中心可修改姓名和现有 CLASS 行政班级，保存直接更新原 User 记录并刷新相关缓存。WEB 资料页刷新后读取新资料。现有 WEB 顶部姓名来自登录时 JWT，需要重新登录才能更新。原有 WEB 页面、认证回调和 Server Actions 保持原样。

## 全班评教码

使用现有 WEB 账号登录后直接访问 `/miniapp-management`。学校管理员、超级管理员可选择有派发记录的教学班，教师仅可选择本人任教教学班，然后下载小程序码发给全班。此页为新增独立入口。

小程序码包含随机入口标识，对应评教任务与教学班。学生通过微信扫码或首页扫码按钮进入，未登录时先绑定或快捷登录，再恢复入口。服务端按登录学生查找本人派发记录。没有派发的学生会收到联系管理员的提示。转发他人的通知链接同样经过评教详情归属校验。

正式版生成要求 `pages/entry/index` 已发布。学校管理员可在管理页选择开发版或体验版用于本地联调。二维码环境与提醒环境共用该配置。

## 管理员配置截止提醒

1. 在本地测试数据库应用新增迁移 `202612310001_miniapp_student_extensions`。该迁移仅创建四张独立小程序表。
2. 在微信公众平台确认主体有订阅消息权限，选择包含两个“事物”字段和一个“时间”字段的模板。实际模板 ID 和字段编号以账号后台为准。
3. 学校管理员或超级管理员访问 `/miniapp-management`，填写模板 ID、任务名称字段、课程名称字段、截止时间字段，设置提前小时数（1—720）并启用。时间按北京时间显示，事物字段截断至 20 个 Unicode 字符。
4. 学生在个人中心点击“订阅下一条截止提醒”，主动完成微信授权。服务端保守地为每位学生保留一个待发送名额，一次订阅最多安排一条提醒。多个未完成任务按截止顺序处理。微信仍会核验真实授权额度。
5. 在现有服务器同一应用环境中运行 `npx tsx scripts/miniapp-reminders.ts`。进程每分钟检查一次，使用同一数据库和微信配置。单次执行可用 `npx tsx scripts/miniapp-reminders.ts --once`，也可由现有任务调度器每分钟执行。部署时需将进程交给现有进程管理器管理。本次开发没有操作线上环境或启动线上发送。

发送前重新检查任务开放状态、起止时间、学生有效状态、完成状态和绑定关系。并发进程通过数据库订阅名额原子更新及“派发＋模板＋截止时间”唯一约束领取任务。网络超时或执行中断后的发送结果可能无法确认，记录 UNKNOWN 或保留 CLAIMED 供排查，避免自动重发造成重复通知。微信明确拒绝的记录保存错误码，学生重新订阅后可以再次尝试该条提醒。已发送或结果未确认的记录继续阻止重复发送。

管理页显示累计发送状态。当前没有配置真实微信模板、验证个人主体权限或完成真机送达测试，完成上述配置后需在开发者工具及真机验证授权、扫码与通知落地页。

调用方式参考微信官方示例和文档。

- [订阅授权示例](https://github.com/wechat-miniprogram/miniprogram-demo/tree/master/miniprogram/packageAPI/pages/api/subscribe-message)
- [订阅消息发送](https://developers.weixin.qq.com/miniprogram/dev/server/API/mp-message-management/subscribe-message/api_sendmessage.html)
- [小程序码生成](https://developers.weixin.qq.com/miniprogram/dev/server/API/qrcode-link/qr-code/api_getunlimitedqrcode.html)
