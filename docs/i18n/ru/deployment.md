---
title: Развёртывание в mainnet
order: 6
---
# Развёртывание в mainnet

Продакшен-скрипты устроены так, чтобы ошибка проявлялась **до** любого развёртывания, а у того, кто развёртывает, **после** не оставалось никаких полномочий.

## Проверенные зависимости mainnet

Каждая зависимость прочитана из живых сетей и повторно проверяется on-chain при предварительной проверке:

| Зависимость | Avalanche C-Chain | Выполняемая проверка |
|---|---|---|
| ID блокчейна C-Chain | `0x0427d4b2…3fd652` | прекомпайл Warp `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | байткод присутствует |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, свежий раунд |
| sAVAX (ликвидный стейкинг) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| AVAX NativeTokenHome | предоставляет каждая L1 | байткод присутствует |

В Fuji предварительная проверка сверяет ID блокчейна `0x7fc93d85…ac10d5`, тот же адрес Teleporter и фид AVAX / USD `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Репетиция на форке mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Репетиция развёртывает всё на форке состояния mainnet и проводит гибридный вклад в 10 AVAX через **реальный** фид Chainlink, **реальный** sAVAX и **реальную** «чёрную дыру». Затем она выполняет полную передачу прав таймлоку, действуя от имени мультисига, и громко падает, если какой-либо шаг отклоняется. Успешный запуск выглядит так:

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Развёртывание

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Переменная | По умолчанию | Значение |
|---|---|---|
| `CLVAP_MULTISIG` | обязательна | Safe, который предлагает и исполняет действия через таймлок |
| `AVAX_TOKEN_HOMES` | нет | Доверенные ICTT homes через запятую |
| `TIMELOCK_MIN_DELAY` | `172800` в mainnet | Задержка таймлока в секундах; в mainnet предварительная проверка требует не меньше одного дня |
| `PRICE_FEED_MAX_AGE` | `90000` | Максимальный возраст данных оракула |
| `CLVAP_TREASURY` | таймлок | Казна и бенефициар блокировок |

## 3. Передача прав администратора

Скрипт вызывает `beginDefaultAdminTransfer(timelock)` в каждом контракте и записывает два файла Safe Transaction Builder:

- `deployments/avalanche-handoff-1-schedule.safe.json`: запланировать `acceptDefaultAdminTransfer()` для каждого контракта
- `deployments/avalanche-handoff-2-execute.safe.json`: исполнить после задержки

После этого всем управляет таймлок, у мультисига остаётся только роль стража (пауза), а у того, кто развёртывал, не остаётся ничего.

## Чек-лист запуска

- [ ] Независимый аудит безопасности завершён, замечания устранены
- [ ] Репетиция на форке проходит на том самом коммите, который будет развёрнут
- [ ] Подписанты и порог мультисига подтверждены; мультисиг является контрактом
- [ ] Адреса AVAX NativeTokenHome подтверждены с каждой командой L1
- [ ] Контракты верифицированы в Snowtrace
- [ ] Включён мониторинг `ContributionReceived`, `PriceUnavailable`, `Paused` и неудачных вызовов ICTT
- [ ] Согласован порядок действий при инцидентах: кто может ставить на паузу и как сверяются резервные средства
