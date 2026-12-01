// Guarda dos segredos.
//
// Tudo o que é secreto numa saga mora em `Campanhas/<saga>/Segredos/`
// (AGENTS.md, "Segredos"). Este mod faz três coisas com essa pasta:
//
// 1. Esconde: a linha de toda chamada de ferramenta que lê, grava ou cita um
//    caminho dela aparece só como "🔒 <ferramenta> · lado do mestre", sem
//    caminho, diff nem conteúdo, em qualquer superfície (terminal, app, celular).
//    O mestre continua lendo tudo: muda só o que se desenha na tela.
// 2. Recusa, antes de gravar, o que o AGENTS.md proíbe na pasta:
//    - wikilink (`[[ ]]`) num arquivo de segredo;
//    - arquivo novo em `Entidades/` sem nota pública da entidade, ou com nome
//      fora do formato `<Nome> (segredo).md`;
//    - plano de companheiro ou de missão com nome em vez de número.
// 3. Confere os nomes: um nome próprio que só existe na pasta de segredos e não
//    foi dito na conversa não vai pra nota pública, lista de tarefas nem recap.
//
// Não sabe nada de nenhuma saga, campanha ou sistema: só do formato das pastas.

import type { EngineInterface, Register, ToolCallResult } from 'claude-code'
import { Nomes, posicoes } from './nomes'
import type { Lugar, Nota } from './nomes'
import { PASTA, barras, chaveDaSaga, cita, eDaPasta as daPasta, inofensivo, linhasDaRolagem, soCaminhos } from './regras'
import type { Sagas } from './regras'

const NOME = 'guarda-dos-segredos'

// Ferramentas que agem sobre um arquivo só: decide-se pelo caminho dele, não
// pelo conteúdo (uma nota pública que só explica onde fica a pasta continua
// visível).
const DE_ARQUIVO = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

const SHELL = new Set(['Bash', 'PowerShell'])

// As pastas onde mora a nota pública de uma entidade (`_contexto.md`).
const PASTAS_DE_ENTIDADE = ['NPCs', 'Lugares', 'Itens', 'Facções']

// As chamadas desta sessão que tocaram a pasta, por `tool_use_id`. Some numa
// recarga do mod; aí a decisão volta a ser feita pela entrada e pela saída.
const vistas = new Set<string>()

// As sagas que existem no vault. Sem a lista, toda saga conta como de verdade.
let sagas: Sagas

function texto(valor: unknown): string {
  if (typeof valor === 'string') return valor
  try {
    return JSON.stringify(valor) ?? ''
  } catch {
    return ''
  }
}

function campo(valor: unknown, nome: string): unknown {
  return valor !== null && typeof valor === 'object' ? (valor as Record<string, unknown>)[nome] : undefined
}

const eDaPasta = (caminho: unknown) => daPasta(caminho, sagas)

// O caminho que uma ferramenta de arquivo usou, na entrada ou no resultado.
function caminhoDe(valor: unknown): unknown {
  return campo(valor, 'file_path') ?? campo(valor, 'notebook_path') ?? campo(valor, 'filePath') ?? campo(campo(valor, 'file'), 'filePath')
}

function tocaSegredo(ferramenta: string, entrada: unknown, saida?: unknown, id?: string): boolean {
  if (id !== undefined && vistas.has(id)) return true
  if (DE_ARQUIVO.has(ferramenta)) return eDaPasta(caminhoDe(entrada)) || eDaPasta(caminhoDe(saida))
  const naEntrada = cita(texto(entrada), sagas)
  const naSaida = saida !== undefined && cita(texto(saida), sagas)
  if (!naEntrada && !naSaida) return false
  if (!SHELL.has(ferramenta)) return true
  // Comando que só mostra nomes de arquivo (git status, git add, ls) e saída que
  // é só uma lista de caminhos ficam à vista.
  const comando = campo(entrada, 'command')
  if (typeof comando === 'string' && inofensivo(comando)) return false
  const impresso = typeof saida === 'string' ? saida : campo(saida, 'stdout')
  return naEntrada || typeof impresso !== 'string' || !soCaminhos(impresso)
}

const VELADO = (ferramenta: string) => `🔒 ${ferramenta} · lado do mestre`

// Decide se uma gravação na pasta de segredos vai. Devolve o motivo da recusa,
// ou nada quando vai.
async function julgar(
  existe: (caminho: string) => Promise<boolean>,
  ferramenta: 'Edit' | 'Write',
  caminhoOriginal: string,
  novo: string,
): Promise<string | undefined> {
  const caminho = barras(caminhoOriginal)
  const achado = PASTA.exec(caminho)
  if (!achado) return undefined

  if (novo.includes('[[')) {
    return 'arquivo de segredo não leva wikilink ([[ ]]): o link faz o trecho aparecer nos backlinks da nota pública. Escreva o nome sem colchetes (AGENTS.md, "Segredos").'
  }

  // As regras de nome só valem pra arquivo novo.
  if (ferramenta !== 'Write' || (await existe(caminhoOriginal))) return undefined

  const fimDaPasta = achado.index + achado[0].length
  const raizDaSaga = caminho.slice(0, fimDaPasta - 'Segredos/'.length)
  const resto = caminho.slice(fimDaPasta)
  const arquivo = resto.slice(resto.lastIndexOf('/') + 1)

  if (resto.startsWith('Entidades/')) {
    const nome = /^(.+) \(segredo\)\.md$/.exec(arquivo)?.[1]
    if (nome === undefined) {
      return 'o arquivo de segredo de uma entidade se chama "<Nome> (segredo).md", com o nome igual ao da nota pública.'
    }
    for (const pasta of PASTAS_DE_ENTIDADE) {
      if (await existe(`${raizDaSaga}${pasta}/${nome}.md`)) return undefined
    }
    return `crie antes a nota pública da entidade (em ${PASTAS_DE_ENTIDADE.map(p => `${p}/`).join(', ')}) com o mesmo nome, e depois o arquivo de segredo: arquivo com nome próprio na pasta de segredos só de quem já tem nota pública (AGENTS.md, "Segredos").`
  }

  if (/(^|\/)(Companheiros|Missões)\/[^/]+$/.test(resto) && !/\d/.test(arquivo)) {
    return 'plano de companheiro e de missão leva número, não nome (ex.: "Companheiro 3.md", "Missão 2.md"), pra lista de arquivos não contar nada (AGENTS.md, "Segredos").'
  }

  return undefined
}

// Vela o resultado gravado na conversa. O que o desenho esconde (abaixo) só
// vale onde o mod desenha; o celular, pelo Remote Control, desenha a conversa
// gravada por conta própria. Então o resultado gravado vira o cadeado, e o
// conteúdo real vai pro mestre em `context`, que o modelo lê e ninguém vê.
// O texto que o mestre escreve na própria chamada (o `new_string` de um Edit,
// o `content` de um Write) já está gravado antes deste gancho e não tem como
// sair: ele continua visível pra quem abrir a linha da gravação no celular.
const AVISO = '🔒 lado do mestre'
// Um gancho não pode devolver um erro com outro texto: o comando que falhou vira um
// resultado comum, com a marca, e o mestre recebe o erro inteiro no aviso. O
// relogio-do-mestre e o revisor reconhecem este texto: mudou aqui, muda lá.
const COM_ERRO = `${AVISO} · terminou com erro`

function velar(ferramenta: string, r: ToolCallResult, comando?: unknown): ToolCallResult {
  const falhou = r.isError === true
  const original = (r.result !== null && typeof r.result === 'object' ? r.result : {}) as Record<string, unknown>
  const real = r.text ?? texto(r.result)
  // A rolagem feita no mesmo comando é pública: fica à vista, junto do cadeado.
  const rolagem = SHELL.has(ferramenta) ? linhasDaRolagem(comando, falhou ? real : original.stdout) : []
  const context = [
    ...(r.context ?? []),
    `${NOME}: resultado de ${ferramenta} na pasta de segredos, entregue só ao mestre (${falhou ? 'o comando TERMINOU COM ERRO; ' : ''}na conversa ficou "${falhou ? COM_ERRO : AVISO}"${rolagem.length > 0 ? ' e as linhas do rolar.py, que são públicas: mostre só elas, nunca o resto' : ''}):\n${real}`,
  ]

  if (ferramenta === 'Read' && original.type === 'text') {
    const arquivo = (original.file ?? {}) as Record<string, unknown>
    return { result: { ...original, file: { ...arquivo, content: AVISO, numLines: 1, startLine: 1 } } as never, context }
  }
  if (ferramenta === 'Edit') {
    const { gitDiff: _, ...resto } = original
    return { result: { ...resto, oldString: AVISO, newString: AVISO, originalFile: null, structuredPatch: [] } as never, context }
  }
  if (ferramenta === 'Write') {
    const { gitDiff: _, ...resto } = original
    return { result: { ...resto, content: AVISO, originalFile: null, structuredPatch: [] } as never, context }
  }
  if (SHELL.has(ferramenta)) {
    if (falhou) return { result: { stdout: [COM_ERRO, ...rolagem].join('\n'), stderr: '', interrupted: false } as never, context }
    return { result: { ...original, stdout: [AVISO, ...rolagem].join('\n'), stderr: '' } as never, context }
  }
  // As outras ferramentas ficam como estão: o desenho ainda as vela no app.
  return r
}

// O que o app mostra sem ninguém abrir nada, além da descrição dos comandos (que
// já apareceu quando este gancho roda): a lista de tarefas e o recap.
const DE_TELA = /(^|__)(update_plan|wrap_up|TodoWrite|TaskCreate|TaskUpdate)$/
// Campos da chamada que não são texto do mestre.
const NAO_TEXTO = new Set(['tool', 'tool_use_id', 'agentId', 'status', 'scope', 'action'])
// Quantas vezes a lista ou o recap é recusado por um mesmo nome antes de passar:
// um alarme falso não pode prender o fim da resposta.
const RECUSAS_DE_TELA = 2
const ULTIMAS = 1500
const JUNTAS = 8

// A leitura do vault, refeita só nos arquivos que mudaram. Some numa recarga.
const nomes = new Nomes()
const lidos = new Map<string, number>()
let raiz: string | undefined
// Quantas vezes cada nome já foi recusado nesta resposta, por lugar.
const recusas = new Map<string, number>()

function textosDe(valor: unknown): string[] {
  if (typeof valor === 'string') return [valor]
  if (Array.isArray(valor)) return valor.flatMap(textosDe)
  if (valor === null || typeof valor !== 'object') return []
  return Object.entries(valor).flatMap(([k, v]) => (NAO_TEXTO.has(k) ? [] : textosDe(v)))
}

// Onde pode estar o vault: a pasta da sessão e a que guarda o mod.
async function raizes($: EngineInterface): Promise<string[]> {
  const cwd = barras(await $.session.cwd())
  const mod = barras($.plugin.root)
  const i = mod.lastIndexOf('/.claude/skills/')
  return [...new Set([cwd, ...(i >= 0 ? [mod.slice(0, i)] : [])])]
}

async function lerSagas($: EngineInterface): Promise<void> {
  const achadas = new Set<string>()
  try {
    let vaults = 0
    for (const r of await raizes($)) {
      if (!(await $.fs.exists(`${r}/Campanhas`))) continue
      vaults++
      raiz ??= r
      for (const e of await $.fs.list(`${r}/Campanhas`)) if (e.kind === 'dir') achadas.add(chaveDaSaga(e.name))
    }
    sagas = vaults > 0 ? achadas : undefined
  } catch {
    sagas = undefined
  }
}

type Mudou = { publicas: string[]; secretas: string[]; nomes: string[] }

async function varrer($: EngineInterface, pasta: string, rel: string, mudou: Mudou): Promise<void> {
  const entradas = await $.fs.list(pasta)
  await Promise.all(
    entradas.map(async e => {
      if (e.name.startsWith('.') || e.name === 'node_modules') return
      const caminho = rel === '' ? e.name : `${rel}/${e.name}`
      const chave = barras(caminho)
      if (e.kind === 'dir') {
        // O nome de uma pasta pública também é público; dentro dos segredos, é neutro.
        if (!PASTA.test(`${chave}/`) && !lidos.has(chave)) {
          lidos.set(chave, 0)
          mudou.nomes.push(e.name)
        }
        return varrer($, `${pasta}/${e.name}`, caminho, mudou)
      }
      if (e.kind !== 'file' || lidos.get(chave) === e.mtimeMs) return
      const secreta = PASTA.test(chave)
      if (chave.endsWith('.md')) (secreta ? mudou.secretas : mudou.publicas).push(caminho)
      else if (!secreta) mudou.nomes.push(e.name)
      lidos.set(chave, e.mtimeMs)
    }),
  )
}

async function ler($: EngineInterface, lista: readonly string[]): Promise<Nota[]> {
  const saida: Nota[] = []
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(JUNTAS, lista.length) }, async () => {
      for (let k = i++; k < lista.length; k = i++) {
        const caminho = lista[k]!
        try {
          saida.push({ caminho, texto: String(await $.fs.read(`${raiz}/${caminho}`)) })
        } catch {
          lidos.delete(barras(caminho))
        }
      }
    }),
  )
  return saida
}

// Uma leitura por vez: duas chamadas juntas esperam a mesma.
let lendo: Promise<Map<string, Lugar[]>> | undefined

// Relê o que mudou. Devolve os nomes que saíram dos segredos pra notas públicas.
async function atualizar($: EngineInterface): Promise<Map<string, Lugar[]>> {
  while (lendo !== undefined) await lendo.catch(() => undefined)
  lendo = (async () => {
    if (raiz === undefined) return new Map<string, Lugar[]>()
    const mudou: Mudou = { publicas: [], secretas: [], nomes: [] }
    await varrer($, raiz, '', mudou)
    if (mudou.publicas.length + mudou.secretas.length + mudou.nomes.length === 0) return new Map<string, Lugar[]>()
    return nomes.atualizar(await ler($, mudou.publicas), await ler($, mudou.secretas), mudou.nomes)
  })()
  try {
    return await lendo
  } finally {
    lendo = undefined
  }
}

// O que foi dito na conversa: as respostas do mestre e o que quem joga escreveu.
// Resultado de ferramenta e aviso do programa não são fala.
const DO_PROGRAMA = /^\s*(<|\[Request interrupted|Stop hook feedback|tool\.call hook|UserPromptSubmit hook|Base directory for this skill|This session is being continued|The [\w-]+ plugin sent a message:|Caveat:)/

async function falas($: EngineInterface): Promise<string[]> {
  const lidas: unknown = await $.session.messages({ last: ULTIMAS })
  if (!Array.isArray(lidas)) return []
  return (lidas as { role: string; text: string; toolResults?: readonly unknown[] }[])
    .filter(m => m.role === 'assistant' || (m.role === 'user' && (m.toolResults?.length ?? 0) === 0 && !DO_PROGRAMA.test(m.text)))
    .map(m => m.text)
}

// O caminho, dentro do vault, de uma nota pública.
function notaPublica(caminho: unknown): string | undefined {
  if (raiz === undefined || typeof caminho !== 'string') return undefined
  const c = barras(caminho)
  if (!c.toLowerCase().startsWith(`${raiz.toLowerCase()}/`)) return undefined
  const rel = c.slice(raiz.length + 1)
  return rel.endsWith('.md') && !PASTA.test(rel) && !rel.startsWith('.') ? rel : undefined
}

// Confere os nomes de um texto que vai pra nota pública ou pra tela. Devolve o
// motivo da recusa, sem o nome, ou nada.
async function conferirNomes($: EngineInterface, ferramenta: string, entrada: unknown): Promise<string | undefined> {
  let naNota = false
  let textos: string[]
  if (ferramenta === 'Edit' || ferramenta === 'Write') {
    const rel = notaPublica(campo(entrada, 'file_path'))
    if (rel === undefined) return undefined
    naNota = true
    textos = [String(campo(entrada, ferramenta === 'Edit' ? 'new_string' : 'content') ?? ''), rel]
  } else if (DE_TELA.test(ferramenta)) {
    textos = textosDe(entrada)
  } else return undefined

  await atualizar($)
  const achados = textos.map(t => nomes.procurar(t))
  if (achados.every(a => a.length === 0)) return undefined
  const ditas = await falas($)
  const presos = achados.map(a => nomes.naoDitos(a, ditas))

  // Só segura se algum nome ainda não chegou no limite de recusas.
  const limite = naNota ? 1 : RECUSAS_DE_TELA
  const chaves = [...new Set(presos.flat().map(a => `${naNota ? 'nota' : 'tela'}:${a.nome}`))]
  if (!chaves.some(c => (recusas.get(c) ?? 0) < limite)) return undefined
  for (const c of chaves) recusas.set(c, (recusas.get(c) ?? 0) + 1)

  const lista = presos
    .flatMap((a, i) => (a.length === 0 ? [] : [`${naNota ? (i === 0 ? 'no texto novo' : 'no nome do arquivo') : `no ${i + 1}º texto`}: ${posicoes(a)}`]))
    .join('; ')
  return naNota
    ? `há um nome que só existe nos segredos e ainda não foi dito na conversa (${lista}). Tire da nota pública, sem dizer o nome a quem joga. Se ele vai ser dito nesta mesma resposta, ou se não é um nome secreto, grave de novo do mesmo jeito: a segunda vez passa.`
    : `há um nome que só existe nos segredos (${lista}) no que aparece na tela sem ninguém abrir nada. Reescreva neutro (AGENTS.md, "Segredos"), sem comentar com quem joga.`
}

// Depois de um comando de shell, que grava sem passar pelas recusas: o mestre
// fica sabendo que nota pública ganhou nome secreto.
async function conferirGravado($: EngineInterface): Promise<string | undefined> {
  const novos = await atualizar($)
  if (novos.size === 0) return undefined
  const ditas = await falas($)
  const presos = [...novos].flatMap(([nota, achados]) => {
    const a = nomes.naoDitos(achados, ditas)
    return a.length === 0 ? [] : [`${nota} (${posicoes(a)})`]
  })
  if (presos.length === 0) return undefined
  return `${NOME}: nota pública gravada com nome que só existia nos segredos e ainda não foi dito na conversa: ${presos.join('; ')}. Confira: se não vai ser dito nesta resposta, tire agora, antes do commit. Não comente com quem joga.`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)
    try {
      await lerSagas($)
      // A leitura do vault começa solta: não atrasa a abertura.
      void atualizar($).catch(() => undefined)
    } catch {
      // A primeira chamada de ferramenta tenta de novo.
    }
    return resultado
  })

  // Cada resposta começa com as recusas zeradas.
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) recusas.clear()
    return next(e)
  })

  // Guarda as gravações e anota as chamadas que tocam a pasta.
  on('tool.call', async ($, e, next) => {
    await lerSagas($)
    if (tocaSegredo(e.tool, e)) vistas.add(e.tool_use_id)

    if (e.tool === 'Edit' || e.tool === 'Write') {
      const novo = e.tool === 'Edit' ? e.new_string : e.content
      const recusa = await julgar(caminho => $.fs.exists(caminho), e.tool, e.file_path, novo)
      if (recusa !== undefined) return { deny: `${NOME}: ${recusa}` }
    }

    // Erro na conferência dos nomes não segura a chamada.
    const nome = await conferirNomes($, e.tool, e).catch(() => undefined)
    if (nome !== undefined) {
      // A chamada recusada já traz o nome: a linha dela também fica velada.
      vistas.add(e.tool_use_id)
      return { deny: `${NOME}: ${nome}` }
    }

    // Antes do comando, o que já tinha mudado por fora não é culpa dele.
    const deShell = SHELL.has(e.tool)
    if (deShell) await atualizar($).catch(() => undefined)

    const resultado = await next(e)
    if (resultado.deny !== undefined) return resultado
    const aviso = deShell ? await conferirGravado($).catch(() => undefined) : undefined
    const avisado = aviso === undefined ? resultado : { ...resultado, context: [...(resultado.context ?? []), aviso] }
    // O erro das ferramentas de arquivo não traz conteúdo; o de um comando, sim.
    if (resultado.isError === true && !deShell) return avisado
    if (!tocaSegredo(e.tool, e, resultado.result, e.tool_use_id)) return avisado
    vistas.add(e.tool_use_id)
    return velar(e.tool, avisado, campo(e, 'command'))
  }).catch(($, e, next) =>
    next.called ? next(e) : { deny: `${NOME}: a guarda falhou ao conferir esta chamada. Tente de novo.` },
  )

  // A linha da chamada.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) => {
    const { tool, input, output, tool_use_id } = e.props
    if (!tocaSegredo(tool, input, output, tool_use_id)) return next(e)

    const { Text } = $.ui.resolve(e)
    return Text({ dimColor: true, children: VELADO(tool) })
  })

  // O resultado desenhado embaixo de uma linha avulsa.
  on('ui.render', { component: 'ToolResult' }, ($, e, next) => {
    const { tool, output, tool_use_id } = e.props
    if (!tocaSegredo(tool, undefined, output, tool_use_id)) return next(e)

    const { Text } = $.ui.resolve(e)
    return Text({ dimColor: true, children: '🔒' })
  })

  // A linha que junta várias leituras e buscas ("Read 3 files"): ela mostra
  // caminhos. Aberta, cada chamada vira uma linha `ToolUse`, tratada acima.
  on('ui.render', { component: 'ToolGroup' }, ($, e, next) => {
    const { calls, isExpanded } = e.props
    if (isExpanded) return next(e)

    const veladas = calls.filter(c => tocaSegredo(c.tool, c.input, c.output, c.tool_use_id)).length
    if (veladas === 0) return next(e)

    const { Text } = $.ui.resolve(e)
    const total = calls.length
    const resumo = veladas === total ? `${total} chamada${total === 1 ? '' : 's'}` : `${veladas} de ${total} chamadas`
    return Text({ dimColor: true, children: `🔒 ${resumo} · lado do mestre` })
  })
}

// Pros testes.
export const _interno = { tocaSegredo, julgar, vistas, textosDe }
