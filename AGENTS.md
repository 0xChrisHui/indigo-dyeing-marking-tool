# 项目任务规则

- 用 Node 24.13 及以上的 24.x 版本和 package.json 固定的 Corepack pnpm。
- 用 timeout 40m corepack pnpm verify、corepack pnpm secrets 验证工作树。
- 按附录 B 与 docs/plan.md 执行；依据 docs/modules.json 判断板块归属。
- 做 /me 页面前读 docs/rtl/，按竖屏和横屏两类视口检验页面。
- 新工作树用 .ai/bin/setup-worktree.sh，遇缺配置只报告变量名。
- 遵守 .github/protected-paths.txt；地基安装前同时核对 stage0/github/protected-paths.txt。
- 只在所属板块逐字列出共享入口且唯一拥有时改该入口。
- 将板块迁移作为 schema 相对的追加 SQL，带行级权限、策略、最小授权及类型验证。
- 保留锁定验收路径、示例图、状态清单和依赖锁文件；用 e2e/features/ 添加板块用例。
- 用可访问名称和角色定位 UI；检查控制台异常、对比度和移动端溢出。
- 用模拟服务与合成数据跑自动验证；仅让人工窗口的沙箱使用对应外部服务。
- 先用禁用词检查样图生成提示词。
- 将 meme 原图与存档数据留在 Git 追踪路径之外。
- 只标记删除数据请求，把物理删除留给维护者。
- 将账号、令牌、真实域名、IP 和聊天 ID 留在受控环境；报告仅记名称与脱敏编号。
- 将开通、升级、付款、超预算、真实资金、主网、生产操作、破坏性迁移、外发、公开、权限、凭据和变更既定答案交给维护者。
- 将共享守卫、CI、规则集和验收标准的变更交给维护者和专门审查。
- 在 verify、CI、审查、合并冲突合计三次返修仍失败时暂停该板块并记录证据。
- 用 module/<id> 或 fix/<id>-<序号> 向 integration 提板块 PR，同一板块串行返修。
- 在 PR 记录完成内容、决策、需要地基变更和卡点；由工作流核对确切提交号。
- 只翻本板块交付开关，并在锁定行为实际通过后由 false 改为 true。
- 由维护者审核并合入 main；板块 PR 用 squash，main 用 merge commit。
- 保持 stage-0 草稿状态，把 E2、E3 和工作流安装交给维护者。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
