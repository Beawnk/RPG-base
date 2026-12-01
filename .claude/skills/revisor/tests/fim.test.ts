import { expect, test } from 'claude-code/testing'
import { avisoDeSobra, conferirFim, ehCommit, fecharResolvidos, linksDe, recusa, sobras } from '../hooks/fim'
import { conferirFeitos, escreverRevisao, juntar, lerRevisao } from '../hooks/regras'
import type { Mensagem } from '../hooks/regras'

// Caminhos e nomes de mentira: nenhuma saga de verdade.
const S = 'Campanhas/Saga Teste'
const CENA = `${S}/Camp/Cena atual.md`
const AG = '## Agora\n> x'

const saga = (publicas: Record<string, string>, entidades: Record<string, string> = {}, outros: string[] = []) => {
  const p = new Map(Object.entries(publicas).map(([k, v]) => [`${S}/${k}`, v]))
  const e = new Map(Object.entries(entidades).map(([k, v]) => [`${S}/Segredos/Entidades/${k} (segredo).md`, v]))
  return { saga: S, cena: CENA, publicas: p, entidades: e, arquivos: [...p.keys(), ...e.keys(), ...outros] }
}
const fatos = (s: ReturnType<typeof saga>) => conferirFim(s).map(a => `${a.arquivo.slice(S.length + 1)}: ${a.fato}`)

test('par nota e segredo, nos dois sentidos', () => {
  expect(fatos(saga({ 'NPCs/Ana.md': '', 'NPCs/sub/Leia.md': '', 'Sessões/1.md': '' }, { Vito: '' }))).toEqual([
    'NPCs/Ana.md: nota de entidade sem arquivo de segredo em Entidades/',
    'Segredos/Entidades/Vito (segredo).md: arquivo de segredo sem nota pública com o mesmo nome',
  ])
  expect(fatos(saga({ 'Facções/Ana.md': '' }, { Ana: '' }))).toEqual([])
})

test('bloco de segredo em nota pública; citado em código, não', () => {
  expect(fatos(saga({ 'Camp/x.md': 'a\n> [!segredo]- Título\n> b' }))).toEqual(['Camp/x.md: bloco [!segredo] em nota pública: passe pro arquivo de segredo'])
  expect(fatos(saga({ 'Camp/x.md': 'o bloco `[!segredo]` não se usa mais' }))).toEqual([])
})

test('link quebrado: por nome, caminho, seção, apelido, anexo e caixa; exemplo não conta', () => {
  expect(linksDe('[[A|b]] ![[c.png|200]] [[D#e]] `[[x]]` <!-- [[y]] --> [[<nome>]] [[#z]]\n| [[F\\|g]] |')).toEqual(['A', 'c.png', 'D', 'F'])
  const s = saga({ 'Camp/x.md': '[[ana]] [[NPCs/Ana|A]] [[Ana#Agora]] ![[mapa.svg]] [[Vito]] [[Vito|b]] [[Outra]]', 'NPCs/Ana.md': AG }, { Ana: AG }, ['Visual/Mapas/mapa.svg'])
  expect(fatos(s)).toEqual(['Camp/x.md: link pra nota ou arquivo que não existe: Vito', 'Camp/x.md: link pra nota ou arquivo que não existe: Outra'])
})

test('sem Agora: só de quem a Cena atual cita', () => {
  const notas = { 'Camp/Cena atual.md': 'Onde: [[Casa]]. [[Ana|A.]]', 'NPCs/Ana.md': AG, 'NPCs/Vito.md': '', 'Lugares/Casa.md': '' }
  expect(fatos(saga(notas, { Ana: '', Vito: '', Casa: AG }))).toEqual([
    'Lugares/Casa.md: está na Cena atual e a nota não tem o bloco Agora',
    'Segredos/Entidades/Ana (segredo).md: está na Cena atual e o segredo não tem o bloco Agora (lado do mestre)',
  ])
})

test('o que é commit', () => {
  for (const c of ['git commit -m "x"', 'cd "a b" && git add x && git commit -q -m x && git push', 'git -C "S:/a b" commit -m x', 'git -c a=b commit', 'git add x; git commit -F - <<E\nE']) expect([c, ehCommit(c)]).toEqual([c, true])
  for (const c of ['git log --grep commit', 'echo "git commit"', 'git status', 'grep commit x.md', 'git add commit.md', 'git show HEAD']) expect([c, ehCommit(c)]).toEqual([c, false])
})

test('regra do fim: resolvida fecha sozinha, descartada não volta, resolvida pode voltar', () => {
  const a = conferirFim(saga({ 'Camp/x.md': '[[Vito]] [[Um nome bem comprido pra passar do corte A]] [[Um nome bem comprido pra passar do corte B]]' }))
  const { itens } = juntar([], a, () => 'h')
  expect(itens.length).toBe(3)
  expect(lerRevisao(escreverRevisao(itens)).map(i => i.tipo)).toEqual(['regra-fim', 'regra-fim', 'regra-fim'])
  const fechou = fecharResolvidos(itens, a.slice(1))
  expect(fechou.map(i => i.marca)).toEqual(['x', ' ', ' '])
  expect(conferirFeitos(fechou, () => 'h')[0]?.marca).toBe('x')
  expect(juntar(fechou, a, () => 'h').novos).toBe(1)
  expect(juntar(itens.map(i => ({ ...i, marca: '-' as const })), a, () => 'h').novos).toBe(0)
})

test('o que sobrou no git, e os avisos sem fato', () => {
  expect(sobras(' M Campanhas/a.md\n?? "Campanhas/b c.md"\nR  Campanhas/d.md -> Campanhas/e.md\n')).toEqual(['Campanhas/a.md', 'Campanhas/b c.md', 'Campanhas/e.md'])
  expect(sobras('')).toEqual([])
  expect(avisoDeSobra(['a', 'b'])).toContain('sobraram 2 arquivos')
  expect(recusa('x/Revisão.md', 1)).toContain('1 item pendente em')
})

// --- O mod inteiro, num vault de mentira ---

const V = 'C:/Vault'

let n = 0
const vez = (texto: string, usos: { tool: string; input: Record<string, unknown> }[] = []): Mensagem[] => [
  { role: 'user', text: texto, uuid: `u${++n}`, toolUses: [] },
  { role: 'assistant', text: '', uuid: `a${++n}`, toolUses: usos },
  { role: 'assistant', text: 'resposta', uuid: `b${++n}`, toolUses: [] },
]
const le = (f: string) => ({ tool: 'Read', input: { file_path: `${V}/${f}` } })
const INICIO = vez('bora', [le(CENA), le('Mestre/Guia do mestre.md')])

function motor(on: any, mensagens: Mensagem[], arquivos: Map<string, string>, status: () => string) {
  const rel = (p: string) => {
    const c = p.replace(/\\/g, '/').normalize('NFC')
    const i = c.search(/\/Campanhas(\/|$)/)
    return i >= 0 ? c.slice(i + 1) : ''
  }
  const rodou: string[] = []
  on('session.messages', () => ({ value: mensagens as never }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: V }))
  on('fs.read', (_: unknown, e: any) => {
    const t = arquivos.get(rel(e.path))
    if (t === undefined) throw new Error('não existe')
    return { value: t }
  })
  on('fs.write', (_: unknown, e: any) => (arquivos.set(rel(e.path), e.text), { value: undefined }))
  on('fs.list', (_: unknown, e: any) => {
    const r = rel(e.path)
    const base = r === '' ? '' : `${r}/`
    const nomes = new Map<string, string>()
    for (const f of arquivos.keys()) if (f.startsWith(base)) nomes.set(f.slice(base.length).split('/')[0]!, f.slice(base.length).includes('/') ? 'dir' : 'file')
    return { value: [...nomes].map(([name, kind]) => ({ name, kind, mtimeMs: 0, size: 1, isLink: false })) }
  })
  on('process.run', (_: unknown, e: any) => (rodou.push(JSON.stringify(e)), { value: { exitCode: 0, stdout: status(), stderr: '' } }))
  on('tool.call', () => ({ result: { stdout: 'feito', stderr: '' } }))
  return rodou
}

const commit = ($: any, command = 'git add x && git commit -m "fim"') => $.tool.call({ tool: 'Bash', command }) as Promise<any>
const REVISAO = `${S}/Segredos/Camp/Revisão.md`

test('no /fim, o commit com pendência é segurado uma vez, sem fato; depois passa', async ($, on) => {
  const arquivos = new Map([[CENA, 'Onde: [[Casa Velha]]'], [`${S}/NPCs/Ana.md`, AG]])
  motor(on, [...INICIO, ...vez('ela sai'), ...vez('/fim')], arquivos, () => '')
  expect((await commit($, 'git status')).deny).toBeUndefined()
  const r = await commit($)
  expect(r.deny).toContain(`2 itens pendentes em \`${REVISAO}\``)
  expect(r.deny).not.toContain('Casa Velha')
  expect(arquivos.get(REVISAO)).toContain('Casa Velha')
  expect((await commit($)).deny).toBeUndefined()
})

test('pendência antiga da lista também segura', async ($, on) => {
  const arquivos = new Map([[CENA, 'x'], [REVISAO, escreverRevisao([{ tipo: 'notas', arquivo: 'a.md', fato: 'falta algo', citacao: '', peso: 2, id: 1, marca: ' ', hash: 'h' }])]])
  motor(on, [...INICIO, ...vez('fim de sessão')], arquivos, () => '')
  expect((await commit($)).deny).toContain('1 item pendente')
})

test('tudo certo: o commit passa e nenhuma lista é criada; o que sobrou é avisado', async ($, on) => {
  const arquivos = new Map([[CENA, 'x']])
  const rodou = motor(on, [...INICIO, ...vez('/fim')], arquivos, () => ` M ${S}/Camp/Linhas abertas.md\n`)
  const r = await commit($)
  expect(r.deny).toBeUndefined()
  expect(r.context.join('')).toContain('Linhas abertas.md')
  expect(rodou[0]).toContain(S)
  expect(arquivos.has(REVISAO)).toBe(false)
})

test('fora do /fim e em conversa de criação, nada é conferido', async ($, on) => {
  const arquivos = new Map([[CENA, '[[Nada]]']])
  const m = [...INICIO, ...vez('ela sai')]
  const rodou = motor(on, m, arquivos, () => ' M x\n')
  expect((await commit($)).deny).toBeUndefined()
  m.splice(0, m.length, ...vez('/fim'))
  expect((await commit($)).deny).toBeUndefined()
  expect(rodou).toEqual([])
})
