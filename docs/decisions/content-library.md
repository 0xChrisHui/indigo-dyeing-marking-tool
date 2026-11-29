# content-library

## 完成内容

本地 meme 存档工具支持记录来源图、搜索关键词、提示词、筛选理由、结果、日期和地区，以及生成离线 HTML。用法如下，其中输入与输出均可留在 Git 忽略的 `local/`。

```sh
node tools/meme-archive/cli.mjs add --run example --title '示例 · 圆纹' --image local/example.png --region eu
node tools/meme-archive/cli.mjs build --run example
```

打开 `local/meme-archive/example/index.html` 浏览。附加记录字段为 `--keywords`、`--prompt`、`--reason`、`--result`。

Node 24.22.3 下 `timeout 40m corepack pnpm verify` 和 `corepack pnpm secrets` 通过。存档 Playwright 用例在桌面、手机各通过两项，验证图片回读、Git 忽略、HTML 转义、路径校验、对比度、页面异常和横向溢出。

## 决策

第 9 节的默认值适用。生图与 LLM 使用 Mock，卖点清单补齐前文案只出草稿并提示“待补卖点”，西语和阿语文案待回译确认。样图审核用合成数据验证。人工窗口再选择生图厂商。

### 决策记录（决定 / 原因 / 备选 / 撤销）

1. **存档工具的验收用例只用合成数据，输出固定为 `local/meme-archive/`。**
   - 原因：计划 4.3 要求输出目录硬编码并有断言；0.6 禁止 meme 原图与存档数据进入 Git 跟踪路径；第 9 节要求自动验证走合成数据。
   - 备选：让用例写入 `tmp` 或可配置目录。会削弱“`git status` 看不到”的断言，所以不选。
   - 撤销：删除 `e2e/features/content-library/archive.spec.ts` 与 `tools/meme-archive/` 即可，不涉及数据或迁移。
2. **样图库、文案库和交付开关暂不推进，`e2e/acceptance/delivered/content-library.json` 保持 `false`。**
   - 原因：`sample_designs` 归 `foundation`，板块无权改它，缺共享契约按 0.6 搁置；计划第 9 节“板块缺表或缺共享契约”也要求搁置并记录。
   - 备选：在板块内新建自有样图表绕开地基。这会为别的板块的契约建表、违反 0.3，并分叉读取契约，所以不选。
   - 撤销：地基补齐契约后重新开工，不需要回滚现有产出。

## 需要维护者回答（must_human）

- 是否安排地基追加迁移，给 `sample_designs` 增加地区、主题、周、创建日期字段、“主题 + 地区 + 周”唯一约束和后台/任务专用的最小写入权限与 RLS；既有示例行如何回填？
- 是否在任务运行器里加“任务类型 → 终态通知种类”的注册点（使 `sample_generation_failed` 恰好一条），并支持按任务类型和验收运行范围认领任务？
- `copy_snippets`、`banned_terms` 归本板块，迁移可自行追加；它们依赖上面的样图契约才能联调，所以顺序由维护者定。

## 需要地基变更

`docs/modules.json` 将 `sample_designs` 归属 `foundation`。当前迁移 `20261129000000_foundation_schema.sql` 只授予该表 SELECT，只有读取策略。表内也缺少地区、主题、周和创建日期，无法按“主题 + 地区 + 周”持久化去重。

请维护者安排地基追加迁移，提供这些字段和去重约束，明确既有示例行的兼容方式，并提供后台与任务系统专用的最小写入权限和 RLS 策略。写入契约需支持草稿创建、原子审核与撤回，并让公开查询只读已审核行。板块继续后可在同一事务记录撤回审计，并通过已有共享读取入口给下游展示。

任务运行器也缺少两处接线。`src/lib/jobs/runner.ts` 统一生成 `job_failed`，锁定验收要求恰好一条 `sample_generation_failed`。请地基提供把任务类型映射到终态通知种类的注册点，由 runner 在完成或租约耗尽时写入去重的通知。验收调用还需按任务类型和已验证的运行范围认领任务，使合成时钟与故障注入只影响当前用例。

## 卡点

按计划 0.6 和第 9 节暂停板块交付，等待地基补齐契约。交付开关保持关闭。若维护者延后地基变更，本地存档仍可独立使用。
