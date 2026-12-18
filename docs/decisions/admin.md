# admin 交付记录

## 上游接线

checkout PR #79 已合入 `integration`（`cecbdac3c94468618ddc8bcf6ae714ecfea43839`）。该契约复用 checkout 的大陆与香港地址校验，并验证 admin、checkout 和 customize 的派生运行及媒体归属。买家 B 使用既有独立会话所有者。PR 的锁定验收为 `checkout passed=20 skipped=0`。

## 锁定收货夹具

维护者已确认使用符合 checkout 校验的合成号码。锁定期望在地基 PR #81 更新，在 PR #82 同步至 `integration`（`6a84f18083ada778c89e0cbcc42cef41a004de4c`）。admin 订单种子使用该合成号码，详情返回订单实际存储的收货资料。

维护者确认按大陆订单实际应付金额验收。地基 PR #83 和同步 PR #84 将期望值更新为人民币 18,800 分。

## DEMO 设置与审计

- 新验收槽位已有 `settings.rice_demo_amount`，长期共享测试库可能缺行。PGlite 用现有表、角色和策略验证，缺行时后台 UPDATE 影响零行，upsert 返回 SQLSTATE `42501`。应用可按 10 读取。内存演练中，迁移守卫允许设定键专用 INSERT 授权与 RLS，管理员可补写，访客和其他设定键的插入被拒。
- 维护者已确认在长期共享测试库查到 `rice_demo_amount = 1`。新验收槽位使用计划默认值 10。后台按现有 UPDATE 权限保存配置并写审计。

## 实现

- 管理员和师傅使用同一套订单、配置、线索及撤回权限。发货经 checkout 状态机，撤回沿用 customize 的上传访问状态。物理删除留待维护者处理。
- 验收时登记各自的 checkout 和 customize 派生运行，调用上游接口播种、签发会话和清理。已付未确认提醒读取 checkout 信号，按订单去重写入脱敏 outbox。
- Semi 在服务器校验一次性 state 和 PKCE，按登记的发行者与主体查找身份。会话旋转后撤销旧 ID，每次请求重新检查真实身份是否启用。假提供方由签名验收运行限定。
- 独立审查后，后台只接受 admin 自己签发的数据库会话。验收播种先校验上游板块的签名范围，清理拒绝共享派生所有者，避免跨运行删除。发货在同一事务拒绝内测订单，授权状态和会话表仅开放业务所需更新列。HTTPS 使用受浏览器约束的主机专属 Cookie 绑定授权状态。
- 复核后，播种和清理都要求三个板块的验收授权，撤回记录的策略仅授予系统执行者。人工窗口的 Telegram 投递经任务重试，扫描和 outbox 仍按订单去重。
- 真实 Semi 会话继续使用统一的 `indigo_session` 入口，每次认证还校验 HTTPS 主机专属的浏览器绑定 Cookie。仅新 outbox 行同时创建 Telegram 投递任务。Telegram 已接收但响应超时时，任务重试可能重复投递，待人工窗口验证。

## 验证

隔离的 PGlite 数据库应用完整迁移并验证 RLS、合成种子和权限。用稳定构建在桌面和手机通过 54 项原锁定验收及 4 项板块用例后开启 admin 交付开关。板块用例覆盖内测订单直接发货拒绝、页面可访问性、控制台错误和视口溢出。

真实 Semi 两类账号登录及 Telegram 发送留在 `manual-test` 人工窗口。Telegram 使用维护者配置的 `TELEGRAM_API_ORIGIN`、`TELEGRAM_BOT_TOKEN`、`TELEGRAM_CHAT_ID` 和通知沙箱开关。缺配置时提醒仍写 outbox。

## 重放竞态与额外返修

- #86 的首个 PR 提交在 GitHub 实测为 `admin passed=54 skipped=0`。提交 `30a1c2dd0005aec92b9046622c66cc8dba0a3851` 的本地稳定构建通过 54 项锁定验收和 4 项板块回归。
- 该提交在 GitHub 的 guard、verify、验收槽位均通过。E2E 运行 `46347926019` 的浏览器作业 `141614722776` 首次执行手机端 `admin:semi-replay` 时收到 `303, 404`，期望 `303, 400`。自动重试通过，`check-delivered` 仍拒绝该提交。
- 获胜请求消费 state 后会撤销匿名会话。如果另一请求在撤销后才读取旧会话，测试模式在 state 消费前返回 404。维护者批准额外返修后，新增固定使用旧 Cookie 的回归，本地复现了这个 404。修复后，经过验收签名授权的回调在这一场景返回 400，原来的 state 消费条件和会话签发条件继续生效。
- 复核后将 400 限于携带格式有效会话 Cookie 的签名验收回调，并验证缺少会话 Cookie 时仍返回 404。未启用 Semi 的夹具和源不一致的请求也返回 404。

## 登记第一个管理员（2026-11-30）

- 未登记的真实 Semi 登录被拒绝时，审计 `admin_activity` 的 `subject_id` 记下该次登录的提供方 `sub`，维护者据此手动登记（`profiles` 加一行、`profile_identities` 加一行，`auth_provider` 取 `SEMI_ISSUER` 的值）。普通登录仍按发行者和主体匹配身份。
- 假 Semi（验收）路径不记录该字段，锁定用例不变。`sub` 是标识符，不是密钥或令牌。
- Semi 文档说明 `sub` 可能是字符串或安全整数，身份以 `(issuer, sub)` 的字符串形式为准。之前的实现只接受字符串，整数 `sub` 会让所有真实登录都按交换失败被拒；现在字符串去首尾空白、安全整数转字符串，其余拒绝（`subject.ts`，带单元测试）。访问令牌的格式检查放宽为可打印 ASCII，不再限制字符集。
- 文档要求授权跳转用 303，我们的 `/auth/semi/start` 仍返回 302，因为锁定用例断言 302；对 GET 到 GET 的跳转两者效果相同。

### manual-test 通过香港中转登录

- 登录入口与回调共用来源校验。应用接受配置的回调来源，也接受经边缘密钥验证、回源 Host 与 Vercel 分支地址一致的 Preview 请求。中转场景仍使用配置的公开回调地址，随后照常校验 PKCE、state 和浏览器 Cookie。Vercel 将 `X-Forwarded-Host` 设置为回源 Host。
- 首位管理员由维护者在本机运行 `src/features/admin/tools/bootstrap-first-admin.ts` 绑定。指定账号先从主域完成一次 Semi 登录，尚未登记会收到 403。
- 在共享测试库的受控控制台选中这次登录对应的 `business_test.admin_activity` 行。核对 `kind = 'semi_unregistered_subject'`、`run_id is null`、登录时间和经确认的 `subject_id`，私下将该行的 `id` 与 `subject_id` 分别填进 JSON 的 `eventId` 和 `subject` 字段。工具只接受过去 30 分钟内匹配的审计事件。
- 在受控环境配置直连测试库的 `TEST_MIGRATOR_DATABASE_URL`、`EXPECTED_DATABASE_HOST`、`EXPECTED_DATABASE_NAME` 和与预览配置一致的 `SEMI_ISSUER`，通过标准输入传入确认 JSON。以下示例中的两个文件均由维护者保存在受控位置。

```sh
node --env-file /private/test-admin.env src/features/admin/tools/bootstrap-first-admin.ts < /private/semi-confirmation.json
```

- 工具在同一事务中检查现有管理员和身份、写入绑定并记录 `semi_first_admin_bound`。完成后用该 Semi 账号重新登录，在后台核对角色。发现过期事件时重新登录生成新证据。已有管理员或相同身份时交由维护者核查。

## Semi 邀请

- 已登录的管理员可在后台选择管理员或师傅，连续生成独立邀请，也可按编号撤销有效邀请。链接生成时展示一次，有效期 48 小时。后台保留状态和操作审计。
- 邀请令牌放在链接片段中，由受邀页提交到同源服务器。数据库保存哈希，授权状态保存邀请编号。回调验证现有的浏览器绑定、一次性 state 和 PKCE，再在同一事务兑换邀请、建立身份和轮换会话。已登记或已停用的身份保留原有绑定。
- 使用由可信迁移流程生成的数据库类型。接入真实 Semi 需要先应用该迁移，再由维护者在 `manual-test` 窗口验证。
