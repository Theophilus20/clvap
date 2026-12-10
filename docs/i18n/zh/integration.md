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
