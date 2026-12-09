---
title: Introducción
order: 1
---
# Introducción

CLVAP, el **Cross-L1 Value Accrual Protocol** (protocolo de acumulación de valor entre L1), permite que cualquier L1 soberana de Avalanche envíe una parte de sus ingresos, fijada por su gobernanza, a destinos de AVAX en la red primaria: **quema**, **staking**, **bloqueo** o **tesorería**.

Avalanche escala de forma horizontal. Cada L1 puede usar su propio token de gas, así que la actividad económica de una L1 puede crecer enormemente sin generar casi demanda de AVAX. CLVAP cierra esa brecha con un único protocolo voluntario construido con componentes nativos de Avalanche.

> El crecimiento de las L1 se convierte en escasez de AVAX: medible, on-chain y componible.

## Cómo funciona en un párrafo

Un **módulo de acumulación** en la L1 se queda con `rateBps` de cada flujo de ingresos y envía el resto a la tesorería de la L1. Los tokens acumulados se convierten en AVAX mediante adaptadores DEX autorizados o intenciones de subasta holandesa que ejecutan los solvers. Después, un `flush()` sin permisos envía ese AVAX **junto con** su carga útil de enrutamiento a la C-Chain en un único ICTT `sendAndCall`. El **receptor de CLVAP** autentica la entrega y la reparte de forma atómica entre los destinos, y el **registro de contribuciones** la guarda con protección contra repeticiones y ventanas móviles.

## Por qué el diseño minimiza la confianza

- **Los importes se entregan, no se declaran.** El receptor acredita el `msg.value` liberado por el home de token ICTT de confianza, nunca una cifra dentro de un mensaje.
- **La autenticación proviene de componentes nativos.** La cadena de origen, el módulo de origen y el emisor del token se comprueban contra el registro, e ICM los atestigua con firmas BLS de los validadores de la L1.
- **Los cambios son creíbles.** Las tasas de acumulación están dentro de límites inmutables (1–20 %), los cambios esperan un timelock on-chain de siete días y cada cambio se anuncia a la C-Chain mediante Teleporter.
- **El valor nunca se pierde.** Una entrega rechazada vuelve a la tesorería de CLVAP, sin acreditarse.

## Siguientes pasos

| Eres… | Empieza aquí |
|---|---|
| Quien evalúa el protocolo | [Arquitectura](/docs/architecture) · [Seguridad](/docs/security) |
| Un equipo de L1 | [Guía de integración](/docs/integration) · [Configurador de integración](/integrate) |
| Desarrollador | [Inicio rápido](/docs/quickstart) · [Referencia de contratos](/docs/contracts) |
| Responsable del despliegue | [Despliegue en mainnet](/docs/deployment) · [Gobernanza](/docs/governance) |
