---
title: Arquitetura
order: 3
---
# Arquitetura

O CLVAP tem duas metades unidas pela camada de interoperabilidade nativa da Avalanche.

```text
 AVALANCHE L1                                         AVALANCHE C-CHAIN
 ┌───────────────────────────────────────┐            ┌────────────────────────────────────────┐
 │ revenue ─▶ AccrualModule               │            │ NativeTokenHome                         │
 │   gas fees │ rateBps ─▶ CLVAP           │            │   └─receiveTokens{value}─▶ Receiver    │
 │   app rev  │ rest    ─▶ L1 treasury     │            │        └─▶ StrategyRouter ─┬─▶ Burn    │
 │   MEV      ▼                            │            │                            ├─▶ Stake   │
 │   convert: adapter │ Dutch auction     │            │                            ├─▶ Lock    │
 │   flush() ── ICTT sendAndCall ────────────────────────▶ (AVAX + payload)          └─▶ Treasury│
 │   config  ── Teleporter ──────────────────────────────▶ rate log ─▶ Registry               │
 └───────────────────────────────────────┘            └────────────────────────────────────────┘
```

## Ciclo de vida da contribuição

1. **Capturar.** A receita chega como taxas nativas (o `RewardManager` da Subnet-EVM apontando para o módulo), como ERC20 enviados ou sincronizados, ou como participação de MEV. O módulo fica com `rateBps` e envia o restante para a tesouraria da L1 na mesma transação.
2. **Converter.** Os keepers fazem swaps por adaptadores autorizados, com proteção contra slippage baseada na variação de saldo do próprio módulo. Como alternativa, uma intenção de leilão holandês tem preço decrescente linear, e qualquer solver pode executá-la total ou parcialmente.
3. **Comprometer.** Cada conversão estende uma cadeia de hashes: `digest = keccak(prev, chainid, tokenIn, amountIn, avaxOut, venue, block)`.
4. **Transportar.** `flush()` dispensa permissão quando um limite ou intervalo é atingido. Ele chama o ICTT `sendAndCall`, que queima o remote de AVAX na L1. Depois, o `NativeTokenHome` da C-Chain libera AVAX nativo para o receptor junto com o payload.
5. **Autenticar.** O receptor verifica quatro coisas: um home de token confiável, um `sourceBlockchainID` registrado e ativo, o módulo registrado como `originSenderAddress` e o remote de AVAX registrado como `originTokenTransferrerAddress`.
6. **Executar.** O roteador divide pelo vetor de alocação. A queima vai para o buraco negro do coreth `0x0100…0000`, o stake emite sAVAX próprio do protocolo, o bloqueio mantém o AVAX por 1, 2 ou 4 anos e a tesouraria repassa à governança.
7. **Registrar.** O registro guarda um nullifier de nonce, AVAX e USD acumulados, totais por destino, janelas diárias em buffer circular e um log de taxas autenticado por ICM.

## Estratégias são vetores de alocação

Toda estratégia é um vetor `(burn, stake, lock, treasury)` em pontos-base que soma 10.000, empacotado em um `uint64` junto com a taxa. `BURN`, `STAKE`, `TIMELOCK` e `TREASURY` são vetores puros, e `HYBRID` é qualquer combinação. O roteador atribui a sobra do arredondamento ao destino de maior peso, então `burned + staked + locked + treasury == msg.value` sempre vale. Os testes de fuzz e de invariantes verificam essa propriedade.

## Camada de dados

O registro mantém um buffer circular diário de 384 posições por L1, mais um para todo o ecossistema. Isso dá escritas O(1) e visões que qualquer contrato pode ler:

| Visão | Retorna |
|---|---|
| `stats(id)` | AVAX / USD acumulados, totais por destino, número de contribuições |
| `windowTotals(id, days)` | totais móveis de 1 a 365 dias |
| `dailySeries(id, days)` | séries diárias prontas para gráficos |
| `leaderboard(days, limit)` | ranking, com `days = 0` para o total acumulado |
| `configHistory(id)` | log de taxas e estratégias autenticado por ICM |
| `standings(days, offset, count)` | posições não ordenadas em páginas, para registros muito grandes |
