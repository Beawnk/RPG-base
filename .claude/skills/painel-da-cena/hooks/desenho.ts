// As barras do painel em SVG, pro app e pro celular (o terminal não desenha
// SVG e fica com as barras de texto). Uma cor pastel por recurso, na ordem em
// que a ficha lista; segmentos quando o máximo é pequeno (até 12), barra
// contínua quando é grande. Máquina de escrever nos rótulos e letra de mão
// nos números, como numa ficha preenchida à mão.

import type { Barra } from './ler'

// [claro, escuro] de cada degradê, em tons pastel.
const PALETA: readonly (readonly [string, string])[] = [
  ['#fbd3dc', '#f4a7b9'], // rosa: o primeiro recurso, quase sempre a vida
  ['#fde6bf', '#f7c98b'], // pêssego
  ['#e2d8fa', '#bfaef2'], // lavanda
  ['#c9eee5', '#94d8c8'], // menta
  ['#d3e4fa', '#a3c4f3'], // azul bebê
]
const TEXTO = '#9aa0a8'
const TRILHO = 'rgba(154,160,168,0.18)'
const PERIGO = '#f08a8a'
const LARGURA = 320

// Máquina de escrever e letra de mão, como numa ficha preenchida à mão.
const MAQUINA = "'Courier New', Courier, monospace"
const MAO = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive"

const escapar = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const proporcao = (b: Barra) => (b.maximo > 0 ? Math.min(1, Math.max(0, b.atual / b.maximo)) : 0)

export function barrasSvg(barras: readonly Barra[], compacto = false): string {
  const linha = compacto ? 18 : 28
  const espessura = compacto ? 6 : 10
  const colunaRotulo = compacto ? 40 : 48
  const colunaValor = compacto ? 46 : 58
  const fonte = compacto ? 10 : 12
  const inicio = colunaRotulo
  const comprimento = LARGURA - colunaRotulo - colunaValor

  const defs: string[] = []
  const corpo: string[] = []

  barras.forEach((b, i) => {
    const [claro, escuro] = PALETA[i % PALETA.length] ?? ['#e2e8f0', '#cbd5e1']
    const meio = i * linha + linha / 2
    const y = meio - espessura / 2
    const baixo = proporcao(b) < 0.25

    defs.push(
      `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${inicio}" x2="${inicio + comprimento}" y1="0" y2="0">` +
        `<stop offset="0" stop-color="${escuro}"/><stop offset="1" stop-color="${claro}"/></linearGradient>`,
    )

    corpo.push(
      `<text x="0" y="${meio}" dominant-baseline="central" font-family="${MAQUINA}" font-size="${fonte}" font-weight="700" letter-spacing="1" fill="${TEXTO}">${escapar(b.nome.toUpperCase())}</text>`,
    )

    if (b.maximo > 0 && b.maximo <= 12) {
      const vao = compacto ? 2 : 3
      const largura = (comprimento - vao * (b.maximo - 1)) / b.maximo
      for (let k = 0; k < b.maximo; k++) {
        const cheio = k < b.atual
        corpo.push(
          `<rect x="${(inicio + k * (largura + vao)).toFixed(2)}" y="${y}" width="${largura.toFixed(2)}" height="${espessura}" rx="${Math.min(espessura / 2, 3)}" fill="${cheio ? `url(#g${i})` : TRILHO}"/>`,
        )
      }
    } else {
      const cheio = b.atual > 0 ? Math.max(espessura, comprimento * proporcao(b)) : 0
      corpo.push(`<rect x="${inicio}" y="${y}" width="${comprimento}" height="${espessura}" rx="${espessura / 2}" fill="${TRILHO}"/>`)
      if (cheio > 0) {
        corpo.push(`<rect x="${inicio}" y="${y}" width="${cheio.toFixed(2)}" height="${espessura}" rx="${espessura / 2}" fill="url(#g${i})"/>`)
      }
    }

    corpo.push(
      `<text x="${LARGURA}" y="${meio}" text-anchor="end" dominant-baseline="central" font-family="${MAO}" font-size="${fonte + 2}" fill="${baixo ? PERIGO : TEXTO}">${b.atual}/${b.maximo}</text>`,
    )
  })

  const altura = Math.max(1, barras.length * linha)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGURA}" height="${altura}" viewBox="0 0 ${LARGURA} ${altura}">` +
    `<defs>${defs.join('')}</defs>${corpo.join('')}</svg>`
  )
}

// O que a barra diz, pra quem não vê o desenho.
export const barrasAlt = (barras: readonly Barra[]) => barras.map(b => `${b.nome} ${b.atual} de ${b.maximo}`).join(', ')
