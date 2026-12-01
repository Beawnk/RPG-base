# Revisor

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram.

## O que faz
O `relogio-do-mestre` diz quando rodar o arquivista; este confere se ele foi bem feito. Um não depende do outro.

- **Depois de cada arquivista** (a `Cena atual.md` foi gravada), e no começo do `/fim`, um modelo menor (Sonnet) lê o trecho novo da conversa e:
  - **notas:** faz uma pergunta por NPC, lugar e item presentes e pela ficha de quem joga, só com a nota de cada um: o que aconteceu e não está nela (falas, o que ele ficou sabendo, aprovação, aparência);
  - **segredos:** o que o trecho obriga a registrar e não está (teste, revelação, motivo oculto, passado de NPC, plano que mudou).
- **O que conta como gravar a cena:** o disco decide, pela data e o tamanho dela antes e depois de cada chamada que a cita. Um teste ou um vault de mentira não roda revisão à toa, e um comando que grava e falha depois conta. Sem registro, vale o texto da chamada. Abrir sessão é ler a cena e o guia (com Read ou um comando que lê), não citar nem buscar.
- **Regras fixas, sem modelo:** linha do diário sem ✓; `Cena.md` dos segredos parada quando a `Cena atual.md` mudou; rolagem sem resultado registrado (menos dano, cura e iniciativa; a de um comando com erro conta); NPC presente com a nota ou o Agora do segredo parados, ou com o Agora sem data ou vazio.
- **No `/fim`:** lê todos os segredos da saga e desta campanha e procura contradições e perguntas centrais sem resposta. Começa junto com o `/fim` (duas leituras) e, quando a resposta dele termina, repete com uma leitura se os segredos mudaram. Furo que já está na lista não volta.
- **No primeiro commit do `/fim`**, por regras fixas, sem modelo, na saga toda: nota de entidade sem arquivo de segredo (ou o contrário), bloco `[!segredo]` em nota pública, link quebrado em nota pública, e bloco Agora faltando em quem a `Cena atual.md` cita. Se isso ou qualquer item da `Revisão.md` estiver pendente, o commit é recusado uma vez, só com o caminho e a contagem; a segunda tentativa passa. O que se resolve fecha sozinho. **Depois do commit**, o mestre é avisado dos arquivos da saga que ficaram fora do git.

Tudo vai pra `Campanhas/<saga>/Segredos/<campanha>/Revisão.md`, e o mestre recebe só um aviso com o caminho e quantos itens há. Ele confere cada um, corrige e marca `[x]` ou descarta com `[-]`. `[x]` sem o arquivo ter mudado volta a pendente; `[-]` não volta nunca. O que ficou pendente numa conversa é avisado na seguinte, uma vez, quando o mestre lê a `Cena atual.md`, com Read ou por um comando que a lê (`cat`, `sed -n`, `head`...; buscar nela não conta), com as revisões ligadas ou não. Se o comando não traz o caminho da campanha, vale a cena gravada por último. Em conversa de criação que lê a cena, o aviso também sai.

`/check` mostra totais, sem nome nem fato. `/check agora` revisa o trecho novo, `/check furos` confere os segredos, `/check off` e `/check on` desligam e ligam nesta conversa. A resposta só aparece na tela: entra na conversa só o nome do comando; o que o mestre precisa saber chega pelos avisos (Claude Code antigo pode ignorar isso e mandar o texto).

**As revisões com modelo vêm desligadas** em vault novo, porque gastam o uso de quem joga; as regras fixas do commit do `/fim` não usam modelo e ficam ligadas. `/check on` liga as revisões nesta conversa; `/check sempre` e `/check nunca` gravam o padrão da pasta em `.claude/revisor.json` (`{"modelo": true}`; sem o arquivo, desligado). `/check` sozinho lembra que elas estão disponíveis. `/check off` desliga tudo na conversa, até as regras do commit.

## Contra alarme falso
- Toda citação tem de existir, ao pé da letra, na conversa (ou nos dois arquivos, nos furos); senão o achado cai.
- Uma segunda pergunta tenta derrubar cada achado. "Já está na nota" só vale copiando um trecho que existe.
- O peso (3 trama, 2 quem o NPC é e o que sabe, 1 detalhe) só ordena a lista.

## O que foi medido (2026-11-30)
Linhas tiradas das notas de uma sessão: achou 23 de 32 e, depois de pedir aprovação e aparência, 28 de 32 (ajustado olhando essa sessão, então espere menos em outra). Alarme de coisa que já estava na nota: 8 de 178 achados, depois 0 de 174. Boa parte dos achados é detalhe. Opus no lugar do Sonnet: 27 de 32, por 2,5 vezes o custo. Leitura dupla: sem ganho. Contradições plantadas nos segredos: 10 de 12 numa leitura, 12 de 12 em três; o mod faz duas, com confirmação, e essa combinação não foi medida. A regra das rolagens acusou 14 de 16.

As regras do commit, em 2026-12-01, no fim das sessões 7 e 8 e no vault daquele dia: 16 Agora faltando no primeiro (eles ainda não existiam), nada nos outros. Em 104 commits desde 15/11, par e bloco nunca falharam, e um commit teve um link quebrado. "Agora faltando" na saga toda acusaria 10 entidades paradas; por isso só quem está na cena.

## O que ele não cobre
- O que o mestre decidiu e não narrou nem gravou: não está em lugar nenhum (o guia manda gravar o motivo oculto antes da narração).
- Se o texto gravado está certo: as regras fixas veem que o arquivo mudou.
- O que o mestre escreve ao corrigir aparece pra quem abrir a linha da gravação no celular, como em qualquer segredo.
- Num `/fim` feito inteiro numa resposta só, a repetição da busca de furos chega depois do commit; fica pra próxima mensagem ou pra abertura seguinte. Nos 8 `/fim` antigos, 7 foram numa resposta só, e em todos houve mensagem e commit depois.
- Gravação por um script que não cita o nome do arquivo no comando. Gravação de outra conversa no mesmo instante conta.
- Commit feito antes do `/fim`, em outra conversa ou fora do Claude Code: não passa pelas regras do commit.
- Cena lida só por um script, ou por um comando sem o nome dela: a pendência antiga só volta no primeiro commit do `/fim`, e, com as revisões ligadas, o ponto de partida das regras fixas não é marcado na abertura.
- Ele erra e deixa passar. Não substitui o arquivista nem a checagem do `/fim`.

## O que ele lê, grava e gasta
Lê as mensagens da conversa, as notas da saga e os segredos da saga e da campanha, e manda isso só pro modelo do Claude Code. No commit do `/fim`, lê também as notas públicas da saga e o `git status`. Grava só a `Revisão.md` e, quando você pede, o `.claude/revisor.json`; guarda o ponto da última revisão, um resumo numérico de cada arquivo e o que cada chamada gravou (o id e duas letras; some em um mês). O `hooks/disco.ts` é igual ao do `relogio-do-mestre`. Estimativa: 80 a 100 mil tokens por arquivista e, nos furos do `/fim`, uns 350 mil mais uns 230 mil da repetição, sem passar pela conversa; `/check` mostra o gasto da conversa. Precisa do app aberto: fechado no meio, a revisão se perde, e o trecho entra na próxima.

## Como liga e desliga
Liga sozinho: o Claude Code carrega como plugin toda pasta de `.claude/skills/` com `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável. Mod novo entra com `/reload-plugins` ou na próxima sessão. Pra desligar sem apagar: `"enabledPlugins": { "revisor@skills-dir": false }` no `.claude/settings.json` do vault. O que ele pede ao modelo está em `hooks/pedidos.ts`.

## Testes
`claude plugin test .claude/skills/revisor` roda os testes de `tests/`, com vault e modelo de mentira.
