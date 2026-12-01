import { expect, test } from 'claude-code/testing'
import { candidatos, Nomes, posicoes } from '../hooks/nomes'
import { cita, inofensivo, soCaminhos } from '../hooks/regras'

// Nomes e caminhos de mentira: nenhuma saga de verdade.
const V = 'C:/Vault'
const SAGA = 'Campanhas/Saga Teste'

const lugares = (n: Nomes, texto: string) => n.procurar(texto).map(a => a.nome)
const montar = (publico: string, secreto: string) => {
  const n = new Nomes()
  n.atualizar([{ caminho: `${SAGA}/NPCs/Dario.md`, texto: publico }], [{ caminho: `${SAGA}/Segredos/Camp/Segredos.md`, texto: secreto }])
  return n
}

test('nome é maiúscula no meio da frase, com marcação ou sem', () => {
  const c = candidatos('Ontem o Velmir foi até **Torre Cinza**. Depois a casa. - **Gancho:** nada')
  expect([...c.palavras]).toEqual(['velmir', 'torre', 'cinza'])
  expect([...c.compostos]).toEqual(['torre cinza'])
})

test('composto com ligação no meio', () => {
  expect([...candidatos('quem paga é a Casa dos Ventos, em dia').compostos]).toEqual(['casa dos ventos'])
})

test('secreto é o que não está em nota pública nenhuma, nem minúsculo nos segredos', () => {
  const n = montar('O Dario vende peixe no porto.', 'O Dario paga ao Velmir. Ele tem medo do Corvo, e um corvo pousa.')
  expect(lugares(n, 'Dario e Velmir viram o Corvo')).toEqual(['velmir'])
  expect(lugares(n, 'velmir em minúscula não conta')).toEqual([])
})

test('composto de palavras públicas também é pego, uma vez só', () => {
  const n = montar('A torre é alta. O céu está cinza.', 'ela mora na Torre Cinza com o Velmir Dask')
  expect(lugares(n, 'foi à Torre Cinza')).toEqual(['torre cinza'])
  expect(lugares(n, 'o Velmir Dask')).toEqual(['velmir', 'dask'])
})

test('o nome do arquivo público conta como público', () => {
  const n = new Nomes()
  n.atualizar([{ caminho: `${SAGA}/NPCs/Velmir.md`, texto: '' }], [{ caminho: `${SAGA}/Segredos/x.md`, texto: 'paga ao Velmir' }])
  expect(lugares(n, 'o Velmir')).toEqual([])
})

test('atualizar diz o que saiu dos segredos pra uma nota, e só na primeira vez', () => {
  const n = montar('O Dario vende peixe.', 'paga ao Velmir')
  const nota = { caminho: `${SAGA}/NPCs/Dario.md`, texto: 'O Dario vende peixe.\nDeve ao Velmir.' }
  const novos = n.atualizar([nota], [])
  expect(posicoes(novos.get(nota.caminho) ?? [])).toBe('linha 2, palavra 3')
  expect(n.atualizar([{ ...nota, texto: `${nota.texto} Velmir` }], []).size).toBe(0)
})

test('nome novo gravado junto nos segredos e na nota não é vazamento', () => {
  const n = montar('a', 'b')
  expect(n.atualizar([{ caminho: 'x.md', texto: 'o Velmir' }], [{ caminho: `${SAGA}/Segredos/y.md`, texto: 'o Velmir' }]).size).toBe(0)
})

test('nome dito na conversa é público', () => {
  const n = montar('A torre cinza.', 'paga ao Velmir da Casa Alta')
  const achados = n.procurar('o Velmir e a Casa Alta')
  expect(n.naoDitos(achados, ['— Meu nome é Velmir.']).map(a => a.nome)).toEqual(['casa', 'alta'])
  expect(n.naoDitos(achados, ['— **Velmir**, da Casa Alta.'])).toEqual([])
})

const SAGAS = new Set(['saga teste'])

test('só saga do vault vela; curinga e variável, na dúvida, velam; sem lista, tudo vela', () => {
  expect(cita('cat "Campanhas/Saga Teste/Segredos/a.md"', SAGAS)).toBe(true)
  expect(cita('C:\\\\x\\\\Campanhas\\\\Saga Teste\\\\Segredos\\\\a.md', SAGAS)).toBe(true)
  expect(cita('cat "Campanhas/Outra/Segredos/a.md"', SAGAS)).toBe(false)
  expect(cita('cat Campanhas/*/Segredos/a.md', SAGAS)).toBe(true)
  expect(cita('cat "Campanhas/$S/Segredos/a.md"', SAGAS)).toBe(true)
  expect(cita('cat "Campanhas/Outra/Segredos/a.md"', undefined)).toBe(true)
  expect(cita('Campanhas/Outra/Segredos/a.md e Campanhas/Saga Teste/Segredos/b.md', SAGAS)).toBe(true)
})

test('comando que não mostra conteúdo', () => {
  const p = '"Campanhas/Saga Teste/Segredos/Camp/Cena.md"'
  for (const c of [`git add ${p} && git commit -q -m "Camp: cena" && git push`, `cd "${V}" && git status --short`, `ls -la ${p}`, 'git log --oneline --stat -3', `git -C "${V}" log --name-only -2 2>/dev/null`]) expect([c, inofensivo(c)]).toEqual([c, true])
})

test('comando que mostra ou grava conteúdo continua velado', () => {
  const p = '"Campanhas/Saga Teste/Segredos/Camp/Cena.md"'
  for (const c of [
    `cat ${p}`, `git diff ${p}`, `git show HEAD`, `git log -p ${p}`, `git log -u`, `git log -3 --patch`, `git status -v`, `git commit -v -m "x"`, `git add -p ${p}`,
    `echo x > ${p}`, `echo "$(cat ${p})"`, 'echo `cat x`', `ls && cat ${p}`, `git status | xargs cat`, `git status & cat ${p}`, `python x.py`, `git log -L1,9:a.md`, `git log -Sabc`, `echo "$X"`, '', `git commit -F - <<'E'\nx\nE`,
  ]) expect([c, inofensivo(c)]).toEqual([c, false])
})

test('saída só de caminhos', () => {
  expect(soCaminhos(`Campanhas/Saga Teste/Segredos/Camp/Cena.md\n M "${SAGA}/Segredos/Camp/Missões/Missão 1.md"\n?? ${SAGA}/Segredos/\n`)).toBe(true)
  expect(soCaminhos(`${SAGA}/Segredos/Camp/Cena.md:3: o vilão`)).toBe(false)
  expect(soCaminhos(`diff --git a/${SAGA}/Segredos/a.md b/${SAGA}/Segredos/a.md\n+o vilão é X`)).toBe(false)
  expect(soCaminhos(`${SAGA}/Segredos/a.md\no vilão é X`)).toBe(false)
  expect(soCaminhos('')).toBe(false)
})

// Daqui pra baixo, pelo mod inteiro, num vault de mentira.
type Arquivos = Map<string, { texto: string; mtimeMs: number }>

function vault(on: any, falas: () => unknown[], aoChamar: (e: any, a: Arquivos) => void = () => undefined) {
  const a: Arquivos = new Map([
    ['AGENTS.md', { texto: 'regras', mtimeMs: 1 }],
    [`${SAGA}/NPCs/Dario.md`, { texto: 'O Dario vende peixe.', mtimeMs: 1 }],
    [`${SAGA}/Segredos/Camp/Segredos.md`, { texto: 'o Dario paga ao Velmir e ao Ulmo Tarn, em segredo', mtimeMs: 1 }],
  ])
  const rel = (p: string) => {
    const c = p.replace(/\\/g, '/').normalize('NFC')
    return c === V ? '' : c.startsWith(`${V}/`) ? c.slice(V.length + 1) : undefined
  }
  on('session.cwd', () => ({ value: V }))
  on('session.messages', () => ({ value: falas() }))
  on('fs.exists', (_: unknown, e: any) => {
    const r = rel(e.path)
    return { value: r !== undefined && [...a.keys()].some(k => k === r || k.startsWith(`${r}/`)) }
  })
  on('fs.list', (_: unknown, e: any) => {
    const r = rel(e.path)
    const base = r === undefined ? '\0' : r === '' ? '' : `${r}/`
    const nomes = new Map<string, { name: string; kind: string; mtimeMs: number }>()
    for (const [k, v] of a) {
      if (!k.startsWith(base)) continue
      const resto = k.slice(base.length)
      const name = resto.split('/')[0]!
      nomes.set(name, { name, kind: resto.includes('/') ? 'dir' : 'file', mtimeMs: v.mtimeMs })
    }
    return { value: [...nomes.values()] }
  })
  on('fs.read', (_: unknown, e: any) => ({ value: a.get(rel(e.path) ?? '')?.texto ?? '' }))
  on('tool.call', (_: unknown, e: any) => {
    aoChamar(e, a)
    return { result: { stdout: 'ok', stderr: '' } }
  })
  on('turn.complete', () => ({ text: 'ok' }))
  return a
}

const NOTA = `${V}/${SAGA}/NPCs/Dario.md`
const editar = ($: any, new_string: string, file_path = NOTA) => $.tool.call({ tool: 'Edit', file_path, old_string: 'a', new_string })

test('nome secreto em nota pública é recusado uma vez, sem repetir o nome; a segunda passa', async ($, on) => {
  vault(on, () => [])
  const r = await editar($, 'Deve dinheiro ao Velmir.')
  expect(r.deny).toMatch(/linha 1, palavra 4/)
  expect(r.deny.toLowerCase()).not.toContain('velmir')
  expect((await editar($, 'Deve dinheiro ao Velmir.')).deny).toBeUndefined()
})

test('nome já dito na conversa passa; em resultado de ferramenta não é dito', async ($, on) => {
  let falas: unknown[] = [
    { role: 'user', text: 'o Velmir aparece aqui', toolResults: [{}] },
    { role: 'user', text: 'tool.call hook additional context: o Velmir', toolResults: [] },
  ]
  vault(on, () => falas)
  expect((await editar($, 'Deve ao Velmir.')).deny).toMatch(/só existe nos segredos/)
  falas = [{ role: 'assistant', text: '— Eu sou o Velmir.', toolResults: [] }]
  expect((await editar($, 'Conhece o Velmir.')).deny).toBeUndefined()
})

test('nota sem nome secreto, arquivo de segredo e arquivo fora do vault passam', async ($, on) => {
  vault(on, () => [])
  expect((await editar($, 'O Dario saiu.')).deny).toBeUndefined()
  expect((await editar($, 'o Velmir', `${V}/${SAGA}/Segredos/Camp/Segredos.md`)).deny).toBeUndefined()
  expect((await editar($, 'o Velmir', 'C:/outro/lugar.md')).deny).toBeUndefined()
})

test('nota nova com nome secreto no nome do arquivo é recusada', async ($, on) => {
  vault(on, () => [])
  const r: any = await $.tool.call({ tool: 'Write', file_path: `${V}/${SAGA}/NPCs/Velmir.md`, content: 'x' })
  expect(r.deny).toMatch(/no nome do arquivo/)
})

test('lista de tarefas e recap com nome secreto: duas recusas, depois passa', async ($, on) => {
  vault(on, () => [])
  const plano = () => $.tool.call({ tool: 'mcp__ccd_turn__update_plan', items: [{ content: 'Ver a cena', status: 'pending' }, { content: 'Anotar o Velmir', status: 'pending' }] } as never) as any
  expect((await plano()).deny).toMatch(/Reescreva neutro/)
  expect((await plano()).deny).toMatch(/Reescreva neutro/)
  expect((await plano()).deny).toBeUndefined()
  const recap: any = await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'O Ulmo Tarn chegou.' } as never)
  expect(recap.deny).toMatch(/Reescreva neutro/)
  expect(recap.deny.toLowerCase()).not.toContain('ulmo')
})

test('shell que grava nome secreto em nota pública: o mestre é avisado, sem o nome', async ($, on) => {
  let t = 1
  vault(on, () => [], (e, a) => {
    if (e.tool === 'Bash') a.set(`${SAGA}/NPCs/Dario.md`, { texto: `O Dario vende peixe.\n${e.command}`, mtimeMs: ++t })
  })
  const limpo: any = await $.tool.call({ tool: 'Bash', command: 'o Dario' } as never)
  expect(limpo.context).toBeUndefined()
  const r: any = await $.tool.call({ tool: 'Bash', command: 'deve ao Velmir' } as never)
  expect(r.context.join(' ')).toMatch(/NPCs\/Dario\.md \(linha 2, palavra 3\)/)
  expect(r.context.join(' ').toLowerCase()).not.toContain('velmir')
  const outra: any = await $.tool.call({ tool: 'Bash', command: 'deve ao Velmir de novo' } as never)
  expect(outra.context).toBeUndefined()
})

test('erro na conferência dos nomes não segura a gravação', async ($, on) => {
  vault(on, () => {
    throw new Error('sem mensagens')
  })
  expect((await editar($, 'Deve ao Velmir.')).deny).toBeUndefined()
})

test('vault de teste não vela; a saga do vault vela', async ($, on) => {
  vault(on, () => [])
  const fora: any = await $.tool.call({ tool: 'Bash', command: 'cat "C:/tmp/Campanhas/Outra Saga/Segredos/a.md"' } as never)
  expect(fora.result.stdout).toBe('ok')
  const dentro: any = await $.tool.call({ tool: 'Bash', command: `cat "${SAGA}/Segredos/Camp/Segredos.md"` } as never)
  expect(dentro.result.stdout).toBe('🔒 lado do mestre')
  const git: any = await $.tool.call({ tool: 'Bash', command: `git add "${SAGA}/Segredos/Camp/Segredos.md"` } as never)
  expect(git.result.stdout).toBe('ok')
})
