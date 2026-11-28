// O cartão de uma rolagem, em SVG, pro app (o celular pelo Remote Control e o
// terminal não desenham SVG). Mesmos tons pastel e fontes do painel da cena:
// a fonte de máquina de escrever em todo o texto.
// Dado mantido: preenchido; descartado: só o contorno. Total grande à direita.
// Não sabe da dificuldade: o script não sabe, e numa dificuldade secreta o
// cartão não pode dizer se passou.

import type { Rolagem } from './rolagem'

const MAQUINA = "'Courier New', Courier, monospace"
const TEXTO = '#9aa0a8'
const ESCURO = '#3a3340'
const CORAL = '#f2b8a0'
const OURO = '#f7c98b'
const CONTORNO = 'rgba(154,160,168,0.55)'
const PALETA: readonly (readonly [string, string])[] = [
  ['#fbd3dc', '#f4a7b9'],
  ['#e2d8fa', '#bfaef2'],
  ['#c9eee5', '#94d8c8'],
  ['#d3e4fa', '#a3c4f3'],
  ['#fde6bf', '#f7c98b'],
]

const LARGURA = 380
const LADO = 30
const VAO = 6
const MAX_DADOS = 6
// Onde fica o "=", antes do total alinhado à direita.
const X_IGUAL = LARGURA - 72

const escapar = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

// Quais dados contam: o maior (ou o menor) uma vez só; na soma, todos.
function mantidos(dados: readonly number[], como: 'maior' | 'menor' | 'soma'): boolean[] {
  if (como === 'soma') return dados.map(() => true)
  const alvo = como === 'maior' ? Math.max(...dados) : Math.min(...dados)
  let achou = false
  return dados.map(d => {
    if (!achou && d === alvo) {
      achou = true
      return true
    }
    return false
  })
}

export function cartaoSvg(rolagem: Rolagem): string {
  const corpo: string[] = []
  const defs: string[] = []
  let y = 0

  if (rolagem.rotulo !== '') {
    corpo.push(
      `<text x="0" y="14" font-family="${MAQUINA}" font-size="12" font-weight="700" letter-spacing="1" fill="${TEXTO}">${escapar(rolagem.rotulo.toUpperCase())}</text>`,
    )
    y = 24
  }

  rolagem.linhas.forEach((l, i) => {
    const [claro, escuro] = PALETA[i % PALETA.length] ?? ['#e2e8f0', '#cbd5e1']
    defs.push(
      `<linearGradient id="d${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${claro}"/><stop offset="1" stop-color="${escuro}"/></linearGradient>`,
    )

    // Linha 1: a expressão e como o total saiu.
    const mod = l.modificador === 0 ? '' : ` ${l.modificador > 0 ? '+' : '−'} ${Math.abs(l.modificador)}`
    corpo.push(
      `<text x="0" y="${y + 12}" font-family="${MAQUINA}" font-size="11" fill="${TEXTO}">${escapar(l.expressao)}  ·  ${l.como} ${l.base}${mod}</text>`,
    )

    // Linha 2: os dados e o total.
    const topo = y + 20
    const marcas = mantidos(l.dados, l.como)
    l.dados.slice(0, MAX_DADOS).forEach((d, k) => {
      const x = k * (LADO + VAO)
      const conta = marcas[k] ?? false
      corpo.push(
        conta
          ? `<rect x="${x}" y="${topo}" width="${LADO}" height="${LADO}" rx="7" fill="url(#d${i})"/>`
          : `<rect x="${x + 0.75}" y="${topo + 0.75}" width="${LADO - 1.5}" height="${LADO - 1.5}" rx="7" fill="none" stroke="${CONTORNO}" stroke-width="1.5" stroke-dasharray="3 2"/>`,
        `<text x="${x + LADO / 2}" y="${topo + LADO / 2 + 1}" text-anchor="middle" dominant-baseline="central" font-family="${MAQUINA}" font-size="14" font-weight="700" fill="${conta ? ESCURO : TEXTO}">${d}</text>`,
      )
    })
    let xFim = Math.min(l.dados.length, MAX_DADOS) * (LADO + VAO)
    if (l.dados.length > MAX_DADOS) {
      corpo.push(
        `<text x="${xFim}" y="${topo + LADO / 2}" dominant-baseline="central" font-family="${MAQUINA}" font-size="11" fill="${TEXTO}">+${l.dados.length - MAX_DADOS} dados</text>`,
      )
      xFim += 58
    }

    // A conta por extenso: o modificador depois dos dados, e o "=" antes do total.
    const meio = topo + LADO / 2 + 1
    if (l.modificador !== 0) {
      corpo.push(
        `<text x="${xFim + 4}" y="${meio}" dominant-baseline="central" font-family="${MAQUINA}" font-size="20" font-weight="700" fill="${TEXTO}">${l.modificador > 0 ? '+' : '−'}${Math.abs(l.modificador)}</text>`,
      )
    }
    corpo.push(
      `<text x="${X_IGUAL}" y="${meio}" text-anchor="middle" dominant-baseline="central" font-family="${MAQUINA}" font-size="20" font-weight="700" fill="${TEXTO}">=</text>`,
    )

    corpo.push(
      `<text x="${LARGURA}" y="${topo + LADO / 2 + 2}" text-anchor="end" dominant-baseline="central" font-family="${MAQUINA}" font-size="26" font-weight="700" fill="${l.natural20 ? OURO : CORAL}">${l.total}</text>`,
    )
    if (l.natural20) {
      corpo.push(
        `<text x="${LARGURA}" y="${topo + LADO + 12}" text-anchor="end" font-family="${MAQUINA}" font-size="10" font-weight="700" letter-spacing="1" fill="${OURO}">✦ 20 NATURAL</text>`,
      )
    }

    y = topo + LADO + (l.natural20 ? 22 : 14)
  })

  const altura = Math.max(1, y)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${altura}" viewBox="0 0 ${LARGURA} ${altura}">` +
    `<defs>${defs.join('')}</defs>${corpo.join('')}</svg>`
  )
}

export const cartaoAlt = (rolagem: Rolagem) =>
  [rolagem.rotulo, ...rolagem.linhas.map(l => `${l.expressao}: ${l.dados.join(', ')}, total ${l.total}`)].filter(Boolean).join('; ')
