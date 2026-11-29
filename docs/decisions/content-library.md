# 内容库交付搁置（needs-human）

## 完成内容

已核对计划基线 `49baca7ed97ea4f7cb12bf3c02c340950bfaa9ef`、板块归属、锁定验收和既有决策。分支 `module/content-library` 相对计划基线仅新增本记录。内容库交付开关仍为 `false`。

## 决策

建议维护者分别确认两项工作，待两项条件齐备后恢复内容库交付。

1. **地基契约。** 由维护者安排地基任务，通过追加迁移补齐 `sample_designs` 的日期、地区和「主题 + 地区 + 周」去重所需的持久化结构及约束，并提供后台审核和生成任务可调用的受限写入契约。保留只有已审核样图可匿名读取、下架后旧路由即时返回 404 的验收要求。
2. **板块自有迁移。** 请维护者明确是否允许内容库按计划 0.3 和 6.2 追加 `copy_snippets`、`banned_terms`，并安排维护者或地基任务同步受保护的共享数据库类型。迁移应为 schema 相对的追加 SQL，包含行级权限、显式策略和最小授权。恢复交付前，用本地 PostgreSQL 和合成数据验证迁移与类型，再以 Mock 跑锁定验收。

`docs/modules.json` 和计划 6.2 将两张新表分配给内容库，但本轮适用的 `.ai/prompts/must-human.md` 要求搁置数据库结构变更（包括新增字段）及共享契约缺口。前序决策已评估直接在内容库迁移中新增两表并临时扩展地基表的方案。两表迁移需要维护者确认，地基表扩展及共享类型文件超出本轮范围。

**如有任一项被拒绝或暂缓，** 保留现有示例读取和 `false` 交付开关，让无关板块按各自的依赖和验收门槛继续。按 `docs/modules.json` 及 `.ai/bin/batch-evidence.mjs`，`ig-drafts`、`seo-geo` 和 `template-final` 会因内容库未交付被跳过。`storefront` 和 `customize` 对样图读取的依赖由地基固定样本满足。待维护者补齐条件后，按计划恢复内容库及其下游。

## 需要地基变更

- `supabase/migrations/20261129000000_foundation_schema.sql` 的 `sample_designs` 对 Web 和 Worker 角色仅授予 `SELECT`。读取策略允许普通访问读取已审核行，并允许管理员和系统读取其他状态。当前表缺少草稿日期、地区和去重所需结构，也缺少对应的写入授权和策略。
- 当前迁移及 `src/lib/database.types.ts` 均未定义 `copy_snippets` 和 `banned_terms`。前者支撑按地区和语言读取、回译确认及发布状态，后者支撑生成前禁用词检查。同步共享类型需落实到有权修改该文件的任务。

## 卡点与证据

- **工作树。** `src/features/content-library/read.ts` 仍只返回固定样图和文案例。样图生命周期、生成前拦截、回译发布、生成失败及离线存档的板块交付尚待实现与验收。
- **Cezar 事件。** 2026-11-29 14:10 UTC，`decide` 返回 `must_human`（序号 236）。随后 `prepare_human` 退出码为 0 并输出 `needs-human`（序号 248）。步骤完成状态表示已完成分类和交接，内容库交付仍处于搁置状态。
- **工作树检查。** 前序基线与本轮复核的 `timeout 40m corepack pnpm verify` 均通过（20 个测试），`corepack pnpm secrets` 均无命中。板块锁定验收待实现后执行。
