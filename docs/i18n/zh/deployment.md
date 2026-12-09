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
