---
title: 快速开始
order: 2
---
# 快速开始

大约五分钟即可在本地运行完整协议：合约、测试、模拟的多 L1 经济，以及读取实时链上数据的仪表盘。

## 环境要求

- Node.js 22 或更高版本
- Git

## 1. 安装并测试

```bash
cd contracts
npm install
npm test
```

测试套件共 57 项：单元、端到端、对抗、模糊和不变量测试，另有一项 Gas 测试，将接收器的最坏情况成本固定在约 907k Gas。

## 2. 运行仪表盘

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

仪表盘以 **模拟** 模式启动：一个由 12 条虚构 L1 运行 CLVAP 的确定性模型。

## 3. 连接本地链

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

该脚本在同一条本地 EVM 上部署 C 链核心和三个 L1 累积模块，然后让 45 天的贡献流经真实的 **ICTT → 接收器 → 路由器 → 注册表** 路径。它会写入 `app/public/deployment.local.json`，页头标识随即切换为 **Chain 31337**。

> 本地环境中 ICM 和 ICTT 端点是模拟实现，因为 Teleporter 和 ICTT 需要真实的验证者集合。[主网部署](/docs/deployment) 中的分叉演练会使用真实的 Chainlink 价格源、sAVAX 和 C 链状态。

## 4. 生产环境的支持服务

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` 同时提供网站和带人机验证的 `/api/support` 接口。工单会通过电子邮件发送到团队邮箱（通过 Resend 从你自己的域名发送，或使用 Gmail 等任意 SMTP 服务器），也可以同时发送到 Slack 或 Discord 的 Webhook。团队邮箱地址只保存在服务器配置中，绝不会显示在网站上。在 Vercel 上，同一接口以无服务器函数运行（见 README）。设置 `TURNSTILE_SECRET` 和 `VITE_TURNSTILE_SITE_KEY`，即可在内置工作量证明之外再加上 Cloudflare Turnstile。

## 5. 演练主网部署

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

该命令分叉实时的 Avalanche 主网并端到端执行生产部署：针对真实合约的部署前检查、时间锁移交，以及通过真实集成完成销毁、质押和计价的冒烟测试。
