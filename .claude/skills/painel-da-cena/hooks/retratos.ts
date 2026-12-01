// Os retratos do painel: quem está na cena, que imagem usar e o desenho. Só
// texto: quem abre os arquivos é o register.ts. Nada aqui sabe de saga, campanha
// ou sistema.

import { campo, limpar, primeiraFrase } from './ler'

export type Ligacao = { nota: string; nome: string }

const LINK = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g

// O nome da nota, sem pasta nem seção.
const notaDe = (alvo: string) => ((alvo.split('#')[0] ?? alvo).split('/').pop() ?? alvo).trim()

export function ligacoes(texto: string): Ligacao[] {
  return Array.from(texto.matchAll(LINK), m => ({ nota: notaDe(m[1]!), nome: (m[2] ?? notaDe(m[1]!)).trim() }))
}

// Os links da primeira frase de "Quem está presente": quem está junto da
// personagem. O resto do campo diz onde estão os outros.
export function presentes(cena: string): Ligacao[] {
  const valor = campo(cena, /^Quem está presente$/i)
  if (valor === undefined) return []
  const fim = primeiraFrase(limpar(valor)).length
  const vistos = new Set<string>()
  const saida: Ligacao[] = []
  for (const m of valor.matchAll(LINK)) {
    if (limpar(valor.slice(0, m.index + m[0].length)).length > fim) break
    const [l] = ligacoes(m[0])
    if (l === undefined || vistos.has(l.nota)) continue
    vistos.add(l.nota)
    saida.push(l)
  }
  return saida
}

export function lugarDaCena(cena: string): Ligacao | undefined {
  return ligacoes(campo(cena, /^Onde$/i) ?? '')[0]
}

const EH_IMAGEM = /\.(png|jpe?g|webp|svg)$/i

// As imagens embutidas numa nota, pelo nome do arquivo.
export function imagens(nota: string): string[] {
  return Array.from(nota.matchAll(/!\[\[([^\]|#]+)/g), m => notaDe(m[1]!)).filter(n => EH_IMAGEM.test(n))
}

// O topo da nota: antes da primeira seção.
const topo = (nota: string) => nota.split(/^## /m)[0] ?? ''

// A foto de uma pessoa: a de perfil, a de referência, ou a primeira do topo da
// nota. `existe` diz o arquivo com aquele nome em `Visual/`.
export function fotoDe(nome: string, nota: string, arquivos: readonly string[]): string | undefined {
  for (const tipo of ['perfil', 'ref 1']) {
    const achada = arquivos.find(a => a.startsWith(`${nome} - ${tipo}.`) && EH_IMAGEM.test(a))
    if (achada !== undefined) return achada
  }
  return imagens(topo(nota)).find(i => arquivos.includes(i))
}

// A imagem de um lugar: a primeira da nota, foto ou planta.
export const imagemDoLugar = (nota: string, arquivos: readonly string[]): string | undefined => imagens(nota).find(i => arquivos.includes(i))

export type Foto = { mime: string; base64: string }

// Cada SVG aceita 131.072 caracteres; com folga pro resto do desenho.
export const MAXIMO = 130_000

const MAQUINA = "'Courier New', Courier, monospace"
const FUNDOS = ['#f4a7b9', '#f7c98b', '#bfaef2', '#94d8c8', '#a3c4f3']
export const LADO = 100

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
export const curto = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n - 1)}…`)
const imagem = (f: Foto, largura: number, altura: number, encaixe: string, raio: number) =>
  `<defs><clipPath id="c"><rect width="${largura}" height="${altura}" rx="${raio}"/></clipPath></defs>` +
  `<image width="${largura}" height="${altura}" clip-path="url(#c)" preserveAspectRatio="${encaixe}" href="data:${f.mime};base64,${f.base64}"/>`

// O retrato de uma pessoa; sem foto, um círculo com a inicial. O nome é o botão
// embaixo, desenhado no register.ts: imagem não recebe clique.
export function retratoSvg(nome: string, foto: Foto | undefined, i: number): string {
  const usa = foto !== undefined && foto.base64.length < MAXIMO ? foto : undefined
  const corpo =
    usa !== undefined
      ? imagem(usa, LADO, LADO, 'xMidYMin slice', 10)
      : `<circle cx="${LADO / 2}" cy="${LADO / 2}" r="${LADO * 0.38}" fill="${FUNDOS[i % FUNDOS.length]}" fill-opacity="0.55"/>` +
        `<text x="${LADO / 2}" y="${LADO / 2}" text-anchor="middle" dominant-baseline="central" font-family="${MAQUINA}" font-size="${LADO * 0.36}" font-weight="700" fill="#4a4a52">${escapar((nome[0] ?? '?').toUpperCase())}</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${LADO}" height="${LADO}" viewBox="0 0 ${LADO} ${LADO}">${corpo}</svg>`
}

export const LARGURA_DO_LUGAR = 320
export type Faixa = { source: string; width: number; height: number }

// A foto do lugar, cortada em faixa.
export function faixaSvg(foto: Foto): Faixa | undefined {
  if (foto.base64.length >= MAXIMO) return undefined
  const height = 130
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA_DO_LUGAR}" height="${height}" viewBox="0 0 ${LARGURA_DO_LUGAR} ${height}">${imagem(foto, LARGURA_DO_LUGAR, height, 'xMidYMid slice', 10)}</svg>`,
    width: LARGURA_DO_LUGAR,
    height,
  }
}

// A planta do lugar já é um SVG: entra inteira, na proporção dela.
export function plantaSvg(svg: string, larguraNaTela = LARGURA_DO_LUGAR): Faixa | undefined {
  if (svg.length >= MAXIMO) return undefined
  const abre = /<svg\b[^>]*>/.exec(svg)?.[0]
  if (abre === undefined) return undefined
  const caixa = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(abre)
  const largura = Number(caixa?.[1] ?? /\bwidth="([\d.]+)/.exec(abre)?.[1])
  const altura = Number(caixa?.[2] ?? /\bheight="([\d.]+)/.exec(abre)?.[1])
  if (!(largura > 0) || !(altura > 0)) return undefined
  return { source: svg.slice(svg.indexOf(abre)), width: larguraNaTela, height: Math.round((larguraNaTela * altura) / largura) }
}

// A imagem aberta sozinha: inteira, na proporção dela.
export function inteiraSvg(foto: Foto, largura: number): Faixa | undefined {
  if (foto.base64.length >= MAXIMO) return undefined
  return {
    source: `<svg xmlns="http://www.w3.org/2000/svg" width="${largura}" height="${largura}" viewBox="0 0 ${largura} ${largura}"><image width="${largura}" height="${largura}" preserveAspectRatio="xMidYMid meet" href="data:${foto.mime};base64,${foto.base64}"/></svg>`,
    width: largura,
    height: largura,
  }
}

export const mimeDe = (arquivo: string): string => {
  const fim = arquivo.slice(arquivo.lastIndexOf('.') + 1).toLowerCase()
  return fim === 'png' ? 'image/png' : fim === 'webp' ? 'image/webp' : 'image/jpeg'
}

// Encolhe fotos com o que o Windows já tem (PowerShell e WIC), sem gravar nada:
// entra uma linha "largura|caminho" por foto, sai uma linha de base64 (JPEG) por
// foto, ou "-" se não deu.
export const ENCOLHER = [
  "$ErrorActionPreference='Stop'",
  'Add-Type -AssemblyName PresentationCore,WindowsBase',
  'foreach($l in ($env:RETRATOS -split [char]10)){',
  ' try{',
  "  $p=$l.Split('|',2)",
  '  $s=[IO.File]::OpenRead($p[1])',
  '  try{',
  '   $b=New-Object System.Windows.Media.Imaging.BitmapImage',
  "   $b.BeginInit(); $b.CacheOption='OnLoad'; $b.StreamSource=$s; $b.DecodePixelWidth=[int]$p[0]; $b.EndInit()",
  '   $e=New-Object System.Windows.Media.Imaging.JpegBitmapEncoder; $e.QualityLevel=82',
  '   $e.Frames.Add([System.Windows.Media.Imaging.BitmapFrame]::Create($b))',
  '   $m=New-Object IO.MemoryStream; $e.Save($m); [Console]::Out.WriteLine([Convert]::ToBase64String($m.ToArray()))',
  '  }finally{$s.Dispose()}',
  " }catch{[Console]::Out.WriteLine('-')}",
  '}',
].join('\n')
