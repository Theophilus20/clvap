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

La suite ejecuta 57 pruebas: unitarias, de extremo a extremo, adversarias, de fuzz y de invariantes, además de una prueba de gas que fija el coste máximo del receptor en unos 907k de gas.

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
