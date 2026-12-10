---
title: Guía de integración
order: 5
---
# Guía de integración

Esta guía es para equipos de L1. Conservas tu token de gas y tu gobernanza. Tú eliges qué parte de los ingresos enviar y adónde.

## Requisitos previos

- Una L1 EVM (Subnet-EVM) con **Teleporter** desplegado. Está en la misma dirección en todas las cadenas.
- Un **remote de AVAX de ICTT** en tu L1 (`ERC20TokenRemote`) emparejado con un **NativeTokenHome** de AVAX en la C-Chain.
- Una versión envuelta de tu token de gas (estilo WETH9).
- Un contrato de gobernanza como administrador, idealmente un `TimelockController` detrás de un Safe.

## 1. Desplegar el módulo de acumulación

Usa el [configurador de integración](/integrate) para elegir una tasa y una estrategia, y despliega con el script de producción:

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

La comprobación previa lee tu ID de blockchain de Avalanche desde el precompilado Warp y verifica que existan todas las dependencias. Después inicia la transferencia de administración en dos pasos a tu timelock.

## 2. Dirigir los ingresos

Apunta las comisiones de bloque al módulo con el precompilado **RewardManager** de Subnet-EVM:

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

Los ingresos de la aplicación se pueden enviar con `deposit()` o transferir directamente y contabilizar con `sync()`.

## 3. Registrarse en la C-Chain

La gobernanza de CLVAP registra tu ID de blockchain, tu módulo y tu remote de AVAX a través de su timelock. `deploy-l1.ts` escribe un paquete listo para firmar en `deployments/l1-<name>.json`. Una vez registrado, llama a `announceConfig()` para que tu tasa actual aparezca en el registro autenticado.

## 4. Operar

- Los **keepers** convierten los tokens acumulados mediante adaptadores autorizados o abren subastas holandesas para tokens poco líquidos.
- **Cualquiera** puede llamar a `flush()` cuando se hayan acumulado ≥ `flushThreshold` AVAX o haya pasado `maxFlushInterval`.
- Las **comisiones del relayer**, si tu relayer las necesita, se pagan de cada envío mediante `relayerFee` (el `primaryFee` de ICTT) y nunca se acreditan como contribución.

## Elegir tasa y estrategia

| Objetivo | Estrategia sugerida |
|---|---|
| Reducir la oferta de AVAX de forma permanente | `BURN` 100 % |
| Seguridad de la red y rendimiento | `STAKE` 100 % (sAVAX propiedad del protocolo) |
| Retirar AVAX de la circulación durante un plazo fijo | `TIMELOCK` a 2 o 4 años |
| Equilibrada | `HYBRID` 60 / 20 / 20 / 0 |

Las tasas deben estar entre el 1 % y el 20 %. Los cambios esperan al menos siete días antes de aplicarse, para que tu comunidad y el ecosistema los vean venir.
