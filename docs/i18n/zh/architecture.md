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
