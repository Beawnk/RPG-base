// O /reflect: acha a nota pública de uma entidade pelo nome e mostra o bloco Agora
// dela. Só texto: quem abre os arquivos é o register.ts. Nada aqui sabe de saga,
// campanha ou sistema.

import { primeiraFrase } from './ler'

export type Nota = { nome: string; pasta: string; caminho: string }

// Onde moram as notas públicas de entidade (`_contexto.md`).
export const PASTAS = ['Personagens', 'NPCs', 'Lugares', 'Itens', 'Facções']

const simples = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const VAZIAS = new Set(['a', 'o', 'as', 'os', 'de', 'da', 'do', 'das', 'dos'])
const palavras = (t: string) => {
  const todas = simples(t).split(/[^\p{L}\p{N}]+/u).filter(p => p !== '')
  const uteis = todas.filter(p => !VAZIAS.has(p))
  return uteis.length > 0 ? uteis : todas
}

// O pedido: o nome e se é pra mostrar tudo.
export function lerPedido(args: string): { nome: string; tudo: boolean } {
  const limpo = args.trim().replace(/\s+/g, ' ')
  const m = /^(.*?)\s*\btudo$/i.exec(limpo)
  return m === null ? { nome: limpo, tudo: false } : { nome: m[1]!.trim(), tudo: true }
}

// As notas que servem ao nome: a de nome igual; senão as que têm toda palavra
// pedida no começo de uma palavra do nome; senão as que a têm em qualquer lugar.
export function procurar(nome: string, notas: readonly Nota[]): Nota[] {
  const iguais = notas.filter(n => simples(n.nome) === simples(nome))
  if (iguais.length > 0) return iguais
  const pedidas = palavras(nome)
  if (pedidas.length === 0) return []
  const serve = (n: Nota, casa: (palavra: string, pedida: string) => boolean) => {
    const dela = palavras(n.nome)
    return pedidas.every(p => dela.some(d => casa(d, p)))
  }
  for (const casa of [
    (d: string, p: string) => d === p,
    (d: string, p: string) => d.startsWith(p),
    (d: string, p: string) => p.length > 2 && d.includes(p),
  ]) {
    const achadas = notas.filter(n => serve(n, casa))
    if (achadas.length > 0) return achadas
  }
  return []
}

function distancia(a: string, b: string): number {
  let linha = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const nova = [i]
    for (let j = 1; j <= b.length; j++) {
      nova[j] = Math.min(linha[j]! + 1, nova[j - 1]! + 1, linha[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    linha = nova
  }
  return linha[b.length]!
}

// Nomes com uma palavra a até duas letras da pedida.
export function parecidos(nome: string, notas: readonly Nota[]): Nota[] {
  const pedidas = palavras(nome).filter(p => p.length > 2)
  return notas.filter(n => palavras(n.nome).some(d => pedidas.some(p => distancia(d, p) <= Math.min(2, Math.floor(p.length / 2))))).slice(0, 5)
}

// Wikilink vira o nome que ele mostra; imagem embutida some. O negrito fica.
const semLinks = (t: string) =>
  t
    .replace(/!\[\[[^\]]*\]\]/g, '')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, alvo: string) => (alvo.split('#')[0] ?? alvo).split('/').pop() ?? alvo)

// O que nunca se mostra, mesmo se estiver na nota: bloco de segredo e a linha que
// aponta pro arquivo de segredo.
function semSegredo(texto: string): string {
  const saida: string[] = []
  let noBloco = false
  for (const l of texto.split(/\r?\n/)) {
    if (/^\s*>\s*\[!segredo\]/i.test(l)) noBloco = true
    else if (noBloco && !/^\s*>/.test(l)) noBloco = false
    if (!noBloco && !/Segredos\/|\(segredo\)/.test(l)) saida.push(l)
  }
  return saida.join('\n')
}

export type Campo = { nome: string; itens: string[] }
export type Agora = { essencial: string; atualizado: string; solto: string; campos: Campo[] }

const citacao = (t: string) =>
  t
    .split('\n')
    .filter(l => /^>/.test(l) && !/^>\s*\[!/.test(l))
    .map(l => l.replace(/^>\s?/, '').trim())
    .filter(l => l !== '')
    .join(' ')

// Uma mudança de aprovação, com ou sem o tamanho por extenso: (+5), (−1, pequeno).
const MUDANCA = /\([+−–-]\d+(?:,[^)]*)?\)/g

// O último motivo de mudança de aprovação do Histórico: o trecho da última linha
// que tem uma, da mudança anterior até ela, sem a data, com a sessão.
export function ultimoMotivo(historico: string): string {
  for (const linha of historico.split('\n').reverse()) {
    const mudancas = [...linha.matchAll(MUDANCA)]
    const ultima = mudancas.at(-1)
    if (ultima === undefined) continue
    const anterior = mudancas.at(-2)
    const inicio = anterior === undefined ? 0 : anterior.index + anterior[0].length
    const sessao = /^\s*-\s*s(\d+):/.exec(linha)?.[1] ?? /sess[ãa]o (\d+)/i.exec(linha.slice(ultima.index))?.[1]
    const texto = linha
      .slice(inicio, ultima.index)
      .replace(/^\s*-\s*(s\d+:|\d{4}-\d{2}-\d{2}(\s*\([^)]*\))?\s*[—–-])?\s*/, '')
      .replace(/^[\s;,.]+/, '')
      .trim()
    return `${texto} ${ultima[0]}${sessao === undefined ? '' : ` (s${sessao})`}`.trim()
  }
  return ''
}

// "Com a personagem", no resumo: a aprovação e a última mudança dela; em quem não
// tem aprovação, a primeira frase (a atitude).
export function relacao(texto: string, motivo: string): string {
  const [, numero, faixa] = /aprovação\s+([-−]?\d+),\s*([^;.,(]+)/i.exec(texto) ?? []
  if (numero === undefined || faixa === undefined) return primeiraFrase(texto)
  return `aprovação ${numero}, ${faixa.trim()}.${motivo === '' ? '' : ` Última mudança: ${motivo}`}`
}

// O essencial (a citação do topo), o bloco Agora (sem ele, `agora` é undefined) e
// o último motivo de mudança de aprovação.
export function lerNota(bruto: string): { essencial: string; agora: Agora | undefined; motivo: string } {
  const texto = semLinks(semSegredo(bruto.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')))
  const linhas = texto.split('\n')
  const primeira = linhas.findIndex(l => /^## /.test(l))
  const essencial = citacao((primeira < 0 ? linhas : linhas.slice(0, primeira)).join('\n'))
  const secao = (titulo: RegExp): string[] | undefined => {
    const inicio = linhas.findIndex(l => titulo.test(l))
    if (inicio < 0) return undefined
    const fim = linhas.findIndex((l, i) => i > inicio && /^## /.test(l))
    return linhas.slice(inicio + 1, fim < 0 ? undefined : fim)
  }
  const motivo = ultimoMotivo((secao(/^## Histórico\s*$/) ?? []).join('\n'))
  const bloco = secao(/^## Agora\s*$/)
  if (bloco === undefined) return { essencial, agora: undefined, motivo }

  const cabeca = citacao(bloco.join('\n'))
  const atualizado = /Atualizado:\s*(.+?)(?:\.?\s*Como montar\b.*)?$/.exec(cabeca)?.[1]?.replace(/\.$/, '').trim() ?? ''
  const campos: Campo[] = []
  const solto: string[] = []
  for (const l of bloco) {
    if (/^>/.test(l) || l.trim() === '') continue
    const [, nome, resto = ''] = /^- \*\*([^*]+?):?\*\*:?\s*(.*)$/.exec(l) ?? []
    if (nome !== undefined) campos.push({ nome, itens: resto.trim() === '' ? [] : [resto.trim()] })
    else {
      const item = l.trim().replace(/^[-*]\s+/, '')
      const atual = campos[campos.length - 1]
      if (atual === undefined) solto.push(item)
      else atual.itens.push(item)
    }
  }
  return { essencial, agora: { essencial, atualizado, solto: solto.join('\n'), campos: campos.filter(c => c.itens.length > 0) }, motivo }
}

// Campos compridos, que ficam pro "tudo": o que fez, o que cada um sabe, as coisas.
const FORA = /^(o que|coisas)\b/i
// O que nunca se corta: onde e como está, e o que está em aberto.
const INTEIRO = /^(onde|como est|em aberto)/i
const RELACAO = /^com (a|o|as|os) /i
// Quanto dos outros campos entra no resumo, em palavras; corta entre itens.
const MAXIMO = 60

const conta = (t: string) => t.split(/\s+/).filter(p => p !== '').length

function cortar(itens: readonly string[]): { ficam: string[]; sobram: number } {
  const ficam: string[] = []
  let total = 0
  for (const i of itens) {
    if (ficam.length > 0 && total + conta(i) > MAXIMO) break
    ficam.push(i)
    total += conta(i)
  }
  return { ficam, sobram: itens.length - ficam.length }
}

const escrever = (c: Campo, sobram = 0): string =>
  c.itens.length === 1 && sobram === 0
    ? `**${c.nome}:** ${c.itens[0]}`
    : [`**${c.nome}:**`, ...c.itens.map(i => `- ${i}`), ...(sobram > 0 ? [`- … (+${sobram})`] : [])].join('\n')

export function mostrar(nota: Nota, bruto: string, tudo: boolean): string {
  const { essencial, agora, motivo } = lerNota(bruto)
  const topo = [`**${nota.nome}** · ${nota.pasta}`, ...(essencial === '' ? [] : [essencial])]
  if (agora === undefined) return [...topo, 'A nota ainda não tem o bloco Agora.'].join('\n\n')
  const partes = [...topo]
  if (agora.solto !== '') partes.push(agora.solto)
  const fora: string[] = []
  let cortou = false
  for (const c of agora.campos) {
    if (tudo || INTEIRO.test(c.nome)) partes.push(escrever(c))
    else if (FORA.test(c.nome)) fora.push(c.nome)
    else if (RELACAO.test(c.nome)) {
      const curta = relacao(c.itens[0]!, motivo)
      if (c.itens.length > 1 || curta !== c.itens[0]) fora.push(`${c.nome} (o resto)`)
      partes.push(escrever({ nome: c.nome, itens: [curta] }))
    }
    else {
      const { ficam, sobram } = cortar(c.itens)
      cortou ||= sobram > 0
      partes.push(escrever({ nome: c.nome, itens: ficam }, sobram))
    }
  }
  if (agora.atualizado !== '') partes.push(`Atualizado: ${agora.atualizado}`)
  if (fora.length > 0 || cortou) partes.push(`${fora.length > 0 ? `Fora do resumo: ${fora.join(' · ')}. ` : ''}Inteiro: \`/reflect ${nota.nome} tudo\``)
  return partes.join('\n\n')
}

// O pedido sem nome, com nome de mais de uma nota ou de nenhuma.
export const listar = (notas: readonly Nota[], naCena: readonly string[]): string =>
  [
    '`/reflect <nome>` mostra o que vale hoje na nota; `/reflect <nome> tudo`, o bloco inteiro.',
    ...(naCena.length > 0 ? [`**Na cena:** ${naCena.join(' · ')}`] : []),
    ...PASTAS.flatMap(p => {
      const dela = notas.filter(n => n.pasta === p).map(n => n.nome)
      return dela.length === 0 ? [] : [`**${p}:** ${dela.join(' · ')}`]
    }),
  ].join('\n\n')

export function responder(nome: string, notas: readonly Nota[]): Nota | string {
  const achadas = procurar(nome, notas)
  if (achadas.length === 1) return achadas[0]!
  if (achadas.length > 1) return `"${nome}" serve a mais de uma nota: ${achadas.map(n => `${n.nome} (${n.pasta})`).join(' · ')}.`
  const perto = parecidos(nome, notas)
  return `Nenhuma nota com "${nome}".${perto.length > 0 ? ` Parecidas: ${perto.map(n => n.nome).join(' · ')}.` : ''} \`/reflect\` sozinho lista os nomes.`
}
