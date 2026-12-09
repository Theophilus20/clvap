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
