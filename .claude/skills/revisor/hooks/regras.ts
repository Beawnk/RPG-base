// As regras do revisor, sem nada do Claude Code: o que entra no trecho, o que
// um achado precisa provar, as regras fixas e o arquivo da revisão.

import type { Gravou } from './disco'

export type Uso = { tool: string; input: Record<string, unknown>; result?: unknown; text?: string; isError?: boolean; tool_use_id?: string; gravou?: Gravou }
export type Mensagem = { role: string; text: string; uuid?: string; toolUses?: readonly Uso[]; toolResults?: readonly unknown[] }

export const barras = (s: string) => s.replace(/\\+/g, '/').normalize('NFC')

// Pra comparar textos: sem marcação, aspas nem diferença de espaço e caixa.
export const norm = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[*_`~"“”'’‘]/g, '').replace(/\s+/g, ' ').trim()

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
const COMANDO_GRAVA = /(^|[^0-9&>=-])>{1,2}\s*(?!\/dev\/null|&|\$null)["'\w./$~]|\bsed\s+-\w*i|\btee\b|write_text|\.write\(|open\([^)]*["'][wa]\+?["']|(Set|Add)-Content|Out-File/

export function gravou(u: Uso, trecho: string): boolean {
  // Com registro do disco (`disco.ts`), vale ele; sem, o texto da chamada.
  if (u.gravou !== undefined && trecho === 'Cena atual.md') return u.gravou.cena
  if (u.gravou !== undefined && trecho === 'Diário da sessão.md') return u.gravou.diario
  if (falhou(u)) return false
  if (GRAVA.has(u.tool)) return caminho(u).includes(trecho)
  const c = comando(u)
  return c !== '' && COMANDO_GRAVA.test(c) && c.includes(trecho)
}

// Um comando que lê o arquivo (`cat`, `sed -n`, `head`, `Get-Content`...), e não só o
// cita ou busca nele: o nome, ou uma variável, é o que o leitor recebe. Um
// `cat > script <<E` com o nome lá dentro não lê.
const LEITOR = /(?:^|[\n;&(]|\b(?:do|then|else)\s)\s*(?:cat|less|more|head|tail|sed -n|awk|type|Get-Content|gc)\s((?:"[^"\n]*"|'[^'\n]*'|[^\n;&|>"'])*)/g
const leNoComando = (c: string, arquivo: string): boolean => c.includes(arquivo) && [...c.matchAll(LEITOR)].some(m => m[1]!.includes(arquivo) || m[1]!.includes('$'))

function leu(u: Uso, arquivo: string): boolean {
  if (falhou(u)) return false
  return u.tool === 'Read' ? caminho(u).endsWith(`/${arquivo}`) : leNoComando(comando(u), arquivo)
}

const DO_PROGRAMA = /^(<|\[Request interrupted|Stop hook feedback|Base directory for this skill|This session is being continued|The [\w-]+ plugin sent a message:|Caveat:)/
const CRIACAO = /\/(AGENTS\.md|CLAUDE\.md|Patch notes\/|Mestre\/(?!scripts\/)|Templates\/|\.claude\/|\.exportar\/)/

export const ehFim = (texto: string): boolean => /^(\/fim(\s|$)|fim de sess[aã]o(\s|[.!]|$))/i.test(texto.trim().normalize('NFC'))

export type Vez = { texto: string; respostas: string[]; usos: Uso[]; uuid: string; ultimo: string }

// Cada mensagem de quem joga e tudo o que veio até a próxima.
export function vezes(mensagens: readonly Mensagem[]): Vez[] {
  const lista: Vez[] = []
  for (const m of mensagens) {
    const texto = m.text.trim()
    const vez = lista[lista.length - 1]
    if (m.role === 'user') {
      if (texto === '' || (m.toolResults?.length ?? 0) > 0 || DO_PROGRAMA.test(texto)) continue
      lista.push({ texto, respostas: [], usos: [], uuid: m.uuid ?? '', ultimo: m.uuid ?? '' })
    } else if (vez !== undefined) {
      vez.usos.push(...(m.toolUses ?? []))
      if (texto !== '') vez.respostas.push(texto)
      if (m.uuid !== undefined) vez.ultimo = m.uuid
    }
  }
  return lista
}

export const arquivou = (v: Vez): boolean => v.usos.some(u => gravou(u, 'Cena atual.md'))
export const abriu = (v: Vez): boolean => v.usos.some(u => leu(u, 'Guia do mestre.md')) && v.usos.some(u => leu(u, 'Cena atual.md')) && !arquivou(v)
export const criacao = (v: Vez): boolean => v.usos.some(u => !falhou(u) && GRAVA.has(u.tool) && CRIACAO.test(caminho(u)))

// Uma conversa de jogo: abriu sessão, ou gravou o diário ou a cena numa vez que
// não era de criação (conversa já começada, que perdeu a abertura).
export const emJogo = (mensagens: readonly Mensagem[]): boolean =>
  vezes(mensagens).some(v => !criacao(v) && (abriu(v) || v.usos.some(u => (u.gravou !== undefined ? u.gravou.cena || u.gravou.diario : !falhou(u) && GRAVA.has(u.tool) && /\/(Cena atual|Diário da sessão)\.md$/.test(caminho(u))))))

// As vezes ainda não revistas: depois da última revista ou, sem ela, desde a
// abertura da sessão; sem abertura à vista, as últimas 14.
export function porRever(mensagens: readonly Mensagem[], ate: string | undefined): Vez[] {
  const lista = vezes(mensagens).filter(v => v.respostas.length > 0)
  let inicio = -1
  if (ate !== undefined && ate !== '') inicio = lista.findIndex(v => v.uuid === ate) + 1
  if (inicio <= 0) {
    const abertura = lista.map(abriu).lastIndexOf(true)
    inicio = abertura >= 0 ? abertura + 1 : Math.max(0, lista.length - 14)
  }
  return lista.slice(inicio).filter(v => !criacao(v) && !ehFim(v.texto))
}

// O texto das vezes, em pedaços de até `tamanho`, sem partir uma vez.
export function pedacos(lista: readonly Vez[], tamanho = 12_000): string[] {
  const saida: string[] = []
  let atual = ''
  for (const v of lista) {
    const linha = `[Quem joga] ${v.texto}\n\n${v.respostas.map(r => `[Mestre] ${r}\n\n`).join('')}`
    if (atual !== '' && atual.length + linha.length > tamanho) {
      saida.push(atual)
      atual = ''
    }
    atual += linha
  }
  if (atual !== '') saida.push(atual)
  return saida
}

// Depois do /fim, até outra sessão abrir na mesma conversa, não há cena a rever.
export function depoisDoFim(mensagens: readonly Mensagem[]): boolean {
  const lista = vezes(mensagens)
  return lista.map(v => ehFim(v.texto)).lastIndexOf(true) > lista.map(abriu).lastIndexOf(true)
}

// A pasta da campanha, se o caminho é o de uma cena.
export const pastaDoCaminho = (arquivo: unknown): string | undefined =>
  typeof arquivo === 'string' ? /Campanhas\/[^/]+\/[^/]+(?=\/Cena atual\.md$)/.exec(barras(arquivo))?.[0] : undefined

// Um comando que lê a cena (`cat`, `sed -n`, `head`, `Get-Content`...), e não só a
// cita, busca nela ou grava.
export function leCena(u: Uso): boolean {
  return leNoComando(comando(u), 'Cena atual.md') && !gravou(u, 'Cena atual.md')
}

// A campanha da cena lida: a do caminho no comando, se existe neste vault; sem
// caminho (variável, `cd` antes), a da cena gravada por último.
export function campanhaLida(u: Uso, cenas: ReadonlyMap<string, number>): string | undefined {
  const citada = /Campanhas\/[^/"'\n<>]+\/[^/"'\n<>]+(?=\/Cena atual\.md)/.exec(comando(u))?.[0]
  if (citada !== undefined) return [...cenas.keys()].find(p => p.normalize('NFC') === citada)
  return [...cenas].sort((a, b) => b[1] - a[1])[0]?.[0]
}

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

// O array JSON de uma resposta do modelo; vazio se não houver.
export function lerLista(texto: string): Record<string, unknown>[] | undefined {
  const inicio = texto.indexOf('[')
  const fim = texto.lastIndexOf(']')
  if (inicio < 0 || fim < inicio) return undefined
  try {
    const lista: unknown = JSON.parse(texto.slice(inicio, fim + 1))
    return Array.isArray(lista) ? (lista as Record<string, unknown>[]) : undefined
  } catch {
    return undefined
  }
}

// Toda citação tem de existir, ao pé da letra, no texto de onde diz que veio.
export function citacaoExiste(citacao: unknown, texto: string): boolean {
  const c = norm(String(citacao ?? '')).replace(/[.…]+$/, '')
  return c.length > 12 && texto.includes(c)
}

export type Tipo = 'notas' | 'segredos' | 'furos' | 'regra-notas' | 'regra-segredos' | 'regra-fim'
export type Achado = { tipo: Tipo; arquivo: string; fato: string; citacao: string; peso: number }

// Fica o que a confirmação não derrubou. "Já está" só derruba se copiar um
// trecho que existe no arquivo. Sem resposta da confirmação, o achado fica.
export function confirmados<A extends { fato: string; peso: number }>(achados: readonly A[], vereditos: readonly Record<string, unknown>[], textoDe: (a: A) => string): A[] {
  const por = new Map(vereditos.map(v => [Number(v.id), v]))
  return achados.flatMap((a, i) => {
    const v = por.get(i)
    if (v === undefined) return [a]
    if (v.veredito === 'errado' || v.veredito === 'repetido') return []
    if (v.veredito === 'ja_esta') {
      const onde = norm(String(v.onde ?? '')).slice(0, 50).replace(/[.…]+$/, '')
      if (onde.length > 8 && norm(textoDe(a)).includes(onde)) return []
    }
    const p = Number(v.peso)
    return [{ ...a, peso: p >= 1 && p <= 3 ? Math.round(p) : a.peso }]
  })
}

// Da ficha de quem joga, só as seções que não são números: ela é longa.
export function enxugarFicha(texto: string): string {
  return texto
    .split(/\n(?=#{1,3} )/)
    .filter(s => !/^#{1,3} .*(atribut|per[ií]cia|invent[aá]rio|habilidad|combate|ataque|ritua|poder|estado|recurso|carga|equipamento)/i.test(s))
    .join('\n')
}

// --- As regras fixas ---

export const semVisto = (diario: string): number => diario.split('\n').filter(l => /^- /.test(l) && !/^- ?✓/.test(l) && !l.startsWith('- [')).length

const LINHA_DE_DADO = /\d+d\d+\S*: \[[^\]]*\].*?= ?(-?\d+)/g

export type Rolagem = { rotulo: string; totais: number[] }

export function rolagens(lista: readonly Vez[]): Rolagem[] {
  return lista.flatMap(v =>
    v.usos.flatMap(u => {
      // Com erro também: se o dado saiu antes, rolou.
      if (!comando(u).includes('rolar.py')) return []
      const r = u.result
      const saida = r !== null && typeof r === 'object' && typeof (r as { stdout?: unknown }).stdout === 'string' ? (r as { stdout: string }).stdout : u.text ?? ''
      const totais = [...saida.matchAll(LINHA_DE_DADO)].map(m => Number(m[1]))
      return totais.length === 0 ? [] : [{ rotulo: /^# (.*)$/m.exec(saida)?.[1] ?? '', totais }]
    }),
  )
}

// Dano e iniciativa não têm dificuldade nem precisam de registro.
export const precisaDeRegistro = (r: Rolagem): boolean => !/\b(dano|iniciativa|cura)\b/i.test(r.rotulo)

export const registrada = (r: Rolagem, segredos: string): boolean => r.totais.every(t => new RegExp(`(?<!\\d)${Math.abs(t)}(?!\\d)`).test(segredos))

export function resumoDe(texto: string): string {
  let h = 5381
  for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0
  return h.toString(36)
}

// --- O arquivo da revisão ---

export type Marca = ' ' | 'x' | '-'
export type Item = Achado & { id: number; marca: Marca; hash: string }

const ITEM = /^- \[([ x-])\] #(\d+) · peso (\d) · (notas|segredos|furos|regra-notas|regra-segredos|regra-fim) · `([^`]*)` · h:(\S*) · (.*?)(?: \| "(.*)")?$/

export function lerRevisao(texto: string): Item[] {
  return texto.split(/\r?\n/).flatMap(l => {
    const m = ITEM.exec(l.trim())
    if (m === null) return []
    const [, marca, id, peso, tipo, arquivo, hash, fato, citacao] = m
    return [{ marca: marca as Marca, id: Number(id), peso: Number(peso), tipo: tipo as Tipo, arquivo: arquivo ?? '', hash: hash ?? '', fato: fato ?? '', citacao: citacao ?? '' }]
  })
}

const limpo = (s: string) => s.replace(/\[\[|\]\]/g, '').replace(/[\r\n]+/g, ' ').replace(/ \| "/g, ' "').trim()
const linha = (i: Item) => `- [${i.marca}] #${i.id} · peso ${i.peso} · ${i.tipo} · \`${i.arquivo}\` · h:${i.hash} · ${limpo(i.fato)}${i.citacao === '' ? '' : ` | "${limpo(i.citacao)}"`}`

const MAX_FECHADOS = 150

export function escreverRevisao(itens: readonly Item[]): string {
  const pendentes = itens.filter(i => i.marca === ' ').sort((a, b) => b.peso - a.peso || a.id - b.id)
  const fechados = itens.filter(i => i.marca !== ' ').slice(-MAX_FECHADOS)
  return [
    '---',
    'tipo: segredos',
    '---',
    '# Revisão (lado do mestre)',
    '',
    '> Só o mestre. Escrita pelo mod `revisor`: o que pode estar faltando nas notas e nos segredos, e furos entre os segredos. O revisor erra: confira cada item na nota e no que foi jogado. Corrigido: troque `[ ]` por `[x]` (o mod confere se o arquivo mudou). Não precisa: `[-]`, e ele não volta. Não mude o resto da linha.',
    '',
    '## Pendentes',
    ...pendentes.map(linha),
    '',
    '## Fechados',
    ...fechados.map(linha),
    '',
  ].join('\n')
}

// "Feito" sem o arquivo ter mudado volta a pendente. `hashDe` devolve vazio
// quando o arquivo não existe.
export function conferirFeitos(itens: readonly Item[], hashDe: (arquivo: string) => string): Item[] {
  const AVISO = ' (marcado feito, mas o arquivo não mudou)'
  return itens.map(i => {
    // As regras do /fim se conferem de novo sozinhas (fim.ts).
    if (i.marca !== 'x' || i.hash === '' || i.hash === 'ok' || i.tipo === 'regra-fim') return i
    const agora = hashDe(i.arquivo)
    if (agora === i.hash) return { ...i, marca: ' ' as Marca, fato: i.fato.endsWith(AVISO) ? i.fato : i.fato + AVISO }
    return { ...i, hash: 'ok' }
  })
}

// Dois links quebrados da mesma nota só diferem no fim do texto.
const chave = (a: Achado) => `${a.arquivo}|${norm(a.citacao === '' ? a.fato : a.citacao).slice(0, a.tipo === 'regra-fim' ? 200 : 60)}`

// Junta os achados novos: o que já está na lista, aberto ou fechado, não volta.
// Uma regra fixa pode voltar depois de resolvida; um "não precisa", não.
export function juntar(itens: readonly Item[], novos: readonly Achado[], hashDe: (arquivo: string) => string): { itens: Item[]; novos: number } {
  const vistos = new Set(itens.filter(i => !(i.tipo.startsWith('regra-') && i.marca === 'x')).map(chave))
  const saida = [...itens]
  let id = itens.reduce((m, i) => Math.max(m, i.id), 0)
  let n = 0
  for (const a of novos) {
    const k = chave(a)
    if (vistos.has(k)) continue
    vistos.add(k)
    id += 1
    n += 1
    saida.push({ ...a, id, marca: ' ', hash: hashDe(a.arquivo) })
  }
  return { itens: saida, novos: n }
}

export type Situacao = { rodando: boolean; ultima: string; falhas: number; tokens: number }

export function situacaoTexto(itens: readonly Item[], s: Situacao): string {
  const conta = (nome: string, tipos: readonly Tipo[]) => {
    const l = itens.filter(i => tipos.includes(i.tipo))
    const feitos = l.filter(i => i.marca === 'x').length
    const nao = l.filter(i => i.marca === '-').length
    return `- ${nome}: ${l.length} achados, ${feitos} resolvidos, ${nao} descartados, ${l.length - feitos - nao} pendentes`
  }
  return [
    conta('Notas', ['notas', 'regra-notas', 'regra-fim']),
    conta('Segredos', ['segredos', 'regra-segredos', 'furos']),
    `- Última revisão: ${s.ultima === '' ? 'nenhuma nesta conversa' : s.ultima}${s.rodando ? ' (outra em andamento)' : ''}`,
    `- Nesta conversa: ${Math.round(s.tokens / 1000)} mil tokens lidos${s.falhas > 0 ? `; ${s.falhas} perguntas falharam (a revisão ficou incompleta)` : ''}`,
  ].join('\n')
}

export const aviso = (arquivo: string, novos: number, pendentes: number): string =>
  `revisor (só pro mestre; não comente com quem joga): ${novos} ${novos === 1 ? 'item novo' : 'itens novos'}, ${pendentes} pendentes em \`${arquivo}\`. Leia o arquivo e confira cada item na nota e no que foi jogado (o revisor erra). Corrija o que for verdade e marque [x]; o que não precisa, [-]. Em cena, os de peso 3 antes de narrar e o resto no próximo arquivista; no /fim, todos. Nada disso aparece na resposta.`
