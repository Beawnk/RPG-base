// Dados: o selo e o cartão das rolagens do `Mestre/scripts/rolar.py`.
//
// O selo (vale em qualquer aparelho, porque age sobre o mestre): quando o
// mestre vai encerrar a resposta, o mod lê as mensagens do turno e confere
// que toda linha de rolagem citada saiu do script, que toda rolagem feita
// aparece na resposta e que nada foi rolado duas vezes do mesmo jeito. Se
// algo não bate, a resposta não termina: o mestre recebe o motivo e corrige
// na hora. Uma vez só por turno, pra não entrar em laço.
//
// O cartão (só no app, que desenha SVG): embaixo da linha de cada rolagem,
// e da linha que resume um grupo de comandos, os dados desenhados.
//
// O aviso da gravação (em qualquer aparelho): se um comando ia gravar a Cena.md
// dos segredos e rolar, e nenhuma Cena.md mudou no disco, o mestre fica sabendo.
// Não barra nada e não abre o arquivo.
//
// O lembrete do dado: junto do resultado da rolagem, uma vez por resposta, que a
// cena não anda depois dele (`Mestre/references/rolagens.md`).

import type { EngineInterface, Register, SessionMessage } from 'claude-code'
import { cartaoAlt, cartaoSvg } from './cartao'
import { AVISO, gravaEROla, mudou } from './gravacao'
import type { Marcas } from './gravacao'
import { chamaORolador, citaORolador, conferir, lerSaida, LEMBRETE, pedeLembrete } from './rolagem'
import type { Rolagem } from './rolagem'

const NOME = 'dados'
const SHELL = new Set(['Bash', 'PowerShell'])

function saidaDe(resultado: unknown, texto?: string): string {
  const stdout = resultado !== null && typeof resultado === 'object' ? (resultado as { stdout?: unknown }).stdout : undefined
  return typeof stdout === 'string' ? stdout : texto ?? ''
}

// As saídas das rolagens desta sessão, pelo id da chamada. Some numa recarga
// do mod; aí vale o que a linha trouxer.
const saidas = new Map<string, string>()

function saidaDaChamada(id: string | undefined, output: unknown): string {
  const daLinha = saidaDe(output)
  return daLinha !== '' ? daLinha : (id === undefined ? undefined : saidas.get(id)) ?? ''
}

// O comando que termina com erro também conta: se o dado saiu antes, rolou.
function rolagensDe(mensagens: readonly SessionMessage[], conta: (comando: unknown) => boolean): Rolagem[] {
  return mensagens
    .filter(m => m.role === 'assistant')
    .flatMap(m => m.toolUses)
    .filter(u => SHELL.has(u.tool) && conta(u.input.command))
    .map(u => lerSaida(saidaDe(u.result, u.text)))
    .filter(r => r.linhas.length > 0)
}

// Quantas mensagens o selo lê. Uma linha citada de uma rolagem mais antiga que
// isso seria acusada.
const ULTIMAS = 1500

// O turno começa na última mensagem de quem joga (texto, sem resultado de
// ferramenta). A que chega no meio da resposta não corta: o Claude Code a
// guarda como anexo, e a API só entrega as mensagens comuns. Comando de mod também
// não corta: alguns rodam com a resposta em andamento, e a linha dele é gravada
// como se fosse fala de quem joga.
const DE_MOD = /<command-name>\/(?:[\w-]+:)?(?:cena|check|clock|reflect|sleep)<\/command-name>|^\s*<local-command-stdout>/

async function problemasDoTurno($: EngineInterface): Promise<string[]> {
  const lidas = await $.session.messages({ last: ULTIMAS })
  if (!Array.isArray(lidas)) return []
  const mensagens: readonly SessionMessage[] = lidas
  let inicio = -1
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i]
    if (m !== undefined && m.role === 'user' && m.text.trim() !== '' && !DE_MOD.test(m.text) && (m.toolResults?.length ?? 0) === 0) {
      inicio = i
      break
    }
  }
  const doTurno = mensagens.slice(inicio + 1)
  const texto = doTurno.filter(m => m.role === 'assistant').map(m => m.text).join('\n')
  return conferir(texto, rolagensDe(doTurno, chamaORolador), rolagensDe(mensagens, citaORolador))
}

// O lembrete já saiu nesta resposta?
let lembrado = false

const barras = (caminho: string) => caminho.replace(/\\/g, '/')

// A data e o tamanho de cada Campanhas/<saga>/Segredos/<campanha>/Cena.md, na
// pasta da sessão e na que guarda o mod.
async function marcasDaCena($: EngineInterface): Promise<Marcas> {
  const marcas = new Map<string, string>()
  const mod = barras($.plugin.root)
  const i = mod.lastIndexOf('/.claude/skills/')
  const raizes = new Set([barras(await $.session.cwd()), ...(i >= 0 ? [mod.slice(0, i)] : [])])
  const pastas = async (caminho: string) =>
    (await $.fs.exists(caminho)) ? (await $.fs.list(caminho)).filter(e => e.kind === 'dir').map(e => `${caminho}/${e.name}`) : []
  for (const raiz of raizes) {
    for (const saga of await pastas(`${raiz}/Campanhas`)) {
      for (const campanha of await pastas(`${saga}/Segredos`)) {
        for (const e of await $.fs.list(campanha)) {
          if (e.kind === 'file' && e.name === 'Cena.md') marcas.set(`${campanha}/${e.name}`, `${e.mtimeMs}:${e.size}`)
        }
      }
    }
  }
  return marcas
}

export const register: Register = on => {
  // Cada mensagem de quem joga começa uma resposta.
  on('classic.UserPromptSubmit', ($, e, next) => {
    lembrado = false
    return next(e)
  })

  // O selo.
  on('classic.Stop', async ($, e, next) => {
    if (e.stop_hook_active) return next(e)
    let problemas: string[]
    try {
      problemas = await problemasDoTurno($)
    } catch {
      return next(e)
    }
    if (problemas.length === 0) return next(e)
    return {
      block:
        `${NOME} (selo dos dados): a conferência das rolagens deste turno achou ${problemas.length === 1 ? 'um problema' : 'problemas'}:\n` +
        problemas.map(p => `- ${p}`).join('\n') +
        `\nCorrija agora, numa mensagem curta pra quem joga: mostre a saída real do script, copiada do resultado da ferramenta, e, se a narração dependia de um número errado, refaça só o trecho que muda. Não role de novo.`,
    }
    // Erro do próprio mod nunca trava o fim da resposta.
  }).catch(($, e, next) => next(e))

  // Guarda a saída de cada rolagem pelo id da chamada: no app, a linha de uma
  // chamada avulsa pode chegar ao desenho sem a saída (que é desenhada à
  // parte), e o cartão precisa dela.
  on('tool.call', async ($, e, next) => {
    const comando = (e as { command?: unknown }).command
    // Sem a marca de antes (erro ao listar), não há como comparar: sem aviso.
    const antes = SHELL.has(e.tool) && gravaEROla(comando) ? await marcasDaCena($).catch(() => undefined) : undefined
    const resultado = await next(e)
    if (SHELL.has(e.tool) && chamaORolador(comando) && resultado.deny === undefined) {
      saidas.set(e.tool_use_id, saidaDe(resultado.result, resultado.text))
      $.ui.invalidate('ui.render')
    }
    if (!SHELL.has(e.tool) || !citaORolador(comando) || resultado.deny !== undefined) return resultado
    // Com o guarda-dos-segredos, o resultado pode vir velado, e a saída real no aviso.
    const saida = [saidaDe(resultado.result, resultado.text), resultado.text ?? '', ...(resultado.context ?? [])].join('\n')
    if (lerSaida(saida).linhas.length === 0) return resultado

    const novos: string[] = []
    const depois = antes === undefined ? undefined : await marcasDaCena($).catch(() => undefined)
    if (antes !== undefined && depois !== undefined && !mudou(antes, depois)) novos.push(AVISO)
    if (!lembrado && chamaORolador(comando) && pedeLembrete(saida)) {
      lembrado = true
      novos.push(LEMBRETE)
    }
    return novos.length === 0 ? resultado : { ...resultado, context: [...(resultado.context ?? []), ...novos] }
    // Erro do mod não derruba a chamada: ela segue como veio.
  }).catch(($, e, next) => next(e))

  // O cartão embaixo da linha de uma rolagem.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const { tool, input, output, isRunning, tool_use_id } = e.props
    const comando = input !== null && typeof input === 'object' ? (input as { command?: unknown }).command : undefined
    if (isRunning || !SHELL.has(tool) || !chamaORolador(comando)) return next(e)

    const elementos = $.ui.resolve(e)
    if (!('Svg' in elementos)) return next(e)
    const rolagem = lerSaida(saidaDaChamada(tool_use_id, output))
    if (rolagem.linhas.length === 0) return next(e)

    const linha = await next(e)
    return elementos.Box({
      flexDirection: 'column',
      children: [linha, elementos.Box({ key: 'cartao', paddingLeft: 2, paddingY: 1, children: [elementos.Svg({ source: cartaoSvg(rolagem), alt: cartaoAlt(rolagem) })] })],
    })
  })

  // Os cartões embaixo da linha que resume um grupo de comandos. Aberto, o
  // grupo vira linhas `ToolUse`, que ganham o cartão acima.
  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const rolagens = e.props.calls
      .filter(c => !c.isRunning && SHELL.has(c.tool) && chamaORolador((c.input as { command?: unknown } | undefined)?.command))
      .map(c => lerSaida(saidaDaChamada(c.tool_use_id, c.output)))
      .filter(r => r.linhas.length > 0)
    if (rolagens.length === 0) return next(e)

    const elementos = $.ui.resolve(e)
    if (!('Svg' in elementos)) return next(e)
    const linha = await next(e)
    return elementos.Box({
      flexDirection: 'column',
      children: [
        linha,
        ...rolagens.map((r, i) =>
          elementos.Box({ key: `cartao-${i}`, paddingLeft: 2, paddingY: 1, children: [elementos.Svg({ source: cartaoSvg(r), alt: cartaoAlt(r) })] }),
        ),
      ],
    })
  })
}
