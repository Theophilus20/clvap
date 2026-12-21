=== index.md ===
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

=== quickstart.md ===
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

A suíte roda 63 testes: unitários, ponta a ponta, adversariais, de fuzz e de invariantes, além de um teste de gás que fixa o custo máximo do receptor em cerca de 907k de gás.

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

=== architecture.md ===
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

=== contracts.md ===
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

=== integration.md ===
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

=== deployment.md ===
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

=== security.md ===
---
title: Segurança
order: 7
---
# Segurança

> O CLVAP tem qualidade de implementação e foi amplamente testado, mas **ainda não passou por auditoria independente**. Não envie valores significativos até que uma auditoria seja concluída.

## Auditoria interna

Uma revisão interna em dezembro de 2026 combinou análise estática, revisão manual linha a linha, longas rodadas de fuzz e de invariantes, testes de carga e um ensaio em fork da mainnet. Todos os achados foram corrigidos e cobertos por testes de regressão. O relatório completo está no repositório, em `docs/audits/2026-12-internal-review.md`.

| ID | Achado | Severidade | Status |
|---|---|---|---|
| CLV-01 | O buraco negro da C-Chain rejeita transferências simples, então as queimas falhariam na mainnet | Alta | Corrigido |
| CLV-02 | As queimas dependem de SELFDESTRUCT; uma mudança futura na EVM poderia quebrá-las | Média | Corrigido (contingência `0x…dEaD`) |
| CLV-03 | Um protocolo de staking pausado devolvia contribuições inteiras à tesouraria | Baixa | Corrigido (`pendingStake`) |
| CLV-04 | Era possível forçar envios por intervalo mesmo quando a taxa do relayer consumia quase todo o valor | Baixa | Corrigido (taxa ≤ 10%) |
| CLV-05 | O limite de requisições da API de suporte podia ser burlado com um `X-Forwarded-For` falsificado | Média | Corrigido (`TRUST_PROXY`) |
| CLV-06 | Faltavam verificações de endereço zero nos setters de governança | Baixa | Corrigido |
| CLV-07 | Injeção de menções no webhook e cabeçalhos de segurança ausentes | Baixa | Corrigido |
| CLV-08 | O limite de requisições do suporte não valia com requisições simultâneas; sem dados de tempo a verificação antibot era ignorada | Média | Corrigido |
| CLV-09 | Os rankings do registro passavam dos limites de gás dos RPCs públicos com cerca de 100 L1s | Média | Corrigido |
| CLV-10 | O stake adiado perdia a atribuição de cotas por L1 | Baixa | Corrigido |
| CLV-11 | Parâmetros de implantação inválidos podiam deixar uma implantação pela metade | Baixa | Corrigido |
| CLV-12 | A Content Security Policy de produção bloqueava o script de tema e as fontes embutidas | Baixa | Corrigido |
| CLV-13 | As páginas carregadas sob demanda não se recuperavam de uma falha de download | Baixa | Corrigido |
| CLV-14 | Reforço do servidor de produção: compressão, cache e respostas de erro | Informativa | Corrigido |
| CLV-15 | Acessibilidade: contraste do texto, âncoras de títulos em todos os alfabetos, layout em 320 px | Informativa | Corrigido |
| CLV-16 | Em hospedagem serverless, a proteção contra replay e o limite de requisições valiam só dentro de uma instância | Média | Corrigido |
| CLV-17 | Os limites de gás padrão da ponte faziam todo flush falhar na ponte ICTT real | Média | Corrigido |

## Modelo de ameaças

| Ameaça | Mitigação | Status |
|---|---|---|
| Contribuições falsas declaradas | Os valores são o `msg.value` entregue pelo home ICTT confiável, atestado pelo ICM, vindo do módulo e do remote registrados | Eliminado |
| Replay de mensagens | O Teleporter entrega cada mensagem uma vez, e o registro ainda invalida `(blockchainId, nonce)` permanentemente | Mitigado |
| MEV / sanduíche na conversão | Adaptadores exclusivos para keepers com `minOut` pela variação de saldo; leilões holandeses com concorrência entre solvers | Mitigado |
| Mudança maliciosa de taxa | Limites imutáveis de 1–20%, timelock de pelo menos 7 dias e anúncio pelo Teleporter | Mitigado |
| Falha do oráculo | O USD serve só para contabilidade. Um feed desatualizado registra US$ 0 e nunca bloqueia o valor | Contido |
| Retransmissão fora de ordem | A configuração só vale se o nonce for estritamente mais novo; as contribuições não dependem da ordem | Mitigado |
| Destino da queima rejeita transferências | As queimas usam um incinerador autodestrutivo que credita o buraco negro sem executar o código dele. Verificado no estado real da mainnet | Mitigado |
| Comprometimento da chave de admin | Transferência de administração em duas etapas com atraso de 2 dias, governança por timelock e um guardião que só pode pausar | Mitigado |
| Bug no receptor | Os receptores são trocados sem perder o histórico; com o receptor pausado, o ICTT devolve os fundos à tesouraria | Contido |

## Invariantes testadas

A suíte de invariantes executa sequências aleatórias de depósitos, conversões, envios, retransmissões e saltos no tempo, e verifica após cada etapa que:

1. Todo AVAX creditado no registro chegou a exatamente um destino.
2. O AVAX queimado é igual ao aumento do saldo do buraco negro.
3. O AVAX enviado pela ponte a partir da L1 é igual ao AVAX creditado na C-Chain.
4. A contabilidade de AVAX do módulo é igual ao saldo real de tokens.
5. A divisão por destino sempre soma o total acumulado.

## Descoberto no ensaio em fork da mainnet

O buraco negro da C-Chain `0x0100…0000` contém bytecode legado que **reverte transferências simples de AVAX**. Em uma rede local vazia, a queima parece funcionar. Na mainnet, todas as queimas teriam falhado e voltado para a tesouraria. Agora o `BurnExecutor` queima por meio de um `Incinerator` de uso único que faz `selfdestruct` para o buraco negro. Isso credita o endereço sem executar o código dele. Um teste de regressão coloca código que reverte no buraco negro para provar que as queimas continuam chegando.

## Análise estática

O Slither analisou os 52 contratos durante a auditoria interna. Os 49 resultados foram triados: os problemas reais foram corrigidos e o restante são falsos positivos documentados (a indexação do buffer circular apontada como aleatoriedade fraca e a medição intencional da variação de saldo). O Slither também roda na CI a cada pull request.

## Como relatar uma vulnerabilidade

Comunique de forma privada aos mantenedores. Não abra issues públicas para relatos de segurança. Inclua os passos para reproduzir e o commit afetado.

=== governance.md ===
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

=== faq.md ===
---
title: Perguntas frequentes
order: 9
---
# Perguntas frequentes

### Minha L1 precisa usar AVAX como gás?
Não. O CLVAP foi feito para L1s com o próprio token de gás. Você envia uma parte da receita, e seus usuários nunca lidam com AVAX.

### O CLVAP pode levar mais do que a taxa configurada?
Não. O módulo fica exatamente com `rateBps` e envia o restante para sua tesouraria na mesma transação. As taxas são limitadas a 1–20% por parâmetros imutáveis do construtor.

### E se o receptor da C-Chain estiver fora do ar ou pausado?
O ICTT entrega o AVAX ao destinatário de contingência do flush, a tesouraria do CLVAP, e nada é creditado. Os fundos nunca ficam presos em uma ponte.

### Quem paga os relayers?
Opcionalmente, o seu módulo, via `relayerFee`, descontado de cada envio. As taxas nunca contam como contribuição.

### Como o valor em USD é calculado?
Com o feed Chainlink AVAX / USD da C-Chain no momento do recebimento. Se o feed estiver desatualizado, o registro anota US$ 0 para aquela contribuição e o AVAX continua fluindo.

### Os dados do painel são reais?
No modo **Simulação**, ele mostra um modelo determinístico com L1s fictícias. Conectado a uma rede, ele lê diretamente o `ContributionRegistry` implantado.

=== changelog.md ===
---
title: Registro de alterações
order: 10
---
# Registro de alterações

## v1.2.0: auditoria interna

- **Corrigido:** as queimas recorrem ao endereço sem chave `0x…dEaD` se o caminho do incinerador falhar algum dia. O stake fica guardado como `pendingStake` enquanto o staking líquido estiver pausado. Os envios por intervalo exigem taxa de relayer de no máximo 10%. Foram adicionadas verificações de endereço zero e parâmetros de evento indexados.
- **API de suporte:** `X-Forwarded-For` só é aceito atrás de um proxy (`TRUST_PROXY=1`), as menções do webhook são neutralizadas, a memória do limite de requisições é limitada e uma Content Security Policy é definida.
- **Escala e acessibilidade:** as janelas do registro leem baldes semanais (um ano custa cerca de 64 leituras em vez de 365), os rankings ordenam em O(n log n) e `standings` pagina registros muito grandes. O stake adiado é registrado por L1: `stakePending` agora recebe o ID da rede de origem. O app carrega páginas e idiomas da documentação sob demanda e atende ao contraste WCAG AA.
- **Documentação:** documentação completa nos 9 idiomas, arquivos de comunidade do GitHub e CI com testes, verificações de i18n e Slither.

## v1.1.0

- **Descoberta na mainnet:** o ensaio em fork mostrou que o buraco negro real da C-Chain rejeita transferências simples. Agora as queimas passam por um `Incinerator` autodestrutivo, com teste de regressão.
- **App:** 9 idiomas (English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português, Русский) com verificação de completude no build. Suporte protegido contra bots, navegação mobile e um app instalável (PWA) para celulares e computadores.
- **Contratos:** transferência de administração em duas etapas com atraso em todos os contratos (`AccessControlDefaultAdminRules`), suporte à taxa de relayer no `flush()`, verificações de endereço zero nos setters dos executores e um contrato de governança `CLVAPTimelock`.
- **Testes:** suíte de invariantes (conservação entre destinos, buraco negro, ponte e contabilidade do módulo), teste de gás do pior caso do receptor e testes de taxa de relayer e de transferência de administração.
- **Implantação:** scripts de produção para a C-Chain e as L1s com verificação prévia on-chain, pacotes de transferência para o Safe Transaction Builder e um ensaio em fork da mainnet com teste de fumaça ao vivo.
- **App:** novo design system com temas claro e escuro, a identidade Compound, sistema de animação em pixels e matriz de pontos, carregador Unicode e páginas de documentação, status e jurídico.

## v1.0.0

- Primeira implementação da especificação v1.1: módulo de acúmulo, transporte ICTT, receptor, roteador, quatro executores e o registro de contribuições.

=== legal/terms.md ===
---
title: Termos de uso
---
# Termos de uso

_Última atualização: 8 de dezembro de 2026_

Estes Termos regem o uso do site e do painel do CLVAP (a "Interface"). Ao usar a Interface, você os aceita.

## 1. O que é a Interface

A Interface é uma janela somente leitura para dados públicos de blockchain e para os smart contracts de código aberto que compõem o Cross-L1 Value Accrual Protocol (o "Protocolo"). A Interface não custodia ativos, não executa transações em seu nome nem lhe dá controle sobre qualquer contrato.

## 2. Não é aconselhamento

Nada na Interface constitui aconselhamento financeiro, de investimento, jurídico ou tributário. Os números do modo Simulação vêm de um modelo com redes fictícias e são apenas ilustrativos.

## 3. Software de código aberto

Os smart contracts do Protocolo são oferecidos sob a licença MIT, "no estado em que se encontram", sem garantia de qualquer tipo. Smart contracts podem conter bugs, e você interage com eles por sua conta e risco.

## 4. Suas responsabilidades

Você é responsável por cumprir as leis aplicáveis a você, pela segurança das suas próprias chaves e por conferir qualquer transação antes de assiná-la.

## 5. Sem garantia; limitação de responsabilidade

Na máxima extensão permitida por lei, a Interface e o Protocolo são oferecidos sem garantias, e os colaboradores não se responsabilizam por perdas decorrentes do seu uso.

## 6. Independência

O CLVAP é um projeto independente do ecossistema. Não é afiliado, endossado nem operado pela Ava Labs, Inc. ou pela Avalanche Foundation. "Avalanche" e "AVAX" são usados de forma descritiva.

## 7. Alterações

Podemos atualizar estes Termos. Continuar usando a Interface após uma atualização significa aceitar os novos Termos.

=== legal/privacy.md ===
---
title: Política de privacidade
---
# Política de privacidade

_Última atualização: 9 de dezembro de 2026_

A Interface do CLVAP foi feita para coletar o mínimo possível.

## O que não coletamos

- Nenhuma conta ou assinatura de carteira
- Nenhum cookie de análise, publicidade ou rastreamento
- Nenhuma impressão digital do navegador

## O que fica no seu dispositivo

- A **preferência de tema** (`clvap-theme`) e a **preferência de idioma** (`clvap-lang`) no armazenamento local do navegador, usadas apenas para lembrar suas escolhas.

## Solicitações de suporte

Se você nos contatar pelo formulário de suporte, recebemos o nome, o e-mail, o projeto e a mensagem que você informar, além do seu endereço IP para limitar requisições. Usamos essas informações apenas para responder à sua solicitação e proteger o formulário contra abusos. Os chamados vão para o canal privado de suporte da equipe e ficam guardados em uma caixa de entrada de suporte.

## Requisições de rede

Para exibir dados, o seu navegador solicita dados públicos de blockchain a um endpoint RPC (no modo local, o nó que você executa). Esses provedores podem registrar as requisições conforme as próprias políticas. As fontes e o código são servidos com a própria Interface, sem CDNs de terceiros.

## Alterações

Se esta política mudar, atualizaremos a data acima.

=== legal/risk.md ===
---
title: Aviso de riscos
---
# Aviso de riscos

_Última atualização: 8 de dezembro de 2026_

Participar do CLVAP ou depender dele envolve riscos. Leia com atenção.

- **Risco de smart contracts.** Os contratos podem conter vulnerabilidades não descobertas. Até que uma auditoria independente seja concluída, trate o Protocolo como experimental.
- **Risco de interoperabilidade.** O CLVAP depende do Avalanche ICM, do Teleporter e do ICTT. Uma falha nesses sistemas ou nos relayers pode atrasar ou redirecionar entregas. Entregas rejeitadas voltam para a tesouraria.
- **Risco de oráculo.** Os valores em USD dependem da Chainlink. Dados desatualizados são registrados como US$ 0 e não afetam os fluxos de valor.
- **Risco de staking líquido.** O AVAX em stake é mantido como um token de staking líquido de terceiros (sAVAX na mainnet) e carrega os riscos desse protocolo.
- **Risco de governança.** Um multisig comprometido poderia agendar ações nocivas. O atraso do timelock existe para que a comunidade possa reagir.
- **As queimas são irreversíveis.** Ninguém consegue recuperar o AVAX enviado ao buraco negro da C-Chain.
- **Risco regulatório.** O tratamento jurídico de transferências de valor entre redes varia conforme a jurisdição e pode mudar.
