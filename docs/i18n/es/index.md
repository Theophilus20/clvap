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
