// O que conta como tocar a pasta de segredos, sem nada do Claude Code.

// Um caminho dentro da pasta de segredos de alguma saga (barras já normalizadas).
export const PASTA = /(^|\/)Campanhas\/([^/]+)\/Segredos\//

// Um caminho da pasta citado em qualquer texto: comando, busca, saída, JSON
// (onde a barra invertida vem dobrada). O nome da saga pode ter espaço, mas
// não "<" nem ">": `Campanhas/<saga>/Segredos/` é o caminho de exemplo que as
// notas públicas (AGENTS.md, _contexto.md) usam pra explicar onde fica a pasta,
// e nenhuma pasta de verdade pode ter esses sinais no nome (o Windows recusa).
const CITA = /Campanhas[\\/]+([^\\/"\r\n<>]+)[\\/]+Segredos[\\/]/g

export const barras = (caminho: string) => caminho.replace(/\\/g, '/').normalize('NFC')
export const chaveDaSaga = (nome: string) => nome.normalize('NFC').trim().toLowerCase()

// As sagas do vault; sem a lista (ainda não lida, ou falhou), toda saga conta.
export type Sagas = ReadonlySet<string> | undefined

// Curinga ou variável no lugar da saga pode ser qualquer uma: na dúvida, vela.
const eDaqui = (saga: string, sagas: Sagas) => sagas === undefined || /[*?$%{}[\]]/.test(saga) || sagas.has(chaveDaSaga(saga))

export function cita(texto: string, sagas: Sagas): boolean {
  for (const m of texto.matchAll(CITA)) if (eDaqui(m[1]!, sagas)) return true
  return false
}

export function eDaPasta(caminho: unknown, sagas: Sagas): boolean {
  if (typeof caminho !== 'string') return false
  const m = PASTA.exec(barras(caminho))
  return m !== null && eDaqui(m[2]!, sagas)
}

// Comando que não mostra o conteúdo de arquivo nenhum: só nomes, contagens e o
// texto que o próprio comando já traz. Lista fechada; o que não está nela vela.
const INOFENSIVO = [
  /^cd( x| [^\s-]\S*)?$/,
  /^(echo|printf) [^$]*$/,
  /^(true|mkdir( -p)? .+|test .+)$/,
  /^ls( -[a-zA-Z1]+| [^\s-]\S*)*$/,
  /^git( -C \S+)? (add|push|pull|fetch|rev-parse|ls-files|status|commit|log)\b/,
]
// No git, o que mostraria conteúdo (-p, -v, --patch...) derruba a linha.
const GIT_OPCOES = /^(-C|--|-m|-am|-a|-s|-sb|-b|-q|-u|-n|-\d+|--short|--branch|--porcelain|--oneline|--stat|--name-only|--name-status|--cached|--amend|--no-edit|--all|--graph|--(format|pretty|since|until|date|diff-filter|max-count)(=\S+)?)$/

export function inofensivo(comando: string): boolean {
  if (/[$`]|<<|<\(/.test(comando)) return false
  const limpo = comando.replace(/"[^"]*"|'[^']*'/g, 'x').replace(/2>(&1|\/dev\/null)/g, '')
  // Sobrou aspa, redirecionamento, variável, pipe ou "&" solto: na dúvida, vela.
  if (/["'<>]/.test(limpo) || /(^|[^|])\|([^|]|$)/.test(limpo) || /(^|[^&])&([^&]|$)/.test(limpo)) return false
  const partes = limpo.split(/&&|\|\||;|\n/).map(p => p.trim()).filter(p => p !== '')
  return partes.length > 0 && partes.every(p => {
    if (!INOFENSIVO.some(r => r.test(p))) return false
    if (!p.startsWith('git ')) return true
    // `-m` do status e do log não existe; `-u` do log mostra o diff.
    if (/^git( -C \S+)? log\b.* -(u|m|a)\b/.test(p)) return false
    return p.split(/\s+/).slice(1).every(o => !o.startsWith('-') || GIT_OPCOES.test(o))
  })
}

// Uma saída em que toda linha é só um caminho (com a marca do git ou um número
// antes): a lista de arquivos da pasta não conta nada, por regra do AGENTS.md.
export function soCaminhos(saida: string): boolean {
  const linhas = saida.split('\n').map(l => l.trim()).filter(l => l !== '')
  return linhas.length > 0 && linhas.every(l => /^([MADRCU?!]{1,2}\s+|\d+\s+)?"?([A-Za-z]:)?[^:*?"<>|+]*[\\/][^:*?"<>|+]*(\.\w{1,5}|\/)"?$/.test(l))
}

// As linhas públicas de uma rolagem, na saída de um comando velado: o AGENTS.md
// manda mostrar a saída inteira do `rolar.py`, mesmo quando o mesmo comando grava
// nos segredos. Só conta a linha no formato exato do script, com uma expressão
// que está no comando (ou com variável no comando, que esconde a expressão), e o
// rótulo logo acima, se ele também está no comando. O resto continua velado.
const ROLADOR = /rolar\.py\b/
const DADO = /^(\d*d\d+[hl]?(?:[+-]\d+)?): \[\d+(?:, \d+)*\] -> (?:maior|menor|soma) \d+(?: [+-] \d+)? = -?\d+(?:\s+\(20 natural\))?$/i

export function linhasDaRolagem(comando: unknown, saida: unknown): string[] {
  if (typeof comando !== 'string' || typeof saida !== 'string') return []
  const i = comando.search(ROLADOR)
  if (i < 0) return []
  const depois = comando.slice(i)
  const tem = (trecho: string) => depois.normalize('NFC').includes(trecho.normalize('NFC'))
  const linhas = saida.split(/\r?\n/).map(l => l.trimEnd())
  const publicas: string[] = []
  linhas.forEach((l, k) => {
    const expressao = DADO.exec(l)?.[1]
    if (expressao === undefined || !(tem(expressao) || comando.includes('$'))) return
    const rotulo = k > 0 ? /^# (.+)$/.exec(linhas[k - 1]!)?.[1] : undefined
    if (rotulo !== undefined && tem(rotulo)) publicas.push(`# ${rotulo}`)
    publicas.push(l)
  })
  return publicas
}
