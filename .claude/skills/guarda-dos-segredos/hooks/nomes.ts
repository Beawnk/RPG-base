// Os nomes que só existem na pasta de segredos, sem nada do Claude Code: o que é
// um nome, o que é público e onde um nome secreto aparece num texto.
//
// Não sabe nada de nenhuma saga, campanha ou sistema, e não pergunta a modelo
// nenhum: decide pela maiúscula no meio da frase.

const PALAVRAS = /\p{L}+(?:[-'’]\p{L}+)*/gu
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e'])
const MINIMO = 3

const caixa = (s: string) => s.toLowerCase()
const comMaiuscula = (s: string) => /^\p{Lu}/u.test(s)

// Sem a marcação, que separa o nome da palavra de antes ("a **Fulana**").
export const limpar = (s: string): string => s.normalize('NFC').replace(/[*_`"“”[\]]/g, '')

// Pra procurar um nome composto: caixa baixa e um espaço só.
export const normal = (s: string): string => caixa(limpar(s)).replace(/\s+/g, ' ')

export function palavras(texto: string): Set<string> {
  return new Set(Array.from(limpar(texto).matchAll(PALAVRAS), m => caixa(m[0])))
}

export type Candidatos = { palavras: Set<string>; compostos: Set<string>; minusculas: Set<string> }

// Os nomes de um texto: palavra com maiúscula no meio da frase, e duas ou mais
// seguidas (com "de", "da"... no meio). Maiúscula em começo de frase, de item ou
// de título não conta: é só o começo.
export function candidatos(original: string): Candidatos {
  const texto = limpar(original)
  const achados = Array.from(texto.matchAll(PALAVRAS), m => ({ p: m[0], i: m.index, f: m.index + m[0].length }))
  const saida: Candidatos = { palavras: new Set(), compostos: new Set(), minusculas: new Set() }
  const entre = (a: number) => texto.slice(achados[a]!.f, achados[a + 1]!.i)
  for (const a of achados) if (/^\p{Ll}/u.test(a.p)) saida.minusculas.add(caixa(a.p))

  for (let i = 0; i < achados.length; ) {
    const a = achados[i]!
    if (!comMaiuscula(a.p)) {
      i++
      continue
    }
    const seq = [a.p]
    let j = i
    while (j + 1 < achados.length && entre(j) === ' ') {
      const seguinte = achados[j + 1]!.p
      if (comMaiuscula(seguinte)) {
        seq.push(seguinte)
        j++
      } else if (LIGACAO.has(seguinte) && j + 2 < achados.length && entre(j + 1) === ' ' && comMaiuscula(achados[j + 2]!.p)) {
        seq.push(seguinte, achados[j + 2]!.p)
        j += 2
      } else break
    }
    const noMeio = /\p{L},? $/u.test(texto.slice(Math.max(0, a.i - 3), a.i))
    const valem = noMeio ? seq : seq.slice(1)
    while (valem.length > 0 && !comMaiuscula(valem[0]!)) valem.shift()
    const nomes = valem.filter(comMaiuscula)
    for (const n of nomes) if (n.length >= MINIMO) saida.palavras.add(caixa(n))
    if (nomes.length >= 2) saida.compostos.add(caixa(valem.join(' ')))
    i = j + 1
  }
  return saida
}

export type Nota = { caminho: string; texto: string }
export type Lugar = { nome: string; linha: number; palavra: number }

// Um nome público continua público, mesmo que saia da nota depois. Por isso o
// que é público só cresce, e um nome avisado uma vez não é avisado de novo.
export class Nomes {
  private publicas = new Set<string>()
  private textos = new Map<string, string>()
  private segredos = new Map<string, Candidatos>()
  private soSecretas = new Set<string>()
  private soCompostos = new Set<string>()
  private compostosPublicos = new Set<string>()

  // As notas públicas e os arquivos de segredo que mudaram. Devolve, por nota
  // pública, os nomes que até aqui só existiam nos segredos e apareceram nela.
  atualizar(publicas: readonly Nota[], secretos: readonly Nota[], outrosNomes: readonly string[] = []): Map<string, Lugar[]> {
    const novos = new Map<string, Lugar[]>()
    for (const n of publicas) {
      const achados = this.procurar(n.texto)
      if (achados.length > 0) novos.set(n.caminho, achados)
    }
    for (const n of publicas) {
      for (const p of palavras(`${n.texto}\n${n.caminho}`)) this.publicas.add(p)
      this.textos.set(n.caminho, normal(`${n.texto}\n${n.caminho}`))
    }
    for (const nome of outrosNomes) for (const p of palavras(nome)) this.publicas.add(p)
    for (const n of secretos) this.segredos.set(n.caminho, candidatos(n.texto))
    this.recalcular()
    return novos
  }

  private recalcular(): void {
    const minusculas = new Set<string>()
    for (const c of this.segredos.values()) for (const p of c.minusculas) minusculas.add(p)
    this.soSecretas.clear()
    this.soCompostos.clear()
    for (const c of this.segredos.values()) {
      for (const p of c.palavras) if (!minusculas.has(p) && !this.publicas.has(p)) this.soSecretas.add(p)
      for (const f of c.compostos) {
        if (this.compostosPublicos.has(f)) continue
        if ([...this.textos.values()].some(t => t.includes(f))) this.compostosPublicos.add(f)
        else this.soCompostos.add(f)
      }
    }
  }

  // Onde aparece, num texto, um nome que só existe nos segredos: a linha e a
  // ordem da palavra nela, pra dizer ao mestre sem repetir o nome.
  procurar(original: string): Lugar[] {
    const saida: Lugar[] = []
    limpar(original).split('\n').forEach((texto, n) => {
      const achadas = Array.from(texto.matchAll(PALAVRAS), m => m[0])
      const postos = new Set<number>()
      achadas.forEach((p, k) => {
        if (comMaiuscula(p) && this.soSecretas.has(caixa(p))) {
          saida.push({ nome: caixa(p), linha: n + 1, palavra: k + 1 })
          postos.add(k)
        }
      })
      if (achadas.length < 2) return
      achadas.forEach((p, k) => {
        if (!comMaiuscula(p)) return
        const resto = caixa(achadas.slice(k, k + 8).join(' '))
        for (const f of this.soCompostos) {
          if (resto !== f && !resto.startsWith(`${f} `)) continue
          const tamanho = f.split(' ').length
          if (Array.from({ length: tamanho }, (_, d) => k + d).some(d => postos.has(d))) continue
          saida.push({ nome: f, linha: n + 1, palavra: k + 1 })
          break
        }
      })
    })
    return saida
  }

  // Dos nomes achados, os que também não foram ditos na conversa.
  naoDitos(achados: readonly Lugar[], falas: readonly string[]): Lugar[] {
    if (achados.length === 0) return []
    const ditas = new Set<string>()
    for (const f of falas) for (const p of palavras(f)) ditas.add(p)
    let corrido: string | undefined
    return achados.filter(a => {
      if (!a.nome.includes(' ')) return !ditas.has(a.nome)
      corrido ??= falas.map(normal).join('\n')
      return !corrido.includes(a.nome)
    })
  }

  get quantos(): number {
    return this.soSecretas.size + this.soCompostos.size
  }
}

// "linha 2, palavra 5; linha 3, palavra 1", sem repetir o nome.
export function posicoes(achados: readonly Lugar[]): string {
  const todas = achados.slice(0, 6).map(a => `linha ${a.linha}, palavra ${a.palavra}`)
  return todas.join('; ') + (achados.length > 6 ? `; e mais ${achados.length - 6}` : '')
}
