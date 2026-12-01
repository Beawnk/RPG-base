# Painel da cena

Mod do Claude Code para este vault. Só o Claude Code usa esta pasta; outros assistentes a ignoram.

## O que faz
Abre, ao lado da conversa, um painel com:

- a cena atual: onde, quando, quem está presente, o que está em jogo e os perigos, uma frase de cada;
- o estado de cada personagem de quem joga: uma barra para cada `NOME a/b` da linha "Vida / HP" da seção "Estado" da ficha (HP, PV, mana, sanidade, o que o sistema usar), mais condições e o primeiro item de recursos;
- os relógios correndo, numa lista que abre e fecha com o botão (ou a tecla `r`);
- no fim, os retratos: a imagem do lugar e a foto de quem está junto da personagem.

O comando `/cena` mostra o mesmo resumo como texto na conversa, para onde o painel não aparece (como o celular), e reabre o painel se ele foi fechado. `/cena fotos` pede ao mestre que mande na conversa as imagens da cena, em tamanho original, pra onde o painel não aparece: um mod não envia arquivo, então isso gasta uma resposta curta.

## Os retratos
- **Quem:** os wikilinks da primeira frase de "Quem está presente", com nota em `Personagens/` ou `NPCs/`. As frases seguintes do campo dizem onde estão os outros, que ficam de fora.
- **Qual foto:** `<Nome> - perfil`, em `Visual/`; sem ela, `<Nome> - ref 1`; sem nenhuma, a primeira imagem do topo da nota. Sem foto, um círculo com a inicial.
- **Lugar:** o primeiro wikilink de "Onde", com nota em `Lugares/`, e a primeira imagem dela. Foto vira faixa; planta (SVG) entra inteira.
- **Maior:** clicar no nome embaixo da imagem a abre num painel à parte, e de lá, no programa de imagens do computador.
- **Tamanho:** cada imagem do painel cabe em 131 mil caracteres, então o mod pede ao Windows (PowerShell) uma miniatura, guarda e só refaz se o arquivo mudar. Não grava nada no vault. Em outro sistema, só entra foto de até uns 95 KB, e as outras ficam com a inicial; "fora do app" também só funciona no Windows.
- Só no painel grande do app. O widget e o terminal ficam sem imagem, e o celular (Remote Control) não abre o painel.

## O /reflect
`/reflect <nome>` mostra o que vale hoje na nota pública de uma personagem, NPC, lugar, item ou facção: a linha do essencial e o bloco Agora, resumido. `/reflect <nome> tudo` mostra o bloco inteiro, e `/reflect` sozinho lista quem está na cena e os nomes.

- **Só na tela:** a resposta não vai pro modelo, então não gasta a conversa, e o mestre não fica sabendo o que foi consultado. Claude Code antigo pode ignorar isso e mandar o texto.
- **O resumo:** "Onde e como está" ("Como está agora", num lugar) e "Em aberto" entram sempre inteiros. De "Com a personagem" entram só a aprovação (o número e a faixa) e a última mudança dela, com o motivo, tirada do Histórico da nota; em quem não tem aprovação, a primeira frase (a atitude). Os campos que começam com "O que" e o "Coisas" ficam pro `tudo`. De outro campo comprido entram os primeiros itens, até umas 60 palavras. O fim da resposta diz o que ficou de fora.
- **A última mudança** é a última linha do Histórico com uma marca como `(+5, médio)` ou `(−1)`; sem nenhuma, fica só a aprovação.
- **O nome:** inteiro ou um pedaço, com ou sem acento, só na saga da campanha ativa. Se serve a mais de uma nota, ele lista; se não acha, sugere as parecidas.
- **Sem Agora:** só a linha do essencial.
- **Segredos:** as pastas de segredos nunca são abertas. Um bloco `[!segredo]` e a linha que aponta pro arquivo de segredo, se estiverem na nota, não aparecem. O resto é o que está escrito nela, que pode estar um passo atrás da cena.

**Medido em 2026-12-01** nas 25 notas públicas de uma saga, 20 com Agora: o resumo tem 214 palavras na mediana e 637 no maior; o `tudo`, 587 e 2.446.

## Como aparece
- **No app do computador:** três cartões (a cena; cada personagem, com barras desenhadas em SVG, uma cor por recurso e em segmentos quando o máximo é até 12; a situação, com os relógios que abrem e fecham).
- **Como widget**, a forma pequena do app desktop: campanha, hora, lugar, barras finas e uma linha de perigos e relógios, pra ler de relance. Onde o widget fica (num canto da conversa ou na coluna ao lado dela) quem decide é o app e quem joga, porque nenhuma chamada move um widget.
- **Painel ou widget:** `/cena painel` (o padrão) abre ao lado da conversa, com os cartões; `/cena widget` passa pra forma compacta e pede ao app que abra como widget. Se o app não tiver widget, a forma compacta aparece no lugar do painel. A escolha fica guardada entre sessões.
- **Cores e fontes:** tons pastel, e nas barras máquina de escrever nos rótulos e letra de mão nos números, como numa ficha preenchida à mão. O resto do texto usa a fonte do app, que um mod não troca.
- **No terminal:** o mesmo conteúdo em texto, com barras de caracteres.

## De onde lê
Só notas públicas, e nunca nada dentro de `Segredos/`:

- as notas e as imagens de `Visual/` que a cena pede (acima);
- no `/reflect`, a nota pedida, em `Personagens/`, `NPCs/`, `Lugares/`, `Itens/` ou `Facções/` da saga;
- a campanha é a da `Campanhas/<saga>/<campanha>/Cena atual.md` gravada por último;
- as personagens são as notas de `Campanhas/<saga>/Personagens/` que não estão mortas e que dizem a campanha no frontmatter (`campanha:` ou `campanhas:`); se nenhuma disser, todas as vivas da saga.

Atualiza no fim de cada resposta e, quando o mestre grava a `Cena atual.md` ou uma nota de personagem por Edit ou Write, na hora (por comando de shell, só no fim da resposta). Ele mostra o que está nas notas: se a cena andou e a nota ainda não foi atualizada, o painel fica um passo atrás.

## Como liga
Sozinho. O Claude Code carrega como plugin toda pasta de `.claude/skills/` que tenha `.claude-plugin/plugin.json`, desde que a pasta do vault seja confiável. Vale na sessão seguinte, ou na mesma depois de `/reload-plugins`. Precisa do Claude Code 2.1.287 ou mais novo.

## Como desliga
Em `.claude/settings.json` do vault, `"enabledPlugins": { "painel-da-cena@skills-dir": false }`. Ou apague esta pasta. Para fechar só o painel, use a marca de fechar dele (ou Esc com ele em foco); `/cena` reabre.

## Testes
`claude plugin test .claude/skills/painel-da-cena` roda os testes de `tests/`, com notas e imagens de mentira.
