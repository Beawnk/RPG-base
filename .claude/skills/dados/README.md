# Dados

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram. Trabalha com o rolador do vault, `Mestre/scripts/rolar.py`.

## O selo (em qualquer aparelho)
O `AGENTS.md` manda que todo número de dado venha do script e que a saída inteira apareça antes da narração ("nunca escolha nem estime um número"; "rolou, vale"). O selo confere isso. Quando o mestre vai encerrar uma resposta, o mod lê as mensagens do turno e procura três coisas:

- uma linha no formato do script (`3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23`) que o script não produziu, neste turno nem antes;
- uma rolagem feita neste turno cuja linha não aparece na resposta;
- o mesmo rótulo, com as mesmas expressões, rolado mais de uma vez no turno.

Achando algo, a resposta não termina: o mestre recebe o motivo e corrige na hora, numa mensagem curta. Isso acontece uma vez só por turno, pra não entrar em laço. Como age sobre o mestre e não sobre a tela, vale no PC, no celular e no terminal.

**O que conta como rolagem:** a chamada do script com uma expressão ou uma variável, mesmo num comando que depois termina com erro. Comando que só cita o `rolar.py` (`cp`, `cat`) não conta; mas, se ele imprime uma linha no formato do script, o selo aceita que ela seja citada. São duas réguas porque recusar uma linha verdadeira em jogo é pior que aceitar uma impressa por fora. Mensagem de quem joga no meio da resposta não corta o turno, nem comando de mod (`/cena`, `/check`, `/clock`, `/reflect`).

O selo só reconhece o que está no formato da saída do script. Um número solto no meio da narração ("o zumbi tirou 15") ele não confere. Resposta interrompida não passa por ele, e linha citada de uma rolagem de mais de 1.500 mensagens atrás seria acusada.

**Medido em 36 conversas até 2026-12-01:** de 67 comandos que imprimiram linha de rolagem, 66 eram chamadas, todas reconhecidas, e 1 só citava o script; nenhum terminou com erro. A régua rígida valendo também pra linha citada acusaria a linha verdadeira desse um.

Quando o comando também toca a pasta de segredos, o `guarda-dos-segredos` (0.2.1 em diante) vela o resultado, mas deixa à vista as linhas da rolagem, e é delas que o selo e o cartão leem.

## O aviso da gravação (em qualquer aparelho)
O mestre costuma gravar a dificuldade na `Cena.md` dos segredos e rolar no mesmo comando. Se a gravação falha e o comando segue, o dado sai sem a dificuldade no disco. Quando um comando ia gravar a `Cena.md` e rolar, e nenhuma `Cena.md` de segredos mudou, o mestre recebe um aviso pra conferir e gravar a linha que já tinha escrito, sem mudar o número nem rolar de novo. Nada é barrado.

Ele decide pelo texto do comando e pela data e o tamanho do arquivo: não abre a `Cena.md`. Não pega quem esquece de gravar, quem grava o número errado, gravação feita por Edit ou Write, nem script que não cite `Cena.md` no comando. Se outro arquivo é gravado e a `Cena.md` só é lida no mesmo comando, ele pode avisar à toa.

**Medido nas rolagens de 15 a 23/11/2026** (35 comandos): nos 32 de teste, a dificuldade ou o confronto foi escrito antes do dado; 28 gravavam e rolavam juntos, e em uns 21 o dado sairia mesmo com a gravação falhando. Num deles houve erro antes do dado. A regra reconhece os 28 e nenhum dos outros 7. Recusar a rolagem sem dificuldade gravada não teria barrado nada, e por isso ficou de fora.

## O lembrete do dado (em qualquer aparelho)
Junto do resultado da rolagem, o mestre recebe uma linha: se foi quem joga que pediu o dado, a resposta termina no que ele dá à personagem, e nenhum NPC age ou fala depois (`Mestre/references/rolagens.md`, "Pedir o dado não é avançar"). Sai uma vez por resposta, e não em rolagem só de dano, cura ou iniciativa. Nada é barrado, e o mod não sabe quem pediu o dado: quem decide é o mestre.

**Medido em conversas de 10 a 23/11/2026:** teria saído em 43 respostas, umas 16 na sessão com mais dados; em 20 delas havia fala depois do dado, nem todas erradas. Se o mestre obedece ao lembrete, só se vê jogando.

## O cartão (só no app)
Embaixo da linha de cada rolagem, e da linha que resume um grupo de comandos, o app desenha os dados: o rótulo, a expressão, um quadrado por dado (o que conta preenchido em tom pastel, o descartado só no contorno), o total grande em coral e uma marca no 20 natural. O texto todo usa a fonte de máquina de escrever, e as cores e fontes são as do painel da cena. A saída de cada rolagem fica guardada pelo id da chamada, porque no app a linha de uma chamada avulsa chega ao desenho sem a saída.

O cartão não mostra a dificuldade nem se a rolagem passou: o script não sabe a dificuldade, e numa dificuldade secreta isso entregaria o resultado. O celular (Remote Control) e o terminal não desenham o cartão.

## Como liga e desliga
Liga sozinho: o Claude Code carrega como plugin toda pasta de `.claude/skills/` com `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável. Pra desligar sem apagar: `"enabledPlugins": { "dados@skills-dir": false }` no `.claude/settings.json` do vault.

## Testes
`claude plugin test .claude/skills/dados` roda os testes de `tests/`, com rolagens de mentira.
