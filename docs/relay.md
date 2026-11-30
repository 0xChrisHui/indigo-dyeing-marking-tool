# 香港中转运维

中转为主域的大陆访问提供 HTTPS 回源。境外访问（含香港）默认直达 Vercel。设计见 [计划第 14 节](plan.md)。

## 域名与健康检查

1. 在 Route 53 托管区录齐现有记录后，从 Vercel 域名注册设置切换名称服务器。核对注册局和公共解析器返回的 NS。
2. 为主域设置两个地理位置 A 记录。CN 指向香港实例并关联独立健康检查。Default 指向 Vercel 域名设置页给出的 IPv4，作为健康检查失败时的回落。保留直连 Vercel 的人工预览子域及 Stripe 回调入口。
3. 健康检查选择实例的公网 IPv4、HTTPS 443 和路径 `/_relay-health`，将完整域名设为主域并启用 SNI。探测间隔设为 30 秒，失败阈值为 3。
4. 预览阶段将主域绑定 `manual-test` 并验证响应保留 `noindex`。使用该分支的稳定 `.vercel.app` 别名作为中转上游。AWS 根账号启用 MFA，按账号预算配置账单告警。

## 证书与凭据

- Vercel 维护直连站点的证书。香港实例的证书由 Let’s Encrypt 签发，acme.sh 使用独立配置目录和 `dns_aws`，写入模板指定的 `fullchain.pem` 与 `key.pem`。续期成功后先运行对应 Nginx 实例的 `nginx -t`，再重载该实例。
- Route 53 的 DNS-01 凭据专用于目标托管区。开启只允许 HTTPS 和管理来源 SSH 的入站规则。中转 SSH 使用单独的密钥，部署完成后确认撤销或轮换安排。
- 把 AWS 凭据与代理凭据放在香港实例上不同的 `root:root`、`600` 环境文件中。代理环境文件包含 32 字节随机边缘密钥和 Vercel Automation Bypass 密钥。应用所需的边缘密钥配置到 Vercel 对应分支。人工预览的项目级放行密钥可访问该项目的预览，阶段 B 前按计划复核访问范围。
- 示例使用 `/etc/relay` 存放配置和证书，使用明确的独立 acme.sh 配置目录。共机时将绝对路径和重载目标改为该中转实例的实际配置。下面命令中的 `<域名>` 和重载脚本由部署者填入。重载脚本负责校验配置并重载实际服务。

```sh
umask 077
install -d -m 700 /etc/relay/acme /etc/relay/tls
set -a
. /etc/relay/route53.env
set +a
acme.sh --config-home /etc/relay/acme --issue --server letsencrypt \
  --dns dns_aws --keylength ec-256 -d '<域名>'
acme.sh --config-home /etc/relay/acme --install-cert --ecc -d '<域名>' \
  --key-file /etc/relay/tls/key.pem --fullchain-file /etc/relay/tls/fullchain.pem \
  --reloadcmd '/etc/relay/reload-nginx'
```

## 渲染 Nginx 配置

[模板](../tools/relay/nginx.conf.template) 位于 Nginx 的 `http` 上下文。将运行时版本渲染到 `/run/relay/site.conf`。目录可由 Nginx worker 遍历，文件由 root 独占且权限为 `600`。Nginx 主配置只包含这个运行时文件。共用主配置时使用可为空的独立 `*.conf` include，避免清空 tmpfs 后影响其他站点启动。

| 模板占位符 | 取值 |
|---|---|
| `__SITE_DOMAIN__` | 主域 `<域名>` |
| `__VERCEL_UPSTREAM__` | `manual-test` 的稳定 `.vercel.app` 别名，只填主机名 |
| `__EDGE_SECRET_HEADER__`、`__EDGE_CLIENT_IP_HEADER__` | 取 `env.manifest.json` 中的 `x-edge-secret` 和 `x-edge-client-ip` |
| `__EDGE_SECRET__`、`__VERCEL_BYPASS__` | 由部署者在服务器上从 `600` 环境文件读取，通过文件渲染到 tmpfs |

只接受合法的 DNS 主机名、HTTP 头名、64 位十六进制边缘密钥及 Vercel 生成的放行密钥。渲染时使用原子替换，避免把密钥放进命令参数或输出。回源使用同一固定 Host 和 SNI，并通过系统 CA 校验证书。连接和读取超时为 5 秒和 60 秒。

模板覆盖外来转发头和边缘头，使用连接地址给上游传递真实客户端 IP。中转关闭代理缓存和请求、响应缓冲，保留上游 `Cache-Control`。日志只记录时间、方法、状态和时长等运维字段。每天轮转，保留当天与最近六份轮转日志，过期清理时重开日志。日志目录、轮转配置和证书续期检查均在部署时设置。

## 回源探测与验收

- 由 systemd 每分钟通过本机 HTTPS 请求主域的 `/api/ping`，强制解析到本机 Nginx 并校验证书。以 HTTP 200 且响应中 `source=edge` 为成功条件。首次成功后创建 `/run/relay/ready`，并清零失败计数。连续三次失败后移除该文件，健康端点返回 503。探测恢复后再创建文件。探测日志保留状态码和失败次数。
- 配置完成后检查 `nginx -t`、acme.sh 证书清单、续期与探测定时器。直连中转 IP 时使用主域作为 SNI，确认 `/api/ping` 返回 `source=edge`、健康端点返回 204，并核对动态响应缓存头和预览的 `noindex`。
- 用 Route 53 对大陆与境外来源查询，分别应返回中转和 Vercel。经批准的回落演练应观察健康端点变为 503、大陆查询返回 Default，并在恢复后重新返回中转。
- 大陆浏览器验证 `/cn`、8～12 MB 上传和稻米返回。稻米付款人需点击「返回应用」。直连 Vercel 的预览受部署保护，登录态回跳与匿名回跳分别记录。浏览器向 Blob 域名直传是独立链路，阶段 A 实测失败时只开放选用样图。

### D1 实测

- 主域健康端点实测 204 → 503 → 204。大陆 DNS 从香港中转回落到 Vercel，随后切回中转。境外解析一直指向 Vercel，恢复后 16 个健康探针均返回 204。
- 中转请求头已按 `env.manifest.json` 核对。人工预览经中转的 `/api/ping` 返回 HTTP 200 和 `source=edge`。Semi 启动和回调接受通过校验的中转请求，首位管理员复登后进入后台。
- 经香港中转打开 `/global/customize`，应用成功完成 10.28 MB 合成图上传，浏览器直传 Blob。维护者决定暂按 8～12 MB 上传可用推进，大陆网络实测留待后续。`/cn` 阶段 A 仅开放样图。
