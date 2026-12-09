---
title: Despliegue en mainnet
order: 6
---
# Despliegue en mainnet

Los scripts de producción están pensados para que un error falle **antes** de desplegar nada, y para que quien despliega no conserve ningún poder **después**.

## Dependencias de mainnet verificadas

Todas se leyeron de las cadenas en vivo y la comprobación previa las vuelve a verificar on-chain:

| Dependencia | C-Chain de Avalanche | Comprobación |
|---|---|---|
| ID de blockchain de la C-Chain | `0x0427d4b2…3fd652` | precompilado Warp `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | bytecode presente |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, ronda reciente |
| sAVAX (staking líquido) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| NativeTokenHome de AVAX | aportado por cada L1 | bytecode presente |

En Fuji, la comprobación previa verifica el ID de blockchain `0x7fc93d85…ac10d5`, la misma dirección de Teleporter y el feed AVAX / USD `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Ensayar sobre un fork de mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

El ensayo lo despliega todo sobre un estado de mainnet bifurcado y hace pasar una contribución híbrida de 10 AVAX por el feed **real** de Chainlink, el sAVAX **real** y el agujero negro **real**. Después realiza el traspaso completo al timelock suplantando al multisig, y falla de forma clara si algún paso se desvía. Una ejecución correcta tiene este aspecto:

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Desplegar

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Variable | Por defecto | Significado |
|---|---|---|
| `CLVAP_MULTISIG` | obligatoria | Safe que propone y ejecuta a través del timelock |
| `AVAX_TOKEN_HOMES` | ninguna | Homes de ICTT de confianza, separados por comas |
| `TIMELOCK_MIN_DELAY` | `172800` en mainnet | Retraso del timelock en segundos; en mainnet la comprobación previa exige al menos un día |
| `PRICE_FEED_MAX_AGE` | `90000` | Antigüedad máxima aceptada del oráculo |
| `CLVAP_TREASURY` | el timelock | Tesorería y beneficiario de los bloqueos |

## 3. Traspasar la administración

El script inicia `beginDefaultAdminTransfer(timelock)` en cada contrato y escribe dos archivos de Safe Transaction Builder:

- `deployments/avalanche-handoff-1-schedule.safe.json`: programa `acceptDefaultAdminTransfer()` para cada contrato
- `deployments/avalanche-handoff-2-execute.safe.json`: lo ejecuta tras el retraso

Una vez ejecutados, el timelock lo administra todo, el multisig solo conserva el rol de guardián (pausar) y quien desplegó no conserva nada.

## Lista de comprobación para el lanzamiento

- [ ] Auditoría de seguridad independiente terminada y hallazgos resueltos
- [ ] El ensayo sobre fork pasa con el commit exacto que se va a desplegar
- [ ] Firmantes y umbral del multisig confirmados; el multisig es un contrato
- [ ] Direcciones de NativeTokenHome de AVAX confirmadas con cada equipo de L1
- [ ] Contratos verificados en Snowtrace
- [ ] Monitorización activa de `ContributionReceived`, `PriceUnavailable`, `Paused` y las llamadas ICTT fallidas
- [ ] Procedimiento de incidentes acordado: quién puede pausar y cómo se concilian los fondos de respaldo
