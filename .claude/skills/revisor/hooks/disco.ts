// O que uma chamada gravou de verdade: a data e o tamanho da `Cena atual.md` e do
// `Diário da sessão.md` das campanhas deste vault, antes e depois dela. O texto de
// um comando não diz isso: ele cita a cena num teste, num vault de mentira, num
// script que grava outra coisa, ou grava e falha depois.
//
// O resultado fica guardado pelo id da chamada, por conversa, no armazenamento do
// mod. Chamada sem registro (de antes deste código) segue pela regra do texto.
//
// Este arquivo é igual no `relogio-do-mestre` e no `revisor`, que não dependem um
// do outro: mudou num, mude no outro.

import type { EngineInterface } from 'claude-code'

export type Gravou = { cena: boolean; diario: boolean }
// Um caminho e a marca dele (data e tamanho).
export type Marcas = ReadonlyMap<string, string>
type Guardado = { em: number; ids: [string, string][] }

const CENA = 'Cena atual.md'
const DIARIO = 'Diário da sessão.md'
const MUDA = new Set(['Edit', 'Write', 'MultiEdit', 'Bash', 'PowerShell'])
const MAX_IDS = 500
const VELHO_MS = 30 * 24 * 60 * 60_000

// Só estas chamadas são conferidas. Um comando em segundo plano pode gravar depois.
export function citaACena(e: { tool: string; command?: unknown; file_path?: unknown; run_in_background?: unknown }): boolean {
  if (!MUDA.has(e.tool) || e.run_in_background === true) return false
  const texto = [e.command, e.file_path].map(t => (typeof t === 'string' ? t.normalize('NFC') : '')).join('\n')
  return texto.includes(CENA) || texto.includes(DIARIO)
}

export function mudou(antes: Marcas, depois: Marcas): Gravou {
  const trocou = (nome: string) => [...depois].some(([p, m]) => p.endsWith(`/${nome}`) && antes.get(p) !== m)
  return { cena: trocou(CENA), diario: trocou(DIARIO) }
}

async function pastas($: EngineInterface, caminho: string): Promise<string[]> {
  return (await $.fs.list(caminho)).filter(e => e.kind === 'dir').map(e => `${caminho}/${e.name}`)
}

export async function marcas($: EngineInterface): Promise<Map<string, string>> {
  const raiz = $.plugin.root.replace(/\\/g, '/')
  const i = raiz.lastIndexOf('/.claude/skills/')
  const vault = i >= 0 ? raiz.slice(0, i) : (await $.session.cwd()).replace(/\\/g, '/')
  const m = new Map<string, string>()
  for (const saga of await pastas($, `${vault}/Campanhas`)) {
    for (const campanha of await pastas($, saga)) {
      for (const e of await $.fs.list(campanha)) {
        const nome = e.name.normalize('NFC')
        if (e.kind === 'file' && (nome === CENA || nome === DIARIO)) m.set(`${campanha}/${nome}`, `${e.mtimeMs}:${e.size}`)
      }
    }
  }
  return m
}

const chave = (id: string) => `gravou:${id}`
let carregado = ''
let ids = new Map<string, Gravou>()

// Os registros desta conversa.
export async function gravados($: EngineInterface): Promise<ReadonlyMap<string, Gravou>> {
  try {
    const id = String(await $.session.id())
    if (carregado === id) return ids
    carregado = id
    ids = new Map()
    const g = (await $.store.get(chave(id))) as Guardado | undefined | null
    for (const [k, v] of g?.ids ?? []) ids.set(k, { cena: v.includes('c'), diario: v.includes('d') })
    // Conversa parada há um mês: some.
    const agora = await $.clock.now()
    for (const k of await $.store.keys()) {
      if (!k.startsWith('gravou:') || k === chave(id)) continue
      const outra = (await $.store.get(k)) as Guardado | undefined | null
      if (outra && agora - outra.em > VELHO_MS) await $.store.delete(k)
    }
  } catch {
    // Sem o guardado, vale a regra do texto.
  }
  return ids
}

export async function registrar($: EngineInterface, chamada: string, g: Gravou): Promise<void> {
  try {
    await gravados($)
    ids.set(chamada, g)
    const lista = [...ids].slice(-MAX_IDS).map(([k, v]): [string, string] => [k, `${v.cena ? 'c' : ''}${v.diario ? 'd' : ''}`])
    const guardado: Guardado = { em: await $.clock.now(), ids: lista }
    await $.store.set(chave(String(await $.session.id())), guardado)
  } catch {
    // Só uma reabertura perde.
  }
}

type ComUsos = { toolUses?: readonly { tool_use_id?: string }[] }

// As mensagens, com o que cada chamada gravou de verdade.
export function anotar<M extends ComUsos>(mensagens: readonly M[], g: ReadonlyMap<string, Gravou>): readonly M[] {
  if (g.size === 0) return mensagens
  return mensagens.map(m =>
    m.toolUses?.some(u => g.has(u.tool_use_id ?? '')) === true
      ? { ...m, toolUses: m.toolUses.map(u => (g.has(u.tool_use_id ?? '') ? { ...u, gravou: g.get(u.tool_use_id ?? '') } : u)) }
      : m,
  )
}
