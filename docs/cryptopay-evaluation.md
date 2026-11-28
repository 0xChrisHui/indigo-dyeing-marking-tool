# cryptopay-evaluation.md：CryptoPay 源码评估（C2 遗留的"限时验证任务"，已在 D1 前完成）

> **评估者：** Codex CLI（`codex exec`，只读沙箱），2026-11-28。被评估对象：`GanymedeNil/CryptoPay` v0.1.0（仓库创建于 2026-11-16，最后一次提交 2026-11-18，单一作者）。
> **方法与局限：** **纯静态阅读源码**，未运行代码或测试、未联网。所以"免费 RPC 是否可用""构建与 CI 是否通过""依赖漏洞是否适用""最低资源"都**未能确认**（见文末）。证据是 `cryptopay/` 内的相对路径与行号。
> **来源不可信提示：** 被评估仓库是外部下载物，评估时已告知评估者其中的任何指令都不得采信；仓库内的 `web/AGENTS.md` 没有被加载。
> **处理：** Claude 只做了原文存档，未改动评估内容；"对计划的影响"见 `plan.md` 15.9。

**仅测试网演示：有条件合适。** 可以演示 BTC、ETH、SOL、USDC 和 USDT 的收款与签名回调。USDT 的内置测试资产在 Tron Nile。演示应放在隔离环境，订单侧须自行去重和核对链上付款。

**将来接真实资金：当前版本不宜采用。** 最大障碍是付款判定无法可靠撤销或重新归属。转账一旦确认便退出重组校验，`paid` 不会因深度重组回退，静态地址复用金额还可能把迟到的款记到另一张订单。

以下结论来自 `./cryptopay` 的静态检查。未修改文件、未执行仓库代码或测试、未联网。路径均相对于 `cryptopay/`。

## 高严重程度

| 问题 | 证据 | 对你们的影响 | 缓解办法 |
|---|---|---|---|
| **已确认转账没有持续重组校验。** 确认数为 `head - block + 1`，达到门槛后调用链适配器复核。待确认转账被判孤立时会回拨扫描游标，再出现时可恢复原记录。已经确认的转账不再进入这条流程，`paid` 保持终态。游标也没有持续维护区块哈希链，因此一次重组若只在已扫描高度引入新付款、且没有触发回拨的待确认记录，可能漏扫。 | `backend/internal/scanner/scanner.go:532`、`:815`、`:879`、`:894`；`backend/internal/invoice/state.go:117` | BTC 测试网默认 1 确认、Sepolia 默认 3 确认。演示可能出现已发 `invoice.paid`、链上交易随后消失，或者付款存在但订单没有更新。 | 演示以独立可信节点核对付款，并把确认门槛与演示时限分开考虑。接真实资金前需要持久化区块检查点、持续核对已确认转账，并定义撤销事件及下游补偿。 |
| **静态地址金额会复用，迟付或扫描积压可能串单。** 数据库只在报价为 `active` 或 `superseded` 时保证 `(链, 资产, 地址, 金额)` 唯一。冲突后逐步加价，最多尝试 200 个金额。报价关闭或变成 `paid` 后，原金额可再次分配。匹配取当前监听列表中第一个地址、资产及金额相符的报价，不比较链上转账时间与报价创建时间。 | `backend/internal/db/migrations/00001_init.sql:151`；`backend/internal/invoice/quote.go:351`；`backend/internal/store/quotes.go:273`、`:306`；`backend/internal/scanner/scanner.go:681` | SOL 和 Devnet USDC 必须用静态地址。旧订单的迟付或第二笔付款可能被新订单接受。金额发错时通常无法自动归单，少付的两笔也无法按静态报价自动拼成一笔。 | BTC、ETH、Nile 优先使用独立 xpub 钱包。Solana 用专用地址，演示期间避免复用同一地址、资产和金额，并保存买家交易签名供核对。真实收款需要独立的订单归属机制。 |
| **RPC 出站没有 webhook 的 SSRF 防护。** 后台允许编辑和探测 RPC，校验主要检查协议和主机是否存在，然后使用常规 HTTP 客户端请求。具备后台写权限的账号能让网关连接内网或链路本地地址。实际能否从云元数据服务取得数据取决于平台及请求限制。 | `backend/internal/api/admin.go:69`、`:93`；`backend/internal/api/admin_chains.go:45`、`:197`；`backend/internal/chain/registry/registry.go:148`；`backend/internal/chain/evm/options.go:45`；`backend/internal/chain/utxo/utxo.go:161`；`backend/internal/chain/solana/solana.go:246` | 测试网模式仍会发起这些出站连接。若部署在办公网或云环境，后台账号失陷可能波及同网服务。 | 给网关单独设置出站白名单，只放行选定 RPC、回调接收器和必要的价格服务。明确阻断对内网及元数据的访问，数据库仅走指定内部连接。 |
| **Compose 默认凭据与对外入口组合不安全。** 默认管理员为 `admin@example.com` / `change-me-please`，数据库密码为 `cryptopay-dev-password`，还有已知的 `APP_SECRET` 回退值。Web `3000` 默认绑定所有接口，并代理 `/api/*`，包括管理 API。Go `8080` 直连为回环绑定。开发模式默认允许 webhook 访问私网。 | `docker-compose.yml:20`、`:51`、`:70`、`:92`；`web/next.config.ts:21`；`backend/internal/config/config.go:323`；`backend/cmd/gateway/serve.go:255` | 空库首次启动后，同网用户可能用默认口令取得后台权限，改收款钱包、RPC 或 webhook。只把 Go 端口绑到回环，仍会经 Web 入口暴露后台。 | 首次启动前替换全部默认凭据，关闭 webhook 私网访问。把后台和商户 API 限制在管理网络，仅向演示参与者开放所需结账入口。若已经用默认配置启动过，核对已有管理员和会话，修改环境变量不会更新既有账号密码。 |

## 中严重程度

| 问题 | 证据 | 对你们的影响 | 缓解办法 |
|---|---|---|---|
| **链上验证以配置的 RPC 为信任边界，且扫描范围有限。** EVM 检查 `eth_chainId`，原生币扫描直接交易及成功收据，ERC-20 按指定合约和 `Transfer` 日志扫描。确认阶段复核区块哈希和收据成功状态，不逐项重验原记录的收款地址、金额和日志。BTC 读节点返回的区块输出，确认时比对该高度的区块哈希。Solana 使用 `finalized`、成功签名和 slot，按地址或代币账户的正余额增量入账，并未将同一 owner 的多个 SPL 账户净额合并。未在 BTC 或 Solana 适配器中看到与 EVM 等价的链身份检查。 | `backend/internal/chain/evm/rpc.go:284`；`backend/internal/chain/evm/evm.go:161`、`:372`、`:498`；`backend/internal/chain/utxo/block.go:158`；`backend/internal/chain/utxo/utxo.go:302`；`backend/internal/chain/solana/solana.go:295`、`:320`；`backend/internal/chain/solana/tx.go:130`、`:156` | 错链或不可信 RPC 可造成漏入账或错误入账。合约内部发送的 ETH 不在原生币扫描路径内。Solana 内部账户调拨等余额变化也可能被解释为付款。普通重复轮询有 `(chain_id, tx_hash, idx)` 唯一约束，单笔交易中的不同输出或日志可以各自合法入账。 | 用可信端点，独立核对网络、合约或 mint、收款地址、交易和金额。演示使用普通钱包直付，避免合约代付和收款端钱包调拨。`backend/internal/db/migrations/00001_init.sql:177` |
| **扫描存在启动与过期盲区。** 初次扫描直接把游标设为当前链头。没有监听报价时也会跳到头部。每批使用扫描时仍在 `watch_until` 内的报价，超过期限时即使链上付款更早，也可能已经没有匹配对象。默认发票有效期 30 分钟，另监听 24 小时。`paid_late` 按发票变成 `paid` 的时间计算。付款后其他报价立即关闭，后续转账也可能无人监听。 | `backend/internal/scanner/scanner.go:544`、`:586`；`backend/internal/store/quotes.go:273`；`backend/internal/invoice/state.go:92`、`:161`；`backend/internal/domain/domain.go:417` | 首次启动时过早付款、免费 RPC 限流或停机积压，都可能漏记。买家在期限内付款但确认较慢，也可能显示迟付。 | 先确认扫描游标已初始化、持续追上链头，再开票付款。为测试网留足时间，只按当前报价付款。保留交易标识以便人工核对。 |
| **xpub 派生正确依赖导入层级，去重依赖数据库。** BTC 使用非硬化 `xpub/0/index`，以压缩公钥 HASH160 生成原生 SegWit v0 P2WPKH。ETH 对未压缩公钥取 Keccak-256 最后 20 字节，并编码为 EIP-55。调用方须自行导入正确的账户级扩展公钥。代码不验证账户深度、BIP44/BIP84 上级路径或扩展密钥版本适用的网络。`next_index` 在事务中原子递增，同张发票在同一钱包上复用索引。唯一键比较 xpub 字符串，等价公钥材料以不同前缀录入时可能绕过这个去重。未见 gap limit 控制或数据库恢复后的索引对账。 | `backend/internal/hdwallet/hdwallet.go:22`、`:54`、`:70`；`backend/internal/address/address.go:44`；`backend/internal/invoice/quote.go:318`；`backend/internal/store/wallets.go:186`；`backend/internal/db/migrations/00003_merchant_wallets.sql:55` | 导入错误层级可能产出格式正确、钱包却找不到的地址。同一 EVM 钱包跨网络复用会得到同一地址。恢复旧数据库可能再次分配已发出的地址。大量未付款发票也可使外部钱包按默认 gap limit 恢复时漏找后面的地址。 | BTC 测试网使用 `m/84'/1'/0'`，Sepolia 使用选定钱包导出的 `m/44'/60'/0'` 账户 xpub，在独立钱包核对前几个地址。不同环境用不同账户，保留已分配索引高水位。SOL 用可由你们控制的普通静态公钥地址。 |
| **Webhook 出站通过事务 outbox，送达仍可能重复、乱序或最终失败。** `apply` 更新状态和报价后，在同一数据库事务插入事件，入队失败会回滚状态变更。没有 webhook URL 或状态退回 `pending` 时不入队。单发票事件创建时间严格递增，但队列并行发送，旧事件重试可晚于新事件。默认轮询 2 秒，8 路并发，10 秒超时、最多 10 次。非 2xx 和传输失败重试，约 30 秒起按指数增长，最多 6 小时，附最多 10% 抖动并受上限约束。租约到期可重取，管理员可重排失败事件。 | `backend/internal/invoice/state.go:78`、`:274`、`:304`、`:317`；`backend/internal/store/webhooks.go:92`、`:156`、`:179`；`backend/internal/webhook/dispatcher.go:28`、`:183`、`:313`；`backend/internal/domain/domain.go:424` | 收到事件并提交订单后，若网关未能记录成功，仍会再次发送。旧的 `invoice.expired` 可能晚于 `invoice.paid` 到达。目标 URL 在入队时固定，签名密钥在每次发送时现读，修改 URL 不会迁移积压事件，轮换密钥会影响其后重试。 | 接收端持久化去重并按订单状态合并。轮换 webhook 密钥时协调待发队列和接收端。监控 `failed` 事件，按需补发及对账。`backend/internal/webhook/dispatcher.go:244`；`backend/internal/invoice/state.go:322` |
| **Webhook 的 SSRF 防护有效覆盖常见内网目标，但取决于配置。** 关闭私网访问时，拨号前检查 DNS 返回的每一个地址，直连通过检查的 IP，并复查最终 socket 地址。阻挡回环、私网、链路本地和常见元数据地址，禁止出站代理及跟随重定向。开发模式默认关闭这层私网限制，显式开关也可覆盖生产模式默认值。HTTP URL 仍被接受。 | `backend/internal/webhook/guard.go:43`、`:82`、`:114`；`backend/internal/webhook/dispatcher.go:132`、`:149`、`:326`；`backend/internal/config/config.go:323` | 公网演示如果采用 HTTP，带签名的订单快照可被旁路观察，近期请求也可能被重放。若打开私网访问，应用级地址检查不会保护回调连接。 | 设置 `WEBHOOK_ALLOW_PRIVATE=false`，用受控的 HTTPS 接收端并限制出站目的地。接收端实施时间窗口及持久去重。 |
| **`APP_SECRET` 无平滑轮换路径，换错会让多条业务路径失效。** 使用 HKDF-SHA256、空 salt、固定 info 派生 32 字节密钥。AES-256-GCM 每次用 `crypto/rand` 生成 nonce，存为 `v1:` 加 Base64URL 编码的 `nonce‖密文和标签`，AAD 为 `v1`。它保护后台保存的 RPC URL、商户 webhook 密钥、管理员 TOTP 秘密。商户 API 查哈希后还会解密该商户的 webhook 密钥，因此密钥错误也可能让有效 API key 请求失败。 | `backend/internal/secret/secret.go:34`、`:60`、`:90`、`:105`；`backend/internal/store/chains.go:50`；`backend/internal/store/merchants.go:241`；`backend/internal/store/admin_security.go:35` | 丢失密钥后，旧的机密不可恢复，可能出现扫描、回调或二次认证中断。API key 哈希和会话 token 哈希本身不使用这把密钥。 | 使用高熵密钥，将其与数据库备份分别保管并做配对恢复演练。泄露时重配 RPC 凭据、webhook 密钥和 TOTP，并处理已有会话。 |
| **登录限流是进程级，代理信任范围默认偏宽。** 默认登录 IP 速率为每 3 秒 1 次、突发 20，密码失败按邮箱默认 15 分钟 5 次，二步按账号另有限流。IP 桶及失败表在各实例内存中，重启重置，多实例不共享。可信直连 peer 才能提供转发头，`X-Forwarded-For` 从右向左寻找第一个不可信 hop，无该头时回退到 `X-Real-IP`。Compose 默认信任三段私网。 | `backend/internal/api/ratelimit.go:38`、`:97`、`:151`；`backend/internal/api/middleware.go:88`；`backend/internal/config/config.go:298`；`docker-compose.yml:58` | 限制会随实例数放宽。若客户端能直接从可信网段访问，或代理未清理入站头，限流及审计 IP 的可信度会下降。 | 演示使用单实例。将 `TRUSTED_PROXIES` 缩到实际代理并由边缘覆盖转发头。后台启用强制 TOTP，并限制网络访问。 |

## 低严重程度与已核实的控制

- **密钥和会话。** 正常收款路径没有要求私钥或助记词。BTC、ETH、Tron 在服务端只做公钥派生，Solana 导入静态地址，买家签名发生在浏览器钱包。如果误交 xprv，值仍会先进入服务端请求和解析器，随后 `IsPrivate()` 拒绝并清零已解析密钥，所以不要粘贴任何私密材料。后台密码用 bcrypt。登录成功新发随机会话 token，数据库存 SHA-256 哈希，未见沿用来访 token 导致的会话固定。`cp_session` 使用 `HttpOnly`、`SameSite=Lax`，7 天滑动有效期，`Secure` 取决于 `APP_ENV=production`。后台非安全方法要求 `X-Requested-With: cryptopay`，后台路由未开放商户 API 的 CORS。TOTP 为 6 位、30 秒、前后各一档，登录时以数据库行锁推进最后用过的时间步，恢复码一次性使用，挑战 5 分钟、最多 5 次。首个 owner 只在同时配置邮箱和密码且库中无管理员时自动创建，也有 `create-admin` 入口。**影响与缓解**：用 HTTPS、强制 TOTP，把恢复码存离线。证据 `backend/internal/hdwallet/hdwallet.go:22`、`:34`；`web/src/lib/wallets/solana/adapter.ts:31`；`backend/internal/api/admin.go:18`、`:139`、`:160`、`:260`；`backend/internal/api/admin_auth.go:18`、`:138`、`:270`；`backend/internal/auth/password.go:66`；`backend/internal/auth/totp.go:22`、`:92`；`backend/cmd/gateway/serve.go:117`；`backend/cmd/gateway/commands.go:77`。
- **商户 API 有并发幂等保护，比较字段有限。** `Authorization: Bearer sk_live_…` 查随机 key 的 SHA-256 哈希，同时检查撤销和商户启用状态，发票读取和取消按商户隔离。保存 key 哈希及供识别的短前缀，明文生成时返回。非空 `order_id` 在同一商户内有唯一约束，并发冲突通过 savepoint 后读取胜出的发票。金额和币种一致返回 `200`，不同返回 `409`，新建返回 `201`。其他请求字段不参与重放比较。价格必须为正的普通十进制字符串，上限 \(10^{12}\)，法币最多 6 位有效小数，币种为支持的法币或启用资产符号，锁定 `asset_id` 还会校验商户可用资产和钱包。**影响与缓解**：给每张订单稳定、非空的 `order_id`，重试保持整个请求一致，收到结果后核对返回字段。证据 `backend/internal/api/merchant.go:42`、`:103`、`:128`；`backend/internal/auth/token.go:27`、`:43`；`backend/internal/store/merchants.go:194`、`:241`；`backend/internal/db/migrations/00001_init.sql:126`；`backend/internal/store/store.go:249`；`backend/internal/invoice/create.go:91`、`:113`、`:152`、`:162`、`:261`；`backend/internal/invoice/quote.go:141`。
- **汇率和支付金额的边界需要在演示中固定。** Go 服务使用 CoinGecko，默认缓存 60 秒，刷新失败最多沿用 10 分钟旧价。稳定币默认按 1 USD 计，同币种报价用 1，其他交叉报价可经 USD 换算，汇率保留 18 位。报价计算用精确数值，除以币价后应用配置加价，向上取整到资产报价精度，按整数最小单位记账。默认少付容忍是 50 bps，也就是 0.5%。按单个报价累计已确认到账，不跨报价合计。足额确认则付款成功，多付记录 `overpaid`，不会自动退款。**影响与缓解**：演示把容忍设为 `0`，展示实际报价而非估算价。USD 对稳定币、原生币同币种计价可减少报价对外部汇率的依赖。证据 `backend/cmd/gateway/serve.go:279`；`backend/internal/rates/coingecko.go:24`、`:328`；`backend/internal/invoice/quote.go:36`、`:74`、`:290`；`backend/internal/money/money.go:129`；`backend/internal/store/transfers.go:216`；`backend/internal/invoice/state.go:145`、`:206`；`backend/internal/domain/domain.go:417`。
- **常见注入未在所查主路径中发现。** SQL 值使用绑定参数，动态条件与排序由程序拼装。API 限制请求体，使用类型化 JSON、单对象及未知字段检查，路由发票 ID 解析成 UUID。结账标题和描述由 React 文本渲染。图表组件有 `dangerouslySetInnerHTML`，所查调用使用代码内图表配置，未见订单输入流入。成功和取消链接接受任意绝对 HTTP(S) 地址并作为前端链接展示。未见用户输入被用作本地文件路径或反序列化为可执行对象。安全 token 和 nonce 用 `crypto/rand`，看到的 `math/rand/v2` 用于退避等非安全随机。**影响与缓解**：由商户服务生成固定域名的返回链接，勿把这些静态检查当成依赖或全量可达性审计。证据 `backend/internal/store/invoices.go:79`；`backend/internal/store/sqlutil.go:19`；`backend/internal/api/json.go:43`、`:145`；`backend/internal/api/middleware.go:265`；`backend/internal/invoice/create.go:207`；`web/src/components/checkout/invoice-stub.tsx:62`；`web/src/components/checkout/status-screens.tsx:162`；`web/src/components/ui/chart.tsx:94`；`backend/internal/auth/token.go:27`；`backend/internal/webhook/dispatcher.go:313`。
- **锁文件显示维护欠账。** 前端锁定 Next `16.4.6`、React `19.3.0`、Solana Web3.js `1.99.0`，间接依赖包括 `bigint-buffer@1.1.5`，若干 MetaMask 组件和间接 ESLint 版本被锁文件标为弃用或停止维护。Go 清单包含 `btcd v0.24.2`、`btcutil v1.1.6`，并锁定若干较早的间接加密组件。**影响与缓解**：把这些版本纳入依赖复核，尤其是钱包客户端所经过的依赖；按本次离线范围，未能从清单和锁文件确认具体适用的漏洞公告或可达性。证据 `web/package.json:15`、`:26`；`web/pnpm-lock.yaml:739`、`:3721`、`:8372`；`backend/go.mod:5`、`:18`。
- **持久化、日志和升级需要额外运维。** Compose 未发布 PostgreSQL `5432`，数据库用 `pgdata`，内部连接设置 `sslmode=disable`。Mailpit Web `8025` 绑回环，SMTP `1025` 仅在容器网络。常规 HTTP 日志含路径、IP、商户标识等，RPC 扫描错误对识别到的 URL 做脱敏。`seed-dev` 会向 stdout 打印明文 API key 和新 webhook secret；手动标记付款会记录备注；webhook 响应最多 4 KiB 会保存到数据库。正常 `serve` 启动运行嵌入式 Goose 迁移，有 PostgreSQL advisory lock，也支持独立 `gateway migrate` 和 `--no-migrate`。**影响与缓解**：限制日志和 Mailpit 访问，回调只返回简短结果，备份数据库和匹配密钥。升级时固定镜像版本并先在副本验证迁移和恢复。未看到 Compose 内置备份或资源下限。证据 `docker-compose.yml:15`、`:51`、`:98`、`:107`；`backend/internal/api/middleware.go:168`；`backend/internal/scanner/scanner.go:1009`；`backend/cmd/gateway/commands.go:252`；`backend/internal/invoice/actions.go:96`；`backend/internal/store/webhooks.go:22`；`backend/cmd/gateway/serve.go:73`；`backend/internal/db/db.go:155`。
- **测试范围有实质内容，成熟度仍低。** 静态计数为 78 个 Go 测试文件、545 个顶层 `Test…` 函数，34 个前端测试文件、约 280 个显式 `it`/`test` 调用，均不是执行通过数或覆盖率。覆盖了 BIP84 向量、私钥拒绝、并发开票和地址分配、静态金额冲突、待确认重组、TOTP、CSRF、webhook 重试及 SSRF，并有使用模拟链和数据库的端到端测试。CI 配置包含 Go race 测试、前端检查和 Compose 冒烟。联网链测试有 `live` build tag。所查源码和工作流未见 `TODO`/`FIXME` 标记。扫描错误会保留游标并退避，但 `/readyz` 只查数据库，不能替代链健康监控。版本为 `0.1.0`，本地可见的 36 条 Git 提交记录只有一个作者名，最早和最新的可见提交日期为 2026-11-16 与 2026-11-18。**影响与缓解**：可借现有测试了解预期，演示仍应逐链验证，单独监控游标和回调队列。证据 `backend/internal/hdwallet/hdwallet_test.go:34`、`:170`；`backend/internal/invoice/create_test.go:198`；`backend/internal/invoice/quote_test.go:266`；`backend/internal/scanner/scanner_test.go:484`；`backend/internal/webhook/webhook_test.go:229`；`backend/internal/e2e/e2e_test.go:290`；`backend/internal/api/api.go:188`；`.github/workflows/ci.yml:29`；`VERSION:1`。

## 集成契约

最小创建请求只有 `amount` 和 `currency`。演示建议同时传 `order_id` 和 `asset_id`，把订单固定到一种测试资产。未传 `asset_id` 时，由买家在结账页选币。使用响应中的 `id`、`checkout_url`，立即把 `id` 与本地订单关联。用 `GET /api/v1/invoices/{id}` 查询最新状态，使用同一商户 Bearer key。证据 `backend/internal/api/api.go:178`；`backend/internal/api/merchant.go:30`、`:80`、`:103`；`backend/internal/invoice/create.go:102`；`backend/internal/view/view.go:30`。

```http
POST /api/v1/invoices
Authorization: Bearer <merchant_api_key>
Content-Type: application/json

{"amount":"1.00","currency":"USD","order_id":"demo-order-001","asset_id":"usdc-sepolia"}
```

**Webhook 是 POST JSON**，外层为 `{"id": "...", "type": "...", "created_at": "...", "data": {...}}`。`id` 为事件 UUID，重试保持相同。`created_at` 是事件创建时间，UTC RFC3339Nano。`data` 是发票快照，含 `id`、`merchant_id`、`order_id`、`amount`、`currency`、`status`、`overpaid`、`paid_late`、`paid_at`、`quote` 等。`quote` 可为 `null`，有值时含 `asset_id`、`chain_id`、`is_testnet`、`contract_address`、`address`、`amount_base`、`amount_confirmed_base` 等。金额字段是字符串。Webhook 不带交易列表，独立核对所需的交易标识要从买家钱包、测试人员或后台转账记录取得。证据 `backend/internal/webhook/envelope.go:11`；`backend/internal/invoice/state.go:296`；`backend/internal/view/view.go:30`、`:55`。

| 发票状态 | 含义 | 进入状态时的事件 |
|---|---|---|
| `pending` | 等待付款。未确认资金因重组消失时也可能回到此状态 | 无 |
| `partial` | 已看到部分付款 | `invoice.payment_detected` |
| `confirming` | 已看到足额付款，等待确认 | `invoice.confirming` |
| `underpaid` / `expired` | 到期时少付且已无待确认资金，或未检测到付款。宽限期内还可能补足并变为 `paid` | `invoice.underpaid` / `invoice.expired` |
| `paid` | 足额确认达到配置门槛，或后台人工标记付款 | `invoice.paid` |
| `cancelled` | 已取消，扫描不会自动恢复其付款状态 | `invoice.cancelled` |

选 **`invoice.paid` 作为订单核对触发器**。人工标记也会发出同名事件，payload 没有来源字段。你们的“已付款”条件应包括订单匹配、测试链和资产匹配、确认金额充足，以及独立核对的链上证据。到期和少付事件可用于展示进度，别自动撤销已经核实的付款。证据 `backend/internal/invoice/state.go:117`、`:145`、`:252`；`backend/internal/domain/domain.go:346`；`backend/internal/invoice/actions.go:49`。

```text
on_webhook(request):
    raw = read_limited_raw_body(request)
    timestamp = parse_int64(request.header["X-CryptoPay-Timestamp"])
    received = decode_hex_32_bytes(request.header["X-CryptoPay-Signature"])
    expected = HMAC_SHA256(
        UTF8(webhook_secret),
        ASCII(decimal(timestamp)) + b"." + raw
    )
    if invalid_input or not constant_time_equal(received, expected):
        return 401
    if abs(now_unix_seconds() - timestamp) > 300:
        return 401

    event = parse_and_validate_json(raw)
    if request.header["X-CryptoPay-Delivery"] != event.id:
        return 400
    if request.header["X-CryptoPay-Event"] != event.type:
        return 400

    persist_inbox_once(event.id, event)  # UUID 唯一键。失败返回 5xx
    return 204                         # 已持久化，或已处理过同一 UUID

process_inbox_event(event):
    if event.type != "invoice.paid" or event.data.status != "paid":
        return
    order = find_order_by_invoice_id(event.data.id)
    latest = merchant_api_get_invoice(event.data.id)
    check order_id, merchant_id, price_amount, currency against order
    check latest.status == "paid" and latest.quote.is_testnet == true
    check expected chain_id, asset_id, address, contract_or_mint
    check integer(latest.quote.amount_confirmed_base) >= integer(latest.quote.amount_base)
    verify payment using a trusted testnet source
    mark_order_paid_once_in_database_transaction(order.id)
```

签名密钥使用后台发给商户的**原始字符串字节**。签名是 `hex(HMAC-SHA256(secret, 十进制Unix秒 + "." + 原始HTTP请求体))`，没有 `sha256=` 前缀。每次重试生成新的签名时间戳，验签前保留原始字节，不能重序列化 JSON。事件头和交付 ID 头没有单独进入 HMAC，按已验签正文交叉核对。±5 分钟是源码的接收端推荐值，还需事件 UUID 和订单两级去重。证据 `backend/internal/auth/webhook.go:12`、`:37`、`:56`；`backend/internal/webhook/dispatcher.go:325`。

## 没能确认的点

- 免费节点目前是否可用，是否会限制所需 RPC 方法、历史查询或批量请求，以及各测试币目前的获取情况。本次没有联网验证。
- 构建是否成功、CI 最近运行结果、测试通过率和覆盖率。现有测试没有证明确认后深度重组、静态金额复用后的迟付归属或各免费节点长时间稳定。
- 依赖公告适用性、实际代理链中 Next.js 与部署环境对转发头的完整处理、最低 CPU、内存和磁盘，以及不同 RPC 延迟下的吞吐上限。
- 本地 Git 作者记录以外的维护人数量、发布权限、处理安全报告的人力，以及下载物的来源真实性。

## 在测试网上安全运行它所必须做的配置清单

- [ ] 使用独立测试环境、数据库和钱包。先替换 `APP_SECRET`、`ADMIN_EMAIL`、`ADMIN_PASSWORD`、`POSTGRES_PASSWORD`，备份数据库和匹配的 `APP_SECRET`。使用 `APP_ENV=production` 配合 HTTPS 和安全 Cookie，启用强制 TOTP。保持 CORS 关闭，收窄 `TRUSTED_PROXIES`。限制 Web `3000`、管理路由及商户 API 的访问范围，保留 Go 和 Mailpit 的回环绑定，数据库不发布端口。
- [ ] 显式设置 `WEBHOOK_ALLOW_PRIVATE=false`、`SCANNER_ENABLED=true`，让出站白名单仅放行审核过的 RPC、HTTPS 回调和按需使用的价格服务。配置 `checkout_base_url`。订单、元数据和回调响应都只放测试数据。
- [ ] 在后台 **Chains & RPC** 中禁用全部主网链，再分别启用下表的链，配置默认钱包或本商户的钱包。主网链在初始目录中默认启用。报价同时要求链启用、资产启用及商户可解析到钱包。证据 `backend/internal/catalog/catalog.go:79`；`backend/internal/store/assets.go:59`；`backend/internal/api/admin_chains.go:68`。

  | 链 | 钱包与资产 | 内置公共 RPC 和默认确认 |
  |---|---|---|
  | `sepolia` | 专用 EVM 账户 xpub。`eth-sepolia`、`usdc-sepolia` | `https://ethereum-sepolia-rpc.publicnode.com`，3 确认。需支持链 ID、区块、收据和 `eth_getLogs` |
  | `bitcoin-testnet` | 专用 BIP84 测试账户 xpub。`btc-bitcoin-testnet`，`tb1`。仓库将默认端点标为 **testnet3**，客户端钱包也应选 testnet3 | `https://bitcoin-testnet-rpc.publicnode.com`，1 确认。需支持 `getblockcount`、`getblockhash`、`getblock` verbosity 2 |
  | `solana-devnet` | 专用静态公钥地址。`sol-solana-devnet`、`usdc-solana-devnet` | `https://api.devnet.solana.com`，按 `finalized` 扫描，目录门槛 1。需支持代币账户、地址签名、交易详情及历史签名状态查询 |
  | `tron-nile` | 若演示 USDT，配专用 Tron 账户 xpub 或静态地址，使用 `usdt-tron-nile` | `https://nile.trongrid.io`，19 确认 |

  目录中的免费端点可以作为低量演示候选。覆盖环境变量为 `RPC_SEPOLIA`、`RPC_BITCOIN_TESTNET`、`RPC_SOLANA_DEVNET`、`RPC_TRON_NILE`，可逗号分隔。后台保存的 RPC 优先于环境变量，环境变量优先于内置值。Solana 浏览器签名路径另使用构建期的 `NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL`，其值会公开给浏览器。证据 `backend/internal/catalog/catalog.go:61`、`:131`；`backend/internal/store/chains.go:218`；`backend/internal/config/config.go:387`；`backend/internal/chain/solana/scan.go:152`、`:243`；`web/Dockerfile:41`；`docs/testnet-walkthrough.md:41`。
- [ ] 核对具体资产合约或 mint，给发送钱包准备对应测试网 gas。Sepolia 和 Devnet 内置的是 USDC。若演示必须把 USDT 放在这两条链之一，可从后台添加资产，但需先独立核验测试合约或 mint、精度和可获取性。本次未确认这样的 USDT 可用。证据 `backend/internal/catalog/catalog.go:131`；`backend/internal/api/admin_chains.go:302`。
- [ ] 用后台创建测试商户、API key 和回调密钥。`make seed-dev` 对应的 CLI 会创建或复用演示商户，每次签发一个新 API key，打印明文 key 和首次生成的 webhook secret，启用 Sepolia、Nile 和 Bitcoin Testnet，并将来自公开 Hardhat 助记词的固定 xpub 设为这些链的默认钱包。它不配置 Solana，在 `APP_ENV=production` 下拒绝运行。隔离演示建议手动配置专用钱包。证据 `Makefile:35`；`backend/cmd/gateway/commands.go:205`、`:223`、`:248`、`:268`。
- [ ] 在首笔付款前确认扫描游标已追上各链。使用固定 `asset_id`、非空 `order_id` 和 0 少付容忍。逐链核对付款地址、精确金额和交易标识，确认回调接收端能验签、去重并只更新一次本地订单。演示保留交易记录供对账，尤其留意 BTC 出块等待及 Solana 静态金额复用。