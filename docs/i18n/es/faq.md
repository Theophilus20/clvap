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
