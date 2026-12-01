// Revisor.
//
// Depois de cada arquivista, um modelo menor lê o trecho novo da conversa e as
// notas de quem estava presente, e aponta o que ficou só na conversa; faz o
// mesmo com os segredos, junto com regras fixas. Depois do /fim, procura
// contradições entre os segredos. No commit do /fim, confere a saga por regras
// fixas (fim.ts), sem modelo, e segura o commit uma vez se há pendência. Os achados vão pra `Revisão.md`, dentro da
// pasta de segredos da campanha, e o mestre recebe só um aviso neutro.
//
// Não corrige nota nenhuma: grava só a `Revisão.md`.

import type { EngineInterface, Register } from 'claude-code'
import { anotar, citaACena, gravados, marcas, mudou, registrar } from './disco'
import { avisoDeSobra, conferirFim, ehCommit, fecharResolvidos, PASTAS_DE_ENTIDADE as PASTAS, recusa, sobras } from './fim'
import { ACHAR_FUROS, ACHAR_SEGREDOS, acharNasNotas, CONFIRMAR_FUROS, CONFIRMAR_NOTAS, CONFIRMAR_SEGREDOS, PRESENTES } from './pedidos'
import {
  abriu, arquivou, aviso, campanhaLida, citacaoExiste, confirmados, conferirFeitos, criacao, depoisDoFim, ehFim, emJogo, enxugarFicha, escreverRevisao, falhou, juntar, leCena, lerLista, lerRevisao, norm,
  pastaDaCampanha, pastaDoCaminho, pedacos, porRever, precisaDeRegistro, registrada, resumoDe, rolagens, semVisto, situacaoTexto, vezes,
} from './regras'
import type { Achado, Item, Mensagem, Situacao, Uso } from './regras'

const MODELO = 'claude-sonnet-5-5'
const ULTIMAS = 1500
const JUNTAS = 4
const GASTO = 'estimativa: 80 a 100 mil tokens por revisão e uns 580 mil no /fim, do uso da sua conta'
const DISPONIVEL = `As revisões com modelo estão disponíveis, mas desligadas (${GASTO}). "/check on" liga nesta conversa; "/check sempre", nesta pasta.`
// Trecho pequeno demais não paga a revisão.
const MINIMO = 1500

// 'furos-fim': a segunda busca do /fim, só se os segredos mudaram desde a primeira.
type Modo = 'trecho' | 'furos' | 'furos-fim'
const MODOS: readonly Modo[] = ['trecho', 'furos', 'furos-fim']

type Guardado = { sessao: string; ate: string; hashes: Record<string, string> }

// Somem numa recarga do mod.
// O que quem joga pediu nesta conversa, com /check on e /check off.
let pedidoAqui: 'on' | 'off' | undefined
// O padrão do vault, gravado por /check sempre e /check nunca. Sem o arquivo, as
// revisões com modelo ficam desligadas: elas gastam o uso de quem joga.
const PADRAO = '.claude/revisor.json'
let situacao: Situacao = { rodando: false, ultima: '', falhas: 0, tokens: 0 }
let avisoPendente = ''
const fila = new Set<Modo>()
// Os segredos como estavam na última busca de furos desta conversa.
let furosEm = ''
// Já avisou, nesta conversa, o que ficou pendente de outra.
let lembrado = false
let registrado = false
// O /fim cujo commit já foi segurado: cada um segura uma vez só.
let segurado = ''

async function mensagensDe($: EngineInterface): Promise<readonly Mensagem[]> {
  const lidas: unknown = await $.session.messages({ last: ULTIMAS })
  return Array.isArray(lidas) ? anotar(lidas as readonly Mensagem[], await gravados($)) : []
}

async function raizDoVault($: EngineInterface): Promise<string> {
  const raiz = $.plugin.root.replace(/\\/g, '/')
  const i = raiz.lastIndexOf('/.claude/skills/')
  return i >= 0 ? raiz.slice(0, i) : (await $.session.cwd()).replace(/\\/g, '/')
}

async function emLotes<A, B>(lista: readonly A[], f: (a: A) => Promise<B>): Promise<B[]> {
  const saida: B[] = new Array(lista.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(JUNTAS, lista.length) }, async () => {
      for (let k = i++; k < lista.length; k = i++) saida[k] = await f(lista[k] as A)
    }),
  )
  return saida
}

async function pedir($: EngineInterface, system: string, prompt: string): Promise<Record<string, unknown>[]> {
  for (let vez = 0; vez < 2; vez++) {
    try {
      const r = await $.model.complete({ model: MODELO, system, prompt, maxTokens: 12_000, timeoutMs: 300_000 } as never)
      const u = (r as { usage?: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } }).usage
      situacao.tokens += (u?.input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0)
      const texto = (r as { isAnswered?: boolean; text?: string }).isAnswered === true ? (r as { text?: string }).text ?? '' : ''
      const lista = lerLista(texto)
      if (lista !== undefined) return lista
    } catch {
      // Tenta mais uma vez.
    }
  }
  situacao.falhas += 1
  return []
}

// Lê um arquivo do vault; vazio se não existir.
async function ler($: EngineInterface, raiz: string, rel: string): Promise<string> {
  try {
    return String(await $.fs.read(`${raiz}/${rel}`))
  } catch {
    return ''
  }
}

// As revisões com modelo rodam? As regras fixas do commit não dependem disto.
async function comModelo($: EngineInterface): Promise<boolean> {
  if (pedidoAqui !== undefined) return pedidoAqui === 'on'
  try {
    return (JSON.parse(await ler($, await raizDoVault($), PADRAO)) as { modelo?: unknown }).modelo === true
  } catch {
    return false
  }
}

// Os .md de uma pasta, e das de dentro se `fundo`, como caminhos do vault.
async function listar($: EngineInterface, raiz: string, rel: string, fundo = false): Promise<string[]> {
  let entradas
  try {
    entradas = await $.fs.list(`${raiz}/${rel}`)
  } catch {
    return []
  }
  const saida: string[] = []
  for (const e of entradas) {
    if (e.kind === 'file' && e.name.endsWith('.md')) saida.push(`${rel}/${e.name}`)
    else if (fundo && e.kind === 'dir') saida.push(...(await listar($, raiz, `${rel}/${e.name}`, true)))
  }
  return saida
}

const nomeDe = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1).replace(/\.md$/, '').replace(/ \(segredo\)$/, '')
const corpo = (textos: ReadonlyMap<string, string>) => [...textos].map(([f, t]) => `=== ${f}\n${t}`).join('\n\n')

type Lugar = { raiz: string; saga: string; campanha: string; segredos: string; revisao: string; notas: Map<string, string>; secretos: Map<string, string>; fichas: string[] }

async function carregar($: EngineInterface, pasta: string): Promise<Lugar> {
  const raiz = await raizDoVault($)
  const saga = pasta.slice(0, pasta.lastIndexOf('/'))
  const campanha = pasta.slice(pasta.lastIndexOf('/') + 1)
  const segredos = `${saga}/Segredos/${campanha}`
  const revisao = `${segredos}/Revisão.md`
  const notas = new Map<string, string>()
  for (const p of PASTAS) for (const f of await listar($, raiz, `${saga}/${p}`)) notas.set(f, await ler($, raiz, f))
  const todas: string[] = []
  for (const f of await listar($, raiz, `${saga}/Personagens`)) {
    const t = await ler($, raiz, f)
    if (/^status:\s*mort/im.test(t)) continue
    todas.push(f)
    notas.set(f, t)
  }
  const daqui = todas.filter(f => new RegExp(`^campanhas?:.*${campanha.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'im').test(notas.get(f) ?? ''))
  const secretos = new Map<string, string>()
  for (const f of await listar($, raiz, `${saga}/Segredos`, true)) {
    // Das campanhas, só a pasta desta; o resto da pasta vale pra saga toda.
    const dentro = f.slice(`${saga}/Segredos/`.length)
    if (f === revisao || (dentro.includes('/') && !dentro.startsWith('Entidades/') && !dentro.startsWith(`${campanha}/`))) continue
    secretos.set(f, await ler($, raiz, f))
  }
  return { raiz, saga, campanha, segredos, revisao, notas, secretos, fichas: daqui.length > 0 ? daqui : todas }
}

async function hashesDe($: EngineInterface, l: Lugar): Promise<Record<string, string>> {
  const h: Record<string, string> = {}
  for (const [f, t] of [...l.notas, ...l.secretos]) h[f] = resumoDe(t)
  return h
}

const chaveDe = (pasta: string) => `revisor:${pasta}`

async function guardadoDe($: EngineInterface, pasta: string): Promise<Guardado | undefined> {
  const g = (await $.store.get(chaveDe(pasta))) as Guardado | undefined
  return g !== undefined && g !== null && g.sessao === (await sessao($)) ? g : undefined
}

async function sessao($: EngineInterface): Promise<string> {
  try {
    return String(await $.session.id())
  } catch {
    return ''
  }
}

// As notas públicas: uma pergunta por entidade presente, só com a nota dela.
async function acharNotas($: EngineInterface, l: Lugar, trecho: string, presentes: readonly string[]): Promise<Achado[]> {
  const texto = norm(trecho)
  return (
    await emLotes(presentes, async f => {
      const nota = l.notas.get(f) ?? ''
      const mostrada = l.fichas.includes(f) ? enxugarFicha(nota) : nota
      const brutos = (await pedir($, acharNasNotas(nomeDe(f)), `=== TRECHO DA CONVERSA\n${trecho}\n\n=== NOTA ${f}\n${mostrada}`))
        .filter(a => citacaoExiste(a.citacao, texto))
        .map(a => ({ tipo: 'notas' as const, arquivo: f, fato: String(a.fato ?? ''), citacao: String(a.citacao), peso: Number(a.peso) || 2 }))
      if (brutos.length === 0) return []
      const lista = brutos.map((a, id) => JSON.stringify({ id, fato: a.fato, citacao: a.citacao })).join('\n')
      return confirmados(brutos, await pedir($, CONFIRMAR_NOTAS, `=== NOTA ${f}\n${nota}\n\n=== ACHADOS\n${lista}`), () => nota)
    })
  ).flat()
}

async function acharSegredos($: EngineInterface, l: Lugar, trecho: string, presentes: readonly string[]): Promise<Achado[]> {
  const nomes = new Set(presentes.map(nomeDe))
  const daCena = new Map<string, string>()
  const tudo = new Map<string, string>()
  for (const [f, t] of l.secretos) {
    const entidade = f.includes('/Segredos/Entidades/')
    if (entidade && !nomes.has(nomeDe(f))) continue
    if (f.includes('/Missões/')) continue
    tudo.set(f, t)
    // O arquivo do que já foi jogado é longo: só na confirmação.
    if (!f.endsWith('/Arquivo.md')) daCena.set(f, t)
  }
  const texto = norm(trecho)
  const brutos = (await pedir($, ACHAR_SEGREDOS, `${corpo(daCena)}\n\n=== TRECHO DA CONVERSA\n${trecho}`))
    .filter(a => citacaoExiste(a.citacao, texto))
    .map(a => ({
      tipo: 'segredos' as const,
      arquivo: l.secretos.has(String(a.arquivo)) ? String(a.arquivo) : `${l.segredos}/Segredos.md`,
      fato: String(a.fato ?? ''),
      citacao: String(a.citacao),
      peso: Number(a.peso) || 2,
    }))
  if (brutos.length === 0) return []
  const lista = brutos.map((a, id) => JSON.stringify({ id, fato: a.fato, citacao: a.citacao })).join('\n')
  const todos = [...tudo.values()].join('\n')
  return confirmados(brutos, await pedir($, CONFIRMAR_SEGREDOS, `${corpo(tudo)}\n\n=== ACHADOS\n${lista}`), () => todos)
}

async function acharFuros($: EngineInterface, l: Lugar, leituras: number): Promise<Achado[]> {
  const textos = corpo(l.secretos)
  // Os furos da lista, abertos ou fechados, não voltam com outras palavras.
  const conhecidos = lerRevisao(await ler($, l.raiz, l.revisao)).filter(i => i.tipo === 'furos')
  const pedido = conhecidos.length === 0 ? textos : `${textos}\n\n=== JÁ APONTADOS (não repita)\n${conhecidos.map(i => `- ${i.fato}`).join('\n')}`
  const alvo = norm([...l.secretos.values()].join('\n'))
  const brutos = (await emLotes(Array.from({ length: leituras }), () => pedir($, ACHAR_FUROS, pedido)))
    .flat()
    .filter(a => citacaoExiste(a.citacao, alvo) && (a.tipo === 'buraco' || citacaoExiste(a.citacao2, alvo)))
  if (brutos.length === 0) return []
  const lista = brutos.map((a, id) => JSON.stringify({ ...a, id })).join('\n')
  const ok = new Map((await pedir($, CONFIRMAR_FUROS, `${textos}\n\n=== APONTADAS\n${lista}`)).map(v => [Number(v.id), v.ok]))
  return brutos
    .filter((_, i) => ok.get(i) !== false)
    .map(a => ({
      tipo: 'furos' as const,
      arquivo: l.secretos.has(String(a.arquivo)) ? String(a.arquivo) : `${l.segredos}/Segredos.md`,
      fato: `${String(a.fato ?? '')}${a.tipo === 'buraco' ? '' : ` (${String(a.arquivo2 ?? '')}: ${String(a.citacao2 ?? '')})`}`,
      citacao: String(a.citacao),
      peso: Number(a.peso) || 2,
    }))
}

function regrasFixas(l: Lugar, lista: ReturnType<typeof porRever>, presentes: readonly string[], antes: Record<string, string>, diario: string): Achado[] {
  const saida: Achado[] = []
  const regra = (tipo: 'regra-notas' | 'regra-segredos', arquivo: string, fato: string, peso = 2) => saida.push({ tipo, arquivo, fato, citacao: '', peso })
  const pasta = `${l.saga}/${l.campanha}`
  const parado = (f: string) => antes[f] !== undefined && antes[f] === resumoDe(l.notas.get(f) ?? l.secretos.get(f) ?? '')

  const faltam = semVisto(diario)
  if (faltam > 0) regra('regra-notas', `${pasta}/Diário da sessão.md`, `${faltam} ${faltam === 1 ? 'linha' : 'linhas'} do diário sem ✓ depois do arquivista`)
  if (parado(`${l.segredos}/Cena.md`)) regra('regra-segredos', `${l.segredos}/Cena.md`, 'a Cena atual foi gravada e o lado oculto dela não mudou')

  const registro = norm(['Cena.md', 'Arquivo.md', 'Segredos.md'].map(n => l.secretos.get(`${l.segredos}/${n}`) ?? '').join('\n'))
  for (const r of rolagens(lista).filter(precisaDeRegistro)) {
    if (!registrada(r, registro)) regra('regra-segredos', `${l.segredos}/Cena.md`, `rolagem sem resultado registrado: ${r.rotulo || 'sem rótulo'} (${r.totais.join(', ')})`, 3)
  }
  for (const f of presentes.filter(p => p.includes('/NPCs/'))) {
    const s = `${l.saga}/Segredos/Entidades/${nomeDe(f)} (segredo).md`
    const t = l.secretos.get(s)
    if (parado(f)) regra('regra-notas', f, 'estava na cena e a nota não mudou desde a revisão anterior')
    if (t === undefined) regra('regra-segredos', s, 'estava na cena e não tem arquivo de segredo', 3)
    else if (parado(s)) regra('regra-segredos', s, 'estava na cena e o Agora (lado do mestre) não mudou desde a revisão anterior')
    else if (!/Atualizado:\s*\S/.test(t) || /^- (Fazendo agora|Próximo passo)[^:\n]*:\s*$/m.test(t)) regra('regra-segredos', s, 'Agora (lado do mestre) sem data, ou com "fazendo agora" ou "próximo passo" vazio')
  }
  return saida
}

async function guardarAchados($: EngineInterface, l: Lugar, achados: readonly Achado[], doFim = false): Promise<number> {
  // Relê: o mestre pode ter mexido enquanto a revisão corria.
  const atuais = new Map<string, string>()
  const hashDe = (f: string) => atuais.get(f) ?? ''
  const lidos = lerRevisao(await ler($, l.raiz, l.revisao))
  const itens = doFim ? fecharResolvidos(lidos, achados) : lidos
  for (const f of new Set([...itens.map(i => i.arquivo), ...achados.map(a => a.arquivo)])) {
    const t = await ler($, l.raiz, f)
    if (t !== '') atuais.set(f, resumoDe(t))
  }
  const r = juntar(conferirFeitos(itens, hashDe), achados, hashDe)
  if (itens.length === 0 && r.itens.length === 0) return 0
  const novo = escreverRevisao(r.itens)
  if (novo !== (await ler($, l.raiz, l.revisao))) await $.fs.write(`${l.raiz}/${l.revisao}`, novo)
  const pendentes = r.itens.filter(i => i.marca === ' ').length
  // Depois de segurar o commit, só o que é novo merece outro aviso.
  if (pendentes > 0 && !doFim && (r.novos > 0 || segurado === '')) avisoPendente = aviso(l.revisao, r.novos, pendentes)
  return pendentes
}

async function marcarHora($: EngineInterface, quanto: string): Promise<void> {
  const d = new Date(await $.clock.now())
  situacao.ultima = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} (${quanto})`
}

// Uma revisão por vez; um pedido que chega no meio fica pra depois dela.
async function revisar($: EngineInterface, modo: Modo): Promise<void> {
  if (situacao.rodando) {
    fila.add(modo)
    return
  }
  situacao = { ...situacao, rodando: true }
  try {
    await umaRevisao($, modo)
  } catch {
    situacao.falhas += 1
  } finally {
    situacao = { ...situacao, rodando: false }
  }
  const seguinte = MODOS.find(m => fila.has(m))
  if (seguinte !== undefined) {
    fila.delete(seguinte)
    await revisar($, seguinte)
  }
}

async function umaRevisao($: EngineInterface, modo: Modo): Promise<void> {
  const mensagens = await mensagensDe($)
  const pasta = pastaDaCampanha(mensagens)
  if (pasta === undefined) return
  const l = await carregar($, pasta)
  if (modo !== 'trecho') {
    const agora = resumoDe(corpo(l.secretos))
    if (modo === 'furos-fim' && agora === furosEm) return
    furosEm = agora
    await guardarAchados($, l, await acharFuros($, l, modo === 'furos' ? 2 : 1))
    await marcarHora($, 'furos nos segredos')
    return
  }
  const g = await guardadoDe($, pasta)
  const lista = porRever(mensagens, g?.ate)
  const textos = pedacos(lista)
  if (textos.join('').length < MINIMO) return
  const nomes = [...l.notas.keys()].filter(f => !l.fichas.includes(f))
  const achados: Achado[] = []
  const todos = new Set<string>()
  for (const t of textos) {
    const crus: unknown[] = await pedir($, PRESENTES, `NOTAS:\n${nomes.join('\n')}\n\nTRECHO:\n${t}`)
    const presentes = [...new Set(crus.filter((p): p is string => typeof p === 'string' && l.notas.has(p)))]
    presentes.forEach(p => todos.add(p))
    achados.push(...(await acharNotas($, l, t, [...presentes, ...l.fichas])), ...(await acharSegredos($, l, t, presentes)))
  }
  const diario = await ler($, l.raiz, `${pasta}/Diário da sessão.md`)
  achados.push(...regrasFixas(l, lista, [...todos], g?.hashes ?? {}, diario))
  await guardarAchados($, l, achados)
  await $.store.set(chaveDe(pasta), { sessao: await sessao($), ate: lista[lista.length - 1]?.uuid ?? '', hashes: await hashesDe($, l) })
  await marcarHora($, `trecho de ${lista.length} ${lista.length === 1 ? 'resposta' : 'respostas'}`)
}

// Cada `Cena atual.md` do vault (a pasta da campanha) e quando foi gravada.
async function cenasDoVault($: EngineInterface): Promise<Map<string, number>> {
  const raiz = await raizDoVault($)
  const cenas = new Map<string, number>()
  const pastas = async (rel: string): Promise<string[]> =>
    (await $.fs.list(`${raiz}/${rel}`)).filter(e => e.kind === 'dir').map(e => `${rel}/${e.name}`)
  for (const saga of await pastas('Campanhas')) {
    for (const campanha of await pastas(saga)) {
      for (const e of await $.fs.list(`${raiz}/${campanha}`)) {
        if (e.kind === 'file' && e.name === 'Cena atual.md') cenas.set(campanha, e.mtimeMs)
      }
    }
  }
  return cenas
}

// O que ficou pendente de outra conversa: avisa uma vez, na abertura.
async function lembrar($: EngineInterface, pasta: string): Promise<void> {
  if (lembrado) return
  lembrado = true
  const barra = pasta.lastIndexOf('/')
  const revisao = `${pasta.slice(0, barra)}/Segredos/${pasta.slice(barra + 1)}/Revisão.md`
  const pendentes = lerRevisao(await ler($, await raizDoVault($), revisao)).filter(i => i.marca === ' ').length
  if (pendentes > 0 && avisoPendente === '') avisoPendente = aviso(revisao, 0, pendentes)
}

// O ponto de partida das regras fixas: como os arquivos estavam na abertura.
async function marcarInicio($: EngineInterface, pasta: string): Promise<void> {
  if ((await guardadoDe($, pasta)) !== undefined) return
  const l = await carregar($, pasta)
  await $.store.set(chaveDe(pasta), { sessao: await sessao($), ate: '', hashes: await hashesDe($, l) })
}

// Todo arquivo do vault, pelo caminho, sem as pastas escondidas.
async function arquivosDoVault($: EngineInterface, raiz: string, rel = ''): Promise<string[]> {
  const entradas = await $.fs.list(rel === '' ? raiz : `${raiz}/${rel}`).catch(() => [])
  const partes = await Promise.all(
    entradas.map(async e => {
      if (e.name.startsWith('.') || e.name === 'node_modules') return []
      const caminho = rel === '' ? e.name : `${rel}/${e.name}`
      return e.kind === 'dir' ? arquivosDoVault($, raiz, caminho) : [caminho]
    }),
  )
  return partes.flat()
}

// O /fim em que a conversa está, se está num: a campanha e a mensagem dele.
async function fimAberto($: EngineInterface): Promise<{ pasta: string; id: string } | undefined> {
  const mensagens = await mensagensDe($)
  if (!emJogo(mensagens) || !depoisDoFim(mensagens)) return undefined
  const pasta = pastaDaCampanha(mensagens)
  const vez = vezes(mensagens).filter(v => ehFim(v.texto)).at(-1)
  return pasta === undefined || vez === undefined ? undefined : { pasta, id: vez.uuid }
}

// Antes do commit do /fim: as regras fixas da saga e o que ficou pendente na
// lista. Devolve o motivo de segurar, uma vez por /fim.
async function segurarCommit($: EngineInterface): Promise<string | undefined> {
  const fim = await fimAberto($)
  if (fim === undefined || segurado === fim.id) return undefined
  const l = await carregar($, fim.pasta)
  const arquivos = (await arquivosDoVault($, l.raiz)).map(f => f.normalize('NFC'))
  const daSaga = arquivos.filter(f => f.startsWith(`${l.saga}/`) && f.endsWith('.md'))
  const textos = await emLotes(daSaga, async f => [f, f.startsWith(`${l.saga}/Segredos/`) ? '' : await ler($, l.raiz, f)] as const)
  const achados = conferirFim({
    saga: l.saga,
    cena: `${fim.pasta}/Cena atual.md`,
    publicas: new Map(textos.filter(([f]) => !f.startsWith(`${l.saga}/Segredos/`))),
    entidades: new Map([...l.secretos].filter(([f]) => f.includes('/Segredos/Entidades/'))),
    arquivos,
  })
  const pendentes = await guardarAchados($, l, achados, true)
  if (pendentes === 0) return undefined
  segurado = fim.id
  avisoPendente = ''
  return recusa(l.revisao, pendentes)
}

// Depois do commit do /fim: o que sobrou da saga fora do git.
async function sobrou($: EngineInterface): Promise<string | undefined> {
  const fim = await fimAberto($)
  if (fim === undefined) return undefined
  const r = await $.process.run(['git', '-c', 'core.quotepath=false', '-C', await raizDoVault($), 'status', '--porcelain', '--', fim.pasta.slice(0, fim.pasta.lastIndexOf('/'))], { timeoutMs: 10_000 })
  const lista = r.exitCode === 0 ? sobras(r.stdout) : []
  return lista.length === 0 ? undefined : avisoDeSobra(lista)
}

const solta = (p: Promise<unknown>) => void p.catch(() => undefined)

// A resposta do /check.
async function check($: EngineInterface, args: string): Promise<string> {
  const pedido = args.trim().toLowerCase()
  if (pedido === 'off' || pedido === 'on') {
    pedidoAqui = pedido
    return pedido === 'off' ? 'Revisor desligado nesta conversa, com as regras do commit do /fim. "/check on" liga.' : `Revisões com modelo ligadas nesta conversa (${GASTO}). "/check sempre" deixa ligado nesta pasta.`
  }
  if (pedido === 'sempre' || pedido === 'nunca') {
    pedidoAqui = undefined
    await $.fs.write(`${await raizDoVault($)}/${PADRAO}`, `${JSON.stringify({ modelo: pedido === 'sempre' })}\n`)
    return pedido === 'sempre' ? `Revisões com modelo ligadas nesta pasta, em toda conversa (${GASTO}). "/check nunca" desliga.` : 'Revisões com modelo desligadas nesta pasta. As regras fixas do commit do /fim continuam, sem modelo. "/check sempre" liga.'
  }
  const pasta = pastaDaCampanha(await mensagensDe($))
  const ligado = await comModelo($)
  if (pasta === undefined) return `Não vi uma sessão de jogo aberta nesta conversa.${ligado ? '' : `\n${DISPONIVEL}`}`
  if (pedido === 'agora' || pedido === 'furos') {
    if (situacao.rodando) return 'Já há uma revisão em andamento. Use /check pra acompanhar.'
    solta(revisar($, pedido === 'agora' ? 'trecho' : 'furos'))
    return 'Revisão começou. Leva alguns minutos; o resultado vai pro mestre, e /check mostra os totais.'
  }
  const saga = pasta.slice(0, pasta.lastIndexOf('/'))
  const itens: Item[] = lerRevisao(await ler($, await raizDoVault($), `${saga}/Segredos/${pasta.slice(pasta.lastIndexOf('/') + 1)}/Revisão.md`))
  return `${pedidoAqui === 'off' ? 'Revisor desligado nesta conversa. "/check on" liga.\n' : ligado ? '' : `${DISPONIVEL}\n`}${situacaoTexto(itens, situacao)}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)
    if (!registrado) {
      registrado = true
      try {
        await $.command.register({
          name: 'check',
          description: 'Mostra os totais do revisor (notas e segredos), sem detalhe. "/check agora" revisa o trecho novo, "/check furos" confere os segredos, "/check on" e "/check off" valem nesta conversa, "/check sempre" e "/check nunca" valem nesta pasta.',
          argumentHint: '[agora | furos | on | off | sempre | nunca]',
          immediate: true,
        })
      } catch {
        // Sem o comando, as revisões ainda rodam.
      }
    }
    return resultado
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const r = await next(e)
    if (pedidoAqui === 'off') return r
    try {
      // No /fim, o trecho que sobrou e os furos começam já, pro mestre receber no meio dele.
      if (ehFim(e.prompt) && (await comModelo($)) && emJogo(await mensagensDe($))) {
        solta(revisar($, 'trecho'))
        solta(revisar($, 'furos'))
      }
    } catch {
      // Erro do mod nunca segura a mensagem de quem joga.
    }
    if (avisoPendente === '' || e.prompt.trim().startsWith('(') || /^\/(?!fim)/.test(e.prompt.trim())) return r
    const texto = avisoPendente
    avisoPendente = ''
    return { ...r, additionalContext: [...(r.additionalContext ?? []), texto] }
  }).catch(($, e, next) => next(e))

  // Durante o /fim, o aviso entra junto do resultado de uma ferramenta.
  on('tool.call', async ($, e, next) => {
    const doMestre = (e as { agentId?: string }).agentId === undefined
    const commita = pedidoAqui !== 'off' && doMestre && (e.tool === 'Bash' || e.tool === 'PowerShell') && ehCommit(String((e as { command?: unknown }).command ?? ''))
    if (commita) {
      const motivo = await segurarCommit($).catch(() => undefined)
      if (motivo !== undefined) return { deny: motivo }
    }
    const antes = citaACena(e as never) ? await marcas($).catch(() => undefined) : undefined
    let r = await next(e)
    if (antes !== undefined) {
      const depois = await marcas($).catch(() => undefined)
      if (depois !== undefined) await registrar($, e.tool_use_id, mudou(antes, depois))
    }
    if (commita && r.deny === undefined && !falhou(r)) {
      const sobra = await sobrou($).catch(() => undefined)
      if (sobra !== undefined) r = { ...r, context: [...(r.context ?? []), sobra] }
    }
    if (!lembrado && pedidoAqui !== 'off' && e.tool === 'Read') {
      // Ler a cena é o começo da sessão.
      const pasta = pastaDoCaminho(e.file_path)
      if (pasta !== undefined) await lembrar($, pasta).catch(() => undefined)
    }
    if (!lembrado && pedidoAqui !== 'off' && doMestre && r.deny === undefined && !falhou(r) && (e.tool === 'Bash' || e.tool === 'PowerShell')) {
      const usado: Uso = { tool: e.tool, input: { command: (e as { command?: unknown }).command } }
      if (leCena(usado)) {
        const pasta = campanhaLida(usado, await cenasDoVault($).catch(() => new Map<string, number>()))
        if (pasta !== undefined) await lembrar($, pasta).catch(() => undefined)
      }
    }
    if (pedidoAqui === 'off' || avisoPendente === '' || r.deny !== undefined || !doMestre) return r
    const texto = avisoPendente
    avisoPendente = ''
    return { ...r, context: [...(r.context ?? []), texto] }
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const resultado = await next(e)
    if (e.agentId !== undefined) return resultado
    try {
      if (!(await comModelo($))) return resultado
      const mensagens = await mensagensDe($)
      const ultima = vezes(mensagens).at(-1)
      const pasta = pastaDaCampanha(mensagens)
      if (ultima !== undefined && pasta !== undefined) {
        if (!emJogo(mensagens)) return resultado
        if (ehFim(ultima.texto)) solta(revisar($, 'furos-fim'))
        else if (abriu(ultima)) {
          // O aviso de cima já lembrou, se a cena foi lida; aqui é só garantia.
          await lembrar($, pasta)
          solta(marcarInicio($, pasta))
        }
        else if (arquivou(ultima) && !criacao(ultima) && !depoisDoFim(mensagens)) solta(revisar($, 'trecho'))
      }
    } catch {
      // A próxima resposta tenta de novo.
    }
    return resultado
  }).catch(($, e, next) => next(e))

  // Só pra quem joga: a resposta aparece na tela e não vai pro modelo.
  on('command.run', { command: 'check' }, async ($, e) => ({ text: await check($, e.args), isTextDisplayOnly: true as const }))
}
