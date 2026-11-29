# 总报告：indigo-dyeing-marking-tool f1-run5 2026-11-30

> 一句话结论：本批 11 个板块，已合并 5，搁置 2，熔断 0，跳过 4。需要你决定 2 件。

> 本报告只是汇总。报告任务失败时仍可查批次摘要，路径为 `~/cezar-state/indigo-dyeing-marking-tool/f1-run5-summary.md`。

## 需要你决定（2 件）

先处理 checkout 的锁定验收勘误，再核对 SEO/GEO 是否可以恢复交付。

- **checkout** 的香港手机号和地区标签缺一个分隔空格，导致 `checkout:cn-address` 在桌面和移动端都失败。
- **推荐** 由地基维护者批准在 `e2e/support/labels.ts` 补一个空格，同步勘误计划中的名称表，并按原断言复跑 checkout 锁定验收。
- **如果暂缓**，保留 checkout 的交付开关为 `false`。payments、admin 和下游 rice-points 继续等待。
- **处理入口** [PR #54](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/54)

- **seo-geo** 仍列为搁置，确切提交的锁定验收结果未找到。
- **推荐** 由维护者在草稿 PR 核对确切提交的三项锁定验收结果，再决定是否恢复交付。
- **如果暂缓**，保留本批搁置记录，template-final 继续等待。
- **处理入口** [PR #52](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/52)

## 替你做的决定里影响最大的 5 条

本批共 0 条 AI 代决，另有 31 条自行记录的小决定。

七个有 PR 的板块在台账中均为 0 条 AI 代决。四个跳过的板块未读取决策数。

## 其余（全部折叠）

下列状态沿用服务器摘要。

<details>
<summary>已合并（5）</summary>

五个板块已合并。PR 说明中的预览链接均未找到。

| 板块 | PR | 预览链接 |
| --- | --- | --- |
| storefront | [#46](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/46) | 未找到 |
| customize | [#48](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/48) | 未找到 |
| content-library | [#47](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/47) | 未找到 |
| ig-drafts | [#51](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/51) | 未找到 |
| visual-fx | [#49](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/49) | 未找到 |

</details>

<details>
<summary>搁置（2）</summary>

checkout 等待名称表勘误，seo-geo 等待核对锁定验收结果。

| 板块 | 原因 | PR |
| --- | --- | --- |
| checkout | 香港收货字段的分隔空格缺失，锁定验收在两种视口均失败。 | [#54](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/54) |
| seo-geo | 台账仍标搁置。PR 补记称接线已修复、交付开关已开启，CI 已运行三项锁定验收。结果未找到。 | [#52](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/52) |

</details>

<details>
<summary>熔断（0）</summary>

本批无熔断板块。

| 板块 | 卡点 | PR 或出处 |
| --- | --- | --- |

</details>

<details>
<summary>跳过（4）</summary>

四个板块因上游板块未完成而跳过。

| 板块 | 因为谁 | 说明 |
| --- | --- | --- |
| payments | checkout | “Upstream module did not complete: checkout”（出自服务器摘要） |
| admin | checkout | “Upstream module did not complete: checkout”（出自服务器摘要） |
| rice-points | payments | “Upstream module did not complete: payments”（出自服务器摘要） |
| template-final | seo-geo | “Upstream module did not complete: seo-geo”（出自服务器摘要） |

</details>

<details>
<summary>其余自行记录的小决定</summary>

决策文件共记录 31 条实现、降级与验证选择。

- **storefront** 使用板块内示例价格和尺寸，人民币优先显示档位固定价。
- **storefront** 在西语和阿语回译确认前使用英文文案。
- **storefront** 在联系方式缺失时显示待配置提示。
- **storefront** 对每个来源采用每分钟两条的滚动限流，并串行处理并发留言。
- **storefront** 复用上一轮授权范围内的实现，并补上并发测试、夹具事务协调和邮箱提示。
- **customize** 由服务端确认和对账私有上传，自动测试的媒体保存在隔离数据库。
- **customize** 在中国区阶段 A 只开放样图，并为其他区域的 HEIC 上传提供浏览器转换或格式提示。
- **customize** 首期审核默认关闭，自动验收可按单一合成运行启用。
- **customize** 将十张样图的预览对照保存到驾驶舱 Assets。
- **customize** 通过 `overrideSrc` 保持私有预览图地址与快照一致。
- **customize** 在进程内调用样图库的公开媒体处理器，上传夹具直接读取仓库的合成图片。
- **content-library** 用现有示例图做自动验收，生图任务的 Mock 异步输入使用主题哈希、地区和周。
- **content-library** 在人工沙箱用私有直传，访问时检查审核状态，下架时保留对象和审计记录。
- **content-library** 先做 Unicode 规范化再计算主题哈希，并以 UTC 周一为周起点。
- **content-library** 按签名和运行隔离自动夹具，下架和撤回正式内容时记录状态变更。
- **checkout** 优先使用配置价格，缺项时显示示例价，缺运费费率时引导咨询。
- **checkout** 为西语和阿语使用英文回退，为大陆和香港提供相应中文显示。
- **checkout** 将首期交易邮件写入 Mock outbox，以状态和计费标记记录取消和退款。
- **checkout** 向支付提供买家授权的服务端订单接口，并允许订单状态更新加入调用方事务。
- **checkout** 将时钟与价格覆盖值保存在按运行隔离的合成记录中。
- **ig-drafts** 缺已审批配文时用示例，并将草稿留在待审核状态。
- **ig-drafts** 使用 Mock 生成草稿，由维护者手动发布并登记。
- **ig-drafts** 在独立副本使用构建产物验收桌面和移动视口。
- **ig-drafts** 登记成功后直接更新该行的界面状态。
- **seo-geo** 在回译确认前使用英文说明，并暂时省略西语和阿语说明页的搜索语言条目。
- **seo-geo** 缺正式域名时用部署环境提供的地址生成绝对 URL。
- **seo-geo** 在接线缺失时保持锁定断言和关闭的交付开关，维护者补记称接线修复后开启了开关。
- **visual-fx** 用主题主色绘制蓝染画布，色值不可用时显示静态图。
- **visual-fx** 用示例布料模型展示 3D 效果，并在页面标注示例。
- **visual-fx** 将两种花色封装在同一个 GLB，并预先写入顶点光影。
- **visual-fx** 沿用 150 万字节动态资源预算，实测新增脚本和模型合计 1,127,267 字节。

</details>
