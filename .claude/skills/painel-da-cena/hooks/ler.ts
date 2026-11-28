// Leitura das notas públicas que o painel mostra: a `Cena atual.md` de uma
// campanha e a seção "Estado" da nota da personagem. Só texto: quem abre os
// arquivos é o register.ts. Nada aqui sabe de saga, campanha ou sistema.

export type Barra = { nome: string; atual: number; maximo: number }

export type Personagem = {
  nome: string
  barras: Barra[]
  // O que a linha de vida tem e não é "NOME a/b".
  outros: string[]
  condicoes?: string
  recursos?: string
}

export type Cena = {
  campanha: string
  onde?: string
  quando?: string
  quem?: string
  emJogo?: string
  perigos?: string
  relogios: string[]
}

// Wikilink vira o nome que ele mostra; negrito e crase somem.
export function limpar(texto: string): string {
  return texto
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, alvo: string) => (alvo.split('#')[0] ?? alvo).split('/').pop() ?? alvo)
    .replace(/\*\*|__/g, '')
    .replace(/`/g, '')
    .trim()
}

// Tira os parênteses e o que está dentro deles, também os aninhados.
export function semParenteses(texto: string): string {
  let antes = ''
  let agora = texto
  while (agora !== antes) {
    antes = agora
    agora = agora.replace(/\s*\([^()]*\)/g, '')
  }
  return agora.replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim()
}

// Quebra em frases: ponto seguido de espaço e de maiúscula. Assim "R.H." ou
// "p. 40" no meio da frase não cortam nada.
export function frases(texto: string): string[] {
  return texto
    .split(/(?<=[.!?…])\s+(?=[A-ZÁÀÂÃÉÊÍÓÔÕÚÇ"“])/)
    .map(f => f.trim())
    .filter(f => f !== '')
}

export function primeiraFrase(texto: string): string {
  return frases(texto)[0] ?? texto
}

// O valor de uma linha "- Rótulo: valor". Valor vazio ou só a dica do
// template, entre parênteses, conta como ausente.
export function campo(texto: string, rotulo: RegExp): string | undefined {
  for (const linha of texto.split(/\r?\n/)) {
    const [, nome = '', resto = ''] = /^\s*-\s*([^:]+):\s*(.*)$/.exec(linha) ?? []
    if (nome === '' || !rotulo.test(nome.trim())) continue
    const valor = resto.trim()
    if (valor === '' || /^\(.*\)$/.test(valor)) return undefined
    return valor
  }
  return undefined
}

export function frontmatter(texto: string): Record<string, string> {
  const bloco = /^---\r?\n([\s\S]*?)\r?\n---/.exec(texto)?.[1] ?? ''
  const campos: Record<string, string> = {}
  for (const linha of bloco.split(/\r?\n/)) {
    const [, chave, valor = ''] = /^([\w-]+):\s*(.*)$/.exec(linha) ?? []
    if (chave !== undefined) campos[chave] = valor.trim()
  }
  return campos
}

// O texto de uma seção "## Título", até a próxima seção do mesmo nível.
export function secao(texto: string, titulo: string): string {
  const linhas = texto.split(/\r?\n/)
  const inicio = linhas.findIndex(l => l.trim() === `## ${titulo}`)
  if (inicio < 0) return ''
  const fim = linhas.findIndex((l, i) => i > inicio && /^## /.test(l))
  return linhas.slice(inicio + 1, fim < 0 ? undefined : fim).join('\n')
}

export function lerCena(texto: string, campanha: string): Cena {
  const curto = (rotulo: RegExp) => {
    const valor = campo(texto, rotulo)
    return valor === undefined ? undefined : primeiraFrase(limpar(valor))
  }
  const relogios = campo(texto, /^Relógios/i)
  return {
    campanha,
    onde: curto(/^Onde$/i),
    quando: curto(/^Quando$/i),
    quem: curto(/^Quem está presente$/i),
    emJogo: curto(/^O que está em jogo/i),
    perigos: curto(/^Perigos/i),
    relogios: relogios === undefined ? [] : frases(limpar(relogios)),
  }
}

export function lerPersonagem(texto: string, arquivo: string): Personagem {
  const nome = /^# (.+)$/m.exec(texto)?.[1]?.trim() ?? arquivo.replace(/\.md$/, '')
  const estado = secao(texto, 'Estado')
  const barras: Barra[] = []
  const outros: string[] = []

  const vida = campo(estado, /vida|hp|pv/i)
  if (vida !== undefined) {
    for (const parte of semParenteses(limpar(vida)).split('·')) {
      const pedaco = parte.trim()
      const [, rotulo, atual, maximo] = /^(.+?)\s+(-?\d+)\s*\/\s*(\d+)\b/.exec(pedaco) ?? []
      if (rotulo !== undefined) barras.push({ nome: rotulo, atual: Number(atual), maximo: Number(maximo) })
      else if (pedaco !== '') outros.push(pedaco)
    }
  }

  const condicoes = campo(estado, /^condi/i)
  const recursos = campo(estado, /^recurso/i)
  return {
    nome,
    barras,
    outros,
    condicoes: condicoes === undefined ? undefined : primeiraFrase(semParenteses(limpar(condicoes))),
    recursos: recursos === undefined ? undefined : semParenteses(limpar(recursos)).split('·')[0]?.trim(),
  }
}

// "████████░░░░" com `largura` casas.
export function barraTexto(barra: Barra, largura = 20): string {
  const proporcao = barra.maximo > 0 ? Math.min(1, Math.max(0, barra.atual / barra.maximo)) : 0
  const cheias = Math.round(proporcao * largura)
  return '█'.repeat(cheias) + '░'.repeat(largura - cheias)
}

export function corDaBarra(barra: Barra): 'green' | 'yellow' | 'red' {
  const proporcao = barra.maximo > 0 ? barra.atual / barra.maximo : 0
  return proporcao >= 0.5 ? 'green' : proporcao >= 0.25 ? 'yellow' : 'red'
}

// O mesmo resumo do painel, em markdown, pro comando /cena.
export function resumo(cena: Cena | undefined, personagens: Personagem[]): string {
  if (cena === undefined) return 'Nenhuma `Cena atual.md` encontrada em `Campanhas/`.'
  const linhas = [`**Cena · ${cena.campanha}**`, '']
  if (cena.onde) linhas.push(`📍 ${cena.onde}  `)
  if (cena.quando) linhas.push(`🕐 ${cena.quando}  `)
  if (cena.quem) linhas.push(`👥 ${cena.quem}`)
  for (const p of personagens) {
    const partes = [
      ...p.barras.map(b => `${b.nome} ${b.atual}/${b.maximo}`),
      ...p.outros,
      ...(p.condicoes ? [`Condições: ${p.condicoes}`] : []),
      ...(p.recursos ? [p.recursos] : []),
    ]
    linhas.push('', `**${p.nome}**: ${partes.join(' · ')}`)
  }
  const fim: string[] = []
  if (cena.emJogo) fim.push(`Em jogo: ${cena.emJogo}`)
  if (cena.perigos) fim.push(`Perigos: ${cena.perigos}`)
  if (fim.length > 0) linhas.push('', fim.join('  \n'))
  if (cena.relogios.length > 0) {
    linhas.push('', `⏳ **Relógios (${cena.relogios.length})**`, ...cena.relogios.map(r => `- ${r}`))
  }
  return linhas.join('\n')
}
