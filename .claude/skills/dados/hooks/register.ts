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

import type { EngineInterface, Register, SessionMessage } from 'claude-code'
import { cartaoAlt, cartaoSvg } from './cartao'
import { chamaORolador, conferir, lerSaida } from './rolagem'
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

function rolagensDe(mensagens: readonly SessionMessage[]): Rolagem[] {
  return mensagens
    .filter(m => m.role === 'assistant')
    .flatMap(m => m.toolUses)
    .filter(u => SHELL.has(u.tool) && chamaORolador(u.input.command) && u.isError !== true)
    .map(u => lerSaida(saidaDe(u.result, u.text)))
    .filter(r => r.linhas.length > 0)
}

// O turno começa na última mensagem de quem joga (texto, sem resultado de
// ferramenta).
async function problemasDoTurno($: EngineInterface): Promise<string[]> {
  const lidas = await $.session.messages({ last: 150 })
  if (!Array.isArray(lidas)) return []
  const mensagens: readonly SessionMessage[] = lidas
  let inicio = -1
  for (let i = mensagens.length - 1; i >= 0; i--) {
    const m = mensagens[i]
    if (m !== undefined && m.role === 'user' && m.text.trim() !== '' && (m.toolResults?.length ?? 0) === 0) {
      inicio = i
      break
    }
  }
  const doTurno = mensagens.slice(inicio + 1)
  const texto = doTurno.filter(m => m.role === 'assistant').map(m => m.text).join('\n')
  return conferir(texto, rolagensDe(doTurno), rolagensDe(mensagens.slice(0, inicio + 1)))
}

export const register: Register = on => {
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
    const resultado = await next(e)
    const comando = (e as { command?: unknown }).command
    if (SHELL.has(e.tool) && chamaORolador(comando) && resultado.deny === undefined && resultado.isError !== true) {
      saidas.set(e.tool_use_id, saidaDe(resultado.result, resultado.text))
      $.ui.invalidate('ui.render')
    }
    return resultado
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
