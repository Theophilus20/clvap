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
