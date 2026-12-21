=== index.md ===
---
title: 简介
order: 1
---
# 简介

CLVAP（跨 L1 价值累积协议，Cross-L1 Value Accrual Protocol）是一组智能合约，用于把 Avalanche L1 的一部分收入导入 AVAX。

每条 Avalanche L1 都可以使用自己的 Gas 代币，因此用户无需持有 AVAX 也能使用 L1。CLVAP 为 L1 提供了一种把部分收入转给 AVAX 的方式。L1 的治理决定比例（1% 到 20%）以及 AVAX 的去向：

- **销毁：** 从供应中永久移除。
- **质押：** 通过流动性质押进行质押，帮助保护主网。
- **锁定：** 在时间锁中持有 1 年、2 年或 4 年。
- **金库：** 发送到由治理控制的金库。

加入与否完全自愿。CLVAP 只使用 Avalanche 原生的互操作能力：ICM、Teleporter 和 ICTT。

## 工作原理

CLVAP 集成由三部分组成：

- **Accrual Module（L1 上）：** 从每笔收入中保留约定的比例，其余发送到 L1 金库。
- **CLVAP Receiver（C 链上）：** 检查每次交付，并把 AVAX 分配到销毁、质押、锁定和金库。
- **Contribution Registry（C 链上）：** 记录每一笔贡献，其他合约和应用都可以读取。

一笔付款经过四个步骤：

1. Accrual Module 从每笔收入中保留 `rateBps` 部分。
2. 它通过已批准的 DEX 适配器，或由求解者成交的荷兰式拍卖，把保留的代币兑换为 AVAX。
3. 任何人都可以调用 `flush()`，通过一次 ICTT `sendAndCall` 把 AVAX 和路由指令发送到 C 链。
4. 接收器检查交付，在一笔交易中拆分 AVAX，注册表记录这笔贡献。

## 安全模型

- **金额：** 接收器只计入实际收到的 AVAX（受信任的 ICTT 代币主合约释放的 `msg.value`），从不相信消息里写的金额。
- **发送方检查：** 源链、发送模块和代币转账方都必须已注册。ICM 用该 L1 验证者的 BLS 签名证明消息来源。
- **比例变更：** 比例必须在 1% 到 20% 之间。变更需在链上时间锁中等待 7 天，并通过 Teleporter 通告到 C 链。
- **被拒绝的交付：** 如果接收器拒绝某次交付，AVAX 会进入 CLVAP 金库，不计为贡献。

## 下一步

| 你是… | 从这里开始 |
|---|---|
| 正在评估协议 | [架构](/docs/architecture) · [安全](/docs/security) |
| L1 团队 | [接入指南](/docs/integration) · [接入配置器](/integrate) |
| 开发者 | [快速开始](/docs/quickstart) · [合约参考](/docs/contracts) |
| 准备部署 | [主网部署](/docs/deployment) · [治理](/docs/governance) |

=== quickstart.md ===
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

测试套件共 63 项：单元、端到端、对抗、模糊和不变量测试，另有一项 Gas 测试，将接收器的最坏情况成本固定在约 907k Gas。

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

=== architecture.md ===
---
title: 架构
order: 3
---
# 架构

CLVAP 由两部分组成，通过 Avalanche 原生的互操作层连接。

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## 贡献生命周期

1. **捕获。** 收入以原生手续费（Subnet-EVM 的 `RewardManager` 指向模块）、推送或同步的 ERC20，或 MEV 分成的形式到达。模块保留 `rateBps` 部分，其余在同一笔交易中转入 L1 金库。
2. **兑换。** Keeper 通过白名单适配器兑换，并以模块自身余额变化作为滑点保护。也可以开启价格线性递减的荷兰式拍卖意图，任何求解者都可以部分或全部成交。
3. **承诺。** 每次兑换都会延长一条哈希链：`digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`。
4. **传输。** 达到阈值或时间间隔后，任何人都可以调用 `flush()`。它调用 ICTT `sendAndCall`，在 L1 上销毁 AVAX 远端代币；随后 C 链上的 `NativeTokenHome` 将原生 AVAX 与负载一起释放给接收器。
5. **认证。** 接收器检查四项：受信任的代币主合约、已注册且活跃的 `sourceBlockchainID`、作为 `originSenderAddress` 的已注册模块，以及作为 `originTokenTransferrerAddress` 的已注册 AVAX 远端合约。
6. **执行。** 路由器按分配向量拆分。销毁发送到 coreth 黑洞地址 `0x0100…0000`，质押铸造协议自有的 sAVAX，锁定将 AVAX 锁 1、2 或 4 年，金库部分转给治理。
7. **记录。** 注册表保存 nonce 防重放标记、累计 AVAX 与 USD、各去向总额、每日环形缓冲窗口，以及经 ICM 认证的费率日志。

## 策略即分配向量

每种策略都是一个以基点表示、总和为 10,000 的 `(burn, stake, lock, treasury)` 向量，与费率一起打包进一个 `uint64`。`BURN`、`STAKE`、`TIMELOCK` 和 `TREASURY` 是纯向量，`HYBRID` 则是任意组合。路由器把舍入尾差分配给权重最大的去向，因此 `burned + staked + locked + treasury == msg.value` 始终成立。模糊测试和不变量测试会验证这一性质。

## 数据层

注册表为每条 L1 保留一个 384 槽的每日环形缓冲区，另为整个生态保留一个。这带来 O(1) 的写入和任何合约都能读取的视图：

| 视图 | 返回 |
|---|---|
| `stats(id)` | 累计 AVAX / USD、各去向总额、贡献次数 |
| `windowTotals(id, days)` | 1–365 天滚动总额 |
| `dailySeries(id, days)` | 可直接用于图表的每日序列 |
| `leaderboard(days, limit)` | 排名，`days = 0` 表示累计 |
| `configHistory(id)` | 经 ICM 认证的费率与策略日志 |
| `standings(days, offset, count)` | 分页返回的未排序排名，适用于超大规模注册表 |

=== contracts.md ===
---
title: 合约参考
order: 4
---
# 合约参考

Solidity 0.8.28、OpenZeppelin 5，经 IR 编译。所有带管理员的合约都使用 `AccessControlDefaultAdminRules`，管理员移交需要两步，并有两天延迟。

## L1 合约

### AccrualModule

| 函数 | 权限 | 用途 |
|---|---|---|
| `deposit(token, amount)` | 任何人 | 推送 ERC20 收入（兼容转账收费代币） |
| `depositNative()` | 任何人 | 推送原生收入（自动包装） |
| `harvestNative()` | 任何人 | 记入 `RewardManager` 计入的手续费 |
| `sync(token)` | 任何人 | 记入直接转入的代币 |
| `proposeConfig(rate, split, tier)` | 管理员 | 排队一项变更；在 `configDelay`（≥ 7 天）后生效 |
| `executeConfig()` | 任何人 | 应用已到期的变更并通过 Teleporter 通告 |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | Keeper | 通过白名单适配器兑换 |
| `openAuction(token, amountIn, startOut, endOut, duration)` | Keeper | 将代币托管到荷兰式拍卖中 |
| `fill(id, amountIn, maxAvaxIn)` | 任何人 | 求解者成交，支持部分成交 |
| `closeAuction(id)` | Keeper / 到期后任何人 | 退回未成交的托管 |
| `flush()` | 任何人 | 达到阈值或时间间隔后将累积的 AVAX 发送到 C 链 |
| `pause()` / `unpause()` | 守护者 / 管理员 | 紧急停止兑换和发送 |

### UniswapV2Adapter

适用于任意 V2 类 AMM 的无状态适配器。`data = abi.encode(address[] path, uint256 deadline)`。

## C 链合约

### CLVAPReceiver

实现 `INativeSendAndCallReceiver.receiveTokens`（ICTT）和 `ITeleporterReceiver.receiveTeleporterMessage`（ICM）。认证失败时回滚，ICTT 随后会把 AVAX 转给本次发送的 `fallbackRecipient`。

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` 只能由持有 `CALLER_ROLE` 的地址（即接收器）调用，并返回各去向的精确金额。

### 执行器

| 合约 | 行为 |
|---|---|
| `BurnExecutor` | 通过一个自毁的焚化合约将 AVAX 转入 C 链黑洞地址 `0x0100000000000000000000000000000000000000`。如果该路径失效，则改为销毁到无私钥的 `0x…dEaD` 地址，而不是回滚 |
| `StakeExecutor` | `submit()` 到流动性质押（主网为 sAVAX）。没有提取路径，因此质押永久归协议所有。如果质押被暂停，AVAX 会作为 `pendingStake` 暂存，之后任何人都可以调用 `stakePending(sourceChainId)` |
| `TimelockExecutor` | 每笔贡献锁定 1、2 或 4 年。到期后任何人都可以调用 `release(id)` |
| `TreasuryExecutor` | 转入受治理的金库 |

### ContributionRegistry

协议所有贡献的链上记录。`recordContribution` 和 `recordConfig` 仅限 `WRITER_ROLE`（即接收器）调用。接收器可以更换而不丢失历史。

## 数据格式

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```

=== integration.md ===
---
title: 接入指南
order: 5
---
# 接入指南

本指南面向 L1 团队。你保留自己的 Gas 代币和治理权。导入哪部分收入、流向哪里，都由你决定。

## 前提条件

- 一条已部署 **Teleporter** 的 EVM L1（Subnet-EVM）。Teleporter 在每条链上的地址都相同。
- 你的 L1 上有一个 **ICTT AVAX 远端合约**（`ERC20TokenRemote`），并与 C 链上的 AVAX **NativeTokenHome** 配对。
- 你的 Gas 代币的包装版本（WETH9 风格）。
- 一个作为管理员的治理合约，最好是置于 Safe 之后的 `TimelockController`。

## 1. 部署累积模块

先用 [接入配置器](/integrate) 选择费率和策略，再用生产脚本部署：

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

部署前检查会从 Warp 预编译读取你的 Avalanche 区块链 ID，并确认每个依赖都存在，然后开始向你的时间锁进行两步式管理员移交。

## 2. 导入收入

使用 Subnet-EVM 的 **RewardManager** 预编译把区块手续费指向模块：

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

应用收入可以通过 `deposit()` 推送，或直接转账后用 `sync()` 记入。

## 3. 在 C 链注册

CLVAP 治理通过其时间锁注册你的区块链 ID、模块和 AVAX 远端合约。`deploy-l1.ts` 会把一份可直接签名的交易包写入 `deployments/l1-<name>.json`。注册完成后，调用 `announceConfig()`，让你当前的费率出现在注册表经认证的日志中。

## 4. 日常运行

- **Keeper** 通过白名单适配器兑换累积的代币，或为流动性差的代币开启荷兰式拍卖。
- 累积达到 ≥ `flushThreshold` AVAX 或超过 `maxFlushInterval` 后，**任何人** 都可以调用 `flush()`。
- 如果你的中继方需要 **中继费**，会通过 `relayerFee`（即 ICTT 的 `primaryFee`）从每次发送中支付，且从不计入贡献。

## 选择费率和策略

| 目标 | 建议策略 |
|---|---|
| 永久减少 AVAX 供应 | `BURN` 100% |
| 网络安全与收益 | `STAKE` 100%（协议自有 sAVAX） |
| 在固定期限内让 AVAX 退出流通 | `TIMELOCK`，2 年或 4 年档位 |
| 均衡 | `HYBRID` 60 / 20 / 20 / 0 |

费率必须在 1% 到 20% 之间。变更至少等待 7 天才会生效，让你的社区和整个生态都能提前看到。

=== deployment.md ===
---
title: 主网部署
order: 6
---
# 主网部署

生产脚本的设计原则是：任何错误都在部署 **之前** 失败，部署 **之后** 部署者不保留任何权力。

## 已验证的主网依赖

以下每一项都读取自实时链，并由部署前检查在链上再次验证：

| 依赖 | Avalanche C 链 | 执行的检查 |
|---|---|---|
| C 链区块链 ID | `0x0427d4b2…3fd652` | Warp 预编译 `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | 存在字节码 |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`，价格轮次新鲜 |
| sAVAX（流动性质押） | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX NativeTokenHome | 由每条 L1 提供 | 存在字节码 |

在 Fuji 上，部署前检查会验证区块链 ID `0x7fc93d85…ac10d5`、相同的 Teleporter 地址，以及 AVAX / USD 价格源 `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`。

## 1. 在主网分叉上演练

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

演练会在分叉的主网状态上部署全部合约，并让一笔 10 AVAX 的混合贡献流经 **真实的** Chainlink 价格源、**真实的** sAVAX 和 **真实的** 黑洞地址。随后它模拟多签完成完整的时间锁移交；任何一步出现偏差都会明确失败。成功运行的输出如下：

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. 部署

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| 变量 | 默认值 | 含义 |
|---|---|---|
| `CLVAP_MULTISIG` | 必填 | 通过时间锁提案和执行的 Safe |
| `AVAX_TOKEN_HOMES` | 无 | 以逗号分隔的受信任 ICTT 主合约 |
| `TIMELOCK_MIN_DELAY` | 主网为 `172800` | 时间锁延迟（秒）；主网上部署前检查要求至少一天 |
| `PRICE_FEED_MAX_AGE` | `90000` | 预言机过期上限 |
| `CLVAP_TREASURY` | 时间锁 | 金库及锁定受益人 |

## 3. 移交管理员

脚本会在每个合约上调用 `beginDefaultAdminTransfer(timelock)`，并写出两个 Safe Transaction Builder 文件：

- `deployments/avalanche-handoff-1-schedule.safe.json`：为每个合约排期 `acceptDefaultAdminTransfer()`
- `deployments/avalanche-handoff-2-execute.safe.json`：在延迟结束后执行

两者执行后，所有合约都由时间锁管理，多签只保留守护者角色（暂停），部署者没有任何权限。

## 上线检查清单

- [ ] 完成独立安全审计并解决所有发现
- [ ] 针对将要部署的确切提交，分叉演练通过
- [ ] 确认多签签名人和阈值；多签是一个合约
- [ ] 与每个 L1 团队确认 AVAX NativeTokenHome 地址
- [ ] 合约已在 Snowtrace 上验证
- [ ] 已上线对 `ContributionReceived`、`PriceUnavailable`、`Paused` 以及失败的 ICTT 调用的监控
- [ ] 已商定应急手册：谁可以暂停，以及如何对账兜底资金

=== security.md ===
---
title: 安全
order: 7
---
# 安全

> CLVAP 已达到实现级水准并经过大量测试，但 **尚未经过独立审计**。在审计完成之前，请勿导入大额价值。

## 内部审计

2026 年 12 月的内部审查结合了静态分析、逐行人工审查、长时间的模糊与不变量测试、负载测试以及主网分叉演练。所有发现均已修复，并有对应的回归测试。完整报告位于仓库中的 `docs/audits/2026-12-internal-review.md`。

| 编号 | 发现 | 严重性 | 状态 |
|---|---|---|---|
| CLV-01 | C 链黑洞地址拒绝普通转账，因此主网上的销毁会失败 | 高 | 已修复 |
| CLV-02 | 销毁依赖 SELFDESTRUCT；未来的 EVM 变更可能使其失效 | 中 | 已修复（`0x…dEaD` 兜底） |
| CLV-03 | 质押协议暂停时，整笔贡献会被退回金库 | 低 | 已修复（`pendingStake`） |
| CLV-04 | 当中继费吃掉大部分价值时，仍可被强制按时间间隔发送 | 低 | 已修复（费用 ≤ 10%） |
| CLV-05 | 伪造 `X-Forwarded-For` 可绕过支持接口的限流 | 中 | 已修复（`TRUST_PROXY`） |
| CLV-06 | 治理设置函数缺少零地址检查 | 低 | 已修复 |
| CLV-07 | Webhook 提及注入以及缺少安全响应头 | 低 | 已修复 |
| CLV-08 | 并发请求下支持接口的限流失效；缺少计时数据会跳过机器人检查 | 中 | 已修复 |
| CLV-09 | 约 100 条 L1 时，注册表排行榜超出公共 RPC 的 Gas 上限 | 中 | 已修复 |
| CLV-10 | 延后的质押丢失了按 L1 的份额归属 | 低 | 已修复 |
| CLV-11 | 无效的部署参数可能留下不完整的部署 | 低 | 已修复 |
| CLV-12 | 生产环境的内容安全策略拦截了主题脚本和内联字体 | 低 | 已修复 |
| CLV-13 | 按需加载的页面在下载失败后无法恢复 | 低 | 已修复 |
| CLV-14 | 生产服务器加固：压缩、缓存与错误响应 | 信息 | 已修复 |
| CLV-15 | 无障碍：文字对比度、各种文字的标题锚点、320 px 布局 | 信息 | 已修复 |
| CLV-16 | 在无服务器托管上，防重放和限流只在单个实例内有效 | 中 | 已修复 |
| CLV-17 | 默认的跨链桥 Gas 上限导致每次 flush 在真实的 ICTT 跨链桥上都会失败 | 中 | 已修复 |

## 威胁模型

| 威胁 | 缓解措施 | 状态 |
|---|---|---|
| 虚假贡献上报 | 金额是受信任 ICTT 主合约交付的 `msg.value`，由 ICM 证明来自已注册的模块和远端合约 | 已消除 |
| 消息重放 | Teleporter 每条消息只投递一次，注册表还会永久作废 `(blockchainId, nonce)` | 已缓解 |
| 兑换 MEV / 三明治攻击 | 仅 Keeper 可用的适配器，`minOut` 基于余额变化校验；荷兰式拍卖引入求解者竞争 | 已缓解 |
| 恶意修改费率 | 不可变的 1–20% 边界、≥ 7 天时间锁，以及 Teleporter 通告 | 已缓解 |
| 预言机故障 | USD 仅用于记账。价格过期时记为 $0，绝不阻挡价值 | 已隔离 |
| 乱序中继 | 仅当 nonce 严格更新时配置才生效；贡献与顺序无关 | 已缓解 |
| 销毁地址拒绝转账 | 通过自毁的焚化合约销毁，在不执行黑洞地址代码的情况下记入。已在实时主网状态上验证 | 已缓解 |
| 管理员私钥泄露 | 两步式管理员移交并有 2 天延迟、时间锁治理，以及只能暂停的守护者 | 已缓解 |
| 接收器缺陷 | 接收器可更换而不丢失历史；接收器暂停时 ICTT 会退回金库 | 已隔离 |

## 测试中的不变量

不变量测试会随机执行存入、兑换、发送、中继和时间跳跃，并在每一步之后检查：

1. 注册表记入的每一枚 AVAX 都恰好到达了一个去向。
2. 销毁的 AVAX 等于黑洞地址余额的增加量。
3. 从 L1 跨链的 AVAX 等于 C 链上记入的 AVAX。
4. 模块的 AVAX 账目等于其真实代币余额。
5. 各去向的明细之和始终等于累计总额。

## 主网分叉演练发现的问题

C 链黑洞地址 `0x0100…0000` 中有旧字节码，会 **拒绝普通的 AVAX 转账**。在空的本地链上，销毁看起来一切正常；但在主网上，每一次销毁都会失败并退回金库。`BurnExecutor` 现在通过一次性的 `Incinerator` 合约销毁，它会 `selfdestruct` 到黑洞地址，从而在不执行其代码的情况下完成记入。一个回归测试会在黑洞地址写入会回滚的代码，以证明销毁仍能到账。

## 静态分析

内部审计期间，Slither 扫描了全部 52 个合约。49 条结果均已分级处理：真实问题已修复，其余为已记录的误报（环形缓冲索引被误判为弱随机数，以及有意为之的余额变化测量）。每个拉取请求都会在 CI 中运行 Slither。

## 报告漏洞

请私下向维护者披露。不要为安全问题创建公开 issue。请附上复现步骤和受影响的提交。

=== governance.md ===
---
title: 治理
order: 8
---
# 治理

## 角色

| 角色 | 持有者 | 权限 |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | 授予角色、设置执行器、设置价格源 |
| `GOVERNOR_ROLE`（注册表） | CLVAPTimelock | 注册、更新和暂停 L1 |
| `GUARDIAN_ROLE`（接收器） | CLVAP 多签 | 只能暂停；解除暂停需要时间锁 |
| `WRITER_ROLE`（注册表） | CLVAPReceiver | 记录贡献和配置 |
| `CALLER_ROLE`（路由器） | CLVAPReceiver | 执行分配拆分 |

在每条 L1 上，累积模块的管理员角色由该 L1 自己的治理持有。CLVAP 对 L1 的模块 **没有** 任何权力。

## 流程

1. 多签通过 `schedule` / `scheduleBatch` 向时间锁提交操作。
2. 经过 `minDelay`（主网为两天）后，操作才可执行。
3. 多签执行该操作。任何人都可以关注时间锁的 `CallScheduled` 事件，并在延迟期间做出反应。

## 渐进式去中心化

注册表数据（即贡献分数）未来可用于治理权重或激励计划。基于贡献加权的治理已列入路线图（规范 §9，第 4 阶段）。

=== faq.md ===
---
title: 常见问题
order: 9
---
# 常见问题

### 我的 L1 必须用 AVAX 作为 Gas 吗？
不需要。CLVAP 专为使用自有 Gas 代币的 L1 设计。你导入的是部分收入，你的用户完全接触不到 AVAX。

### CLVAP 会拿走超过我所设比例的收入吗？
不会。模块只保留精确的 `rateBps`，其余在同一笔交易中转入你的金库。比例由不可变的构造参数限制在 1–20%。

### 如果 C 链接收器宕机或暂停怎么办？
ICTT 会把 AVAX 交付给本次发送的兜底接收方，即 CLVAP 金库，且不计入贡献。资金永远不会卡在跨链桥上。

### 谁来支付中继费？
可以由你的模块通过 `relayerFee` 从每次发送中扣除，这是可选项。费用从不计入贡献。

### USD 价值如何计算？
使用 C 链上收到时的 Chainlink AVAX / USD 价格。如果价格源过期，注册表会将该笔贡献记为 $0，而 AVAX 依然正常流转。

### 仪表盘的数据是真实的吗？
在 **模拟** 模式下，它展示的是基于虚构 L1 的确定性模型。连接到链上时，它会直接读取已部署的 `ContributionRegistry`。

=== changelog.md ===
---
title: 更新日志
order: 10
---
# 更新日志

## v1.2.0：内部审计

- **修复：** 如果焚化路径失效，销毁会退回到无私钥的 `0x…dEaD` 地址。流动性质押暂停时，质押部分会暂存为 `pendingStake`。按时间间隔发送要求中继费不超过 10%。新增零地址检查和事件索引参数。
- **支持接口：** 只有在代理之后（`TRUST_PROXY=1`）才信任 `X-Forwarded-For`；Webhook 提及被消除；限流内存有上限；并设置了内容安全策略。
- **规模与可访问性：** 注册表窗口改为读取按周汇总的桶（一年约 64 次读取，而不是 365 次），排行榜排序为 O(n log n)，`standings` 可分页读取超大注册表。延后的质押按 L1 记录：`stakePending` 现在需要传入来源链 ID。应用按需加载页面和文档语言，并满足 WCAG AA 对比度。
- **文档：** 全部文档提供 9 种语言，补齐 GitHub 社区文件，CI 包含测试、多语言检查和 Slither。

## v1.1.0

- **主网发现：** 分叉演练显示真实的 C 链黑洞地址会拒绝普通转账。销毁现在通过自毁的 `Incinerator` 完成，并有回归测试。
- **应用：** 9 种语言（English、简体中文、日本語、한국어、Français、Español、Deutsch、Português、Русский），并在构建时检查完整性。带人机验证的支持服务、移动端导航，以及可在手机和电脑上安装的应用（PWA）。
- **合约：** 每个合约都采用带延迟的两步式管理员移交（`AccessControlDefaultAdminRules`），`flush()` 支持中继费，执行器设置函数增加零地址检查，并新增 `CLVAPTimelock` 治理合约。
- **测试：** 不变量测试（跨去向、黑洞地址、跨链与模块账目的守恒）、接收器最坏情况 Gas 测试，以及中继费和管理员移交测试。
- **部署：** 带链上部署前检查的生产 C 链与 L1 脚本、Safe Transaction Builder 移交交易包，以及带实时冒烟测试的主网分叉演练。
- **应用：** 全新的浅色与深色设计系统、Compound 品牌标识、像素与点阵动效系统、Unicode 加载器，以及文档、状态和法律页面。

## v1.0.0

- 规范 v1.1 的首个实现：累积模块、ICTT 传输、接收器、路由器、四个执行器以及贡献注册表。

=== legal/terms.md ===
---
title: 使用条款
---
# 使用条款

_最后更新：2026 年 12 月 8 日_

本条款适用于你对 CLVAP 网站和仪表盘（下称“界面”）的使用。使用界面即表示你同意本条款。

## 1. 界面是什么

界面是一个只读窗口，用于查看构成跨 L1 价值累积协议（下称“协议”）的公开区块链数据和开源智能合约。界面不托管资产，不代表你执行交易，也不赋予你对任何合约的控制权。

## 2. 不构成建议

界面上的任何内容都不构成金融、投资、法律或税务建议。模拟模式中的数据来自基于虚构网络的模型，仅供说明。

## 3. 开源软件

协议的智能合约以 MIT 许可证“按原样”提供，不附带任何形式的担保。智能合约可能存在缺陷，与之交互的风险由你自行承担。

## 4. 你的责任

你有责任遵守适用于你的法律，保护好自己私钥的安全，并在签名前核实每一笔交易。

## 5. 不提供担保；责任限制

在法律允许的最大范围内，界面和协议不附带任何担保，贡献者不对因使用它们而产生的任何损失承担责任。

## 6. 独立性

CLVAP 是一个独立的生态项目，与 Ava Labs, Inc. 或 Avalanche 基金会没有关联，也未获其认可或由其运营。“Avalanche”和“AVAX”仅作描述性使用。

## 7. 变更

我们可能会更新本条款。更新后继续使用界面，即表示你接受新的条款。

=== legal/privacy.md ===
---
title: 隐私政策
---
# 隐私政策

_最后更新：2026 年 12 月 9 日_

CLVAP 界面的设计原则是尽可能少地收集信息。

## 我们不收集的信息

- 不收集账户或钱包签名
- 不使用分析、广告或追踪 Cookie
- 不进行浏览器指纹识别

## 保存在你设备上的信息

- 浏览器本地存储中的 **主题偏好**（`clvap-theme`）和 **语言偏好**（`clvap-lang`），仅用于记住你的选择。

## 支持请求

如果你通过支持表单联系我们，我们会收到你填写的姓名、邮箱、项目和留言，以及用于限流的 IP 地址。这些信息仅用于回复你的请求并防止表单被滥用。工单会送达团队的私有支持频道，并保存在支持收件箱中。

## 网络请求

为了显示数据，你的浏览器会从 RPC 端点请求公开的区块链数据（本地模式下为你自己运行的节点）。这些服务方可能会按照各自的政策记录请求。字体和代码随界面一起提供，不使用第三方 CDN。

## 变更

如果本政策发生变化，我们会更新上方的日期。

=== legal/risk.md ===
---
title: 风险披露
---
# 风险披露

_最后更新：2026 年 12 月 8 日_

参与或依赖 CLVAP 存在风险，请仔细阅读。

- **智能合约风险。** 合约可能存在尚未发现的漏洞。在独立审计完成之前，请将协议视为实验性项目。
- **互操作风险。** CLVAP 依赖 Avalanche ICM、Teleporter 和 ICTT。这些系统或中继方的故障可能导致交付延迟或改道。被拒绝的交付会退回金库。
- **预言机风险。** USD 数据依赖 Chainlink。过期数据会记为 $0，不影响价值流转。
- **流动性质押风险。** 质押的 AVAX 以第三方流动性质押代币（主网为 sAVAX）形式持有，并承担该协议的风险。
- **治理风险。** 被攻破的多签可能排期有害操作。时间锁延迟的存在正是为了让社区有时间反应。
- **销毁不可逆。** 发送到 C 链黑洞地址的 AVAX 任何人都无法找回。
- **监管风险。** 跨链价值转移的法律定性因司法辖区而异，并且可能发生变化。
