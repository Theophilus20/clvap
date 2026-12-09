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
