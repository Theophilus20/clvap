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
