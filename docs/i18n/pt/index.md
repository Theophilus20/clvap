---
title: Introdução
order: 1
---
# Introdução

O CLVAP, o **Cross-L1 Value Accrual Protocol** (protocolo de acúmulo de valor entre L1s), permite que qualquer L1 soberana da Avalanche envie uma parte da receita, definida pela governança, para destinos de AVAX na rede primária: **queima**, **stake**, **bloqueio** ou **tesouraria**.

A Avalanche escala horizontalmente. Cada L1 pode usar o próprio token de gás, então a atividade econômica de uma L1 pode crescer muito sem gerar quase nenhuma demanda por AVAX. O CLVAP fecha essa lacuna com um único protocolo opcional, construído com componentes nativos da Avalanche.

> O crescimento das L1s vira escassez de AVAX: mensurável, on-chain e componível.

## Como funciona em um parágrafo

Um **módulo de acúmulo** na L1 fica com `rateBps` de cada fonte de receita e envia o restante para a tesouraria da L1. Os tokens acumulados são convertidos em AVAX por adaptadores de DEX autorizados ou por intenções de leilão holandês executadas por solvers. Em seguida, um `flush()` sem permissão envia esse AVAX **junto com** o payload de roteamento para a C-Chain em um único ICTT `sendAndCall`. O **receptor do CLVAP** autentica a entrega e a divide de forma atômica entre os destinos, e o **registro de contribuições** a grava com proteção contra replay e janelas móveis.

## Por que o design minimiza a confiança

- **Os valores são entregues, não declarados.** O receptor credita o `msg.value` liberado pelo home de token ICTT confiável, nunca um número dentro de uma mensagem.
- **A autenticação vem de componentes nativos.** A rede de origem, o módulo de origem e o transferidor do token são conferidos no registro, e o ICM os atesta com assinaturas BLS dos validadores da L1.
- **As mudanças são confiáveis.** As taxas de acúmulo ficam dentro de limites imutáveis (1–20%), as mudanças esperam um timelock on-chain de sete dias e cada mudança é anunciada à C-Chain pelo Teleporter.
- **O valor nunca se perde.** Uma entrega rejeitada volta para a tesouraria do CLVAP, sem ser creditada.

## Próximos passos

| Você é… | Comece aqui |
|---|---|
| Quem está avaliando o protocolo | [Arquitetura](/docs/architecture) · [Segurança](/docs/security) |
| Uma equipe de L1 | [Guia de integração](/docs/integration) · [Configurador de integração](/integrate) |
| Desenvolvedor | [Início rápido](/docs/quickstart) · [Referência de contratos](/docs/contracts) |
| Responsável pela implantação | [Implantação na mainnet](/docs/deployment) · [Governança](/docs/governance) |
