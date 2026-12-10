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
