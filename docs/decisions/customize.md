# Customize 交付记录

## 需要地基变更

当前工作树以计划基线 `49baca7ed97ea4f7cb12bf3c02c340950bfaa9ef` 为起点。唯一的地基迁移和 `src/lib/database.types.ts` 都没有 `previews` 或 `moderation_reviews`。计划 4.2 与 6.2 将两张表交给 customize，且要求持久化预览快照和审核结果。`.ai/prompts/must-human.md` 将本项目的数据库结构变更列为暂停项。请维护者确认是否批准两张表的 schema 相对追加迁移，并明确受保护类型的同步路径。

`.github/workflows/e2e.yml` 仅在 integration 部署上等待 `integration-schema`，板块 PR 预览也会运行启用的锁定验收。请一并确认板块 PR 预览在验收前获得已批准结构的隔离测试库路径。验收继续使用合成数据和 Mock 服务。

若暂缓批准，保留 customize 的交付开关为 `false`，依赖它的 checkout 按计划等待。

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

### 必须你（must_human）

- **事项：** 为 `previews` 与 `moderation_reviews` 追加 customize 迁移，并同步受保护的 `src/lib/database.types.ts`。
- **原因：** `.ai/prompts/must-human.md` 把改数据库结构（首个项目含新增字段）列为"做不了"，需搁置。已核对：地基迁移 `20261129000000_foundation_schema.sql` 与类型文件均没有这两张表；计划 4.2、6.2 要求预览快照与审核结果持久化，所以锁定验收 2、3、4、5、7 不能在没有它们时通过。
- **请向维护者确认：**
  1. 是否批准 `supabase/migrations/*_customize_*.sql` 追加这两张表（行级权限、显式策略、最小授权），以及受保护类型文件的同步方式。
  2. 板块 PR 预览运行锁定验收前，是否提供已批准结构的隔离测试库（见上文关于 `integration-schema` 的说明）。
  3. 十张样图对照图集的效果目检结果。
- **暂缓时的状态：** customize 交付开关保持 `false`，依赖它的 checkout 按计划等待。
