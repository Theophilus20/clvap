---
title: Arquitectura
order: 3
---
# Arquitectura

CLVAP tiene dos mitades unidas por la capa de interoperabilidad nativa de Avalanche.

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

## Ciclo de vida de una contribución

1. **Captar.** Los ingresos llegan como comisiones nativas (el `RewardManager` de Subnet-EVM apuntando al módulo), como ERC20 enviados o sincronizados, o como parte del MEV. El módulo se queda con `rateBps` y envía el resto a la tesorería de la L1 en la misma transacción.
2. **Convertir.** Los keepers hacen swaps con adaptadores autorizados, protegidos contra el slippage por la variación de saldo del propio módulo. Como alternativa, una intención de subasta holandesa reduce su precio de forma lineal y cualquier solver puede ejecutarla, total o parcialmente.
3. **Comprometer.** Cada conversión amplía una cadena de hashes: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Transportar.** `flush()` no requiere permisos una vez alcanzado un umbral o intervalo. Llama a ICTT `sendAndCall`, que quema el remote de AVAX en la L1. Después, el `NativeTokenHome` de la C-Chain libera AVAX nativo al receptor junto con la carga útil.
5. **Autenticar.** El receptor comprueba cuatro cosas: un home de token de confianza, un `sourceBlockchainID` registrado y activo, el módulo registrado como `originSenderAddress` y el remote de AVAX registrado como `originTokenTransferrerAddress`.
6. **Ejecutar.** El router reparte según el vector de asignación. La quema va al agujero negro de coreth `0x0100…0000`, el staking emite sAVAX propiedad del protocolo, el bloqueo retiene el AVAX 1, 2 o 4 años y la tesorería lo envía a la gobernanza.
7. **Registrar.** El registro guarda un nullifier de nonce, el AVAX y el USD acumulados, los totales por destino, ventanas diarias en búfer circular y un registro de tasas autenticado por ICM.

## Las estrategias son vectores de asignación

Cada estrategia es un vector `(burn, stake, lock, treasury)` en puntos básicos que suma 10 000, empaquetado en un `uint64` junto con la tasa. `BURN`, `STAKE`, `TIMELOCK` y `TREASURY` son vectores puros, y `HYBRID` es cualquier mezcla. El router asigna el resto del redondeo al destino de mayor peso, de modo que `burned + staked + locked + treasury == msg.value` siempre se cumple. Las pruebas de fuzz y de invariantes comprueban esta propiedad.

## Capa de datos

El registro mantiene un búfer circular diario de 384 posiciones por L1, más otro para todo el ecosistema. Eso permite escrituras O(1) y vistas que cualquier contrato puede leer:

| Vista | Devuelve |
|---|---|
| `stats(id)` | AVAX / USD acumulados, totales por destino, número de contribuciones |
| `windowTotals(id, days)` | totales móviles de 1 a 365 días |
| `dailySeries(id, days)` | series diarias listas para gráficos |
| `leaderboard(days, limit)` | clasificación, con `days = 0` para el total acumulado |
| `configHistory(id)` | registro de tasas y estrategias autenticado por ICM |
| `standings(days, offset, count)` | posiciones sin ordenar por páginas, para registros muy grandes |
