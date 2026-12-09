---
title: Governança
order: 8
---
# Governança

## Papéis

| Papel | Titular | Pode |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` | CLVAPTimelock | Conceder papéis, definir executores, definir o feed de preços |
| `GOVERNOR_ROLE` (registro) | CLVAPTimelock | Registrar, atualizar e suspender L1s |
| `GUARDIAN_ROLE` (receptor) | Multisig do CLVAP | Só pausar. Retomar exige o timelock |
| `WRITER_ROLE` (registro) | CLVAPReceiver | Registrar contribuições e configurações |
| `CALLER_ROLE` (roteador) | CLVAPReceiver | Executar as divisões de alocação |

Em cada L1, a governança da própria L1 detém o papel de administrador do módulo de acúmulo. O CLVAP **não** tem poder nenhum sobre o módulo de uma L1.

## Processo

1. O multisig propõe uma ação ao timelock com `schedule` / `scheduleBatch`.
2. A ação fica executável após `minDelay` (dois dias na mainnet).
3. O multisig a executa. Qualquer um pode acompanhar os eventos `CallScheduled` do timelock e reagir durante o atraso.

## Descentralização progressiva

Os dados do registro, ou seja, as pontuações de contribuição, podem alimentar no futuro o peso de governança ou programas de incentivo. A governança ponderada por contribuição está no roadmap (especificação §9, fase 4).
