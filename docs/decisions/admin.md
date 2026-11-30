# admin 交付搁置

**状态** `needs-human`（f1-run7，第 3 次尝试，`module/admin`）

## 完成内容

按计划 0.3、0.6、4.7、6.2、6.8、6.9、第 9 节及手册附录 B 核对工作树和锁定验收。任务给定的计划提交为 `13f98ef`。当前实现基线 `cd79a2c` 已包含地基契约同步 `991a8f1` 和 checkout 异常信号 `eeea84c`，应按同步后的计划 4.7、6.8 和第 9 节执行。

前两次决策（`110bfde`、`772167c`）记录了后台会话接入、师傅订单读取、跨板块运行登记和「已付未确认」信号四个缺口。当前基线已有 `readAdminSession()` 接入点、师傅与管理员权限相同的既定决定、`deriveRun()` 登记方案及 `order_signals` 读写接口。admin 的本地会话实现和异常扫描仍待实现。

## 需要地基变更

1. **请维护者决定是否安排 checkout 补齐签名验收订单的种子契约。** `src/features/checkout/acceptance.ts` 的 `seedRun()` 固定使用美国运费和静态 `fixturePreview()`，入参缺收货信息及上传预览引用。`insertOrder()` 将缺省地址写为 SQL NULL。普通下单仅在国内目的地校验并保存地址，验收使用的合成手机号也无法通过该校验。锁定用例 `admin:order-data-visibility` 要求管理员与两位师傅从真实合成订单读取收货信息。锁定用例 `admin:withdraw-media` 要求买家和后台访问同一份上传及预览，撤回后原路由均返回 404，物理删除仅待确认。customize 可提供上传夹具，现有 checkout 种子仍把订单快照指向静态样图。
   **建议** 由 checkout 在现有 `seedInput` 和 `seedRun()` 加入可选的合成收货信息与受控媒体引用，仅对已签名并登记的验收运行生效，校验派生运行与媒体归属，保留现有调用默认值和清理契约。admin 按第 9 节调用两边的运行、会话与清理入口。直接写 checkout 表会绕过该契约，已排除。
2. **请维护者决定是否由地基初始化 `settings.rice_demo_amount`，并确定已建测试库的补齐方式。** 计划 4.7 要求后台两类人员都能修改 DEMO 金额并写审计，12.1 的默认值为 10。受保护的 `supabase/seed.sql` 缺少该键，checkout 在读不到时回退到 10。共享 `settings` 对运行时 web 角色只有 UPDATE 写权限，更新缺失键将影响零行。用现有 `safeMigration()` 在内存校验该 INSERT，得到 `Only additive DDL, RLS and grants are accepted`。
   **建议** 由地基经受审的数据初始化流程补齐该键，默认 10，沿用现有 UPDATE 权限和审计要求。受审测试种子覆盖新验收槽位。现有集成测试库的迁移入口从地基提交取种子，需单独确认补齐路径和覆盖范围。admin 另建配置会让后台与 checkout 读取不同数据，已排除。

## 决策与批次处理

- 此次 Cezar 事件 294 记录实现阶段发现的契约缺口，事件 354 记录 `decide` 的 `must_human` 判定，事件 366 和 367 记录 `prepare_human` 成功，事件 368 开始本次写入。按 `.ai/prompts/must-human.md` 和计划 0.3、0.6，缺共享契约应搁置。计划第 9 节的货代「待配置」、示例运费和重量、假 Semi 及脱敏 outbox 继续适用。
- **批准后** 由责任方将两项变更合入 `integration`，再从含两项契约的基线串行恢复 admin。完成实现后，在 Mock 环境跑桌面及手机锁定验收和板块回归，验证收货信息可见范围、撤回后的 404 及 DEMO 金额修改审计。实际通过后再翻交付开关。
- **拒绝任一项或暂缓时** 批次保留 admin 的 `needs-human` 状态及 `false` 交付开关，保留现有工作树供恢复。按 `docs/modules.json` 和批次依赖检查继续符合放行条件的板块，跳过依赖 admin 的 `template-final`。在批次汇总保留卡点，待维护者处理后重提上游和 admin。

## 本地验证

- Node 24.22.3、Corepack pnpm 10.28.2。`timeout 40m corepack pnpm verify` 通过，涵盖类型检查、lint 及 26 个文件的 150 项测试。`corepack pnpm secrets` 通过。
- admin 锁定验收待实现及上游契约就绪后执行。当前交付开关为 `false`，此次工作树差异仅为本决策文件。
