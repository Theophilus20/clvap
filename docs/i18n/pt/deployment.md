---
title: Implantação na mainnet
order: 6
---
# Implantação na mainnet

Os scripts de produção foram feitos para que um erro falhe **antes** de qualquer implantação e para que quem implanta não fique com nenhum poder **depois**.

## Dependências da mainnet verificadas

Todas foram lidas das redes ao vivo e são verificadas de novo on-chain pela verificação prévia:

| Dependência | C-Chain da Avalanche | Verificação feita |
|---|---|---|
| ID da blockchain da C-Chain | `0x0427d4b2…3fd652` | precompile Warp `getBlockchainID()` |
| TeleporterMessenger | `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` | bytecode presente |
| Chainlink AVAX / USD | `0x0A77230d17318075983913bC2145DB16C7366156` | `description() == "AVAX / USD"`, rodada recente |
| sAVAX (staking líquido) | `0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE` | `symbol() == "sAVAX"` |
| NativeTokenHome de AVAX | fornecido por cada L1 | bytecode presente |

Na Fuji, a verificação prévia confere o ID da blockchain `0x7fc93d85…ac10d5`, o mesmo endereço do Teleporter e o feed AVAX / USD `0x5498BB86BC934c8D34FDA08E81D444153d0D06aD`.

## 1. Ensaiar em um fork da mainnet

```bash
npx hardhat run scripts/deploy-cchain.ts --network avalancheFork
```

O ensaio implanta tudo sobre um estado bifurcado da mainnet e faz uma contribuição híbrida de 10 AVAX passar pelo feed **real** da Chainlink, pelo sAVAX **real** e pelo buraco negro **real**. Depois, faz a transferência completa para o timelock personificando o multisig e falha claramente se alguma etapa sair do esperado. Uma execução bem-sucedida fica assim:

```text
✔ Chainlink feed description         "AVAX / USD"
✔ Liquid staking token               0x2b2C…a4bE symbol "sAVAX"
✔ 10 AVAX contribution → burned 4 · sAVAX shares 2.309 · USD $56.82 (live Chainlink)
✔ every contract is administered by the timelock; deployer holds no roles
Rehearsal passed.
```

## 2. Implantar

```bash
AVALANCHE_RPC_URL=https://… DEPLOYER_KEY=0x… \
CLVAP_MULTISIG=0xYourSafe AVAX_TOKEN_HOMES=0xHome1,0xHome2 \
npx hardhat run scripts/deploy-cchain.ts --network avalanche
```

| Variável | Padrão | Significado |
|---|---|---|
| `CLVAP_MULTISIG` | obrigatória | Safe que propõe e executa pelo timelock |
| `AVAX_TOKEN_HOMES` | nenhuma | Homes ICTT confiáveis, separados por vírgula |
| `TIMELOCK_MIN_DELAY` | `172800` na mainnet | Atraso do timelock em segundos; na mainnet a verificação prévia exige pelo menos um dia |
| `PRICE_FEED_MAX_AGE` | `90000` | Idade máxima aceita do oráculo |
| `CLVAP_TREASURY` | o timelock | Tesouraria e beneficiário dos bloqueios |

## 3. Transferir a administração

O script inicia `beginDefaultAdminTransfer(timelock)` em cada contrato e grava dois arquivos do Safe Transaction Builder:

- `deployments/avalanche-handoff-1-schedule.safe.json`: agenda `acceptDefaultAdminTransfer()` para cada contrato
- `deployments/avalanche-handoff-2-execute.safe.json`: executa após o atraso

Depois disso, o timelock administra tudo, o multisig fica só com o papel de guardião (pausar) e quem implantou não fica com nada.

## Checklist de lançamento

- [ ] Auditoria de segurança independente concluída e achados resolvidos
- [ ] O ensaio em fork passa no commit exato que será implantado
- [ ] Signatários e limite do multisig confirmados; o multisig é um contrato
- [ ] Endereços de NativeTokenHome de AVAX confirmados com cada equipe de L1
- [ ] Contratos verificados no Snowtrace
- [ ] Monitoramento ativo de `ContributionReceived`, `PriceUnavailable`, `Paused` e chamadas ICTT com falha
- [ ] Procedimento de incidentes acordado: quem pode pausar e como os fundos de contingência são conciliados
