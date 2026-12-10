---
title: Introdução
order: 1
---
# Introdução

O CLVAP (Cross-L1 Value Accrual Protocol) é um conjunto de contratos inteligentes que envia uma parte da receita de uma L1 da Avalanche para o AVAX.

Cada L1 da Avalanche pode usar o próprio token de gás, então dá para usar uma L1 sem nunca ter AVAX. O CLVAP dá à L1 uma forma de repassar parte da receita para o AVAX. A governança da L1 escolhe a parte, de 1% a 20%, e para onde o AVAX vai:

- **Queima:** removido da oferta para sempre.
- **Stake:** colocado em stake por staking líquido, o que ajuda a proteger a rede primária.
- **Bloqueio:** guardado em um timelock por 1, 2 ou 4 anos.
- **Tesouraria:** enviado a uma tesouraria controlada pela governança.

A adesão é opcional. O CLVAP usa apenas a interoperabilidade nativa da Avalanche: ICM, Teleporter e ICTT.

## Como funciona

Uma integração do CLVAP tem três partes:

- **Accrual Module (na L1):** fica com a parte combinada de cada receita e envia o restante para a tesouraria da L1.
- **CLVAP Receiver (na C-Chain):** confere cada entrega e divide o AVAX entre queima, stake, bloqueio e tesouraria.
- **Contribution Registry (na C-Chain):** registra cada contribuição. Outros contratos e apps podem lê-lo.

Um pagamento passa por quatro etapas:

1. O Accrual Module fica com `rateBps` de cada receita.
2. Ele converte os tokens retidos em AVAX, por um adaptador de DEX aprovado ou por um leilão holandês executado por solvers.
3. Qualquer pessoa pode chamar `flush()`, que envia o AVAX e as instruções de roteamento para a C-Chain em um único ICTT `sendAndCall`.
4. O receptor confere a entrega e divide o AVAX em uma única transação, e o registro a grava.

## Modelo de segurança

- **Valores:** O receptor conta o AVAX que de fato recebe (`msg.value` do home de token ICTT confiável). Ele nunca confia em um valor escrito em uma mensagem.
- **Verificação do remetente:** A rede de origem, o módulo remetente e o transferidor do token precisam estar registrados. O ICM prova de onde veio a mensagem com assinaturas BLS dos validadores da L1.
- **Mudanças de taxa:** As taxas precisam ficar entre 1% e 20%. Uma mudança espera sete dias em um timelock on-chain e é anunciada à C-Chain pelo Teleporter.
- **Entregas recusadas:** Se o receptor recusar uma entrega, o AVAX vai para a tesouraria do CLVAP e não conta como contribuição.

## Próximos passos

| Você é… | Comece aqui |
|---|---|
| Quem está avaliando o protocolo | [Arquitetura](/docs/architecture) · [Segurança](/docs/security) |
| Uma equipe de L1 | [Guia de integração](/docs/integration) · [Configurador de integração](/integrate) |
| Desenvolvedor | [Início rápido](/docs/quickstart) · [Referência de contratos](/docs/contracts) |
| Responsável pela implantação | [Implantação na mainnet](/docs/deployment) · [Governança](/docs/governance) |
