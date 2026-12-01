# content-library

## 完成内容

- 后台样图库提供私有上传审核、草稿通过、下架及审计。图片读取每次验证当前状态，返回站内媒体路由。地区说明页和下游板块沿用现有样图读取契约。
- 提示词提交前检查全局和地区禁用词。生图任务按主题、地区及 UTC 周去重，最多尝试三次。成功后只产出草稿，终态失败记录 `sample_generation_failed`。
- 区域文案支持卖点、金句、配文和来源。西语与阿语需管理者确认中文回译。没有已审批卖点时，金句和配文停留在草稿，并显示「待补卖点」。地区读取在缺少已审核译文时回退英文。
- meme 存档记录来源图、搜索关键词、提示词、筛选理由、结果、日期和地区。文件和离线 HTML 固定保存在 Git 忽略的 `local/meme-archive/`。

```sh
node tools/meme-archive/cli.mjs add --run example --title '示例 · 圆纹' --image local/example.png --region eu
node tools/meme-archive/cli.mjs build --run example
```

打开 `local/meme-archive/example/index.html` 浏览。附加选项为 `--keywords`、`--prompt`、`--reason`、`--result`。

## 决策

- 按计划第 9 节，自动验收的生图和上传使用受版本控制的既有示例图。任务在接收时校验提示词，异步阶段只消费主题哈希、地区和周，用固定示例输入调用 Mock。任务、审计和状态快照都只记录业务标识或简短状态。
- 后台人工测试的样图使用 `samples-private`，浏览器凭短时、路径绑定的令牌直传。服务端确认大小和格式，审核前通过后台路由查看。批准后由应用检查状态并转发对象，下架时保留对象和审计记录。
- 主题经 Unicode 规范化后哈希再参与数据库去重。样图以周一 UTC 为周起点。已有固定示例保留所有地区可读。
- 测试会话、故障、任务、数据读取和清理由已签名验收凭据和已登记运行隔离。清理在一个事务内移除本运行的合成数据。正式样图下架、禁用词停用及文案撤回采用状态变更。
- 生图厂商、真实 Blob 直传及真实内容审批保留为人工窗口待验。接入真实生图时，需要在批准的私有服务中提供可重试的输入引用。

## 迁移与读取映射

| 用例 | 表和字段 | 约束或索引 | 示例 | 最早消费者 |
| --- | --- | --- | --- | --- |
| 样图生命周期和每周去重 | 地基 `sample_designs.status`、`topic`、`region_key`、`week_start` 和 `audit_log.event_kind` | 地基唯一索引、行级权限、审核行锁 | 既有圆纹示例和每次运行的草稿 | 地区说明页、定制样图选择 |
| 提示词禁用词 | `banned_terms.term`、`region_key`、`active` | 地区及验收范围唯一索引、管理者写入策略 | `fixture-forbidden` | 生图提交 |
| 回译和卖点 | `copy_snippets.locale`、`status`、`back_translation_confirmed` | 审核状态约束、已批准文案的地区和语言索引 | 合成西语和阿语草稿 | Instagram 草稿和 SEO/GEO |
| 生图失败 | 地基 `tasks.attempts`、`status` 和 `notifications_outbox.kind` | 任务幂等键及通知去重键、按运行认领 | 按验收运行注入的 Mock 故障 | 任务工作器及 `/debug` |

## 需要地基变更

无。本次沿用既有样图写入、上传登记、验收运行、状态机和任务通知契约。迁移只为本板块增加 `copy_snippets` 和 `banned_terms`，应用使用板块内 Zod 校验数据库行。

## 验证与卡点

- Node 24.22.3、Corepack pnpm 10.28.2。构建及 `timeout 40m corepack pnpm verify` 通过，Vitest 共 97 项通过。
- 隔离 PostgreSQL 16 应用了全部迁移。可信迁移脚本复核了行级权限，类型生成器识别了两个新增表及回译确认字段。
- 在本地构建产物和 Mock 服务上运行锁定验收与板块用例。桌面和手机各 11 项通过，包括即时下架、第三次失败通知、夹具清理、无严重 axe 问题、无页面或控制台异常，以及无横向溢出。期间使用隔离副本读取交付开关，全部通过后才开启工作树开关。
- 本次验收经过 `/eu/how-it-works` 验证已批准样图。定制页的跨板块检查随 `customize` 交付开关启用。
