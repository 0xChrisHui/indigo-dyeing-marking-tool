# Customize 交付记录

## 人工决策状态

F1 的 `customize` 已搁置（`needs-human`）。本次运行（`3c9d9f6c…`）的 Cezar 事件 391 记录 `decide` 判定为 `must_human`，事件 394 记录 `prepare_human` 成功输出 `needs-human`。

## 需要地基变更

工作树以计划基线 `49baca7ed97ea4f7cb12bf3c02c340950bfaa9ef` 为起点。`supabase/migrations/20261129000000_foundation_schema.sql` 和 `src/lib/database.types.ts` 均缺少 `previews` 与 `moderation_reviews`。计划 4.2、6.2 和 `docs/modules.json` 将两张表交给 customize，用于持久化预览快照与审核结果。当前工作树的锁定验收覆盖刷新后读取预览、上传幂等、重试、日限次、审核和私有媒体访问。交付开关仍为 `false`。

现行 `.github/workflows/e2e.yml` 仅对 `integration` 部署等待 `integration-schema`，板块 PR 预览也会运行启用的锁定验收。本次只核对了工作流和仓库内的 schema，板块 PR 预览能否在验收前获得两张表仍待确认。

## 已完成

使用 Sharp 和种子驱动的扎染滤镜生成了十张合成夹具的预览。相同输入和种子重复生成的 PNG 逐字节一致，补齐到 12,000,000 字节的 PNG 得到相同结果。这验证了本地解码与渲染。对照图集 `customize-preview-gallery.html` 位于本次任务的 Assets。Chromium 在 1440×900、390×844 和 844×390 下均加载了全部 20 张图，无横向溢出、控制台错误或 axe 严重违规。效果目检仍待维护者确认。

## 待完成

数据库决定后继续实现区域定制页、直传与确认、任务重试和限次、预览快照、私有媒体授权及撤回。锁定的 customize 浏览器验收和真实 Blob 沙箱上传仍待运行。

## 决定记录

### 已决定（可逆、仅限测试）

- **决定：** 效果原型验证只用本地 Sharp 渲染器、`e2e/fixtures/` 的十张合成图和固定种子 42（对照 43 作差异检查），不依赖数据库、Blob 或外部服务；12 MB 输入用补齐到 12,000,000 字节的 PNG 在本地验证解码与渲染。
- **理由：** 计划 4.2 把效果原型列为人工窗口项，不阻塞夜间运行，且要求确定性（同输入同种子同结果）。这一步不新增表、依赖、密钥或外发，不触及 `docs/questionnaire.md` 的任何既定答案，也不在 `.ai/prompts/must-human.md` 的暂停项之内。
- **替代：** 等数据库决定后再做原型，或用真实上传图验证。前者会白白阻塞可独立验证的部分；后者涉及真实用户数据和 Blob 沙箱，超出本次范围。
- **撤销：** 删除 `src/features/customize/render-preview.ts` 和 `render-preview.test.ts`，此前没有其他文件依赖它们；种子和输入尺寸只是测试参数，改动测试即可替换。

### 待维护者决定

1. **批准数据库变更及类型同步。** `.ai/prompts/must-human.md` 要求本项目遇到数据库结构变更时搁置。建议批准由维护者负责或委托专门的地基轮，按 customize 的表归属追加 schema 相对迁移，启用 RLS、定义显式策略和最小授权，并同步受保护的 `src/lib/database.types.ts`。先用本地 PostgreSQL 和合成数据复验，再由维护者按附录 B.5 核对确切提交并在测试库应用已审查的迁移。
2. **确认板块 PR 预览的测试库路径。** 建议由维护者确认被测预览在运行锁定验收前能使用已应用该迁移的隔离测试库，继续使用 Mock 服务和合成数据。若需要改共享工作流，由维护者安排专项审查。地基处理完成后，重新提交 customize，待锁定验收实际通过再开启交付开关。待其合入且对应 `integration` 全量 E2E 通过后，再提交被跳过的下游。

图集目检和真实 Blob 大图上传属于人工窗口的待验项。图集目检可独立进行，计划 4.2 允许夜间运行继续。

### 若暂缓或拒绝

保留当前原型、工作树和 `delivered: false`。本批将 `customize` 记为 `needs-human`，并按依赖图跳过 `checkout`、`payments`、`admin`、`rice-points` 与 `template-final`。无关板块继续按自身依赖推进，批次汇总记录搁置和跳过原因。日后完成地基变更并通过验收后，再按依赖顺序恢复。
