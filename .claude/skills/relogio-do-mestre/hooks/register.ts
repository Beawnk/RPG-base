// Relógio do mestre.
//
// O guia manda rodar o arquivista a cada ~10 respostas de jogo, anotar o diário
// na mesma resposta, reler "Antes de enviar" depois de cada arquivista e avisar
// cedo que a sessão está longa. O modelo não conta bem as próprias respostas;
// este mod conta, lendo as mensagens da conversa, e junta um aviso à mensagem
// de quem joga quando algo vence. O aviso vai só pro mestre.
//
// Também lembra que anunciar não é ir, quando a mensagem de quem joga fala em
// sair ou mudar de lugar.
//
// Lê as mensagens da conversa, o `_campanha.md` (módulo de imagens) e a data e o
// tamanho da cena e do diário. Não abre nada em `Segredos/`, não grava nada no vault
// e não envia nada.

import type { EngineInterface, Register } from 'claude-code'
import { anotar, citaACena, gravados, marcas, mudou, registrar } from './disco'
import { anuncia, AVISO_ANUNCIO, avisoLonga, avisos, degrau, ehFim, foraDoJogo, imagensLigadas, ler, pastaDaCampanha, situacaoTexto } from './regras'
import type { Mensagem } from './regras'

const NOME = 'relogio-do-mestre'
const ULTIMAS = 1500

// Somem numa recarga do mod. O resto sai das mensagens a cada vez.
let modo: 'auto' | 'on' | 'off' = 'auto'
let degrauAvisado = 0
let registrado = false

async function mensagensDe($: EngineInterface): Promise<readonly Mensagem[]> {
  const lidas: unknown = await $.session.messages({ last: ULTIMAS })
  return Array.isArray(lidas) ? anotar(lidas as readonly Mensagem[], await gravados($)) : []
}

async function percentualDe($: EngineInterface): Promise<number | undefined> {
  try {
    const { context } = await $.session.usage()
    const p = (context as { percent?: unknown }).percent
    return typeof p === 'number' ? Math.round(p) : undefined
  } catch {
    return undefined
  }
}

async function temImagens($: EngineInterface, mensagens: readonly Mensagem[]): Promise<boolean> {
  const pasta = pastaDaCampanha(mensagens)
  if (pasta === undefined) return false
  try {
    // O mod mora em `<vault>/.claude/skills/<nome>/`.
    const raiz = $.plugin.root.replace(/\\/g, '/')
    const i = raiz.lastIndexOf('/.claude/skills/')
    const vault = i >= 0 ? raiz.slice(0, i) : (await $.session.cwd()).replace(/\\/g, '/')
    return imagensLigadas(String(await $.fs.read(`${vault}/${pasta}/_campanha.md`)))
  } catch {
    return false
  }
}

async function avisosDaVez($: EngineInterface, texto: string): Promise<string[]> {
  if (modo === 'off' || foraDoJogo(texto) || ehFim(texto)) return []
  const mensagens = await mensagensDe($)
  const s = ler(mensagens, modo === 'on')
  if (!s.jogo) return []
  const lista = avisos(s, await temImagens($, mensagens))
  if (anuncia(texto)) lista.push(AVISO_ANUNCIO)
  const p = await percentualDe($)
  if (p !== undefined) {
    const d = degrau(p)
    if (d > degrauAvisado) lista.push(avisoLonga(p))
    // Desce junto quando a conversa é compactada.
    degrauAvisado = d
  }
  return lista
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)
    if (!registrado) {
      registrado = true
      try {
        await $.command.register({
          name: 'clock',
          description: 'Mostra a conta do mestre: respostas desde o último arquivista, diário, imagens e tamanho da conversa. "/clock off" desliga nesta conversa, "/clock on" liga.',
          argumentHint: '[on | off]',
          immediate: true,
        })
      } catch {
        // Sem o comando, os avisos ainda funcionam.
      }
    }
    return resultado
  })

  on('classic.UserPromptSubmit', async ($, e, next) => {
    const r = await next(e)
    let lista: string[] = []
    try {
      lista = await avisosDaVez($, e.prompt)
    } catch {
      // Erro do mod nunca segura a mensagem de quem joga.
    }
    if (lista.length === 0) return r
    const aviso = `${NOME} (só pro mestre; não comente com quem joga):\n${lista.map(a => `- ${a}`).join('\n')}`
    return { ...r, additionalContext: [...(r.additionalContext ?? []), aviso] }
  }).catch(($, e, next) => next(e))

  // O que cada chamada que cita a cena ou o diário gravou de verdade.
  on('tool.call', async ($, e, next) => {
    const antes = citaACena(e as never) ? await marcas($).catch(() => undefined) : undefined
    const r = await next(e)
    if (antes === undefined) return r
    const depois = await marcas($).catch(() => undefined)
    if (depois !== undefined) await registrar($, e.tool_use_id, mudou(antes, depois))
    return r
    // Erro do mod não derruba a chamada: ela segue como veio.
  }).catch(($, e, next) => next(e))

  // Só pra quem joga: a resposta aparece na tela e não vai pro modelo.
  on('command.run', { command: 'clock' }, async ($, e) => {
    const pedido = e.args.trim().toLowerCase()
    if (pedido === 'off') modo = 'off'
    else if (pedido === 'on') modo = 'on'
    const s = ler(await mensagensDe($), modo === 'on')
    return { text: situacaoTexto(s, modo === 'off', await percentualDe($)), isTextDisplayOnly: true as const }
  })
}
