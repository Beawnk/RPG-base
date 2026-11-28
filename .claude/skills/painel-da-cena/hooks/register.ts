// Painel da cena.
//
// Um painel ao lado da conversa com a cena atual (onde, quando, quem, o que
// está em jogo, perigos, relógios) e o estado da personagem de quem joga, com
// uma barra pra cada "NOME a/b" da linha de vida da ficha. O comando /cena
// mostra o mesmo resumo como texto, pra onde o painel não aparece (celular).
//
// Lê só notas públicas: a `Cena atual.md` modificada por último em
// `Campanhas/<saga>/<campanha>/` e as notas de `Campanhas/<saga>/Personagens/`.
// Nunca abre nada dentro de `Segredos/`.

import type { EngineInterface, Register } from 'claude-code'
import { barraTexto, corDaBarra, frontmatter, lerCena, lerPersonagem, resumo } from './ler'
import { barrasAlt, barrasSvg } from './desenho'
import type { Cena, Personagem } from './ler'

const PAINEL = 'painel-da-cena'
const TITULO = 'Cena'

// Tons pastel, os mesmos das barras (desenho.ts).
const CORAL = '#f2b8a0'
const MENTA = '#9fd8c2'
const PESSEGO = '#f7c98b'

let cena: Cena | undefined
let personagens: Personagem[] = []
let relogiosAbertos = false
// O modo escolhido no /cena. "widget" desenha a forma compacta mesmo quando o app
// não tem widget e abre o painel no lugar de sempre.
let compacto = false

const barras = (caminho: string) => caminho.replace(/\\/g, '/')

function seguro(caminho: string): string {
  if (/(^|\/)Segredos(\/|$)/.test(barras(caminho))) {
    throw new Error(`${PAINEL}: não abre a pasta de segredos`)
  }
  return caminho
}

// A raiz do vault: o mod mora em `<vault>/.claude/skills/<nome>/`.
function raizDoVault(raizDoMod: string, cwd: string): string {
  const raiz = barras(raizDoMod)
  const i = raiz.lastIndexOf('/.claude/skills/')
  return i >= 0 ? raiz.slice(0, i) : barras(cwd)
}

async function pastas($: EngineInterface, caminho: string) {
  const entradas = await $.fs.list(seguro(caminho))
  return entradas.filter(e => e.kind === 'dir' && !/^[._]/.test(e.name) && e.name !== 'Segredos')
}

async function carregar($: EngineInterface): Promise<void> {
  const raiz = raizDoVault($.plugin.root, await $.session.cwd())
  const campanhas = `${raiz}/Campanhas`
  if (!(await $.fs.exists(campanhas))) {
    cena = undefined
    personagens = []
    return
  }

  // A campanha ativa: a da `Cena atual.md` gravada por último.
  let achada: { saga: string; campanha: string; quando: number } | undefined
  for (const saga of await pastas($, campanhas)) {
    for (const campanha of await pastas($, `${campanhas}/${saga.name}`)) {
      const arquivos = await $.fs.list(seguro(`${campanhas}/${saga.name}/${campanha.name}`))
      const nota = arquivos.find(a => a.name === 'Cena atual.md' && a.kind === 'file')
      if (nota && (achada === undefined || nota.mtimeMs > achada.quando)) {
        achada = { saga: saga.name, campanha: campanha.name, quando: nota.mtimeMs }
      }
    }
  }
  if (achada === undefined) {
    cena = undefined
    personagens = []
    return
  }

  const pastaDaSaga = `${campanhas}/${achada.saga}`
  cena = lerCena(await $.fs.read(seguro(`${pastaDaSaga}/${achada.campanha}/Cena atual.md`)), achada.campanha)

  // As personagens vivas de quem joga. Primeiro as desta campanha; se nenhuma
  // disser a campanha no frontmatter, todas as vivas da saga.
  const pastaDasPersonagens = `${pastaDaSaga}/Personagens`
  const todas: { personagem: Personagem; daCampanha: boolean }[] = []
  if (await $.fs.exists(pastaDasPersonagens)) {
    for (const arquivo of await $.fs.list(seguro(pastaDasPersonagens))) {
      if (arquivo.kind !== 'file' || !arquivo.name.endsWith('.md')) continue
      const texto = await $.fs.read(seguro(`${pastaDasPersonagens}/${arquivo.name}`))
      const campos = frontmatter(texto)
      if (/^mort/i.test(campos.status ?? '')) continue
      const daCampanha = [campos.campanha, campos.campanhas].some(v => (v ?? '').includes(achada.campanha))
      todas.push({ personagem: lerPersonagem(texto, arquivo.name), daCampanha })
    }
  }
  const daCampanha = todas.filter(t => t.daCampanha)
  personagens = (daCampanha.length > 0 ? daCampanha : todas).map(t => t.personagem)
}

async function atualizar($: EngineInterface): Promise<void> {
  try {
    await carregar($)
  } catch {
    // Fica o que estava: o painel nunca atrapalha o jogo.
  }
  $.ui.invalidate('ui.render')
}

// Onde o painel abre, escolhido com `/cena painel` ou `/cena widget` e guardado
// entre sessões. O app só lê o pedido de widget quando mostra o painel pela
// primeira vez, então trocar fecha e abre de novo.
type Lugar = 'painel' | 'widget'

async function lugarSalvo($: EngineInterface): Promise<Lugar> {
  return (await $.store.get('lugar')) === 'widget' ? 'widget' : 'painel'
}

async function abrir($: EngineInterface, reabrir: boolean): Promise<void> {
  const lugar = await lugarSalvo($)
  compacto = lugar === 'widget'
  $.ui.invalidate('ui.render')
  if (reabrir) await $.ui.close({ id: PAINEL })
  await $.ui.open(lugar === 'widget' ? { id: PAINEL, title: TITULO, placement: 'widget' } : { id: PAINEL, title: TITULO })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)
    await $.command.register({
      name: 'cena',
      description: 'Mostra a cena atual e o estado da personagem. "/cena painel" ou "/cena widget" escolhe como o painel abre.',
    })
    await atualizar($)
    void abrir($, false).catch(() => {})
    return resultado
  })

  on('command.run', { command: 'cena' }, async ($, e) => {
    const pedido = e.args.trim().toLowerCase()
    if (pedido === 'painel' || pedido === 'widget') {
      await $.store.set('lugar', pedido)
      await abrir($, true).catch(() => {})
      return {
        text:
          pedido === 'widget'
            ? 'Painel da cena: agora abre como widget, a forma pequena. Onde ele fica, quem decide é o app; dá pra arrastar.'
            : 'Painel da cena: agora abre como painel, ao lado da conversa.',
      }
    }
    await atualizar($)
    void abrir($, false).catch(() => {})
    return { text: resumo(cena, personagens) }
  })

  // No fim de cada resposta do mestre.
  on('turn.complete', async ($, e, next) => {
    const resultado = await next(e)
    if (!e.agentId) await atualizar($)
    return resultado
  })

  // Assim que a ficha ou a cena é gravada, sem esperar o fim da resposta.
  on('tool.call', async ($, e, next) => {
    const resultado = await next(e)
    if ((e.tool === 'Edit' || e.tool === 'Write') && /(Cena atual\.md$|\/Personagens\/)/.test(barras(e.file_path))) {
      await atualizar($)
    }
    return resultado
    // Erro do mod não derruba a chamada: ela segue como veio.
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PAINEL }, ($, e) => {
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const Svg = 'Svg' in elementos ? elementos.Svg : undefined

    if (cena === undefined) {
      return Text({ dimColor: true, children: 'Nenhuma Cena atual.md em Campanhas/.' })
    }
    const atual = cena

    // O terminal não desenha SVG: lá ficam as barras de texto.
    if (e.surface === 'terminal' || Svg === undefined) {
      return Box({
        flexDirection: 'column',
        paddingX: 1,
        children: [
          Text({ bold: true, children: `Cena · ${atual.campanha}` }),
          ...(atual.onde ? [Text({ children: `📍 ${atual.onde}` })] : []),
          ...(atual.quando ? [Text({ children: `🕐 ${atual.quando}` })] : []),
          ...(atual.quem ? [Text({ children: `👥 ${atual.quem}` })] : []),
          ...personagens.flatMap((p, i) => [
            Text({ bold: true, children: p.nome }),
            ...p.barras.map((b, j) =>
              Box({
                key: `barra-${i}-${j}`,
                flexDirection: 'row',
                gap: 1,
                children: [
                  Text({ children: b.nome.padEnd(4) }),
                  Text({ color: corDaBarra(b), children: barraTexto(b) }),
                  Text({ children: `${b.atual}/${b.maximo}` }),
                ],
              }),
            ),
          ]),
          ...(atual.emJogo ? [Text({ children: `Em jogo: ${atual.emJogo}` })] : []),
          ...(atual.perigos ? [Text({ children: `Perigos: ${atual.perigos}` })] : []),
          ...(atual.relogios.length > 0 ? [Text({ dimColor: true, children: `⏳ ${atual.relogios.length} relógios (/cena lista)` })] : []),
        ],
      })
    }

    const rodapeDa = (p: Personagem) =>
      [...p.outros, p.condicoes && !/^nenhuma/i.test(p.condicoes) ? p.condicoes : undefined, p.recursos].filter(Boolean).join(' · ')

    const semPerigo = (texto: string | undefined) => texto === undefined || /^nenhum/i.test(texto)

    // Compacto: a forma pequena, pra ler de relance. Vale quando o app abriu
    // como widget (lá os cliques podem não chegar) ou quando quem joga escolheu
    // "/cena widget".
    if (e.props.placement === 'widget' || compacto) {
      return Box({
        flexDirection: 'column',
        gap: 1,
        paddingX: 1,
        children: [
          Box({
            key: 'topo',
            flexDirection: 'row',
            justifyContent: 'space-between',
            children: [
              Text({ bold: true, color: CORAL, children: atual.campanha }),
              ...(atual.quando ? [Text({ dimColor: true, wrap: 'truncate-end', children: atual.quando.replace(/\.$/, '') })] : []),
            ],
          }),
          ...(atual.onde ? [Text({ wrap: 'truncate-end', children: `📍 ${atual.onde}` })] : []),
          ...personagens.map((p, i) =>
            Box({
              key: `ficha-${i}`,
              flexDirection: 'column',
              children: [Svg({ source: barrasSvg(p.barras, true), alt: `${p.nome}: ${barrasAlt(p.barras)}` })],
            }),
          ),
          Text({
            dimColor: true,
            wrap: 'truncate-end',
            children: [
              semPerigo(atual.perigos) ? 'Sem perigo à vista' : `⚠ ${atual.perigos}`,
              atual.relogios.length > 0 ? `⏳ ${atual.relogios.length}` : '',
            ].filter(Boolean).join('  ·  '),
          }),
        ],
      })
    }

    const rotulo = (texto: string) => Text({ dimColor: true, bold: true, children: texto.toUpperCase() })
    const campo = (key: string, icone: string, texto: string | undefined) =>
      texto === undefined
        ? []
        : [Box({ key, flexDirection: 'row', gap: 1, children: [Text({ children: icone }), Text({ children: texto })] })]

    const relogios = atual.relogios.length === 0 ? [] : [
      Button({
        key: 'relogios',
        hotkey: 'r',
        label: `⏳  ${atual.relogios.length} relógios correndo  ${relogiosAbertos ? '▾' : '▸'}`,
        onPress: () => {
          relogiosAbertos = !relogiosAbertos
          $.ui.invalidate('ui.render')
        },
      }),
      ...(relogiosAbertos
        ? [
            Box({
              key: 'lista-relogios',
              flexDirection: 'column',
              gap: 1,
              paddingLeft: 1,
              children: atual.relogios.map((r, i) =>
                Box({ key: `relogio-${i}`, flexDirection: 'row', gap: 1, children: [Text({ color: CORAL, children: '◆' }), Text({ children: r })] }),
              ),
            }),
          ]
        : []),
    ]

    const CARTAO = { flexDirection: 'column', gap: 1, borderStyle: 'round', borderColor: 'inactive', paddingX: 2, paddingY: 1 } as const

    return Box({
      flexDirection: 'column',
      gap: 1,
      paddingX: 1,
      children: [
        Box({
          key: 'cabecalho',
          flexDirection: 'column',
          children: [rotulo('Cena atual'), Text({ bold: true, color: CORAL, children: atual.campanha })],
        }),
        Box({ key: 'cena', ...CARTAO, children: [...campo('onde', '📍', atual.onde), ...campo('quando', '🕐', atual.quando), ...campo('quem', '👥', atual.quem)] }),
        ...personagens.map((p, i) =>
          Box({
            key: `ficha-${i}`,
            ...CARTAO,
            children: [
              Box({
                key: 'nome',
                flexDirection: 'row',
                justifyContent: 'space-between',
                children: [Text({ bold: true, children: p.nome }), ...(rodapeDa(p) ? [Text({ dimColor: true, children: rodapeDa(p) })] : [])],
              }),
              ...(p.barras.length > 0 ? [Svg({ source: barrasSvg(p.barras), alt: `${p.nome}: ${barrasAlt(p.barras)}` })] : []),
            ],
          }),
        ),
        Box({
          key: 'situacao',
          ...CARTAO,
          children: [
            ...(atual.emJogo ? [Box({ key: 'jogo', flexDirection: 'column', children: [rotulo('Em jogo'), Text({ children: atual.emJogo })] })] : []),
            ...(atual.perigos
              ? [
                  Box({
                    key: 'perigos',
                    flexDirection: 'column',
                    children: [rotulo('Perigos'), Text({ color: semPerigo(atual.perigos) ? MENTA : PESSEGO, children: atual.perigos })],
                  }),
                ]
              : []),
            ...relogios,
          ],
        }),
      ],
    })
  })
}
