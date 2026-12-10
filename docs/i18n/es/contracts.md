---
title: Referencia de contratos
order: 4
---
# Referencia de contratos

Solidity 0.8.28, OpenZeppelin 5, compilado vía IR. Todos los contratos con administrador usan `AccessControlDefaultAdminRules`, de modo que la transferencia de administración se hace en dos pasos con un retraso de dos días.

## Contratos de la L1

### AccrualModule

| Función | Acceso | Propósito |
|---|---|---|
| `deposit(token, amount)` | cualquiera | Enviar ingresos ERC20 (seguro con tokens con comisión por transferencia) |
| `depositNative()` | cualquiera | Enviar ingresos nativos (se envuelven) |
| `harvestNative()` | cualquiera | Contabilizar las comisiones acreditadas por `RewardManager` |
| `sync(token)` | cualquiera | Contabilizar tokens transferidos directamente |
| `proposeConfig(rate, split, tier)` | admin | Programar un cambio; se aplica tras `configDelay` (≥ 7 días) |
| `executeConfig()` | cualquiera | Aplicar un cambio vencido y anunciarlo mediante Teleporter |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | keeper | Hacer un swap con un adaptador autorizado |
| `openAuction(token, amountIn, startOut, endOut, duration)` | keeper | Depositar tokens en una subasta holandesa |
| `fill(id, amountIn, maxAvaxIn)` | cualquiera | Ejecución por un solver, se permite parcial |
| `closeAuction(id)` | keeper / cualquiera tras vencer | Devolver el depósito no ejecutado |
| `flush()` | cualquiera | Enviar el AVAX acumulado a la C-Chain al alcanzar un umbral o intervalo |
| `pause()` / `unpause()` | guardián / admin | Parada de emergencia de conversiones y envíos |

### UniswapV2Adapter

Un adaptador sin estado para cualquier AMM de tipo V2. `data = abi.encode(address[] path, uint256 deadline)`.

## Contratos de la C-Chain

### CLVAPReceiver

Implementa `INativeSendAndCallReceiver.receiveTokens` (ICTT) e `ITeleporterReceiver.receiveTeleporterMessage` (ICM). Si la autenticación falla, revierte, y entonces ICTT envía el AVAX al `fallbackRecipient` del flush.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` solo pueden llamarla quienes tienen `CALLER_ROLE`, es decir, el receptor. Devuelve los importes exactos por destino.

### Ejecutores

| Contrato | Comportamiento |
|---|---|
| `BurnExecutor` | Mueve el AVAX a `0x0100000000000000000000000000000000000000`, el agujero negro de la C-Chain, mediante un incinerador autodestructivo. Si esa vía llegara a fallar, quema en la dirección sin clave `0x…dEaD` en lugar de revertir |
| `StakeExecutor` | `submit()` al staking líquido (sAVAX en mainnet). No tiene vía de retiro, así que el stake es propiedad permanente del protocolo. Si el staking está en pausa, el AVAX se guarda como `pendingStake` y cualquiera puede llamar a `stakePending(sourceChainId)` más tarde |
| `TimelockExecutor` | Bloqueos de 1, 2 o 4 años por contribución. `release(id)` no requiere permisos tras el vencimiento |
| `TreasuryExecutor` | Envía a la tesorería gobernada |

### ContributionRegistry

El registro on-chain de todas las contribuciones. `recordContribution` y `recordConfig` están restringidas a `WRITER_ROLE`, es decir, al receptor. Los receptores pueden sustituirse sin perder el historial.

## Formato de mensaje

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```
