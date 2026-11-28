# Guarda dos segredos

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram.

## O que faz
Tudo o que é secreto numa saga mora em `Campanhas/<saga>/Segredos/` (`AGENTS.md`, "Segredos"). O mestre lê e grava lá o tempo todo, e o Claude Code mostra cada chamada de ferramenta na tela, com caminho, diff e conteúdo. Este mod:

- **Esconde** a linha de toda chamada que lê, grava ou cita um caminho dessa pasta. Ela aparece só como `🔒 <ferramenta> · lado do mestre`, no terminal, no app e no celular. O mestre continua lendo tudo: muda só o que se desenha.
- **Recusa, antes de gravar**, o que o `AGENTS.md` proíbe na pasta: wikilink (`[[ ]]`) num arquivo de segredo; arquivo novo em `Entidades/` sem a nota pública da entidade (em `NPCs/`, `Lugares/`, `Itens/` ou `Facções/`) ou fora do formato `<Nome> (segredo).md`; plano de companheiro ou de missão com nome em vez de número.

O caminho de exemplo `Campanhas/<saga>/Segredos/`, que as notas públicas usam pra explicar onde fica a pasta, não conta: uma busca ou um diff no `AGENTS.md` continua visível. Nenhuma pasta de verdade tem `<` ou `>` no nome, então o que é de uma saga real continua velado, mesmo quando aparece na mesma saída que o exemplo.

Não guarda nem envia nada: decide só pelo caminho e pelo texto de cada chamada.

## Como liga
Sozinho. O Claude Code carrega como plugin toda pasta de `.claude/skills/` que tenha `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável (a pergunta "Do you trust the files in this folder?" da primeira vez que se abre o Claude nela). Vale na sessão seguinte, ou na mesma depois de `/reload-plugins`. Precisa do Claude Code 2.1.287 ou mais novo.

## Como desliga
Em `.claude/settings.json` do vault, `"enabledPlugins": { "guarda-dos-segredos@skills-dir": false }`. Ou apague esta pasta.

## No celular
O app do celular (Remote Control) desenha a conversa a partir do que fica gravado, sem passar pelo desenho dos mods. Por isso o mod também vela o **resultado gravado** de Read, Edit, Write e Bash na pasta: fica "🔒 lado do mestre" (no Edit e no Write, sem o arquivo de antes e sem o diff), e o conteúdo real chega ao mestre num aviso à parte que quem joga não vê.

## O que ele não cobre
- O texto que o mestre escreve na própria chamada de gravação: o trecho procurado e o trecho novo de um Edit, o conteúdo de um Write. Ele é gravado antes de qualquer mod agir e aparece pra quem abrir a linha no celular.
- O que aparece sem abrir nada: a descrição de cada comando, a lista de tarefas e o resumo que o app gera de um grupo de chamadas. Isso vem do que o mestre escreve, e o `AGENTS.md` ("Segredos") manda escrever neutro.
- O que o mestre escreve na própria resposta. A regra de não revelar segredo continua sendo do mestre.
- Painéis do app que mostram o diff de todos os arquivos mudados na sessão, fora da conversa.
- Gravação feita por comando de shell: a linha some da tela, mas as regras de nome e de wikilink só valem para as ferramentas Edit e Write.

## Testes
`claude plugin test .claude/skills/guarda-dos-segredos` roda os testes de `tests/`, com caminhos de mentira.
