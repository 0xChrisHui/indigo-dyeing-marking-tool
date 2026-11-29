# Instagram 草稿包与登记

后台入口为 `/admin/instagram`。每周任务按 UTC 周一去重。后台生成按钮与受地基鉴权保护的 `POST /api/jobs/instagram` 使用同一个周任务键。任务失败由地基重试，耗尽后在诊断页记录三次尝试，并在通知队列中写入 `instagram_generation_failed`。首期使用现有 Mock 生成适配器，发布由维护者在系统外手动完成。

每个非中国区域最多为最近批准的三张样图生成草稿。拉美和中东优先匹配已确认回译的当地语言文案，其次使用同区域英文文案。没有已批准 Caption 的草稿会显示示例文案，并停在待审核。文案与标签保存在草稿快照，操作时重新检查原样图与文案的审批状态。下载包包含 `image.jpg` 与带标签的 `caption.txt`。下载 JPEG 的长边上限为 1920 像素，包上限为 4 MiB。生成包成功后才推进状态。发布登记以 UTC 自然日为准。

| 用例 | 表与字段 | 约束或索引 | 夹具 | 最早消费者 |
|---|---|---|---|---|
| 每周生成和队列 | `ig_drafts.sample_id`、`caption_snippet_id`、`region_key`、`week_start`、`status` | 外键、队列索引、每周来源唯一索引 | 地基圆纹样图与模块内示例文案 | Instagram 草稿后台 |
| 审批及草稿包 | `ig_drafts.caption`、`status` | 状态和文案约束、行锁内推进状态 | 待审核、已批准草稿 | Instagram 草稿下载入口 |
| 登记一次及每日上限 | `ig_publish_log.draft_id`、`registered_at`、`registered_day`、`acceptance_run` | 主键、UTC 日期一致性约束、每日唯一索引 | 同一合成运行的两条已导出草稿 | Instagram 草稿登记入口 |
| 重试耗尽 | 地基 `tasks.attempts`、`notifications_outbox.kind` | 地基的任务租约、重试预算及通知去重 | 合成运行的适配器故障 | 地基诊断页 |

后台首页由 `admin` 板块的插槽提供导航。数据库共享类型由维护者统一同步，模块内使用 Zod 校验查询结果。

合成夹具沿用样图库做法，在同一事务内持运行排他锁，清理模块记录与地基记录。

## 需要地基变更

状态为 **needs-human**。合入 `integration` 后，`migrate-integration.yml` 会先在本地 PostgreSQL 上执行受信迁移演练，再迁移测试库。演练使用 `.github/scripts/schema-types.mjs` 生成类型。当前工作树基线中的 `20261129185114_customize_previews.sql` 定义了 `moderation_reviews.reasons text[] not null`。生成器只按 `information_schema.columns.data_type` 查标量映射，遇到该列的 `ARRAY` 会抛出 `Add the column type to the trusted type generator`。

Cezar 本次运行的 `implement` 事件 400、484 和 882 记录了本地 PostgreSQL 16 的验证。完整 schema 触发生成器报错，排除 `ig_drafts` 和 `ig_publish_log` 后仍能复现，同一生成器只处理这两张 IG 表时通过。事件 1521 记录桌面和手机的锁定验收及模块用例共 20 项通过。事件 1618 给出 `must_human`，事件 1630 将流程置于 `needs-human`。迁移阻塞依据来自本地复现。

## 决策记录

### 已决（仅限可逆的测试与降级选择，均在 `docs/plan.md` 第 9 节和 `.ai/prompts/must-human.md` 允许范围内）

1. **没有已批准 Caption 时使用模块内示例文案**
   - 决定：草稿显示"示例"文案并停在待审核，示例夹具放在模块内，不改受保护的 `supabase/seed.sql`。
   - 原因：第 9 节"可用卖点清单未补"和"西/阿语回译未确认"的默认处理。
   - 备选：等待文案库补齐后再生成。会阻塞验收。
   - 撤销：删除 `src/features/ig-drafts/fixtures.ts` 中的示例文案，让生成逻辑只读已批准文案。
2. **发布走手动登记，生成走 Mock 适配器**
   - 决定：不接 Instagram 账号，不写任何发布令牌。
   - 原因：第 9 节"Instagram 账号未建"，以及 4.5 节"不得写入发布令牌"。
   - 备选：接官方 API 沙箱。需要新外部账号和凭据，属于必须你。
   - 撤销：在适配器公共接口之后另行替换 Mock，不改本模块表结构。
3. **浏览器验收用构建产物，在独立副本里跑桌面和手机两种视口**
   - 决定：用 `next build` 产物验收，不用开发服务器。
   - 原因：开发服务器热重载会打断浏览器用例。这只改变验证方式，不改验收标准。
   - 备选：直接用开发服务器，结果不稳定。
   - 撤销：改回开发服务器，不影响代码。
4. **登记成功后界面直接更新该行**
   - 决定：收到成功响应后在本地更新状态，不再重新请求页面数据。
   - 原因：手机视口下重新请求会延迟状态显示，导致用例不稳定。
   - 备选：保留重新请求并加长等待。会掩盖延迟。
   - 撤销：恢复为登记后重新请求列表，不涉及数据。

### 维护者决定

请维护者决定是否批准一项独立的地基修复，为受保护的类型生成器增加 `text[]` 支持。该生成器属于共享迁移和 CI，变更由维护者安排地基专项审查。

建议批准修复，并在修复可供可信工作流使用前暂缓合入 `module/ig-drafts`。生成器可按元素类型识别 PostgreSQL 的 `text[]`，在生成的 TypeScript 中使用 `string[]`，同时保留对未知类型的拒绝行为。先用完整基线及 IG 追加迁移复跑可信演练，再由维护者将经审查的修复交付到可信工作流使用的 `main`。恢复板块交付后，按现有 `migrate-integration` 流程核对类型快照、测试库迁移和 `integration-schema` 结果。

若维护者拒绝或暂缓修复，将 `ig-drafts` 保留为待处理，留存当前分支和本地验证证据。批次可继续不依赖该板块且能通过各自完整门禁的工作。`template-final` 依赖 `ig-drafts`，继续等待。其他迁移若在同一基线触发相同类型错误，记录为同一地基阻塞并暂缓交付。
