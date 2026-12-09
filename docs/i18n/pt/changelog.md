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
