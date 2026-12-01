// A saída do `Mestre/scripts/rolar.py` e a conferência do selo. Só texto:
// quem busca as mensagens do turno é o register.ts.
//
// O script imprime, pra cada chamada, um "# rótulo" opcional e uma linha por
// expressão:
//   3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23
//   1d20: [20] -> soma 20 = 20  (20 natural)

export type Linha = {
  texto: string
  expressao: string
  dados: number[]
  como: 'maior' | 'menor' | 'soma'
  base: number
  modificador: number
  total: number
  natural20: boolean
}

export type Rolagem = { rotulo: string; linhas: Linha[] }

const LINHA = /^(\S+): \[([\d, ]*)\] -> (maior|menor|soma) (-?\d+)(?: ([+-]) (\d+))? = (-?\d+)(\s+\(20 natural\))?$/

const normal = (texto: string) => texto.replace(/\s+/g, ' ').trim()

// Uma linha do script, ou nada. Tolera crase e espaço em volta (bloco de
// código, citação).
export function lerLinha(bruta: string): Linha | undefined {
  const texto = normal(bruta.replace(/`/g, '').replace(/^>\s*/, ''))
  const [, expressao, dados, como, base, sinal, mod, total, nat] = LINHA.exec(texto) ?? []
  if (expressao === undefined || dados === undefined || como === undefined) return undefined
  return {
    texto,
    expressao,
    dados: dados.split(',').map(d => Number(d.trim())).filter(d => !Number.isNaN(d)),
    como: como as Linha['como'],
    base: Number(base),
    modificador: mod === undefined ? 0 : Number(mod) * (sinal === '-' ? -1 : 1),
    total: Number(total),
    natural20: nat !== undefined,
  }
}

// A saída de uma chamada do script: rótulo e linhas.
export function lerSaida(saida: string): Rolagem {
  let rotulo = ''
  const linhas: Linha[] = []
  for (const bruta of saida.split(/\r?\n/)) {
    const titulo = /^#\s+(.+)$/.exec(bruta.trim())?.[1]
    if (titulo !== undefined && rotulo === '' && linhas.length === 0) {
      rotulo = titulo.trim()
      continue
    }
    const linha = lerLinha(bruta)
    if (linha) linhas.push(linha)
  }
  return { rotulo, linhas }
}

// Duas réguas, porque os dois erros não pesam igual. `citaORolador` é a larga, e
// só serve pra dizer que uma linha citada existe: se ela deixasse passar uma
// chamada escrita de um jeito novo, o selo acusaria de inventada uma linha
// verdadeira. `chamaORolador` é a rígida, e decide o que conta como rolagem: o
// que tem de aparecer na resposta, o que foi rolado duas vezes, o cartão e o
// lembrete. Um `cp` ou um `cat` do script não passa por ela.
export const citaORolador = (comando: unknown): comando is string => typeof comando === 'string' && /rolar\.py\b/.test(comando)

// `python .../rolar.py <expressão ou variável>` em posição de comando, com ou sem
// aspas, variável de ambiente antes e rótulo antes da expressão.
const PYTHON = String.raw`(?:^|[\n;&|({\x60]|\b(?:do|then|else)\s)\s*(?:\w+=\S*\s+)*(?:&\s*)?["']?(?:[^\s"';&|]*[\\/])?(?:python[\d.]*|py)(?:\.exe)?["']?\s+(?:-\w+\s+)*`
const SCRIPT = String.raw`(?:"[^"\n]*rolar\.py"|'[^'\n]*rolar\.py'|[^\s"';&|]*rolar\.py)`
const EXPRESSAO = String.raw`\s+(?:(?:-r|--rotulo)[ =](?:"[^"]*"|'[^']*'|\S+)\s+)?["']?(?:\d*d\d+|\$)`
const CHAMADA = new RegExp(PYTHON + SCRIPT + EXPRESSAO, 'i')
// `R=.../rolar.py` (ou `$R = ...`) e depois `python "$R" <expressão>`.
const GUARDADO = /(?:^|[\n;&(]\s*)\$?(\w+)\s*=\s*["']?[^\n;"']*rolar\.py/

export function chamaORolador(comando: unknown): comando is string {
  if (!citaORolador(comando)) return false
  if (CHAMADA.test(comando)) return true
  const nome = GUARDADO.exec(comando)?.[1]
  return nome !== undefined && new RegExp(PYTHON + String.raw`["']?\$\{?${nome}\}?["']?` + EXPRESSAO, 'i').test(comando)
}

// O que o selo acha de errado num turno, uma frase por problema.
//   texto:   tudo o que o mestre escreveu no turno
//   doTurno: as rolagens feitas neste turno, na ordem
//   outras:  linhas que também existem (rolagens de antes; linhas que um comando
//            do turno imprimiu sem chamar o script)
export function conferir(texto: string, doTurno: readonly Rolagem[], outras: readonly Rolagem[]): string[] {
  const problemas: string[] = []
  const reais = new Set([...doTurno, ...outras].flatMap(r => r.linhas.map(l => l.texto)))
  const citadas = texto.split(/\r?\n/).map(lerLinha).filter((l): l is Linha => l !== undefined)
  const citadasTexto = new Set(citadas.map(l => l.texto))

  for (const l of citadas) {
    if (!reais.has(l.texto)) {
      problemas.push(`a linha "${l.texto}" está na sua resposta, mas o rolar.py não deu esse resultado. Mostre a saída real do script; nunca escreva nem ajuste um resultado à mão.`)
    }
  }

  for (const r of doTurno) {
    for (const l of r.linhas) {
      if (!citadasTexto.has(l.texto)) {
        problemas.push(`você rolou "${l.texto}"${r.rotulo ? ` (${r.rotulo})` : ''} e a linha não aparece na resposta. A saída inteira vai em bloco de código antes de narrar, mesmo a de NPC.`)
      }
    }
  }

  const vistas = new Map<string, number>()
  for (const r of doTurno) {
    if (r.rotulo === '') continue
    const chave = `${r.rotulo}|${r.linhas.map(l => l.expressao).join(' ')}`
    vistas.set(chave, (vistas.get(chave) ?? 0) + 1)
  }
  for (const [chave, vezes] of vistas) {
    if (vezes > 1) {
      problemas.push(`"${chave.split('|')[0]}" foi rolado ${vezes} vezes neste turno, com as mesmas expressões. Rolou, vale: a primeira é a que conta. Se eram rolagens diferentes (dois NPCs, duas ações), diga numa linha qual é qual e, da próxima vez, dê rótulos diferentes.`)
    }
  }

  return problemas
}

// Todos os rótulos de uma saída (um comando pode chamar o script várias vezes).
export const rotulos = (saida: string): string[] => Array.from(saida.matchAll(/^#\s+(.+?)\s*$/gm), m => m[1]!)

// Dano, cura e iniciativa fazem parte de uma ação que segue: sem lembrete.
const SEGUE = /\b(dano|cura|iniciativa)\b/i

// O lembrete vale se há dado na saída e algum rótulo que não seja desses.
export function pedeLembrete(saida: string): boolean {
  if (lerSaida(saida).linhas.length === 0) return false
  const nomes = rotulos(saida)
  return nomes.length === 0 || nomes.some(n => !SEGUE.test(n))
}

export const LEMBRETE =
  'dados (lembrete): se foi quem joga que pediu este dado, a resposta termina no que ele dá à personagem; nenhum NPC age ou fala depois. Não comente com quem joga.'
