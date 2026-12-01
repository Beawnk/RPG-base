// As regras do relógio do mestre, sem nada do Claude Code: lê as mensagens da
// conversa e diz o que venceu. Nada fica guardado de uma mensagem pra outra,
// então a conta sobrevive a uma recarga do mod. Quem chama é o register.ts.

import type { Gravou } from './disco'

// O guia manda rodar o arquivista a cada ~10 respostas de jogo ("Arquivista").
export const PERTO = 8
export const VENCIDO = 10
// Respostas de jogo seguidas sem linha no diário: avisa na 5ª e a cada 3.
export const DIARIO = 5
export const DIARIO_REPETE = 3
// Respostas de jogo na sessão sem nenhum prompt de imagem: avisa uma vez.
export const IMAGEM = 20
// Por quantas mensagens o aviso de NPC novo sem prompt se repete.
export const NPC_VEZES = 2
// Parte da janela em que a sessão é longa; depois, a cada PASSO.
export const LONGA = 40
export const PASSO = 10

export type Uso = { tool: string; input: Record<string, unknown>; result?: unknown; text?: string; isError?: boolean; tool_use_id?: string; gravou?: Gravou }
export type Mensagem = { role: string; text: string; toolUses?: readonly Uso[]; toolResults?: readonly unknown[] }

const barras = (s: string) => s.replace(/\\+/g, '/').normalize('NFC')
const caminho = (u: Uso) => (typeof u.input.file_path === 'string' ? barras(u.input.file_path) : '')
const comando = (u: Uso) => ((u.tool === 'Bash' || u.tool === 'PowerShell') && typeof u.input.command === 'string' ? barras(u.input.command) : '')
const GRAVA = new Set(['Edit', 'Write', 'MultiEdit'])

// O comando velado que termina com erro perde a marca do programa: o
// guarda-dos-segredos o grava como um resultado comum que começa assim.
const VELADO_COM_ERRO = '🔒 lado do mestre · terminou com erro'
export function falhou(u: { result?: unknown; text?: unknown; isError?: boolean }): boolean {
  if (u.isError === true) return true
  const saida = u.result !== null && typeof u.result === 'object' ? (u.result as { stdout?: unknown }).stdout : u.result
  return [saida, u.text].some(t => typeof t === 'string' && t.startsWith(VELADO_COM_ERRO))
}

// Um comando que grava: redirecionamento pra arquivo (não 2>&1 nem /dev/null),
// sed -i, tee, ou os jeitos comuns do Python e do PowerShell.
const COMANDO_GRAVA = /(^|[^0-9&>=-])>{1,2}\s*(?!\/dev\/null|&|\$null)["'\w./$~]|\bsed\s+-\w*i|\btee\b|write_text|\.write\(|open\([^)]*["'][wa]\+?["']|(Set|Add)-Content|Out-File/

function leu(u: Uso, arquivo: string): boolean {
  if (falhou(u)) return false
  if (u.tool === 'Read') return caminho(u).endsWith(`/${arquivo}`)
  if (u.tool === 'Grep') return typeof u.input.path === 'string' && barras(u.input.path).endsWith(`/${arquivo}`)
  return comando(u).includes(arquivo)
}

function gravou(u: Uso, casa: (texto: string) => boolean): boolean {
  if (falhou(u)) return false
  if (GRAVA.has(u.tool)) return casa(caminho(u))
  const c = comando(u)
  return c !== '' && COMANDO_GRAVA.test(c) && casa(c)
}

// Um comando que lê o arquivo (`cat`, `sed -n`, `head`, `Get-Content`...), e não só o
// cita ou busca nele: o nome, ou uma variável, é o que o leitor recebe. Um
// `cat > script <<E` com o nome lá dentro não lê.
const LEITOR = /(?:^|[\n;&(]|\b(?:do|then|else)\s)\s*(?:cat|less|more|head|tail|sed -n|awk|type|Get-Content|gc)\s((?:"[^"\n]*"|'[^'\n]*'|[^\n;&|>"'])*)/g
const leNoComando = (c: string, arquivo: string): boolean => c.includes(arquivo) && [...c.matchAll(LEITOR)].some(m => m[1]!.includes(arquivo) || m[1]!.includes('$'))

function abriuArquivo(u: Uso, arquivo: string): boolean {
  if (falhou(u)) return false
  if (u.tool === 'Read') return caminho(u).endsWith(`/${arquivo}`)
  return leNoComando(comando(u), arquivo)
}

// Com registro do disco (`disco.ts`), vale ele; sem, o texto da chamada.
const gravouCena = (u: Uso): boolean => u.gravou?.cena ?? gravou(u, t => t.includes('Cena atual.md'))
const gravouDiario = (u: Uso): boolean => u.gravou?.diario ?? gravou(u, t => t.includes('Diário da sessão.md'))
const PROMPT = (t: string) => t.includes('Visual/Prompts/')

// Regras, mods e arquitetura: resposta que grava nisso é criação, não jogo. Num
// comando, só se ele não grava também a cena (o arquivista pode reler o guia no
// mesmo comando), e sem contar os scripts de jogo (o rolador, o print do chat).
const CRIACAO = /(^|[/"'\s])(AGENTS\.md|CLAUDE\.md|Patch notes\/|Mestre\/(?!scripts\/)|Templates\/|\.claude\/|\.exportar\/)/
const deCriacao = (u: Uso) => gravou(u, t => CRIACAO.test(t)) && !(comando(u) !== '' && gravouCena(u))

// NPC novo: um Write que criou o arquivo na pasta pública.
function npcNovo(u: Uso): boolean {
  if (u.tool !== 'Write' || falhou(u) || !/\/Campanhas\/[^/]+\/NPCs\/[^/]+\.md$/.test(caminho(u))) return false
  const r = u.result
  return !(r !== null && typeof r === 'object' && (r as { type?: unknown }).type === 'update')
}

// O que chega como mensagem de quem joga sem ser: avisos do programa, texto de
// skill, resumo de compactação, retorno de gancho.
const DO_PROGRAMA = /^(<|\[Request interrupted|Stop hook feedback|Base directory for this skill|This session is being continued|The [\w-]+ plugin sent a message:|Caveat:)/

// Fora do jogo do começo ao fim: "(OOC ...)", "OOC: ...", "Cheat:", "Regra:" ou um comando.
export function foraDoJogo(texto: string): boolean {
  const t = texto.trim()
  if (/^(\/|cheat:|regra:|ooc\b)/i.test(t)) return true
  if (!/^\(\s*ooc\b/i.test(t)) return false
  // Tira os parênteses, contando os de dentro; se não sobra nada, é só OOC.
  let fundo = 0
  let resto = ''
  for (const c of t) {
    if (c === '(') fundo += 1
    else if (c === ')' && fundo > 0) fundo -= 1
    else if (fundo === 0) resto += c
  }
  return resto.trim() === ''
}

// O que quem joga escreveu fora dos "(OOC ...)".
export function semOOC(texto: string): string {
  let saida = ''
  let fundo = 0
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!
    if (fundo === 0 && c === '(' && /^\(\s*ooc\b/i.test(texto.slice(i, i + 12))) fundo = 1
    else if (fundo > 0) fundo += c === '(' ? 1 : c === ')' ? -1 : 0
    else saida += c
  }
  return saida
}

// Anúncio ou preparo de deslocamento: "vou pro pátio", "bora", "quem vem?", "se
// prepara pra sair". Na dúvida acende: é só um lembrete.
const ANUNCIO =
  /(?<!\p{L})(vou (indo|nessa|dormir|descer|subir|sair|voltar|embora|lá|aí|at[ée]|pr[oa]s?|para|n[oa]s?|ao|à)|(se|me) prepar(a|o|ando)|indo (embora|pr[oa]s?|para|at[ée]|em dire[çc][ãa]o)|em dire[çc][ãa]o|bora|quem (vem|vai)|v(em|amos) (comigo|junto)|vamos(?! ver)|vai (pr[oa]s?|para|at[ée]|em dire[çc][ãa]o|embora)|segu(e|indo) (ele|ela|eles|elas)|levanta (pra|para) (ir|sair))(?!\p{L})/iu

export const anuncia = (texto: string): boolean => ANUNCIO.test(semOOC(texto))

export const AVISO_ANUNCIO =
  'anunciar não é ir, preparar não é fazer (guia, "Quem fala pelo quê"): a mensagem fala em sair, ir ou mudar de lugar. Narre só até onde foi dito e pare na reação de quem ouviu. Se não tem certeza de que a personagem vai agora, pergunte em (OOC) antes de mudá-la de lugar.'

export const ehFim = (texto: string): boolean => /^(\/fim(\s|$)|fim de sess[aã]o(\s|[.!]|$))/i.test(texto.trim().normalize('NFC'))

export type Vez = { texto: string; usos: Uso[]; respondeu: boolean }

// Cada mensagem de quem joga e tudo o que veio até a próxima.
export function vezes(mensagens: readonly Mensagem[]): Vez[] {
  const lista: Vez[] = []
  for (const m of mensagens) {
    const texto = m.text.trim()
    if (m.role === 'user') {
      if (texto === '' || (m.toolResults?.length ?? 0) > 0 || DO_PROGRAMA.test(texto)) continue
      lista.push({ texto, usos: [], respondeu: false })
      continue
    }
    // Conversa compactada ou cortada: a resposta pode vir antes da primeira mensagem.
    let vez = lista[lista.length - 1]
    if (vez === undefined) {
      vez = { texto: '', usos: [], respondeu: false }
      lista.push(vez)
    }
    vez.usos.push(...(m.toolUses ?? []))
    if (texto !== '') vez.respondeu = true
  }
  return lista
}

export type Situacao = {
  jogo: boolean
  respostas: number
  desdeArquivista: number
  desdeDiario: number
  arquivistas: number
  // O último arquivista foi na vez que acabou de passar, e o guia não foi relido depois dele.
  semReleitura: boolean
  // Há quantas mensagens nasceu um NPC ainda sem prompt; 0 se nenhum.
  npcHa: number
  prompts: number
}

export const VAZIA: Situacao = { jogo: false, respostas: 0, desdeArquivista: 0, desdeDiario: 0, arquivistas: 0, semReleitura: false, npcHa: 0, prompts: 0 }

export function ler(mensagens: readonly Mensagem[], ligado = false): Situacao {
  const s: Situacao = { ...VAZIA, jogo: ligado }
  const lista = vezes(mensagens)
  // A mensagem que acabou de chegar pode já estar na lista, ainda sem resposta.
  const ultima = lista[lista.length - 1]
  if (ultima !== undefined && !ultima.respondeu && ultima.usos.length === 0) lista.pop()

  let arquivistaEm = -1
  let relido = true
  let npcEm = -1
  let fim = false
  const criacoes: number[] = []
  lista.forEach((v, i) => {
    const leGuia = v.usos.some(u => leu(u, 'Guia do mestre.md'))
    // O início de sessão (e a releitura depois de compactar) lê o guia e a cena
    // na mesma vez: é a assinatura que liga o relógio. Citar ou buscar não é ler.
    const abriu = ['Guia do mestre.md', 'Cena atual.md'].every(a => v.usos.some(u => abriuArquivo(u, a))) && !v.usos.some(gravouCena)
    if (ehFim(v.texto)) fim = true
    else if (abriu) fim = false
    if (fim) {
      Object.assign(s, VAZIA)
      arquivistaEm = npcEm = -1
      relido = true
      return
    }
    const criacao = v.usos.some(deCriacao)
    const arquivou = v.usos.some(gravouCena)
    const anotou = v.usos.some(gravouDiario)
    // Duas respostas de criação entre as últimas quatro pausam o relógio (sem
    // zerar a conta): uma só acontece no meio do jogo, e a que veio de "Regra:"
    // ou OOC nem conta. Gravar a cena ou o diário retoma, e também liga numa
    // conversa que perdeu o início.
    if (criacao && !foraDoJogo(v.texto)) criacoes.push(i)
    const pausa = !ligado && criacao && criacoes.filter(c => i - c < 4).length >= 2
    if (pausa) s.jogo = false
    else if (abriu || ((arquivou || anotou) && !criacao)) s.jogo = true
    if (!s.jogo) return

    // A vez de abertura (recap) não conta. A vez de `texto` vazio é sobra de corte.
    if (v.respondeu && !criacao && !abriu && v.texto !== '' && !foraDoJogo(v.texto)) {
      s.respostas += 1
      s.desdeArquivista += 1
      s.desdeDiario += 1
    }
    if (anotou) s.desdeDiario = 0
    if (arquivou) {
      s.desdeArquivista = 0
      s.arquivistas += 1
      arquivistaEm = i
      const gravacao = v.usos.map(gravouCena).lastIndexOf(true)
      // Um comando só pode gravar a cena e reler o guia.
      relido = v.usos.slice(gravacao).some(u => leu(u, 'Guia do mestre.md'))
    } else if (leGuia) relido = true
    for (const u of v.usos) {
      if (npcNovo(u)) npcEm = i
      if (gravou(u, PROMPT)) {
        s.prompts += 1
        npcEm = -1
      }
    }
  })
  s.semReleitura = !relido && arquivistaEm === lista.length - 1
  s.npcHa = npcEm >= 0 ? lista.length - npcEm : 0
  return s
}

// Os avisos da vez. `imagens`: o módulo está ligado. Nenhum leva nome nem fato
// do jogo: o texto fica gravado na conversa e pode aparecer no celular.
export function avisos(s: Situacao, imagens: boolean): string[] {
  if (!s.jogo) return []
  const a: string[] = []
  if (s.desdeArquivista >= VENCIDO) {
    a.push(`arquivista vencido: ${s.desdeArquivista} respostas de jogo desde o último. Rode o checklist inteiro e a releitura agora, antes de narrar.`)
  } else if (s.desdeArquivista === PERTO) {
    a.push(`arquivista perto: ${s.desdeArquivista} respostas de jogo desde o último (o limite é ~${VENCIDO}). Se a hora ou o lugar já mudou, ele venceu: rode agora.`)
  }
  if (s.desdeDiario >= DIARIO && (s.desdeDiario - DIARIO) % DIARIO_REPETE === 0) {
    a.push(`diário parado: ${s.desdeDiario} respostas de jogo sem linha nova. Se apareceu fato novo nelas, anote agora; se não apareceu, siga.`)
  }
  if (s.semReleitura) a.push('o último arquivista ficou sem a releitura de "Antes de enviar" (guia). Releia agora, e o Agora de quem está na cena.')
  if (imagens && s.npcHa >= 1 && s.npcHa <= NPC_VEZES) {
    a.push('uma nota de NPC nasceu e nenhum prompt de imagem foi escrito depois. Se ele está em cena e não tem ref em `Visual/`, o prompt sai agora (módulo de imagens).')
  }
  if (imagens && s.prompts === 0 && s.respostas === IMAGEM) {
    a.push(`${s.respostas} respostas de jogo e nenhum prompt de imagem nesta sessão: algo na cena pede um? (mínimo por sessão em \`Jogador.md\`)`)
  }
  return a
}

// O degrau de conversa longa (40, 50, 60...), ou 0.
export const degrau = (percentual: number): number => (percentual < LONGA ? 0 : Math.floor(percentual / PASSO) * PASSO)

export const avisoLonga = (percentual: number): string =>
  `sessão longa: a conversa já ocupa ${percentual}% da janela. No próximo ponto calmo, avise em (OOC), numa linha, e ofereça o /fim (guia, "Ritmo").`

export function situacaoTexto(s: Situacao, desligado: boolean, percentual: number | undefined): string {
  if (desligado) return 'Relógio do mestre desligado nesta conversa. "/clock on" liga.'
  if (!s.jogo) return 'Relógio do mestre parado: não vi uma sessão de jogo aberta nesta conversa. "/clock on" conta mesmo assim.'
  const linhas = [
    `Respostas de jogo na sessão: ${s.respostas}`,
    `Desde o último arquivista: ${s.desdeArquivista} (limite ~${VENCIDO}); arquivistas na sessão: ${s.arquivistas}`,
    `Desde a última linha do diário: ${s.desdeDiario}`,
    `Prompts de imagem na sessão: ${s.prompts}`,
  ]
  if (percentual !== undefined) linhas.push(`Tamanho da conversa: ${percentual}% da janela`)
  return linhas.map(l => `- ${l}`).join('\n')
}

// "Imagens: sim" em "Módulos ligados" do `_campanha.md`.
export const imagensLigadas = (campanha: string): boolean => /^-\s*Imagens:\s*sim\b/im.test(campanha)

// A pasta da campanha, pelo caminho da cena que a conversa leu ou gravou por último.
export function pastaDaCampanha(mensagens: readonly Mensagem[]): string | undefined {
  for (const m of [...mensagens].reverse()) {
    for (const u of [...(m.toolUses ?? [])].reverse()) {
      const achado = /Campanhas\/[^/"'\n<>]+\/[^/"'\n<>]+(?=\/Cena atual\.md)/.exec(caminho(u) || comando(u))
      if (achado !== null) return achado[0]
    }
  }
  return undefined
}
