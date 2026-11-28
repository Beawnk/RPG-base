// Guarda dos segredos.
//
// Tudo o que é secreto numa saga mora em `Campanhas/<saga>/Segredos/`
// (AGENTS.md, "Segredos"). Este mod faz duas coisas com essa pasta:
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
//
// Não sabe nada de nenhuma saga, campanha ou sistema: só do formato das pastas.

import type { Register, ToolCallResult } from 'claude-code'

const NOME = 'guarda-dos-segredos'

// Um caminho dentro da pasta de segredos de alguma saga (barras já normalizadas).
const PASTA = /(^|\/)Campanhas\/[^/]+\/Segredos\//

// Um caminho da pasta citado em qualquer texto: comando, busca, saída, JSON
// (onde a barra invertida vem dobrada). O nome da saga pode ter espaço, mas
// não "<" nem ">": `Campanhas/<saga>/Segredos/` é o caminho de exemplo que as
// notas públicas (AGENTS.md, _contexto.md) usam pra explicar onde fica a pasta,
// e nenhuma pasta de verdade pode ter esses sinais no nome (o Windows recusa).
const CITA = /Campanhas[\\/]+[^\\/"\r\n<>]+[\\/]+Segredos[\\/]/

// Ferramentas que agem sobre um arquivo só: decide-se pelo caminho dele, não
// pelo conteúdo (uma nota pública que só explica onde fica a pasta continua
// visível).
const DE_ARQUIVO = new Set(['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

// As pastas onde mora a nota pública de uma entidade (`_contexto.md`).
const PASTAS_DE_ENTIDADE = ['NPCs', 'Lugares', 'Itens', 'Facções']

// As chamadas desta sessão que tocaram a pasta, por `tool_use_id`. Some numa
// recarga do mod; aí a decisão volta a ser feita pela entrada e pela saída.
const vistas = new Set<string>()

const barras = (caminho: string) => caminho.replace(/\\/g, '/').normalize('NFC')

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

function eDaPasta(caminho: unknown): boolean {
  return typeof caminho === 'string' && PASTA.test(barras(caminho))
}

// O caminho que uma ferramenta de arquivo usou, na entrada ou no resultado.
function caminhoDe(valor: unknown): unknown {
  return campo(valor, 'file_path') ?? campo(valor, 'notebook_path') ?? campo(valor, 'filePath') ?? campo(campo(valor, 'file'), 'filePath')
}

function tocaSegredo(ferramenta: string, entrada: unknown, saida?: unknown, id?: string): boolean {
  if (id !== undefined && vistas.has(id)) return true
  if (DE_ARQUIVO.has(ferramenta)) return eDaPasta(caminhoDe(entrada)) || eDaPasta(caminhoDe(saida))
  return CITA.test(texto(entrada)) || (saida !== undefined && CITA.test(texto(saida)))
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

function velar(ferramenta: string, r: ToolCallResult): ToolCallResult {
  const original = (r.result ?? {}) as Record<string, unknown>
  const real = r.text ?? texto(r.result)
  const context = [
    ...(r.context ?? []),
    `${NOME}: resultado de ${ferramenta} na pasta de segredos, entregue só ao mestre (na conversa ficou "${AVISO}"):\n${real}`,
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
  if (ferramenta === 'Bash' || ferramenta === 'PowerShell') {
    return { result: { ...original, stdout: AVISO, stderr: '' } as never, context }
  }
  // As outras ferramentas ficam como estão: o desenho ainda as vela no app.
  return r
}

export const register: Register = on => {
  // Guarda as gravações e anota as chamadas que tocam a pasta.
  on('tool.call', async ($, e, next) => {
    if (tocaSegredo(e.tool, e)) vistas.add(e.tool_use_id)

    if (e.tool === 'Edit' || e.tool === 'Write') {
      const novo = e.tool === 'Edit' ? e.new_string : e.content
      const recusa = await julgar(caminho => $.fs.exists(caminho), e.tool, e.file_path, novo)
      if (recusa !== undefined) return { deny: `${NOME}: ${recusa}` }
    }

    const resultado = await next(e)
    if (resultado.deny !== undefined || resultado.isError === true) return resultado
    if (!tocaSegredo(e.tool, e, resultado.result, e.tool_use_id)) return resultado
    vistas.add(e.tool_use_id)
    return velar(e.tool, resultado)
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
export const _interno = { tocaSegredo, julgar, vistas }
