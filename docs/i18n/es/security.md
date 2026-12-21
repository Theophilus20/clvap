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
