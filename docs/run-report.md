# 总报告：indigo-dyeing-marking-tool f1-run3 2026-11-29

> 本批 11 个板块，已合并 0，搁置 3，熔断 0，跳过 8。需要你决定 6 件。

> 本报告只是汇总。如果报告任务失败，仍可查阅批次摘要 `~/cezar-state/indigo-dyeing-marking-tool/f1-run3-summary.md`。

## 需要你决定（6 件）

三个板块等待维护者批准地基变更，另有一项决策计数待核对。

1. `customize` 和 `storefront` 的锁定用例缺少应用层夹具授权。
   - 建议由地基提供短时、最小权限的授权，绑定获准部署与合成运行，并保留 `/debug` 的管理员限制。
   - 如果暂缓，两板块继续搁置，保留本地合成验证成果。
   - 处理入口见 [PR #32](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/32) 和 [PR #35](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/35)。

2. `customize` 和 `storefront` 的 PR 预览缺少运行锁定用例所需的测试 schema。
   - 建议由可信流程为获准 PR 的精确提交准备隔离、可回收的测试 schema，并核验预览使用了该提交的迁移。
   - 如果暂缓，保留实现和本地验证证据，等测试 schema 就绪再恢复验收。
   - 处理入口见 [PR #32](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/32) 和 [PR #35](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/35)。

3. `customize` 的锁定用例缺少共享合成夹具的清理契约。
   - 建议由地基负责回收已登记的合成任务、上传记录和 Mock 存储对象，并定义重试与过期回收规则。
   - 如果暂缓，保留滤镜原型和图集，待清理契约获批后在 F2 恢复验收。
   - 处理入口见 [PR #32](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/32)。

4. `storefront` 的范围守卫误拒绝计划已授权的动态路由目录。
   - 建议由维护者安排专门审查，修复动态路由目录匹配，并复验授权与相邻未授权路径。
   - 如果暂缓，保留草稿实现及复验记录，`visual-fx` 继续等待上游交付。
   - 处理入口见 [PR #35](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/35)。

5. `content-library` 缺少样图写入和任务运行器两项共享契约。
   - 建议安排同一地基任务处理既有样图兼容、按主题地区周去重、最小写入权限，以及运行隔离和终态通知。
   - 如果暂缓，存档工具仍可本地使用，`ig-drafts` 和 `seo-geo` 继续等待上游交付。
   - 处理入口见 [PR #33](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/33)。

6. 三个搁置板块的台账各记 AI 代决 0 条，分支决策文件分别列出 `storefront` 4 条、`customize` 3 条和 `content-library` 2 条决策。
   - 建议核对这 9 条的台账归类。分支文件中的 AI 代决标记未找到。
   - 如果暂缓，保留台账原值，并继续披露分支记录数和计数差异。
   - 台账出自服务器摘要。分支记录见 [PR #35](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/35)、[PR #32](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/32) 和 [PR #33](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/33)。

## 替你做的决定里影响最大的 5 条

本批共 0 条 AI 代决（台账口径），另有 9 条自行记录的小决定（暂列，待核对归类）。8 个跳过板块的 AI 代决计数在摘要中均为「未读取」。

## 其余（全部折叠）

三个草稿 PR 保留了现有成果，八个下游板块因上游未交付而跳过。

<details><summary>已合并（0）</summary>

本批没有已合并板块。

| 板块 | PR | 预览链接 |
| --- | --- | --- |

</details>

<details><summary>搁置（3）</summary>

三个板块均等待维护者处理地基卡点。

| 板块 | 原因 | PR |
| --- | --- | --- |
| storefront | 范围守卫误拒动态路由。联系页验收缺测试授权和预览 schema。 | [PR #35](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/35) |
| customize | 缺 PR 验收 schema、应用层夹具授权和清理契约。维护者已搁置，计划在 F2 恢复。 | [PR #32](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/32) |
| content-library | 缺样图写入与任务运行器契约。已保留本地存档工具。 | [PR #33](https://github.com/0xChrisHui/indigo-dyeing-marking-tool/pull/33) |

</details>

<details><summary>熔断（0）</summary>

本批没有熔断板块。

| 板块 | 卡点 | PR 或摘要 |
| --- | --- | --- |

</details>

<details><summary>跳过（8）</summary>

批次摘要记录了每个跳过板块的上游卡点。

| 板块 | 因为谁 | 说明 |
| --- | --- | --- |
| checkout | customize | “Upstream module did not complete: customize”（出自服务器摘要） |
| ig-drafts | content-library | “Upstream module did not complete: content-library”（出自服务器摘要） |
| payments | customize | “Upstream module did not complete: customize”（出自服务器摘要） |
| admin | customize | “Upstream module did not complete: customize”（出自服务器摘要） |
| seo-geo | content-library | “Upstream module did not complete: content-library”（出自服务器摘要） |
| visual-fx | storefront | “Upstream module did not complete: storefront”（出自服务器摘要） |
| rice-points | customize | “Upstream module did not complete: customize”（出自服务器摘要） |
| template-final | customize | “Upstream module did not complete: customize”（出自服务器摘要） |

</details>

<details><summary>其余自行记录的小决定</summary>

三个分支共记录 9 条实现或测试决定，台账归类待核对。

- `storefront` 缺价格档时展示示例价，大陆区缺值时按 6.7 折算并取整。
- `storefront` 缺联系方式或服务时间配置时展示「待配置」。
- `storefront` 的自动化价格样例放在板块测试夹具内。
- `storefront` 追加留言表，Web 角色仅获插入权限，行级策略限定为服务端系统身份。
- `customize` 用锁定的合成图和本地确定性滤镜做原型，效果留待人工目检。
- `customize` 默认关闭上传审核，HEIC 转换失败时提示改传 JPEG 或 PNG。
- `customize` 的自动验收使用测试适配器，Blob 沙箱及大陆中转验证留在人工窗口。
- `content-library` 的存档验收使用合成数据，输出固定在 `local/meme-archive/`。
- `content-library` 等地基契约就绪后推进样图库和文案库，交付开关保持关闭。

</details>
