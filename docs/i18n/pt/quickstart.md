---
title: Início rápido
order: 2
---
# Início rápido

Rode o protocolo completo localmente em cerca de cinco minutos: contratos, testes, uma economia simulada com várias L1s e este painel lendo dados on-chain ao vivo.

## Requisitos

- Node.js 22 ou mais recente
- Git

## 1. Instalar e testar

```bash
cd contracts
npm install
npm test
```

A suíte roda 57 testes: unitários, ponta a ponta, adversariais, de fuzz e de invariantes, além de um teste de gás que fixa o custo máximo do receptor em cerca de 907k de gás.

## 2. Rodar o painel

```bash
cd app
npm install
npm run dev        # http://localhost:5180
```

O painel abre no modo **Simulação**: um modelo determinístico de 12 L1s fictícias usando o CLVAP.

## 3. Ir ao vivo com uma rede local

```bash
cd contracts
npx hardhat node                                              # terminal 1
npx hardhat run scripts/deploy-local.ts --network localhost   # terminal 2
```

O script implanta o núcleo da C-Chain e três módulos de acúmulo de L1 em uma mesma EVM local e depois faz 45 dias de contribuições passarem pelo caminho real **ICTT → receptor → roteador → registro**. Ele grava `app/public/deployment.local.json`, e o selo do cabeçalho muda para **Chain 31337**.

> Localmente, os endpoints de ICM e ICTT são simulados, porque o Teleporter e o ICTT precisam de conjuntos reais de validadores. O ensaio em fork de [Implantação na mainnet](/docs/deployment) usa o feed real da Chainlink, o sAVAX real e o estado real da C-Chain.

## 4. Suporte em produção

```bash
cd app
npm run build
SUPPORT_SECRET=<random-32-bytes> SUPPORT_EMAIL_TO=<team inbox> SUPPORT_EMAIL_FROM=<support@your-domain> RESEND_API_KEY=<key> npm start   # :8080
```

`server/serve.ts` serve o site e o endpoint `/api/support` protegido contra bots. Os chamados são enviados por e-mail para a caixa da equipe (pelo Resend a partir do seu próprio domínio, ou qualquer servidor SMTP como o Gmail) e também podem ir para um webhook do Slack ou Discord. O endereço da equipe fica só na configuração do servidor e nunca aparece no site. Na Vercel, o mesmo endpoint roda como funções serverless (veja o README). Defina `TURNSTILE_SECRET` e `VITE_TURNSTILE_SITE_KEY` para somar o Cloudflare Turnstile à prova de trabalho embutida.

## 5. Ensaiar uma implantação na mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

Isso faz um fork da mainnet da Avalanche ao vivo e executa a implantação de produção de ponta a ponta: verificações prévias nos contratos reais, transferência para o timelock e um teste de fumaça que queima, faz stake e precifica AVAX pelas integrações reais.
