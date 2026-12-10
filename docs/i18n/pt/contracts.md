---
title: Referência de contratos
order: 4
---
# Referência de contratos

Solidity 0.8.28, OpenZeppelin 5, compilado via IR. Todo contrato com administrador usa `AccessControlDefaultAdminRules`, então a transferência de administração acontece em duas etapas com atraso de dois dias.

## Contratos da L1

### AccrualModule

| Função | Acesso | Finalidade |
|---|---|---|
| `deposit(token, amount)` | qualquer um | Enviar receita ERC20 (seguro com tokens que cobram taxa na transferência) |
| `depositNative()` | qualquer um | Enviar receita nativa (é embrulhada) |
| `harvestNative()` | qualquer um | Contabilizar as taxas creditadas pelo `RewardManager` |
| `sync(token)` | qualquer um | Contabilizar tokens transferidos diretamente |
| `proposeConfig(rate, split, tier)` | admin | Agendar uma mudança; vale após `configDelay` (≥ 7 dias) |
| `executeConfig()` | qualquer um | Aplicar uma mudança vencida e anunciá-la pelo Teleporter |
| `convert(token, amountIn, adapter, minOut, deadline, data)` | keeper | Fazer swap por um adaptador autorizado |
| `openAuction(token, amountIn, startOut, endOut, duration)` | keeper | Custodiar tokens em um leilão holandês |
| `fill(id, amountIn, maxAvaxIn)` | qualquer um | Execução por solver, parcial permitida |
| `closeAuction(id)` | keeper / qualquer um após o vencimento | Devolver a custódia não executada |
| `flush()` | qualquer um | Enviar o AVAX acumulado para a C-Chain quando um limite ou intervalo é atingido |
| `pause()` / `unpause()` | guardião / admin | Parada de emergência de conversões e envios |

### UniswapV2Adapter

Um adaptador sem estado para qualquer AMM estilo V2. `data = abi.encode(address[] path, uint256 deadline)`.

## Contratos da C-Chain

### CLVAPReceiver

Implementa `INativeSendAndCallReceiver.receiveTokens` (ICTT) e `ITeleporterReceiver.receiveTeleporterMessage` (ICM). Se a autenticação falhar, ele reverte, e o ICTT envia o AVAX para o `fallbackRecipient` do flush.

### StrategyRouter

`execute(sourceChainId, packedSplit, lockTier)` só pode ser chamada por quem tem `CALLER_ROLE`, ou seja, o receptor. Ela retorna os valores exatos por destino.

### Executores

| Contrato | Comportamento |
|---|---|
| `BurnExecutor` | Move o AVAX para `0x0100000000000000000000000000000000000000`, o buraco negro da C-Chain, por meio de um incinerador autodestrutivo. Se esse caminho falhar algum dia, ele queima no endereço sem chave `0x…dEaD` em vez de reverter |
| `StakeExecutor` | `submit()` no staking líquido (sAVAX na mainnet). Não há caminho de saque, então o stake é permanentemente do protocolo. Se o staking estiver pausado, o AVAX fica guardado como `pendingStake` e qualquer um pode chamar `stakePending(sourceChainId)` depois |
| `TimelockExecutor` | Bloqueios de 1, 2 ou 4 anos por contribuição. `release(id)` dispensa permissão após o vencimento |
| `TreasuryExecutor` | Repassa à tesouraria governada |

### ContributionRegistry

O registro on-chain de todas as contribuições. `recordContribution` e `recordConfig` são restritas a `WRITER_ROLE`, ou seja, o receptor. Os receptores podem ser trocados sem perder o histórico.

## Formato da mensagem

```solidity
struct Contribution {
    uint64 nonce; uint64 timestamp; uint64 split; uint8 lockTier;
    uint32 conversions; bytes32 conversionDigest;
}
// payload = abi.encode(uint8 version = 1, uint8 kind = 1, Contribution)
```
