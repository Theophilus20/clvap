=== index.md ===
---
title: Introducción
order: 1
---
# Introducción

CLVAP (Cross-L1 Value Accrual Protocol) es un conjunto de contratos inteligentes que envía una parte de los ingresos de una L1 de Avalanche a AVAX.

Cada L1 de Avalanche puede usar su propio token de gas, así que se puede usar una L1 sin tener nunca AVAX. CLVAP le da a una L1 una forma de pasar parte de sus ingresos a AVAX. La gobernanza de la L1 elige la proporción, entre el 1 % y el 20 %, y a dónde va el AVAX:

- **Quema:** se retira de la oferta para siempre.
- **Staking:** se pone en staking mediante staking líquido, lo que ayuda a proteger la red primaria.
- **Bloqueo:** se guarda en un timelock durante 1, 2 o 4 años.
- **Tesorería:** se envía a una tesorería controlada por la gobernanza.

Unirse es opcional. CLVAP usa solo la interoperabilidad nativa de Avalanche: ICM, Teleporter e ICTT.

## Cómo funciona

Una integración de CLVAP tiene tres partes:

- **Accrual Module (en la L1):** se queda con la proporción acordada de cada ingreso y envía el resto a la tesorería de la L1.
- **CLVAP Receiver (en la C-Chain):** comprueba cada entrega y reparte el AVAX entre quema, staking, bloqueo y tesorería.
- **Contribution Registry (en la C-Chain):** registra cada contribución. Otros contratos y aplicaciones pueden leerlo.

Un pago pasa por cuatro pasos:

1. El Accrual Module se queda con `rateBps` de cada ingreso.
2. Convierte los tokens que retiene en AVAX, mediante un adaptador DEX aprobado o una subasta holandesa que ejecutan los solvers.
3. Cualquiera puede llamar a `flush()`, que envía el AVAX y sus instrucciones de enrutamiento a la C-Chain en un único ICTT `sendAndCall`.
4. El receptor comprueba la entrega y reparte el AVAX en una sola transacción, y el registro la guarda.

## Modelo de seguridad

- **Importes:** El receptor cuenta el AVAX que recibe de verdad (`msg.value` del home de token ICTT de confianza). Nunca se fía de un importe escrito en un mensaje.
- **Comprobación del remitente:** La cadena de origen, el módulo emisor y el transferidor del token deben estar registrados. ICM demuestra de dónde viene un mensaje con firmas BLS de los validadores de la L1.
- **Cambios de tasa:** Las tasas deben estar entre el 1 % y el 20 %. Un cambio espera siete días en un timelock on-chain y se anuncia a la C-Chain mediante Teleporter.
- **Entregas rechazadas:** Si el receptor rechaza una entrega, el AVAX va a la tesorería de CLVAP y no cuenta como contribución.

## Siguientes pasos

| Eres… | Empieza aquí |
|---|---|
| Quien evalúa el protocolo | [Arquitectura](/docs/architecture) · [Seguridad](/docs/security) |
| Un equipo de L1 | [Guía de integración](/docs/integration) · [Configurador de integración](/integrate) |
| Desarrollador | [Inicio rápido](/docs/quickstart) · [Referencia de contratos](/docs/contracts) |
| Responsable del despliegue | [Despliegue en mainnet](/docs/deployment) · [Gobernanza](/docs/governance) |

=== quickstart.md ===
---
title: Inicio rápido
order: 2
---
# Inicio rápido

Ejecuta el protocolo completo en local en unos cinco minutos: contratos, pruebas, una economía simulada con varias L1 y este panel leyendo datos on-chain en directo.

## Requisitos

- Node.js 22 o posterior
- Git

## 1. Instalar y probar

```bash
cd contracts
npm install
npm test
```

La suite ejecuta 63 pruebas: unitarias, de extremo a extremo, adversarias, de fuzz y de invariantes, además de una prueba de gas que fija el coste máximo del receptor en unos 907k de gas.

## 2. Ejecutar el panel

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

El panel se abre en modo **Simulación**: un modelo determinista de 12 L1 ficticias que usan CLVAP.

## 3. Pasar a datos en directo con una cadena local

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

El script despliega el núcleo de la C-Chain y tres módulos de acumulación de L1 en una misma EVM local, y luego hace pasar 45 días de contribuciones por la ruta real **ICTT → receptor → router → registro**. Escribe `app/public/deployment.local.json` y la insignia de la cabecera cambia a **Chain 31337**.

> En local, los endpoints de ICM e ICTT son simulados, porque Teleporter e ICTT necesitan conjuntos de validadores reales. El ensayo sobre fork de [Despliegue en mainnet](/docs/deployment) usa el feed real de Chainlink, el sAVAX real y el estado real de la C-Chain.

## 4. Soporte en producción

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` sirve el sitio y el endpoint `/api/support` protegido contra bots. Los tickets se envían por correo a la bandeja del equipo (a través de Resend desde tu propio dominio, o cualquier servidor SMTP como Gmail) y también pueden ir a un webhook de Slack o Discord. La dirección del equipo se guarda solo en la configuración del servidor y nunca aparece en el sitio. En Vercel, el mismo endpoint se ejecuta como funciones serverless (consulta el README). Define `TURNSTILE_SECRET` y `VITE_TURNSTILE_SITE_KEY` para añadir Cloudflare Turnstile a la prueba de trabajo integrada.

## 5. Ensayar un despliegue en mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Hace un fork de la mainnet de Avalanche en directo y ejecuta el despliegue de producción de principio a fin: comprobaciones previas contra los contratos reales, traspaso al timelock y una prueba de humo que quema, hace staking y valora AVAX mediante las integraciones reales.

=== architecture.md ===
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

=== contracts.md ===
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

=== integration.md ===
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

=== deployment.md ===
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

=== security.md ===
---
title: Seguridad
order: 7
---
# Seguridad

> CLVAP tiene calidad de implementación y está ampliamente probado, pero **aún no ha pasado una auditoría independiente**. No hagas pasar valores importantes hasta que termine una auditoría.

## Auditoría interna

Una revisión interna en diciembre de 2026 combinó análisis estático, revisión manual línea por línea, campañas largas de fuzz e invariantes, pruebas de carga y un ensayo sobre fork de mainnet. Cada hallazgo se corrigió y quedó cubierto por una prueba de regresión. El informe completo está en el repositorio, en `docs/audits/2026-12-internal-review.md`.

| ID | Hallazgo | Gravedad | Estado |
|---|---|---|---|
| CLV-01 | El agujero negro de la C-Chain rechaza transferencias simples, así que las quemas fallarían en mainnet | Alta | Corregido |
| CLV-02 | Las quemas dependen de SELFDESTRUCT; un cambio futuro de la EVM podría romperlas | Media | Corregido (respaldo `0x…dEaD`) |
| CLV-03 | Un protocolo de staking en pausa devolvía contribuciones completas a la tesorería | Baja | Corregido (`pendingStake`) |
| CLV-04 | Se podían forzar envíos por intervalo aunque la comisión del relayer se llevara casi todo el valor | Baja | Corregido (comisión ≤ 10 %) |
| CLV-05 | El límite de peticiones de la API de soporte se podía saltar con un `X-Forwarded-For` falsificado | Media | Corregido (`TRUST_PROXY`) |
| CLV-06 | Faltaban comprobaciones de dirección cero en los setters de gobernanza | Baja | Corregido |
| CLV-07 | Inyección de menciones en el webhook y cabeceras de seguridad ausentes | Baja | Corregido |
| CLV-08 | El límite de peticiones del soporte no se aplicaba con peticiones simultáneas; sin datos de tiempo se saltaba la verificación antibots | Media | Corregido |
| CLV-09 | Las clasificaciones del registro superaban los límites de gas de los RPC públicos con unas 100 L1 | Media | Corregido |
| CLV-10 | El staking diferido perdía la atribución de participaciones por L1 | Baja | Corregido |
| CLV-11 | Parámetros de despliegue inválidos podían dejar un despliegue a medias | Baja | Corregido |
| CLV-12 | La Content Security Policy de producción bloqueaba el script del tema y las fuentes incrustadas | Baja | Corregido |
| CLV-13 | Las páginas cargadas bajo demanda no se recuperaban tras un fallo de descarga | Baja | Corregido |
| CLV-14 | Refuerzo del servidor de producción: compresión, caché y respuestas de error | Informativa | Corregido |
| CLV-15 | Accesibilidad: contraste del texto, anclas de títulos en todas las escrituras, diseño a 320 px | Informativa | Corregido |
| CLV-16 | En alojamiento serverless, la protección contra repeticiones y el límite de peticiones solo valían dentro de una instancia | Media | Corregido |
| CLV-17 | Los límites de gas predeterminados del puente hacían fallar cada flush en el puente ICTT real | Media | Corregido |

## Modelo de amenazas

| Amenaza | Mitigación | Estado |
|---|---|---|
| Contribuciones falsas declaradas | Los importes son el `msg.value` entregado por el home ICTT de confianza, atestiguado por ICM, desde el módulo y el remote registrados | Eliminado |
| Repetición de mensajes | Teleporter entrega cada mensaje una vez, y además el registro invalida `(blockchainId, nonce)` de forma permanente | Mitigado |
| MEV / sándwich en la conversión | Adaptadores solo para keepers con `minOut` según la variación de saldo; subastas holandesas con competencia entre solvers | Mitigado |
| Cambio malicioso de la tasa | Límites inmutables de 1–20 %, timelock de al menos 7 días y anuncio mediante Teleporter | Mitigado |
| Fallo del oráculo | El USD solo se usa para la contabilidad. Un feed obsoleto registra 0 $ y nunca bloquea el valor | Contenido |
| Retransmisión desordenada | La configuración solo se aplica si su nonce es estrictamente más reciente; las contribuciones no dependen del orden | Mitigado |
| El destino de la quema rechaza transferencias | Las quemas usan un incinerador autodestructivo que acredita el agujero negro sin ejecutar su código. Verificado con el estado real de mainnet | Mitigado |
| Compromiso de la clave de administración | Transferencia de administración en dos pasos con retraso de 2 días, gobernanza por timelock y un guardián que solo puede pausar | Mitigado |
| Error en el receptor | Los receptores se sustituyen sin perder el historial; con el receptor en pausa, ICTT devuelve los fondos a la tesorería | Contenido |

## Invariantes bajo prueba

La suite de invariantes ejecuta secuencias aleatorias de depósitos, conversiones, envíos, retransmisiones y saltos en el tiempo, y comprueba tras cada paso que:

1. Cada AVAX acreditado en el registro llegó exactamente a un destino.
2. El AVAX quemado es igual al aumento del saldo del agujero negro.
3. El AVAX enviado desde la L1 es igual al AVAX acreditado en la C-Chain.
4. La contabilidad de AVAX del módulo es igual a su saldo real de tokens.
5. El desglose por destino siempre suma el total acumulado.

## Descubierto en el ensayo sobre fork de mainnet

El agujero negro de la C-Chain `0x0100…0000` contiene bytecode heredado que **revierte las transferencias simples de AVAX**. En una cadena local vacía, una quema parece funcionar. En mainnet, todas las quemas habrían fallado y vuelto a la tesorería. Ahora `BurnExecutor` quema mediante un `Incinerator` de un solo uso que hace `selfdestruct` hacia el agujero negro. Eso acredita la dirección sin ejecutar su código. Una prueba de regresión coloca código que revierte en el agujero negro para demostrar que las quemas siguen llegando.

## Análisis estático

Slither analizó los 52 contratos durante la auditoría interna. Los 49 resultados se revisaron: los problemas reales se corrigieron y el resto son falsos positivos documentados (la indexación del búfer circular marcada como aleatoriedad débil y la medición deliberada de la variación de saldo). Slither también se ejecuta en CI en cada pull request.

## Informar de una vulnerabilidad

Comunícala en privado a los mantenedores. No abras issues públicas para informes de seguridad. Incluye los pasos para reproducirla y el commit afectado.

=== governance.md ===
---
title: Gobernanza
order: 8
---
# Gobernanza

## Roles

| Rol | Titular | Puede |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Conceder roles, definir ejecutores, definir el feed de precios |
| `GOVERNOR_ROLE` (registro) | CLVAPTimelock | Registrar, actualizar y suspender L1 |
| `GUARDIAN_ROLE` (receptor) | Multisig de CLVAP | Solo pausar. Reanudar requiere el timelock |
| `WRITER_ROLE` (registro) | CLVAPReceiver | Registrar contribuciones y configuraciones |
| `CALLER_ROLE` (router) | CLVAPReceiver | Ejecutar los repartos de asignación |

En cada L1, la gobernanza propia de la L1 tiene el rol de administrador del módulo de acumulación. CLVAP **no** tiene ningún poder sobre el módulo de una L1.

## Proceso

1. El multisig propone una acción al timelock con `schedule` / `scheduleBatch`.
2. La acción se puede ejecutar tras `minDelay` (dos días en mainnet).
3. El multisig la ejecuta. Cualquiera puede vigilar los eventos `CallScheduled` del timelock y reaccionar durante el retraso.

## Descentralización progresiva

Los datos del registro, es decir, las puntuaciones de contribución, podrán alimentar en el futuro el peso de gobernanza o programas de incentivos. La gobernanza ponderada por contribución está en la hoja de ruta (especificación §9, fase 4).

=== faq.md ===
---
title: Preguntas frecuentes
order: 9
---
# Preguntas frecuentes

### ¿Mi L1 tiene que usar AVAX como gas?
No. CLVAP está pensado para L1 con su propio token de gas. Envías una parte de los ingresos y tus usuarios nunca tocan AVAX.

### ¿Puede CLVAP quedarse con más de la tasa configurada?
No. El módulo se queda exactamente con `rateBps` y envía el resto a tu tesorería en la misma transacción. Las tasas están limitadas al 1–20 % por parámetros inmutables del constructor.

### ¿Y si el receptor de la C-Chain está caído o en pausa?
ICTT entrega el AVAX al destinatario de respaldo del flush, la tesorería de CLVAP, y no se acredita nada. Los fondos nunca se quedan atascados en un puente.

### ¿Quién paga a los relayers?
Si quieres, tu módulo, mediante `relayerFee`, que se descuenta de cada envío. Las comisiones nunca cuentan como contribución.

### ¿Cómo se calcula el valor en USD?
Con el feed de Chainlink AVAX / USD de la C-Chain en el momento de la recepción. Si el feed está obsoleto, el registro anota 0 $ para esa contribución y el AVAX sigue fluyendo.

### ¿Los datos del panel son reales?
En modo **Simulación** muestra un modelo determinista con L1 ficticias. Conectado a una cadena, lee directamente el `ContributionRegistry` desplegado.

=== changelog.md ===
---
title: Registro de cambios
order: 10
---
# Registro de cambios

## v1.2.0: auditoría interna

- **Corregido:** las quemas recurren a la dirección sin clave `0x…dEaD` si la vía del incinerador llega a fallar. El stake se guarda como `pendingStake` mientras el staking líquido está en pausa. Los envíos por intervalo exigen que la comisión del relayer no supere el 10 %. Se añadieron comprobaciones de dirección cero y parámetros de evento indexados.
- **API de soporte:** `X-Forwarded-For` solo se acepta detrás de un proxy (`TRUST_PROXY=1`), las menciones del webhook se neutralizan, la memoria del límite de peticiones está acotada y se define una Content Security Policy.
- **Escala y accesibilidad:** las ventanas del registro leen depósitos semanales (un año cuesta unas 64 lecturas en lugar de 365), las clasificaciones se ordenan en O(n log n) y `standings` pagina registros muy grandes. El staking diferido se registra por L1: `stakePending` ahora recibe el ID de la cadena de origen. La aplicación carga páginas e idiomas de la documentación bajo demanda y cumple el contraste WCAG AA.
- **Documentación:** documentación completa en los 9 idiomas, archivos de comunidad de GitHub y CI con pruebas, comprobaciones i18n y Slither.

## v1.1.0

- **Hallazgo en mainnet:** el ensayo sobre fork mostró que el agujero negro real de la C-Chain rechaza las transferencias simples. Ahora las quemas pasan por un `Incinerator` autodestructivo, con prueba de regresión.
- **Aplicación:** 9 idiomas (English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский) con comprobación de completitud al compilar. Soporte protegido contra bots, navegación móvil y una app instalable (PWA) para móviles y ordenadores.
- **Contratos:** transferencia de administración en dos pasos con retraso en todos los contratos (`AccessControlDefaultAdminRules`), soporte de comisión del relayer en `flush()`, comprobaciones de dirección cero en los setters de los ejecutores y un contrato de gobernanza `CLVAPTimelock`.
- **Pruebas:** suite de invariantes (conservación entre destinos, agujero negro, puente y contabilidad del módulo), prueba de gas del peor caso del receptor y pruebas de comisión del relayer y de transferencia de administración.
- **Despliegue:** scripts de producción para la C-Chain y las L1 con comprobación previa on-chain, paquetes de traspaso para Safe Transaction Builder y un ensayo sobre fork de mainnet con prueba de humo en directo.
- **Aplicación:** nuevo sistema de diseño con temas claro y oscuro, la identidad Compound, sistema de animación de píxeles y matriz de puntos, cargador Unicode y páginas de documentación, estado y aspectos legales.

## v1.0.0

- Primera implementación de la especificación v1.1: módulo de acumulación, transporte ICTT, receptor, router, cuatro ejecutores y el registro de contribuciones.

=== legal/terms.md ===
---
title: Términos de uso
---
# Términos de uso

_Última actualización: 8 de diciembre de 2026_

Estos Términos regulan tu uso del sitio web y del panel de CLVAP (la «Interfaz»). Al usar la Interfaz, los aceptas.

## 1. Qué es la Interfaz

La Interfaz es una ventana de solo lectura a los datos públicos de blockchain y a los smart contracts de código abierto que forman el Cross-L1 Value Accrual Protocol (el «Protocolo»). La Interfaz no custodia activos, no ejecuta transacciones en tu nombre ni te da control sobre ningún contrato.

## 2. Sin asesoramiento

Nada de lo que aparece en la Interfaz constituye asesoramiento financiero, de inversión, legal o fiscal. Las cifras del modo Simulación proceden de un modelo con redes ficticias y son solo ilustrativas.

## 3. Software de código abierto

Los smart contracts del Protocolo se ofrecen bajo la licencia MIT, «tal cual», sin garantía de ningún tipo. Los smart contracts pueden contener errores, y interactúas con ellos bajo tu propia responsabilidad.

## 4. Tus responsabilidades

Eres responsable de cumplir las leyes que te sean aplicables, de la seguridad de tus propias claves y de verificar cualquier transacción antes de firmarla.

## 5. Sin garantía; limitación de responsabilidad

En la máxima medida permitida por la ley, la Interfaz y el Protocolo se ofrecen sin garantías, y los colaboradores no son responsables de ninguna pérdida derivada de su uso.

## 6. Independencia

CLVAP es un proyecto independiente del ecosistema. No está afiliado a Ava Labs, Inc. ni a la Avalanche Foundation, ni cuenta con su respaldo ni es operado por ellas. «Avalanche» y «AVAX» se usan con fines descriptivos.

## 7. Cambios

Podemos actualizar estos Términos. Seguir usando la Interfaz tras una actualización supone aceptar los nuevos Términos.

=== legal/privacy.md ===
---
title: Política de privacidad
---
# Política de privacidad

_Última actualización: 9 de diciembre de 2026_

La Interfaz de CLVAP está diseñada para recopilar lo mínimo posible.

## Lo que no recopilamos

- Ni cuentas ni firmas de billetera
- Ninguna cookie de analítica, publicidad o seguimiento
- Ninguna huella digital del navegador

## Lo que queda en tu dispositivo

- La **preferencia de tema** (`clvap-theme`) y la **preferencia de idioma** (`clvap-lang`) en el almacenamiento local de tu navegador, usadas solo para recordar tus elecciones.

## Solicitudes de soporte

Si nos contactas a través del formulario de soporte, recibimos el nombre, el correo electrónico, el proyecto y el mensaje que introduces, además de tu dirección IP para limitar peticiones. Solo los usamos para responder a tu solicitud y proteger el formulario contra abusos. Los tickets llegan al canal privado de soporte del equipo y se guardan en una bandeja de soporte.

## Peticiones de red

Para mostrar datos, tu navegador solicita datos públicos de blockchain a un endpoint RPC (en modo local, el nodo que tú ejecutas). Esos proveedores pueden registrar las peticiones según sus propias políticas. Las fuentes y el código se sirven con la propia Interfaz, sin CDN de terceros.

## Cambios

Si esta política cambia, actualizaremos la fecha indicada arriba.

=== legal/risk.md ===
---
title: Aviso de riesgos
---
# Aviso de riesgos

_Última actualización: 8 de diciembre de 2026_

Participar en CLVAP o depender de él conlleva riesgos. Léelo con atención.

- **Riesgo de los smart contracts.** Los contratos pueden contener vulnerabilidades no descubiertas. Hasta que termine una auditoría independiente, trata el Protocolo como experimental.
- **Riesgo de interoperabilidad.** CLVAP depende de Avalanche ICM, Teleporter e ICTT. Un fallo en estos sistemas o en los relayers puede retrasar o desviar las entregas. Las entregas rechazadas vuelven a la tesorería.
- **Riesgo del oráculo.** Las cifras en USD dependen de Chainlink. Los datos obsoletos se registran como 0 $ y no afectan a los flujos de valor.
- **Riesgo del staking líquido.** El AVAX en staking se mantiene como un token de staking líquido de terceros (sAVAX en mainnet) y conlleva los riesgos de ese protocolo.
- **Riesgo de gobernanza.** Un multisig comprometido podría programar acciones dañinas. El retraso del timelock existe para que la comunidad pueda reaccionar.
- **Las quemas son irreversibles.** Nadie puede recuperar el AVAX enviado al agujero negro de la C-Chain.
- **Riesgo regulatorio.** El tratamiento legal de las transferencias de valor entre cadenas varía según la jurisdicción y puede cambiar.
