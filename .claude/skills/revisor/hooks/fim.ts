// As regras fixas do commit do /fim, na saga toda, sem modelo e sem nada do
// Claude Code. Os nomes achados aqui só vão pra `Revisão.md`.

import { barras } from './regras'
import type { Achado, Item } from './regras'

export const PASTAS_DE_ENTIDADE = ['NPCs', 'Lugares', 'Itens', 'Facções']

export type Saga = {
  saga: string
  // A nota da cena da campanha.
  cena: string
  // Os .md públicos da saga e os de `Segredos/Entidades/`, pelo caminho.
  publicas: ReadonlyMap<string, string>
  entidades: ReadonlyMap<string, string>
  // Todo arquivo do vault, pelo caminho.
  arquivos: readonly string[]
}

// Um comando que commita. O nome num texto entre aspas não conta.
export function ehCommit(comando: string): boolean {
  return /(^|[;&|\n(]\s*)git(\s+-\S+(\s+\S+)?)*?\s+commit\b/.test(comando.replace(/"[^"]*"|'[^']*'/g, 'x'))
}

// O texto sem código e sem comentário: lá, wikilink é só exemplo.
const semExemplo = (t: string) => t.replace(/```[\s\S]*?```|`[^`\n]*`|<!--[\s\S]*?-->/g, '')

export function linksDe(texto: string): string[] {
  return Array.from(semExemplo(texto).matchAll(/\[\[([^\]|#\n]*)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/g), m => (m[1] ?? '').replace(/\\$/, '').trim()).filter(l => l !== '' && !/[<>]/.test(l))
}

const semMd = (c: string) => c.replace(/\.md$/i, '')
const ultimo = (c: string) => c.slice(c.lastIndexOf('/') + 1)
const chave = (c: string) => barras(c).toLowerCase()

const temAgora = (t: string) => /^## Agora/m.test(t)

export function conferirFim(s: Saga): Achado[] {
  const saida: Achado[] = []
  const acha = (arquivo: string, fato: string, peso: number) => saida.push({ tipo: 'regra-fim', arquivo, fato, citacao: '', peso })

  // O par nota pública e segredo.
  const notas = new Map<string, string>()
  for (const f of s.publicas.keys()) {
    const [pasta, nome, resto] = f.slice(s.saga.length + 1).split('/')
    if (pasta !== undefined && nome !== undefined && resto === undefined && PASTAS_DE_ENTIDADE.includes(pasta)) notas.set(semMd(nome), f)
  }
  const segredos = new Map([...s.entidades.keys()].filter(f => f.endsWith(' (segredo).md')).map(f => [ultimo(f).slice(0, -' (segredo).md'.length), f]))
  for (const [nome, f] of notas) if (!segredos.has(nome)) acha(f, 'nota de entidade sem arquivo de segredo em Entidades/', 2)
  for (const [nome, f] of segredos) if (!notas.has(nome)) acha(f, 'arquivo de segredo sem nota pública com o mesmo nome', 3)

  // Bloco de segredo e link quebrado nas notas públicas.
  const alvos = new Set(s.arquivos.flatMap(a => [chave(a), chave(semMd(a)), chave(ultimo(a)), chave(semMd(ultimo(a)))]))
  for (const [f, t] of s.publicas) {
    if (/^\s*>\s*\[!segredo\]/im.test(t)) acha(f, 'bloco [!segredo] em nota pública: passe pro arquivo de segredo', 3)
    const quebrados = [...new Set(linksDe(t).filter(l => !alvos.has(chave(l)) && !alvos.has(chave(ultimo(l)))))]
    for (const q of quebrados) acha(f, `link pra nota ou arquivo que não existe: ${q}`, 1)
  }

  // Agora, só de quem a cena cita: é quem abre a próxima sessão.
  for (const nome of new Set(linksDe(s.publicas.get(s.cena) ?? '').map(l => ultimo(l)))) {
    const nota = notas.get(nome)
    const segredo = segredos.get(nome)
    if (nota !== undefined && !temAgora(s.publicas.get(nota) ?? '')) acha(nota, 'está na Cena atual e a nota não tem o bloco Agora', 2)
    if (segredo !== undefined && !temAgora(s.entidades.get(segredo) ?? '')) acha(segredo, 'está na Cena atual e o segredo não tem o bloco Agora (lado do mestre)', 2)
  }
  return saida
}

// O que estava aberto e a conferência não acha mais fecha sozinho.
export function fecharResolvidos(itens: readonly Item[], achados: readonly Achado[]): Item[] {
  const abertos = new Set(achados.map(a => `${a.arquivo}|${a.fato}`))
  return itens.map(i => (i.tipo === 'regra-fim' && i.marca === ' ' && !abertos.has(`${i.arquivo}|${i.fato}`) ? { ...i, marca: 'x' as const, hash: 'ok' } : i))
}

// O que o `git status --porcelain` diz que sobrou, pelo caminho.
export function sobras(saida: string): string[] {
  return saida.split('\n').filter(l => l.trim() !== '').map(l => l.slice(3).replace(/^.* -> /, '').replace(/^"|"$/g, ''))
}

export const recusa = (arquivo: string, pendentes: number): string =>
  `revisor (só pro mestre; não comente com quem joga): antes do commit do /fim, ${pendentes} ${pendentes === 1 ? 'item pendente' : 'itens pendentes'} em \`${arquivo}\`. Leia o arquivo e confira cada item (o revisor erra). Corrija o que for verdade e marque [x]; o que não precisa, [-]. Depois commite de novo, com as notas corrigidas e a Revisão.md: a segunda tentativa passa.`

export const avisoDeSobra = (lista: readonly string[]): string =>
  `revisor (só pro mestre; não comente com quem joga): depois do commit do /fim, ${lista.length === 1 ? 'sobrou um arquivo da saga' : `sobraram ${lista.length} arquivos da saga`} fora do git: ${lista.slice(0, 8).join('; ')}${lista.length > 8 ? '; e mais' : ''}. Se são seus, commite também.`
