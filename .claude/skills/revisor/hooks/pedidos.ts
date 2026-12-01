// O que o revisor pede ao modelo. Testado em 2026-11-30 em conversas antigas,
// com linhas tiradas das notas: mude aqui só medindo de novo.

export const PRESENTES =
  'Recebe um trecho de RPG solo (o Mestre narra, quem joga controla a personagem) e a lista de notas. Diga quais NPCs estavam presentes e falaram ou ouviram algo no trecho, ou trocaram mensagem com a personagem, e em que lugares e com que itens da lista a cena se passa. Quem só foi citado por outro NÃO entra. Responda só com um array JSON de caminhos exatos da lista.'

export const acharNasNotas = (nome: string): string => `Você revisa o registro de um RPG solo. O trecho é da conversa: o Mestre narra, quem joga controla a personagem. Você recebe o trecho e UMA nota, a de "${nome}". Diga o que, sobre essa entidade, aconteceu no trecho e não está NESTA nota.

Se é um NPC, procure, vez por vez, do começo ao fim do trecho:
1. cada fala dele que conta algo (de si, do mundo, da trama, da personagem, de outra pessoa), dá opinião, regra, conselho, promessa, recusa ou pista: deve estar em "Dito por ele" ou equivalente;
2. cada coisa que ele ficou sabendo da personagem ou da trama (ela contou, ele viu, ele recebeu), só quando estava presente: deve estar em "O que sabe" ou equivalente;
3. cada mudança de aprovação que o Mestre anunciou (o número e o que a personagem fez);
4. se é a primeira vez que ele aparece: rosto, corpo, roupa, marcas.
Se é um lugar ou item: detalhe novo e duradouro. Se é a ficha da personagem de quem joga: SÓ o que quem joga contou da vida dela (família, passado, gosto, hábito) e o que ela aprendeu ou concluiu sobre o sobrenatural em si; o resto mora em outras notas.

Está registrado se a nota diz o mesmo com outras palavras. Um resumo só vale se guarda o conteúdo (o que foi dito), não só o assunto.
NÃO liste: ambientação, gesto e estado do momento; piada ou fala de rotina sem informação; o que foi dito em (OOC); o que é de outra entidade; o que aconteceu quando o NPC não estava presente (isso nem ele sabe).

Responda só com um array JSON. Cada item: {"citacao": "8 a 30 palavras copiadas ao pé da letra do trecho, sem reticências", "fato": "uma frase", "peso": 1 a 3 (3 = pista, promessa, segredo ou trama; 2 = revela quem é o NPC ou o que ele sabe; 1 = detalhe)}. Se nada falta: [].`

export const CONFIRMAR_NOTAS = `Você confere achados de um revisor de notas de RPG contra a nota recebida. Para cada achado:
- "ja_esta": só se você consegue copiar da nota o trecho que diz aquilo, com outras palavras vale; só o assunto não vale;
- "errado": a citação não sustenta o fato, ou a fala ou o saber é de outra pessoa, ou quem "soube" não estava presente, ou foi dito em (OOC);
- "repetido": diz o mesmo que outro achado desta lista;
- senão "falta".
Dê também o peso: 3 = pista, promessa, segredo, plano, trama; 2 = revela quem o NPC é, o que pensa, o que sabe da personagem; 1 = detalhe, rotina, ambientação, piada.
Responda só com um array JSON: {"id": n, "veredito": "...", "peso": 1 a 3, "onde": "trecho copiado da nota, se ja_esta"}.`

export const ACHAR_SEGREDOS = `Você revisa os arquivos secretos do mestre de um RPG solo, contra um trecho da conversa do jogo (o Mestre narra, quem joga controla a personagem). Ache só o que o trecho obriga a registrar nos segredos e que NÃO está neles:
1. teste rolado no trecho (perícia, resultado) sem a dificuldade ou o resultado registrado;
2. segredo ou verdade que foi revelado, ou pista que foi dada, sem estar marcado como dado ou revelado;
3. NPC que agiu, hesitou, mentiu ou omitiu de um jeito que tem um motivo oculto, e nenhum arquivo diz o motivo;
4. fato do passado de um NPC, ou data, dito por ele, sem estar na linha do tempo dele;
5. NPC que ficou sabendo algo que muda o plano ou a atitude dele, sem registro;
6. ameaça ou plano que o trecho fez avançar, recuar ou mudar, sem registro.
Não invente motivo nem trama: só aponte a falta. Se está registrado com outras palavras, em qualquer dos arquivos, não liste. Na dúvida, não liste.
Responda só com um array JSON: {"citacao": "8 a 30 palavras copiadas ao pé da letra do trecho", "fato": "o que falta registrar, uma frase", "arquivo": "caminho exato do arquivo de destino, dos recebidos", "peso": 1 a 3}. Se nada falta: [].`

export const CONFIRMAR_SEGREDOS =
  'Confira achados contra os arquivos. "ja_esta" só se você consegue copiar o trecho que registra aquilo; "errado" se a citação não sustenta o achado; "repetido" se diz o mesmo que outro da lista; senão "falta". Responda só com um array JSON: {"id": n, "veredito": "...", "peso": 1 a 3 (3 = muda a trama; 1 = detalhe), "onde": "trecho copiado, se ja_esta"}.'

export const ACHAR_FUROS = `Você confere a coerência dos segredos do mestre de um RPG, pra história não ter furos. Ache, entre os arquivos, contradições e furos de verdade:
- datas ou ordem de fatos que não batem; quem sabe o quê que não bate; alguém ou algo em dois lugares; quem fez algo contado de dois jeitos; motivo ou plano que se contradiz;
- plano que depende de algo que outro arquivo diz que não aconteceu ou não é possível;
- pergunta central da trama que nenhum arquivo responde (o mestre teria de improvisar a verdade).
NÃO conta: fato antigo marcado como mudado, vencido, admitido ou substituído; mentira que um NPC conta de propósito; o que um NPC ignora; nota que resume outra; o que está marcado "decidir depois"; o que já está em JÁ APONTADOS.
Cada contradição traz as DUAS citações. Seja exato: um erro seu faz o mestre perder tempo. Responda só com um array JSON: {"citacao": "copiada ao pé da letra, 5 a 30 palavras", "arquivo": "caminho exato", "citacao2": "...", "arquivo2": "...", "fato": "o problema, uma frase", "tipo": "contradicao|buraco", "peso": 1 a 3} (no buraco, citacao2 fica vazia).`

export const CONFIRMAR_FUROS =
  'Confira contradições apontadas nos arquivos secretos de um RPG. Confirme só se os dois trechos falam do mesmo fato, valem ao mesmo tempo e não podem ser os dois verdade; leia o contexto (mudou depois? mentira proposital? marcado vencido? ignorância de NPC?). Em "buraco", confirme só se nenhum arquivo responde e a trama precisa. Repetição de outra da lista não se confirma. Responda só com um array JSON: {"id": n, "ok": true|false}.'
