# Dados

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram. Trabalha com o rolador do vault, `Mestre/scripts/rolar.py`.

## O selo (em qualquer aparelho)
O `AGENTS.md` manda que todo número de dado venha do script e que a saída inteira apareça antes da narração ("nunca escolha nem estime um número"; "rolou, vale"). O selo confere isso. Quando o mestre vai encerrar uma resposta, o mod lê as mensagens do turno e procura três coisas:

- uma linha no formato do script (`3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23`) que o script não produziu, neste turno nem antes;
- uma rolagem feita neste turno cuja linha não aparece na resposta;
- o mesmo rótulo, com as mesmas expressões, rolado mais de uma vez no turno.

Achando algo, a resposta não termina: o mestre recebe o motivo e corrige na hora, numa mensagem curta. Isso acontece uma vez só por turno, pra não entrar em laço. Como age sobre o mestre e não sobre a tela, vale no PC, no celular e no terminal.

O selo só reconhece o que está no formato da saída do script. Um número solto no meio da narração ("o zumbi tirou 15") ele não confere.

## O cartão (só no app)
Embaixo da linha de cada rolagem, e da linha que resume um grupo de comandos, o app desenha os dados: o rótulo, a expressão, um quadrado por dado (o que conta preenchido em tom pastel, o descartado só no contorno), o total grande em coral e uma marca no 20 natural. O texto todo usa a fonte de máquina de escrever, e as cores e fontes são as do painel da cena. A saída de cada rolagem fica guardada pelo id da chamada, porque no app a linha de uma chamada avulsa chega ao desenho sem a saída.

O cartão não mostra a dificuldade nem se a rolagem passou: o script não sabe a dificuldade, e numa dificuldade secreta isso entregaria o resultado. O celular (Remote Control) e o terminal não desenham o cartão.

## Como liga e desliga
Liga sozinho: o Claude Code carrega como plugin toda pasta de `.claude/skills/` com `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável. Pra desligar sem apagar: `"enabledPlugins": { "dados@skills-dir": false }` no `.claude/settings.json` do vault.

## Testes
`claude plugin test .claude/skills/dados` roda os testes de `tests/`, com rolagens de mentira.
