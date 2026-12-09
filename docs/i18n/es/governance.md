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
