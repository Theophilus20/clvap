---
title: Справочник по контрактам
order: 4
---
# Справочник по контрактам

Solidity 0.8.28, OpenZeppelin 5, компиляция через IR. Все контракты с администратором используют `AccessControlDefaultAdminRules`, поэтому передача прав администратора проходит в два шага с задержкой в два дня.

## Контракты L1

### AccrualModule

| Функция | Доступ | Назначение |
|---|---|---|
| `deposit(token, amount)` | любой | Отправить доход в ERC20 (безопасно для токенов с комиссией за перевод) |
| `depositNative()` | любой | Отправить нативный доход (оборачивается) |
| `harvestNative()` | любой | Учесть комиссии, зачисленные `RewardManager` |
| `sync(token)` | любой | Учесть токены, переведённые напрямую |
| `proposeConfig(rate, split, tier)` | администратор | Запланировать изменение; вступает в силу через `configDelay` (≥ 7 дней) |
| `executeConfig()` | любой | Применить созревшее изменение и объявить его через Teleporter |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | кипер | Обменять через разрешённый адаптер |
| `openAuction(token, amountIn, startOut, endOut, duration)` | кипер | Внести токены на голландский аукцион |
| `fill(id, amountIn, maxAvaxIn)` | любой | Исполнение солвером, допускается частичное |
| `closeAuction(id)` | кипер / любой после истечения | Вернуть неисполненный депозит |
| `flush()` | любой | Отправить накопленный AVAX в C-Chain при достижении порога или интервала |
| `pause()` / `unpause()` | страж / администратор | Аварийная остановка конвертаций и отправок |

### UniswapV2Adapter

Адаптер без состояния для любого AMM в стиле V2. `data = abi.encode(address[] path, uint256 deadline)`.

## Контракты C-Chain

### CLVAPReceiver

Реализует `INativeSendAndCallReceiver.receiveTokens` (ICTT) и `ITeleporterReceiver.receiveTeleporterMessage` (ICM). При неудачной аутентификации откатывает транзакцию, и тогда ICTT отправляет AVAX на `fallbackRecipient` этого flush.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` могут вызывать только владельцы `CALLER_ROLE`, то есть приёмник. Функция возвращает точные суммы по назначениям.

### Исполнители

| Контракт | Поведение |
|---|---|
| `BurnExecutor` | Переводит AVAX на `0x0100000000000000000000000000000000000000`, «чёрную дыру» C-Chain, через самоуничтожающийся инсинератор. Если этот путь когда-нибудь откажет, сжигает на бесключевой адрес `0x…dEaD`, а не откатывает транзакцию |
| `StakeExecutor` | `submit()` в ликвидный стейкинг (sAVAX в mainnet). Пути вывода нет, поэтому стейк навсегда принадлежит протоколу. Если стейкинг приостановлен, AVAX хранится как `pendingStake`, и любой может позже вызвать `stakePending(sourceChainId)` |
| `TimelockExecutor` | Блокировки на 1, 2 или 4 года для каждого вклада. `release(id)` после срока не требует разрешений |
| `TreasuryExecutor` | Передаёт средства в управляемую казну |

### ContributionRegistry

On-chain учёт всех вкладов. `recordContribution` и `recordConfig` доступны только `WRITER_ROLE`, то есть приёмнику. Приёмники можно заменять без потери истории.

## Формат сообщения

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```
