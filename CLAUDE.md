# Ponte

As instruções deste vault estão em `AGENTS.md`, na raiz. Leia aquele arquivo inteiro e siga-o antes de qualquer outra coisa.

@AGENTS.md

# Mods do Claude Code

Em `.claude/skills/`, além da skill `mestre`, há três mods: código que o Claude Code carrega sozinho com o vault (quando a pasta é confiável) e que as outras ferramentas ignoram. O que cada um faz, os testes e como desligar: o `README.md` de cada um.

## guarda-dos-segredos
Em `.claude/skills/guarda-dos-segredos/`: mostra como "🔒 <ferramenta> · lado do mestre" toda chamada de ferramenta que lê, grava ou cita a pasta `Segredos/` de uma saga, e recusa, antes de gravar, wikilink em arquivo de segredo, segredo de entidade sem nota pública e plano de companheiro ou missão com nome. Recusa que começa com `guarda-dos-segredos:` vem dele: corrija o que ela diz e grave de novo (ex.: crie a nota pública da entidade antes do arquivo de segredo). Ele não cobre o que você escreve na resposta: a regra de não revelar segredo continua sua.

Dois níveis: no app desktop ele vela o desenho; no celular (Remote Control), que desenha a conversa gravada, ele vela o **resultado gravado** de Read, Edit, Write e Bash na pasta, e o conteúdo real chega a você num aviso à parte ("tool.call hook additional context"). Ninguém vela o que você escreve na própria chamada: o `old_string` e o `new_string` de um Edit e o `content` de um Write aparecem pra quem abrir a linha no celular (quem não quer ver segredo não abre essas linhas). O que aparece sem abrir nada (a descrição dos comandos, os itens do `update_plan`, o recap do `wrap_up` e o resumo que o app gera de um grupo de chamadas) segue a regra do `AGENTS.md`, "Segredos": tudo neutro.

## painel-da-cena
Em `.claude/skills/painel-da-cena/`: um painel ao lado da conversa com a cena atual e o estado da personagem em barras. Lê a `Cena atual.md` gravada por último e as notas de `Personagens/` da saga, nunca `Segredos/`, e se atualiza quando você grava uma delas e no fim de cada resposta. Por isso a `Cena atual` em dia também mantém o painel em dia. Quem joga usa `/cena` (resumo em texto, que serve no celular), `/cena painel` e `/cena widget` (forma compacta). As barras saem de cada `NOME a/b` da linha "Vida / HP" da seção "Estado" da ficha: mantenha esse formato.

## dados
Em `.claude/skills/dados/`: confere as rolagens do `Mestre/scripts/rolar.py` e desenha os dados no app. **O selo:** quando você vai encerrar uma resposta, ele lê o turno; se uma linha no formato do script não saiu do script, se uma rolagem feita não aparece na resposta, ou se o mesmo rótulo com as mesmas expressões foi rolado duas vezes, a resposta não termina e chega a você um aviso "Stop hook feedback: dados (selo dos dados)". Corrija na hora, numa mensagem curta: a saída real, copiada do resultado da ferramenta, e só o trecho da narração que muda. Não role de novo. Ele só barra uma vez por turno. **O cartão:** os dados desenhados embaixo de cada rolagem, só no app desktop.

## Mods novos e recarga
Mod que já está carregado recarrega sozinho quando o código muda (no fim da resposta). Pasta de mod **nova** em `.claude/skills/` só entra depois que quem joga roda `/reload-plugins` (ou na próxima sessão): peça isso antes de testar um mod novo.
