# Relógio do mestre

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram.

## O que faz
O guia do mestre manda rodar o arquivista a cada ~10 respostas de jogo, anotar o diário na mesma resposta, reler "Antes de enviar" depois de cada arquivista e avisar cedo que a sessão está longa. O modelo não conta bem as próprias respostas; este mod conta. Quando algo vence, ele junta um aviso à mensagem de quem joga, que só o mestre recebe:

- **Arquivista perto** (8 respostas de jogo desde o último) e **vencido** (da 10ª em diante, a cada mensagem, até rodar);
- **diário parado:** 5 respostas de jogo sem linha nova, e depois a cada 3;
- **arquivista sem releitura:** a cena foi gravada e o guia não foi relido depois (avisa uma vez);
- **NPC novo sem prompt de imagem** (por 2 mensagens) e **20 respostas sem nenhum prompt**: só com o módulo de imagens ligado no `_campanha.md`;
- **sessão longa:** a conversa passou de 40% da janela, e depois a cada 10%;
- **anunciar não é ir:** a mensagem de quem joga fala em sair, ir ou mudar de lugar ("vou pro pátio, quem vem?", "bora", "se prepara pra..."), fora dos trechos em OOC. O mestre narra só até onde foi dito e, sem certeza de que a personagem vai agora, pergunta em (OOC) antes.

Como age sobre o mestre e não sobre a tela, vale no PC, no celular e no terminal. O aviso não leva nome nem fato do jogo.

`/clock` mostra a conta. `/clock off` desliga nesta conversa e `/clock on` liga (também numa conversa que ele não reconheceu como jogo). A resposta só aparece na tela: entra na conversa só o nome do comando, e o mestre não vê a conta (Claude Code antigo pode ignorar isso e mandar o texto).

## O que ele conta
- **Começa** quando o mestre lê, na mesma resposta, o guia e a `Cena atual.md` (o início de sessão; com Read ou um comando que lê, como `cat` ou `sed -n`: citar, buscar ou um script que abre o arquivo não conta), ou quando grava a cena ou o diário. **Para** no `/fim`.
- **Resposta de jogo:** toda resposta a quem joga, menos a mensagem só em `(OOC ...)`, `Cheat:`, `Regra:`, comando, e a resposta em que o mestre gravou regra, mod ou template. Duas dessas entre as últimas quatro pausam o relógio, sem zerar, até a cena ou o diário ser gravado.
- **Arquivista feito:** a `Cena atual.md` foi gravada. **Diário em dia:** o `Diário da sessão.md` foi gravado. Vale pelas ferramentas de arquivo e por comando de shell que cite o arquivo. O que decide é o disco: a data e o tamanho da cena e do diário das campanhas deste vault, antes e depois da chamada. Assim, um teste, um vault de mentira ou um script que só cita o nome não conta, e um comando que grava e falha depois conta. Sem registro (conversa de antes disto, comando em segundo plano), vale o texto da chamada, e a que terminou com erro não conta.

## O que ele não cobre
- Mudança de lugar ou de hora na ficção, que também vence o arquivista: ele só conta respostas.
- Se o arquivista foi bem feito: gravar a cena basta pra zerar.
- Gravação por um script que não cita o nome do arquivo no comando. Gravação de outra conversa no mesmo instante entra na conta.
- Conversa de criação que lê de verdade o guia e a cena na mesma resposta: ele liga, até a segunda resposta que grava regra ou mod.
- Os avisos são lembretes: nada é barrado.
- O de anunciar só reconhece português e algumas expressões. Aparece também quando a personagem vai mesmo, e deixa passar deslocamento dito de outro jeito. Em conversas de 10 a 23/11/2026, teria aparecido em 38 de 351 mensagens, inclusive em 2 das 4 respostas com erro de controle que quem joga corrigiu. As expressões foram escritas depois de ver esses erros.

## O que ele lê e guarda
Lê as mensagens da conversa, o `_campanha.md` e a data e o tamanho da cena e do diário (sem abrir). Não abre a pasta de segredos, não grava nada no vault e não envia nada. Guarda, no armazenamento do mod, o que cada chamada gravou (o id e duas letras; some em um mês). A conta sai das mensagens a cada vez, então sobrevive a uma recarga; só o `on`/`off` e o degrau de sessão longa já avisado se perdem. Cada aviso entra na conversa (umas 30 a 100 palavras).

**Medido em 36 conversas** (2026-12-01): nas 10 de criação desde 24/11, a regra do texto ligava em 3, por 12 respostas; com a leitura exigida e supondo que nenhum comando gravou a cena, em nenhuma. Nas 11 com rolagem até 23/11, 471 das 472 respostas seguem contando (pela regra do texto: o disco não dá pra simular). O `hooks/disco.ts` é igual ao do `revisor`.

## Como liga e desliga
Liga sozinho: o Claude Code carrega como plugin toda pasta de `.claude/skills/` com `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável. Mod novo entra com `/reload-plugins` ou na próxima sessão. Pra desligar sem apagar: `"enabledPlugins": { "relogio-do-mestre@skills-dir": false }` no `.claude/settings.json` do vault. Os limites estão no começo de `hooks/regras.ts`.

## Testes
`claude plugin test .claude/skills/relogio-do-mestre` roda os testes de `tests/`, com conversas de mentira.
