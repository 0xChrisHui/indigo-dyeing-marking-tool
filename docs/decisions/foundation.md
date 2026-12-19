# Foundation 决策记录

## 全站按钮统一为胶囊形，地区与语言菜单改为悬浮弹出层

受保护路径（`src/app/globals.css`、`src/features/foundation/`），经维护者口头授权修改，范围仅限下列内容。

### 按钮统一为胶囊形

- **原因：** 首页图库的"生成定制预览"已是胶囊，其他页面仍是 0.3rem 直角，同一站点出现两种按钮外形。
- **范围：** `globals.css` 的 `.button` 圆角改为 `9999px`。颜色、`min-block-size: 44px`、primary 与 outline 两种变体不变；`src/components/ui/button.tsx` 的接口未动。检查了定制、联系、结账、订单查询、商品详情页的桌面与手机截图，按钮在窄容器内未断裂，与输入框上下排列时观感一致。管理后台页面本地需要登录，没有逐页目检。

### 地区与语言菜单改为悬浮弹出层

- **原因：** 原先展开 `<details>` 会把整个顶部栏撑高，表单纵向堆叠，页面内容随之下移；原生选择框 48px 高、直角、默认箭头，与站点气质不协调。
- **做法：**
  - 面板改为相对触发器绝对定位的弹出层（`inset-inline-start`，RTL 自动镜像），圆角 0.9rem、1px 细边框、单层柔和阴影，`z-index: 50`。展开前后 header 高度不变，页面内容不位移。宽度 19rem；视口 48rem 以下改为贴满导航可用宽度（左右各留 1rem），不溢出。
  - 触发器仍是 `<summary>`：地球图标、小号说明文字（沿用 `region` 文案）、当前"地区代码 · 语言"、旋转箭头，胶囊外形与 cn 的"简体/繁體"按钮一致。
  - 点击面板外部、焦点移出菜单、按 Esc 都会关闭，Esc 后焦点回到 summary。提交表单后页面跳转，菜单自然关闭。
  - 选择框用 CSS 美化（`appearance: none`、0.6rem 圆角、遮罩自绘箭头，颜色取 `--muted-foreground`，箭头在 `inset-inline-end`）。字段为小号灰色标签加下方控件，"应用"按钮撑满面板底部。
  - 导航链接补 `min-block-size: 44px` 并垂直居中，与触发器、cn 切换按钮对齐。
- **保留 `<details>` 与原生 `<select>` 的理由：** 锁定验收先点击文案为"Region and language"的元素再对该名称的 combobox 做 `selectOption`，依赖 details/summary 展开语义和原生 select。原生 select 同时保留键盘、读屏与手机原生选择器。
- **文案：** 新增 `regionField`（"地区"）和 `regions`（六个区域名称），五种语言补齐，`corepack pnpm messages --check` 通过。地区选择框的可访问名称仍是 `region`（"Region and language"），通过 `aria-label` 保持，可见标签为更短的"地区"。西语、阿语的区域名称由工程侧撰写，待母语审阅。
- **颜色：** 只用语义变量（`--surface`、`--border`、`--foreground`、`--muted`、`--muted-foreground`、`--primary`）；面板边框和阴影用 `color-mix` 从这些变量派生，没有新增色值、依赖或字体。
