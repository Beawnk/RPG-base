// Painel da cena.
//
// Um painel ao lado da conversa com a cena atual (onde, quando, quem, o que
// está em jogo, perigos, relógios) e o estado da personagem de quem joga, com
// uma barra pra cada "NOME a/b" da linha de vida da ficha. O comando /cena
// mostra o mesmo resumo como texto, pra onde o painel não aparece (celular).
//
// No fim do painel, os retratos: a imagem do lugar e a foto de quem está junto da
// personagem, tiradas de `Visual/`. `/cena fotos` manda os arquivos na conversa.
//
// Lê só notas públicas: a `Cena atual.md` modificada por último em
// `Campanhas/<saga>/<campanha>/`, as notas de `Campanhas/<saga>/Personagens/` e
// as de quem e de onde a cena cita. Nunca abre nada dentro de `Segredos/`.
//
// `/reflect <nome>` mostra o bloco Agora da nota pública de uma entidade da saga,
// só na tela: a resposta não vai pro modelo.

import type { EngineInterface, Register } from 'claude-code'
import { barraTexto, corDaBarra, frontmatter, lerCena, lerPersonagem, resumo } from './ler'
import { barrasAlt, barrasSvg } from './desenho'
import type { Cena, Personagem } from './ler'
import { lerPedido, listar, mostrar, PASTAS, responder } from './reflect'
import type { Nota } from './reflect'
import {
  curto, ENCOLHER, faixaSvg, fotoDe, imagemDoLugar, inteiraSvg, LADO, LARGURA_DO_LUGAR, lugarDaCena, MAXIMO, mimeDe, plantaSvg, presentes, retratoSvg,
} from './retratos'
import type { Faixa, Foto, Ligacao } from './retratos'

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

// Os retratos da cena atual, já desenhados, e os arquivos de onde saíram.
type Retrato = { nome: string; arquivo: string | undefined; svg: string }
let retratos: Retrato[] = []
let faixa: (Faixa & { nome: string; arquivo: string }) | undefined
// Começa com "(OOC" pra não contar como vez de jogo.
const PEDIDO_DE_FOTOS = '(OOC, /cena fotos) Mande com SendUserFile, numa chamada só, sem abrir as imagens, avançar a cena nem comentar (sem a ferramenta, diga só os caminhos):'
const ESPERA_MS = 400
// O que foi desenhado por último: sem mudança, não refaz.
let chaveDosRetratos = ''
// Só o pedido mais novo desenha: a cena pode mudar enquanto uma foto encolhe.
let vezDosRetratos = 0
// As fotos já encolhidas, por "arquivo|data|largura".
const encolhidas = new Map<string, Foto>()
const POR_LINHA = 3

// A imagem aberta maior, num painel à parte.
const IMAGEM = 'painel-da-cena-imagem'
let aberta: { nome: string; arquivo: string; desenho: Faixa | undefined } | undefined
// Da maior pra menor: fica a primeira que cabe num SVG.
const LARGURAS_DA_ABERTA = [900, 700, 500]
const LARGURA_NA_TELA = 760
// O dobro do tamanho na tela, pra ficar nítida em tela de alta definição.
const LARGURA_DA_FOTO = LADO * 2
const LARGURA_DA_FAIXA = LARGURA_DO_LUGAR + 160
// Sem o Windows pra encolher, só entra a foto que já cabe.
const CABE = Math.floor((MAXIMO * 3) / 4)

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

// Os arquivos de `Visual/`, pelo nome.
type Arquivo = { caminho: string; mtimeMs: number; size: number }

async function arquivosDeVisual($: EngineInterface, pasta: string, saida = new Map<string, Arquivo>()): Promise<Map<string, Arquivo>> {
  for (const e of await $.fs.list(seguro(pasta))) {
    if (e.name.startsWith('.')) continue
    if (e.kind === 'dir') await arquivosDeVisual($, `${pasta}/${e.name}`, saida)
    else if (e.kind === 'file' && !saida.has(e.name)) saida.set(e.name, { caminho: `${pasta}/${e.name}`, mtimeMs: e.mtimeMs, size: e.size })
  }
  return saida
}

async function notaDaSaga($: EngineInterface, saga: string, nota: string, onde: readonly string[]): Promise<string | undefined> {
  for (const pasta of onde) {
    const caminho = seguro(`${saga}/${pasta}/${nota}.md`)
    if (await $.fs.exists(caminho)) return String(await $.fs.read(caminho))
  }
  return undefined
}

const emBase64 = (bytes: unknown): string | undefined => {
  if (typeof bytes === 'object' && bytes !== null && typeof (bytes as { base64?: unknown }).base64 === 'string') return (bytes as { base64: string }).base64
  if (!(bytes instanceof Uint8Array)) return undefined
  let cru = ''
  for (const b of bytes) cru += String.fromCharCode(b)
  return btoa(cru)
}

// As fotos pedidas, encolhidas: da memória, do que ficou guardado ou feitas agora.
async function encolher($: EngineInterface, pedidas: readonly { arquivo: Arquivo; largura: number }[]): Promise<Map<string, Foto>> {
  const saida = new Map<string, Foto>()
  const faltam: typeof pedidas[number][] = []
  const chave = (p: { arquivo: Arquivo; largura: number }) => `foto:${p.arquivo.caminho}|${p.arquivo.mtimeMs}|${p.largura}`
  for (const p of pedidas) {
    const guardada = encolhidas.get(chave(p)) ?? ((await $.store.get(chave(p)).catch(() => undefined)) as Foto | undefined)
    if (guardada?.base64 !== undefined) {
      encolhidas.set(chave(p), guardada)
      saida.set(p.arquivo.caminho, guardada)
    } else faltam.push(p)
  }
  if (faltam.length === 0) return saida

  let linhas: string[] = []
  try {
    const r = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', ENCOLHER], {
      env: { RETRATOS: faltam.map(p => `${p.largura}|${p.arquivo.caminho}`).join('\n') },
      timeoutMs: 20_000,
    })
    linhas = r.stdout.split(/\r?\n/)
  } catch {
    // Sem PowerShell (outro sistema): fica a foto que já cabe.
  }
  for (const [i, p] of faltam.entries()) {
    const linha = linhas[i]?.trim() ?? ''
    let foto: Foto | undefined
    if (/^[A-Za-z0-9+/]{100,}=*$/.test(linha) && linha.length < MAXIMO) foto = { mime: 'image/jpeg', base64: linha }
    else if (p.arquivo.size <= CABE) {
      const base64 = emBase64(await $.fs.read(seguro(p.arquivo.caminho), { as: 'bytes' }).catch(() => undefined))
      if (base64 !== undefined) foto = { mime: mimeDe(p.arquivo.caminho), base64 }
    }
    if (foto === undefined) continue
    encolhidas.set(chave(p), foto)
    saida.set(p.arquivo.caminho, foto)
    await $.store.set(chave(p), foto).catch(() => undefined)
  }
  return saida
}

// Quem está na cena e onde, e a imagem de cada um.
async function carregarRetratos($: EngineInterface, raiz: string, saga: string, texto: string): Promise<void> {
  const vez = ++vezDosRetratos
  const visual = `${raiz}/Visual`
  const arquivos = (await $.fs.exists(visual)) ? await arquivosDeVisual($, visual) : new Map<string, Arquivo>()
  const nomes = [...arquivos.keys()]

  const pessoas: { l: Ligacao; arquivo: Arquivo | undefined }[] = []
  for (const l of presentes(texto)) {
    const nota = await notaDaSaga($, saga, l.nota, ['Personagens', 'NPCs'])
    if (nota === undefined) continue
    const foto = fotoDe(l.nota, nota, nomes)
    pessoas.push({ l, arquivo: foto === undefined ? undefined : arquivos.get(foto) })
  }
  const onde = lugarDaCena(texto)
  const notaDoLugar = onde === undefined ? undefined : await notaDaSaga($, saga, onde.nota, ['Lugares'])
  const imagem = notaDoLugar === undefined ? undefined : arquivos.get(imagemDoLugar(notaDoLugar, nomes) ?? '')

  const chave = JSON.stringify([pessoas.map(p => [p.l.nome, p.arquivo?.caminho, p.arquivo?.mtimeMs]), onde?.nota, imagem?.caminho, imagem?.mtimeMs])
  if (chave === chaveDosRetratos) return

  const ehPlanta = imagem !== undefined && /\.svg$/i.test(imagem.caminho)
  const fotos = await encolher($, [
    ...pessoas.flatMap(p => (p.arquivo === undefined || /\.svg$/i.test(p.arquivo.caminho) ? [] : [{ arquivo: p.arquivo, largura: LARGURA_DA_FOTO }])),
    ...(imagem === undefined || ehPlanta ? [] : [{ arquivo: imagem, largura: LARGURA_DA_FAIXA }]),
  ])

  const foto = imagem === undefined ? undefined : fotos.get(imagem.caminho)
  const planta = ehPlanta ? plantaSvg(String(await $.fs.read(seguro(imagem.caminho)))) : undefined
  if (vez !== vezDosRetratos) return
  retratos = pessoas.map((p, i) => ({
    nome: p.l.nome,
    arquivo: p.arquivo?.caminho,
    svg: retratoSvg(p.l.nome, p.arquivo === undefined ? undefined : fotos.get(p.arquivo.caminho), i),
  }))
  faixa = undefined
  if (imagem !== undefined && onde !== undefined) {
    const desenho = planta ?? (foto === undefined ? undefined : faixaSvg(foto))
    if (desenho !== undefined) faixa = { ...desenho, nome: onde.nome, arquivo: imagem.caminho }
  }
  chaveDosRetratos = chave
  $.ui.invalidate('ui.render')
}

// Abre uma imagem maior, num painel ao lado.
async function abrirImagem($: EngineInterface, nome: string, caminho: string): Promise<void> {
  aberta = { nome, arquivo: caminho, desenho: undefined }
  await $.ui.open({ id: IMAGEM, title: nome })
  $.ui.invalidate('ui.render')
  let desenho: Faixa | undefined
  if (/\.svg$/i.test(caminho)) desenho = plantaSvg(String(await $.fs.read(seguro(caminho))), LARGURA_NA_TELA)
  else {
    const pasta = caminho.slice(0, caminho.lastIndexOf('/'))
    const e = (await $.fs.list(seguro(pasta))).find(a => a.name === caminho.slice(pasta.length + 1))
    if (e !== undefined) {
      for (const largura of LARGURAS_DA_ABERTA) {
        const foto = (await encolher($, [{ arquivo: { caminho, mtimeMs: e.mtimeMs, size: e.size }, largura }])).get(caminho)
        desenho = foto === undefined ? undefined : inteiraSvg(foto, LARGURA_NA_TELA)
        if (desenho !== undefined) break
      }
    }
  }
  if (aberta?.arquivo !== caminho) return
  aberta = { nome, arquivo: caminho, desenho }
  $.ui.invalidate('ui.render')
}

// No programa de imagens do computador, com zoom. O caminho vai por variável,
// nunca no texto do comando.
async function abrirForaDoApp($: EngineInterface, caminho: string): Promise<void> {
  await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', 'Invoke-Item -LiteralPath $env:IMAGEM'], {
    env: { IMAGEM: seguro(caminho) },
    timeoutMs: 10_000,
  })
}

// A campanha ativa: a da `Cena atual.md` gravada por último.
type Ativa = { saga: string; campanha: string; quando: number }

async function campanhaAtiva($: EngineInterface, campanhas: string): Promise<Ativa | undefined> {
  if (!(await $.fs.exists(campanhas))) return undefined
  let achada: Ativa | undefined
  for (const saga of await pastas($, campanhas)) {
    for (const campanha of await pastas($, `${campanhas}/${saga.name}`)) {
      const arquivos = await $.fs.list(seguro(`${campanhas}/${saga.name}/${campanha.name}`))
      const nota = arquivos.find(a => a.name === 'Cena atual.md' && a.kind === 'file')
      if (nota && (achada === undefined || nota.mtimeMs > achada.quando)) {
        achada = { saga: saga.name, campanha: campanha.name, quando: nota.mtimeMs }
      }
    }
  }
  return achada
}

// As notas públicas de entidade da saga.
async function notasDe($: EngineInterface, saga: string): Promise<Nota[]> {
  const saida: Nota[] = []
  const ler = async (caminho: string, pasta: string): Promise<void> => {
    for (const e of await $.fs.list(seguro(caminho))) {
      if (/^[._]/.test(e.name)) continue
      if (e.kind === 'dir' && e.name !== 'Segredos') await ler(`${caminho}/${e.name}`, pasta)
      else if (e.kind === 'file' && e.name.endsWith('.md')) saida.push({ nome: e.name.slice(0, -3).normalize('NFC'), pasta, caminho: `${caminho}/${e.name}` })
    }
  }
  for (const pasta of PASTAS) if (await $.fs.exists(`${saga}/${pasta}`)) await ler(`${saga}/${pasta}`, pasta)
  return saida.sort((a, b) => a.nome.localeCompare(b.nome))
}

async function reflect($: EngineInterface, args: string): Promise<string> {
  const campanhas = `${raizDoVault($.plugin.root, await $.session.cwd())}/Campanhas`
  const ativa = await campanhaAtiva($, campanhas)
  if (ativa === undefined) return 'Nenhuma `Cena atual.md` encontrada em `Campanhas/`.'
  const saga = `${campanhas}/${ativa.saga}`
  const notas = await notasDe($, saga)
  const { nome, tudo } = lerPedido(args)
  if (nome === '') {
    const texto = String(await $.fs.read(seguro(`${saga}/${ativa.campanha}/Cena atual.md`)))
    return listar(notas, presentes(texto).map(l => l.nome))
  }
  const achada = responder(nome, notas)
  return typeof achada === 'string' ? achada : mostrar(achada, String(await $.fs.read(seguro(achada.caminho))), tudo)
}

async function carregar($: EngineInterface): Promise<void> {
  const raiz = raizDoVault($.plugin.root, await $.session.cwd())
  const campanhas = `${raiz}/Campanhas`
  const achada = await campanhaAtiva($, campanhas)
  if (achada === undefined) {
    cena = undefined
    personagens = []
    return
  }

  const pastaDaSaga = `${campanhas}/${achada.saga}`
  const texto = await $.fs.read(seguro(`${pastaDaSaga}/${achada.campanha}/Cena atual.md`))
  cena = lerCena(texto, achada.campanha)
  // Encolher foto demora: os retratos entram quando ficam prontos.
  void carregarRetratos($, raiz, pastaDaSaga, texto).catch(() => undefined)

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
      description: 'Mostra a cena atual e o estado da personagem. "/cena fotos" pede as imagens ao mestre; "/cena painel" ou "/cena widget" escolhe como o painel abre.',
    })
    await $.command.register({
      name: 'reflect',
      description: 'Mostra o que vale hoje na nota pública de um NPC, lugar, item ou facção. "/reflect nome tudo" mostra o bloco Agora inteiro.',
    })
    await atualizar($)
    void abrir($, false).catch(() => {})
    return resultado
  })

  // Só pra quem joga: a resposta aparece na tela e não vai pro modelo.
  on('command.run', { command: 'reflect' }, async ($, e) => ({ text: await reflect($, e.args), isTextDisplayOnly: true as const }))

  on('command.run', { command: 'cena' }, async ($, e) => {
    const pedido = e.args.trim().toLowerCase()
    if (pedido === 'fotos') {
      const files = [...new Set([...(faixa === undefined ? [] : [faixa.arquivo]), ...retratos.flatMap(r => (r.arquivo === undefined ? [] : [r.arquivo]))])]
      if (files.length === 0) return { text: 'Ninguém na cena tem imagem em `Visual/`.' }
      // Um comando não manda arquivo nem pede nada ao modelo enquanto roda: o
      // pedido ao mestre sai logo depois, por um temporizador.
      const text = `${PEDIDO_DE_FOTOS} ${files.map(f => f.slice(f.indexOf('/Visual/') + 1)).join(' ; ')}`
      $.clock.after(ESPERA_MS, () => {
        void $.prompt.submit({ text }).catch(erro => {
          void $.ui.toast(`Não consegui pedir as fotos: ${String(erro).slice(0, 120)}`)
        })
      })
      return { text: `Fotos da cena (${files.length}): pedidas ao mestre.` }
    }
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

  on('ui.render', { component: 'Pane', requestId: IMAGEM }, ($, e) => {
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const Svg = 'Svg' in elementos ? elementos.Svg : undefined
    const atual = aberta
    if (atual === undefined) return Text({ dimColor: true, children: 'Nenhuma imagem aberta.' })
    return Box({
      flexDirection: 'column',
      gap: 1,
      paddingX: 1,
      children: [
        Button({ key: 'fora', label: 'Abrir fora do app (com zoom)', onPress: () => void abrirForaDoApp($, atual.arquivo).catch(() => undefined) }),
        atual.desenho === undefined || Svg === undefined
          ? Text({ dimColor: true, children: Svg === undefined ? 'Aqui não dá pra desenhar imagem.' : 'Abrindo a imagem. Se ela não aparecer, abra fora do app.' })
          : Svg({ source: atual.desenho.source, alt: `Imagem: ${atual.nome}`, width: atual.desenho.width, height: atual.desenho.height }),
      ],
    })
  })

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

    // Imagem não recebe clique; o nome embaixo dela, sim.
    const ampliar = (key: string, label: string, nome: string, arquivo: string) =>
      Button({ key, label, plain: true, onPress: () => void abrirImagem($, nome, arquivo).catch(() => undefined) })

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
        ...(faixa === undefined ? [] : [Box({ key: 'lugar', flexDirection: 'column', children: [
          Svg({ source: faixa.source, alt: `Imagem: ${faixa.nome}`, width: faixa.width, height: faixa.height }),
          ampliar('lugar-maior', `🔍 ${faixa.nome}`, faixa.nome, faixa.arquivo),
        ] })]),
        ...Array.from({ length: Math.ceil(retratos.length / POR_LINHA) }, (_, n) =>
          Box({
            key: `retratos-${n}`,
            flexDirection: 'row',
            gap: 1,
            children: retratos
              .slice(n * POR_LINHA, (n + 1) * POR_LINHA)
              .map((r, i) => Box({ key: `retrato-${n}-${i}`, flexDirection: 'column', children: [
                Svg({ source: r.svg, alt: r.arquivo === undefined ? r.nome : `Retrato: ${r.nome}`, width: LADO, height: LADO }),
                r.arquivo === undefined
                  ? Text({ dimColor: true, children: curto(r.nome, 14) })
                  : ampliar(`maior-${n}-${i}`, curto(r.nome, 14), r.nome, r.arquivo),
              ] })),
          }),
        ),
      ],
    })
  })
}
