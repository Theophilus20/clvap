---
title: Guia de integração
order: 5
---
# Guia de integração

Este guia é para equipes de L1. Você mantém seu token de gás e sua governança. Você escolhe qual parte da receita enviar e para onde.

## Pré-requisitos

- Uma L1 EVM (Subnet-EVM) com o **Teleporter** implantado. Ele fica no mesmo endereço em todas as redes.
- Um **remote de AVAX do ICTT** na sua L1 (`ERC20TokenRemote`) pareado com um **NativeTokenHome** de AVAX na C-Chain.
- Uma versão embrulhada do seu token de gás (estilo WETH9).
- Um contrato de governança como administrador, de preferência um `TimelockController` atrás de um Safe.

## 1. Implantar o módulo de acúmulo

Use o [configurador de integração](/integrate) para escolher uma taxa e uma estratégia e implante com o script de produção:

```bash
L1_RPC_URL=https://your-l1/rpc DEPLOYER_KEY=0x… \
L1_NAME=MyL1 L1_ADMIN=0xTimelock L1_TREASURY=0xTreasury KEEPER=0xKeeper \
AVAX_REMOTE=0x… WRAPPED_NATIVE=0x… C_CHAIN_TOKEN_HOME=0x… \
CLVAP_RECEIVER=0x… CLVAP_FALLBACK=0x… RATE_BPS=1000 SPLIT=10000,0,0,0 \
npx hardhat run scripts/deploy-l1.ts --network l1
```

A verificação prévia lê o ID da sua blockchain Avalanche no precompile Warp e confere se todas as dependências existem. Em seguida, inicia a transferência de administração em duas etapas para o seu timelock.

## 2. Direcionar a receita

Aponte as taxas de bloco para o módulo com o precompile **RewardManager** da Subnet-EVM:

```solidity
IRewardManager(0x0200000000000000000000000000000000000004).setRewardAddress(accrualModule);
```

A receita do app pode ser enviada com `deposit()` ou transferida diretamente e contabilizada com `sync()`.

## 3. Registrar na C-Chain

A governança do CLVAP registra o ID da sua blockchain, o módulo e o remote de AVAX pelo timelock dela. `deploy-l1.ts` grava um pacote pronto para assinar em `deployments/l1-<name>.json`. Depois do registro, chame `announceConfig()` para que sua taxa atual apareça no log autenticado do registro.

## 4. Operar

- **Keepers** convertem os tokens acumulados por adaptadores autorizados ou abrem leilões holandeses para tokens pouco líquidos.
- **Qualquer um** pode chamar `flush()` quando houver ≥ `flushThreshold` AVAX acumulados ou quando `maxFlushInterval` tiver passado.
- As **taxas de relayer**, se o seu relayer precisar delas, são pagas em cada envio via `relayerFee` (o `primaryFee` do ICTT) e nunca são creditadas como contribuição.

## Escolhendo taxa e estratégia

| Objetivo | Estratégia sugerida |
|---|---|
| Reduzir a oferta de AVAX de forma permanente | `BURN` 100% |
| Segurança da rede e rendimento | `STAKE` 100% (sAVAX próprio do protocolo) |
| Tirar AVAX de circulação por um prazo fixo | `TIMELOCK` de 2 ou 4 anos |
| Equilibrada | `HYBRID` 60 / 20 / 20 / 0 |

As taxas precisam ficar entre 1% e 20%. As mudanças esperam pelo menos sete dias para valer, para que sua comunidade e o ecossistema possam se preparar.
