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
