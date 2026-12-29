# 趋势决策台

面向手机端的趋势交易研究 H5。公开地址：

https://lucia-trend.github.io/trend-decision-radar/

## 简单使用说明

1. 点击右上角“登录 / 存档”，注册用户名和密码。未登录时观察池只保存在当前设备；登录后会同步到 Cloudflare D1。
2. 在“观察池”搜索 AI ETF、科创 AI、创业板 AI、MSTR 等品种，点击 `+` 加入，最多保存 20 个。
3. 回到“总览”点击“同步”。页面会同时读取市场状态和观察池截面，并生成三条个性化趋势纪律摘要。
4. “信号”“ETF”“观察池巡检”和“拆解”只在点击时调用趋势动物 API；全量穿透会先估费再执行。
5. 市场温度、趋势强度、右侧状态和官方信号属于接口事实；恐贪、高开、高走指数与纪律摘要属于页面策略推导。

## ETF 周复盘

从总览打开「看模拟周报」，或访问 Pages 子路径 `/trend-decision-radar/#weekly-review`。两期虚构记录可直接下载、打印。切到「我的复盘」后，按日期粘贴代码和自记收盘价两列，最多 20 行。缺价只填代码。观察池入口会预填名单。按记录日期与紧邻的上期比较，价格变化为两期未复权收盘价之差，单位为元。

周报按浏览器、站点和登录身份分别保存在本机。切换账号或站点后请回到原身份和站点查看。周复盘只复用观察池标识和名称，不请求或导出付费行情。原有搜索、同步、巡检等操作可能产生上游费用。

## 独立试用入口

GitHub Pages 只构建免费工具。独立 Worker 配置为 `wrangler.review.jsonc`，静态目录仅含 `npm run build:review` 生成的 `dist-review`。它复用现有 D1，并通过同源 `/api/interest` 处理意向。GET 只返回可用的报价版本。缺少绑定、迁移或服务时，页面保留免费复盘。POST 需要用户勾选回访同意并提交，按邮箱和报价版本去重，按来源 IP 限流。当前未接入支付。

本地以隔离的 D1 验证，浏览器打开 Wrangler 给出的本地根地址。

```bash
npm run build:review
npx wrangler d1 migrations apply lucia-trend-users --config wrangler.review.jsonc --local
npx wrangler dev --config wrangler.review.jsonc --local
```

独立发布需由有权限的运营方确认 D1 绑定、限流命名空间及待执行迁移，应用 `0001_weekly_interests.sql`，再使用该配置部署 Worker。用 GET 核对报价版本 `weekly-annual-cny-299-v1` 及页面状态。Pages 工作流不会部署此入口。

在 Cloudflare D1 控制台按报价核对当前留存的独立登记数。只有成功写入的新记录才计入意向，浏览、点击和重复提交均不增加计数。实际付款需以商户已结算订单核对。

```sql
SELECT quote_version, COUNT(*) FROM weekly_interests GROUP BY quote_version;
SELECT rowid, email, quote_version, consented_at FROM weekly_interests ORDER BY consented_at DESC LIMIT 20;
```

仅授权运营方可在控制台读取回访邮箱。核对报价和同意时间后进行试用回访，结束后以对应的行号和毫秒时间戳执行 `DELETE FROM weekly_interests WHERE rowid = ? AND consented_at = ?`，再确认该行已删除。请勿在日志、工单或共享截图中保留邮箱。

## 数据与安全

- 趋势动物 API Key 仅保存在 Cloudflare Worker Secret，不进入前端或仓库。
- 支持主备两个 API Key；付费调用前读取官方余额，主 Key 低于本次已知最低费用时才切换备用 Key。
- Worker 限制 GitHub Pages 来源、请求类型和请求大小。
- 密码采用带随机盐的 PBKDF2-SHA-256 摘要保存；服务端不保存明文密码。
- 会话使用随机令牌，D1 只保存令牌摘要；登录失败和注册操作设有限流。
- 用户可在账号面板删除账号及云端观察池。

## 本地验证

```bash
npm install
npm run build
npm run build:pages
npm run build:review
npm test
npm run lint
npx tsc --noEmit
```

趋势动物指标和页面推导仅供趋势交易研究与纪律执行参考，不构成投资建议；交易盈亏由用户自行承担。
