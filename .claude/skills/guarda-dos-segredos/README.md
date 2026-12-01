# Guarda dos segredos

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram.

## O que faz
Tudo o que é secreto numa saga mora em `Campanhas/<saga>/Segredos/` (`AGENTS.md`, "Segredos"). O mestre lê e grava lá o tempo todo, e o Claude Code mostra cada chamada de ferramenta na tela, com caminho, diff e conteúdo. Este mod:

- **Esconde** a linha de toda chamada que lê, grava ou cita um caminho dessa pasta. Ela aparece só como `🔒 <ferramenta> · lado do mestre`, no terminal, no app e no celular. O mestre continua lendo tudo: muda só o que se desenha.
- **Recusa, antes de gravar**, o que o `AGENTS.md` proíbe na pasta: wikilink (`[[ ]]`) num arquivo de segredo; arquivo novo em `Entidades/` sem a nota pública da entidade (em `NPCs/`, `Lugares/`, `Itens/` ou `Facções/`) ou fora do formato `<Nome> (segredo).md`; plano de companheiro ou de missão com nome em vez de número.
- **Confere os nomes** (abaixo): um nome próprio que só existe na pasta de segredos não vai pra nota pública, lista de tarefas nem recap.

O que fica à vista, porque não mostra conteúdo: comando que só lista nomes (`git status`, `git add`, `git commit`, `git push`, `git log` sem diff, `ls`) e saída em que toda linha é só um caminho. Uma saga que não existe em `Campanhas/` deste vault (um vault de teste) também não conta. Na dúvida, vela: comando com variável, pipe, redirecionamento ou opção fora da lista, e curinga no lugar da saga.

**A rolagem fica à vista.** O mestre costuma gravar a dificuldade nos segredos e rolar no mesmo comando, e a saída do `rolar.py` é pública. Se o comando chama o script, o resultado velado mostra o cadeado e as linhas no formato exato do script cuja expressão está no comando (ou qualquer uma nesse formato, se o comando usa variável), com o rótulo logo acima se ele também está. O resto segue velado. Nas 59 linhas de rolagem de 15 a 23/11/2026, todas ficariam à vista; 4 rótulos, montados com variável, não. Um arquivo secreto impresso no mesmo comando com uma rolagem copiada da mesma expressão a mostraria.

O caminho de exemplo `Campanhas/<saga>/Segredos/`, que as notas públicas usam pra explicar onde fica a pasta, não conta: uma busca ou um diff no `AGENTS.md` continua visível. Nenhuma pasta de verdade tem `<` ou `>` no nome, então o que é de uma saga real continua velado, mesmo quando aparece na mesma saída que o exemplo.

## Os nomes
**Nome secreto** é uma palavra (3 letras ou mais), ou duas ou mais seguidas, com maiúscula no meio da frase, que está em `Segredos/` e em nenhuma nota pública do vault, nem no nome de um arquivo ou pasta. Nome já dito na conversa atual, por quem joga ou pelo mestre, conta como público; resultado de ferramenta não é dito. Sem modelo: é só comparação de palavras.

- **Edit e Write em nota pública:** recusado uma vez por nome em cada resposta, com a linha e a palavra, nunca o nome. Gravar de novo passa: a nota às vezes é gravada antes da narração que diz o nome.
- **Comando de shell:** ele grava sem passar por recusa, então o mod confere depois as notas que mudaram e avisa só o mestre, com a nota e a posição. Não desfaz.
- **Lista de tarefas e recap:** recusado até duas vezes por nome em cada resposta e depois passa, pra um alarme falso não prender o fim da resposta.

**Medido nas conversas de 16 a 30/11/2026:** 0 recusa em 26 gravações de nota de campanha, 3 em 196 de outras notas, 0 em 360 listas e 0 em 180 recaps. Em 173 commits, 7 levaram nome secreto a uma nota pública; 2 deles ainda não tinham sido ditos em conversa nenhuma. Quase toda gravação de nota de campanha é por shell, onde o mod avisa e não barra.

## O que ele lê
As chamadas de ferramenta e os resultados delas, as mensagens da conversa (só quando acha um nome) e os `.md` do vault, inclusive os de segredos: todos ao abrir a sessão e depois só os que mudaram. Não grava nem envia nada, e o aviso que chega ao mestre não leva nome.

## Como liga
Sozinho. O Claude Code carrega como plugin toda pasta de `.claude/skills/` que tenha `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável (a pergunta "Do you trust the files in this folder?" da primeira vez que se abre o Claude nela). Vale na sessão seguinte, ou na mesma depois de `/reload-plugins`. Precisa do Claude Code 2.1.287 ou mais novo.

## Como desliga
Em `.claude/settings.json` do vault, `"enabledPlugins": { "guarda-dos-segredos@skills-dir": false }`. Ou apague esta pasta.

## No celular
O app do celular (Remote Control) desenha a conversa a partir do que fica gravado, sem passar pelo desenho dos mods. Por isso o mod também vela o **resultado gravado** de Read, Edit, Write e Bash na pasta: fica "🔒 lado do mestre", mais as linhas da rolagem, se houver (no Edit e no Write, sem o arquivo de antes e sem o diff), e o conteúdo real chega ao mestre num aviso à parte que quem joga não vê.

## O que ele não cobre
- O texto que o mestre escreve na própria chamada de gravação: o trecho procurado e o trecho novo de um Edit, o conteúdo de um Write. Ele é gravado antes de qualquer mod agir e aparece pra quem abrir a linha no celular.
- O que aparece sem abrir nada: a descrição de cada comando, a lista de tarefas e o resumo que o app gera de um grupo de chamadas. Isso vem do que o mestre escreve, e o `AGENTS.md` ("Segredos") manda escrever neutro.
- O que o mestre escreve na própria resposta. A regra de não revelar segredo continua sendo do mestre.
- Painéis do app que mostram o diff de todos os arquivos mudados na sessão, fora da conversa.
- Gravação feita por comando de shell: a linha some da tela, mas as recusas só valem para as ferramentas Edit e Write (dos nomes, o mestre é avisado depois).
- Fato contado com outras palavras, apelido que também é palavra comum, nome escrito em minúscula e nome que nos segredos só aparece em começo de frase.
- Nome recusado: a chamada já foi escrita. No PC a linha dela fica velada; no celular, o nome aparece pra quem abrir a linha.
- Nome na descrição de um comando e na mensagem de um commit.
- Comando de shell que termina com erro fica gravado como "🔒 lado do mestre · terminou com erro", sem a marca de erro do programa (um gancho não pode mantê-la): o mestre sabe pelo aviso, e o `relogio-do-mestre` e o `revisor` reconhecem a marca; outro mod vê o comando como se tivesse dado certo. Comando que o app recusa também fica assim.
- Pasta de segredos citada por um caminho que não começa em `Campanhas/` (um `cd` pra dentro da saga antes).

## Testes
`claude plugin test .claude/skills/guarda-dos-segredos` roda os testes de `tests/`, com nomes e caminhos de mentira.
