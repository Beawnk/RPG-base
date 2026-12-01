import { expect, test } from 'claude-code/testing'
import {
  abriu, arquivou, aviso, campanhaLida, citacaoExiste, confirmados, conferirFeitos, depoisDoFim, emJogo, pastaDoCaminho, enxugarFicha, escreverRevisao, gravou, juntar, leCena, lerLista, lerRevisao, norm, pastaDaCampanha, pedacos,
  porRever, precisaDeRegistro, registrada, resumoDe, rolagens, semVisto, situacaoTexto, vezes,
} from '../hooks/regras'
import type { Achado, Mensagem, Uso } from '../hooks/regras'

// Caminhos e nomes de mentira: nenhuma saga de verdade.
const V = 'C:/Vault'
const SAGA = 'Campanhas/Saga Teste'
const CAMP = `${SAGA}/Camp`
const SEG = `${SAGA}/Segredos/Camp`

let n = 0
const uso = (tool: string, file_path: string): Uso => ({ tool, input: { file_path } })
const vez = (texto: string, usos: Uso[] = [], resposta = 'O porteiro acena. — Dario, da guarda do porto. Vim de Vellmar há dez anos.'): Mensagem[] => [
  { role: 'user', text: texto, uuid: `u${++n}`, toolUses: [] },
  { role: 'assistant', text: '', uuid: `a${++n}`, toolUses: usos },
  { role: 'assistant', text: resposta, uuid: `b${++n}`, toolUses: [] },
]
const INICIO = vez('bora', [uso('Read', `${V}/${CAMP}/Cena atual.md`), uso('Read', `${V}/Mestre/Guia do mestre.md`)], 'Recap.')
const CENA = uso('Edit', `${V}/${CAMP}/Cena atual.md`)

test('citação tem de existir ao pé da letra, fora marcação e aspas', () => {
  const t = norm('— **Dario**, da guarda do porto. Vim de "Vellmar" há dez anos.')
  expect(citacaoExiste('vim de Vellmar há dez anos.', t)).toBe(true)
  expect(citacaoExiste('vim de Vellmar há doze anos', t)).toBe(false)
  expect(citacaoExiste('Dario', t)).toBe(false)
  expect(citacaoExiste(undefined, t)).toBe(false)
})

test('lê a lista da resposta, com cerca de código ou sem', () => {
  expect(lerLista('```json\n[{"a":1}]\n```')).toEqual([{ a: 1 }])
  expect(lerLista('nada aqui')).toBeUndefined()
  expect(lerLista('[{"a":')).toBeUndefined()
  expect(lerLista('[]')).toEqual([])
})

test('"já está" só derruba com trecho que existe; errado e repetido caem; sem veredito, fica', () => {
  const a = (fato: string) => ({ fato, peso: 2 })
  const nota = () => 'Veio de Vellmar há dez anos, num navio.'
  const r = confirmados(
    [a('0'), a('1'), a('2'), a('3'), a('4'), a('5')],
    [
      { id: 0, veredito: 'ja_esta', onde: 'veio de Vellmar há dez anos' },
      { id: 1, veredito: 'ja_esta', onde: 'trecho que o modelo inventou' },
      { id: 2, veredito: 'errado' },
      { id: 3, veredito: 'repetido' },
      { id: 4, veredito: 'falta', peso: 3 },
    ],
    nota,
  )
  expect(r.map(x => [x.fato, x.peso])).toEqual([['1', 2], ['4', 3], ['5', 2]])
})

test('trecho: desde a abertura, depois só o que veio após a última revisão; sem criação nem /fim', () => {
  const m = [...INICIO, ...vez('ela entra'), ...vez('muda o guia', [uso('Edit', `${V}/Mestre/Guia do mestre.md`)]), ...vez('ela senta'), ...vez('/fim')]
  const l = porRever(m, undefined)
  expect(l.map(v => v.texto)).toEqual(['ela entra', 'ela senta'])
  expect(porRever(m, l[0]?.uuid).map(v => v.texto)).toEqual(['ela senta'])
  expect(porRever(m, 'uuid que sumiu').map(v => v.texto)).toEqual(['ela entra', 'ela senta'])
})

test('pedaços não partem uma vez', () => {
  const l = porRever([...INICIO, ...vez('a'), ...vez('b'), ...vez('c')], undefined)
  const p = pedacos(l, 150)
  expect(p.length).toBe(3)
  expect(p[1]).toContain('[Quem joga] b')
  expect(p[1]).toContain('[Mestre]')
})

test('conversa de criação não é jogo, mesmo citando a cena', () => {
  expect(emJogo([...vez('cria um mod', [uso('Write', `${V}/.claude/skills/x/y.ts`), CENA])])).toBe(false)
  expect(emJogo([...vez('testa', [{ tool: 'Bash', input: { command: `echo x > "${CAMP}/Cena atual.md"` } }])])).toBe(false)
  expect(emJogo(INICIO)).toBe(true)
  expect(emJogo(vez('ela sai', [CENA]))).toBe(true)
  expect(pastaDaCampanha(INICIO)).toBe(CAMP)
})

test('ficha sem as seções de números', () => {
  const t = '# Ana\n\n## Agora\nviva\n\n## Atributos\nFOR 3\n\n## Vida pessoal\ngato\n\n### Inventário\ncorda'
  expect(enxugarFicha(t)).toContain('gato')
  expect(enxugarFicha(t)).not.toContain('FOR 3')
  expect(enxugarFicha(t)).not.toContain('corda')
})

test('diário: conta só a linha sem ✓', () => {
  expect(semVisto('# Diário\n\n> aviso\n\n- ✓ (s1) a\n- (s1) b\n-✓ c\n- (s1) d')).toBe(2)
})

test('rolagens: lê o total do script; dano não precisa de registro; número solto não confunde', () => {
  const u: Uso = { tool: 'Bash', input: { command: 'python Mestre/scripts/rolar.py 3d20h+5 -r "Percepção"' }, result: { stdout: '# Percepção\n3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23\n' } }
  const r = rolagens(porRever([...INICIO, ...vez('rola', [u])], undefined))
  expect(r).toEqual([{ rotulo: 'Percepção', totais: [23] }])
  expect(registrada(r[0]!, 'resultado: 23, sucesso')).toBe(true)
  expect(registrada(r[0]!, 'resultado: 123')).toBe(false)
  expect(precisaDeRegistro({ rotulo: 'dano da faca', totais: [4] })).toBe(false)
  expect(precisaDeRegistro({ rotulo: 'Vontade', totais: [4] })).toBe(true)
})

const ACHADO: Achado = { tipo: 'notas', arquivo: `${SAGA}/NPCs/Dario.md`, fato: 'Veio de Vellmar [[há]] dez anos', citacao: 'Vim de "Vellmar" há dez anos', peso: 3 }

test('a revisão gravada se lê de volta igual, sem wikilink', () => {
  const { itens } = juntar([], [ACHADO, { ...ACHADO, tipo: 'regra-segredos', arquivo: `${SEG}/Cena.md`, citacao: '', fato: 'a | "b"', peso: 1 }], () => 'h1')
  const texto = escreverRevisao(itens)
  expect(texto).not.toContain('[[')
  const volta = lerRevisao(texto)
  expect(volta.length).toBe(2)
  expect(volta[0]?.fato).toBe('Veio de Vellmar há dez anos')
  expect(volta[0]?.citacao).toBe('Vim de "Vellmar" há dez anos')
  expect(escreverRevisao(volta)).toBe(texto)
})

test('o que já está na lista não volta, nem o descartado; regra resolvida pode voltar', () => {
  const regra: Achado = { ...ACHADO, tipo: 'regra-segredos', citacao: '' }
  let { itens } = juntar([], [ACHADO, regra], () => 'h1')
  expect(juntar(itens, [ACHADO, regra], () => 'h1').novos).toBe(0)
  itens = itens.map(i => ({ ...i, marca: i.tipo === 'notas' ? ('-' as const) : ('x' as const), hash: 'ok' }))
  expect(juntar(itens, [ACHADO], () => 'h1').novos).toBe(0)
  expect(juntar(itens, [regra], () => 'h1').novos).toBe(1)
})

test('marcado feito sem o arquivo mudar volta a pendente; mudou, fecha; "não precisa" fecha sem mudar', () => {
  const { itens } = juntar([], [ACHADO], () => 'h1')
  const feito = itens.map(i => ({ ...i, marca: 'x' as const }))
  const volta = conferirFeitos(feito, () => 'h1')
  expect(volta[0]?.marca).toBe(' ')
  expect(volta[0]?.fato).toContain('não mudou')
  expect(conferirFeitos(feito, () => 'h2')[0]).toEqual({ ...feito[0]!, hash: 'ok' })
  expect(conferirFeitos(itens.map(i => ({ ...i, marca: '-' as const })), () => 'h1')[0]?.marca).toBe('-')
})

test('o /check e o aviso não levam fato nem nome', () => {
  const { itens } = juntar([], [ACHADO, { ...ACHADO, tipo: 'furos', citacao: 'outra citação qualquer' }], () => 'h1')
  const t = situacaoTexto(itens, { rodando: false, ultima: '', falhas: 1, tokens: 80_000 }) + aviso(`${SEG}/Revisão.md`, 2, 2)
  expect(t).toContain('Notas: 1 achados')
  expect(t).toContain('1 perguntas falharam')
  expect(t).not.toContain('Dario')
  expect(t).not.toContain('Vellmar há')
})

// --- O mod inteiro, com um vault e um modelo de mentira ---

function motor(on: any, mensagens: () => Mensagem[], arquivos: Map<string, string>, responde: (system: string, prompt: string) => string, cofre = new Map<string, unknown>()) {
  // O mod deduz o vault pela própria pasta; aqui, todo caminho vale como do vault de mentira.
  const dir = (p: string) => p.replace(/\\/g, '/').replace(/^.*?(?=Campanhas(\/|$))/, `${V}/`).replace(/\/$/, '')
  on('session.messages', () => ({ value: mensagens() as never }))
  on('session.id', () => ({ value: 's1' }))
  on('session.cwd', () => ({ value: V }))
  on('clock.now', () => ({ value: 0 }))
  on('store.get', (_: unknown, e: any) => ({ value: cofre.get(e.key) }))
  on('store.set', (_: unknown, e: any) => (cofre.set(e.key, e.value), { value: undefined }))
  on('fs.read', (_: unknown, e: any) => {
    // As revisões com modelo, ligadas na pasta (o padrão de fábrica é desligado).
    if (/\.claude\/revisor\.json$/.test(e.path.replace(/\\/g, '/')) && !arquivos.has('padrao')) return { value: '{"modelo": true}' }
    const t = arquivos.get(dir(e.path))
    if (t === undefined) throw new Error('não existe')
    return { value: t }
  })
  on('fs.write', (_: unknown, e: any) => (arquivos.set(dir(e.path), e.text ?? e.content ?? e.data), { value: undefined }))
  on('fs.list', (_: unknown, e: any) => {
    const base = `${dir(e.path)}/`
    const nomes = new Map<string, string>()
    for (const f of arquivos.keys()) if (f.startsWith(base)) nomes.set(f.slice(base.length).split('/')[0]!, f.slice(base.length).includes('/') ? 'dir' : 'file')
    return { value: [...nomes].map(([name, kind]) => ({ name, kind, mtimeMs: 0 })) }
  })
  on('model.complete', (_: unknown, e: any) => ({ value: { isAnswered: true, text: responde(e.system, e.prompt), usage: { input_tokens: 10 } } }))
  on('classic.UserPromptSubmit', () => ({}))
  on('command.register', () => ({ value: { command: 'check' } }))
  on('turn.complete', () => ({ text: 'ok' }))
}

// Sem relógio no teste: cada ida ao motor dá a vez ao que roda solto.
const espera = async ($: any, ok: () => boolean) => {
  for (let i = 0; i < 600 && !ok(); i++) await $.command.run({ command: 'check', args: '' })
}

test('depois do arquivista: acha, confere, grava velado e avisa uma vez, sem conteúdo', async ($, on) => {
  const arquivos = new Map([
    [`${V}/${CAMP}/Diário da sessão.md`, '- (s1) sem visto'],
    [`${V}/${SAGA}/NPCs/Dario.md`, '# Dario\nguarda do porto'],
    [`${V}/${SAGA}/Personagens/Ana.md`, '---\ncampanha: Camp\n---\n# Ana'],
    [`${V}/${SEG}/Cena.md`, '# Cena'],
    [`${V}/${SAGA}/Segredos/Entidades/Dario (segredo).md`, '# Dario (segredo)\n## Agora\n> Atualizado: sessão 1'],
    [`${V}/${SAGA}/Segredos/Outra campanha/Segredos.md`, 'NÃO LER'],
  ])
  const longa = `${'O vento bate na porta do armazém e ninguém responde. '.repeat(20)}— Vim de Vellmar há dez anos, e nunca mais voltei.`
  const prompts: string[] = []
  const m = [...INICIO, ...vez('ela pergunta', [], longa), ...vez('ela sai', [CENA], longa)]
  motor(on, () => m, arquivos, (system, prompt) => {
    prompts.push(prompt)
    if (system.startsWith('Recebe um trecho')) return JSON.stringify([`${SAGA}/NPCs/Dario.md`, 'inventado.md'])
    if (system.includes('a de "Dario"')) {
      return JSON.stringify([
        { citacao: 'Vim de Vellmar há dez anos, e nunca mais voltei', fato: 'veio de Vellmar', peso: 2 },
        { citacao: 'frase que não existe no trecho', fato: 'inventado', peso: 3 },
      ])
    }
    return '[]'
  })
  await $.turn.complete({ answer: 'ok' } as never)
  const rev = `${V}/${SEG}/Revisão.md`
  await espera($, () => arquivos.has(rev))
  const itens = lerRevisao(arquivos.get(rev) ?? '')
  expect(itens.filter(i => i.tipo === 'notas').map(i => i.fato)).toEqual(['veio de Vellmar'])
  expect(itens.some(i => i.tipo === 'regra-notas' && i.fato.includes('sem ✓'))).toBe(true)
  expect(prompts.some(p => p.includes('NÃO LER'))).toBe(false)
  await espera($, () => false)
  const r: any = await $.classic.UserPromptSubmit({ prompt: 'ela olha' } as never)
  expect(r.additionalContext[0]).toContain('Revisão.md')
  expect(r.additionalContext[0]).not.toContain('Vellmar')
  const r2: any = await $.classic.UserPromptSubmit({ prompt: 'ela olha' } as never)
  expect(r2.additionalContext).toBeUndefined()
  const c: any = await $.command.run({ command: 'check', args: '' } as never)
  expect(c.text).toContain('Notas: 2 achados')
  expect(c.isTextDisplayOnly).toBe(true)
})

test('conversa de criação: o modelo nunca é chamado', async ($, on) => {
  let chamadas = 0
  const m = vez('cria', [uso('Write', `${V}/.claude/skills/x/y.ts`), CENA], 'x'.repeat(4000))
  motor(on, () => m, new Map(), () => (chamadas++, '[]'))
  await $.turn.complete({ answer: 'ok' } as never)
  await espera($, () => false)
  expect(chamadas).toBe(0)
})

test('/check off: nada roda', async ($, on) => {
  let chamadas = 0
  motor(on, () => [...INICIO, ...vez('ela sai', [CENA], 'x '.repeat(2000))], new Map(), () => (chamadas++, '[]'))
  await $.command.run({ command: 'check', args: 'off' } as never)
  await $.turn.complete({ answer: 'ok' } as never)
  await espera($, () => false)
  expect(chamadas).toBe(0)
})

test('depois do /fim não há cena a rever, até outra sessão abrir', () => {
  expect(depoisDoFim([...INICIO, ...vez('ela entra')])).toBe(false)
  expect(depoisDoFim([...INICIO, ...vez('/fim'), ...vez('nota 9', [CENA])])).toBe(true)
  expect(depoisDoFim([...INICIO, ...vez('/fim'), ...INICIO])).toBe(false)
  expect(pastaDoCaminho(`C:\\Vault\\${CAMP.replace(/\//g, '\\')}\\Cena atual.md`)).toBe(CAMP)
  expect(pastaDoCaminho(`${V}/${CAMP}/_campanha.md`)).toBeUndefined()
})

test('pendência de outra conversa: avisa ao ler a cena, uma vez, sem conteúdo', async ($, on) => {
  const { itens } = juntar([], [ACHADO], () => 'h1')
  motor(on, () => INICIO, new Map([[`${V}/${SEG}/Revisão.md`, escreverRevisao(itens)]]), () => '[]')
  on('tool.call', () => ({ result: {} }))
  const outra: any = await $.tool.call({ tool: 'Read', file_path: `${V}/${CAMP}/_campanha.md` } as never)
  expect(outra.context).toBeUndefined()
  const r: any = await $.tool.call({ tool: 'Read', file_path: `${V}/${CAMP}/Cena atual.md` } as never)
  expect(r.context[0]).toContain('1 pendente')
  expect(r.context[0]).not.toContain('Vellmar')
  const r2: any = await $.tool.call({ tool: 'Read', file_path: `${V}/${CAMP}/Cena atual.md` } as never)
  expect(r2.context).toBeUndefined()
})

test('/fim: os furos começam na mensagem, e repetem no fim só se os segredos mudaram', async ($, on) => {
  const segredo = `${V}/${SEG}/Segredos.md`
  const arquivos = new Map([[segredo, 'O incêndio do armazém foi em 12/03. Outro dia: o incêndio do armazém foi em 14/03.']])
  let buscas = 0
  let repetiu = false
  // Trecho pequeno demais: a revisão dele sai cedo e não pode travar a fila.
  const m = [...INICIO, ...vez('/fim', [], 'ok')]
  motor(on, () => m, arquivos, (system, prompt) => {
    if (!system.startsWith('Você confere a coerência')) return system.startsWith('Confira contradições') ? '[{"id":0,"ok":true},{"id":1,"ok":false}]' : '[]'
    buscas += 1
    if (prompt.includes('JÁ APONTADOS')) repetiu = true
    return buscas > 2 ? '[]' : JSON.stringify([{ citacao: 'O incêndio do armazém foi em 12/03', arquivo: `${SEG}/Segredos.md`, citacao2: 'o incêndio do armazém foi em 14/03', arquivo2: `${SEG}/Segredos.md`, fato: 'data', tipo: 'contradicao', peso: 2 }])
  })
  await $.classic.UserPromptSubmit({ prompt: '/fim' } as never)
  await espera($, () => arquivos.has(`${V}/${SEG}/Revisão.md`))
  expect(buscas).toBe(2)
  expect(lerRevisao(arquivos.get(`${V}/${SEG}/Revisão.md`) ?? '').filter(i => i.tipo === 'furos').length).toBe(1)
  await $.turn.complete({ answer: 'ok' } as never)
  await espera($, () => false)
  expect(buscas).toBe(2)
  arquivos.set(segredo, `${arquivos.get(segredo)} E a Mira sabe.`)
  await $.turn.complete({ answer: 'ok' } as never)
  await espera($, () => buscas > 2)
  expect(buscas).toBe(3)
  expect(repetiu).toBe(true)
})

test('resumo muda com o texto', () => {
  expect(resumoDe('a')).not.toBe(resumoDe('b'))
})

test('de fábrica, as revisões com modelo não rodam, e o /check diz que estão disponíveis; /check on liga', async ($, on) => {
  let chamadas = 0
  const longa = 'O vento bate na porta do armazém e ninguém responde. '.repeat(40)
  const arquivos = new Map([['padrao', ''], [`${V}/${SAGA}/NPCs/Dario.md`, '# Dario']])
  motor(on, () => [...INICIO, ...vez('ela sai', [CENA], longa)], arquivos, () => (chamadas++, '[]'))
  await $.turn.complete({ answer: 'ok' } as never)
  for (let i = 0; i < 60; i++) await $.command.run({ command: 'check', args: '' } as never)
  expect(chamadas).toBe(0)
  expect(((await $.command.run({ command: 'check', args: '' } as never)) as any).text).toContain('disponíveis, mas desligadas')
  await $.command.run({ command: 'check', args: 'on' } as never)
  await $.turn.complete({ answer: 'ok' } as never)
  await espera($, () => chamadas > 0)
  expect(chamadas).toBeGreaterThan(0)
})

const sh = (command: string, tool = 'Bash'): Uso => ({ tool, input: { command } })

test('comando que lê a cena, e o que só cita, busca ou grava', () => {
  for (const c of [
    `cat "${CAMP}/Cena atual.md"`,
    `cd "${V}" && sed -n 1,40p "${CAMP}/Cena atual.md" | head -5`,
    `for f in AGENTS.md "$S/Cena atual.md"; do cat "$f"; done`,
    `cd "${CAMP}"; head -60 "Cena atual.md"`,
  ]) expect([c, leCena(sh(c))]).toEqual([c, true])
  expect(leCena(sh(`Get-Content "${CAMP.replace(/\//g, '\\')}\\Cena atual.md"`, 'PowerShell'))).toBe(true)
  for (const c of [
    `grep -n "porto" "${CAMP}/Cena atual.md" | head -5`,
    `git log --oneline -- "${CAMP}/Cena atual.md"`,
    `wc -w "${CAMP}/Cena atual.md"`,
    `cat > "${CAMP}/Cena atual.md" <<'E'\nx\nE`,
    `cat "${CAMP}/Outra.md"`,
    'echo "Cena atual.md"',
  ]) expect([c, leCena(sh(c))]).toEqual([c, false])
})

test('a campanha da cena lida por comando', () => {
  const cenas = new Map([[CAMP, 10], [`${SAGA}/Outra`, 20]])
  expect(campanhaLida(sh(`cat "${V}/${CAMP}/Cena atual.md"`), cenas)).toBe(CAMP)
  expect(campanhaLida(sh('cat "$S/Cena atual.md"'), cenas)).toBe(`${SAGA}/Outra`)
  // Um vault de mentira: a campanha citada não existe aqui.
  expect(campanhaLida(sh('cat "Campanhas/Outra Saga/X/Cena atual.md"'), cenas)).toBeUndefined()
  expect(campanhaLida(sh('cat "$S/Cena atual.md"'), new Map())).toBeUndefined()
})

test('pendência de outra conversa, com as revisões desligadas: avisa quando um comando lê a cena', async ($, on) => {
  const { itens } = juntar([], [ACHADO], () => 'h1')
  motor(on, () => INICIO, new Map([[`${V}/${SEG}/Revisão.md`, escreverRevisao(itens)], [`${V}/${CAMP}/Cena atual.md`, 'x'], ['padrao', 'desligado']]), () => '[]')
  let sai: any = { result: { stdout: 'x' } }
  on('tool.call', () => sai)
  const roda = async (command: string, extra = {}): Promise<any> => await $.tool.call({ tool: 'Bash', command, ...extra } as never)
  expect((await roda(`grep -n x "${CAMP}/Cena atual.md"`)).context).toBeUndefined()
  expect((await roda(`cat "${CAMP}/Cena atual.md"`, { agentId: 'sub' })).context).toBeUndefined()
  sai = { isError: true, text: 'Exit code 1', result: 'Error' }
  expect((await roda(`cat "${CAMP}/Cena atual.md"`)).context).toBeUndefined()
  sai = { result: { stdout: 'x' } }
  const r = await roda('S="x"; cat "$S/Cena atual.md"')
  expect(r.context[0]).toContain('1 pendente')
  expect(r.context[0]).not.toContain('Vellmar')
  expect((await roda(`cat "${CAMP}/Cena atual.md"`)).context).toBeUndefined()
})

// O comando que toca os segredos e falha fica gravado sem a marca de erro.
const COM_ERRO = '🔒 lado do mestre · terminou com erro'

test('comando velado com erro não conta como gravação', () => {
  const u = sh(`echo x >> "${CAMP}/Cena atual.md" && echo y >> "${SEG}/Cena.md"`)
  expect(gravou({ ...u, result: { stdout: '🔒 lado do mestre' } }, 'Cena atual.md')).toBe(true)
  expect(gravou({ ...u, result: { stdout: COM_ERRO } }, 'Cena atual.md')).toBe(false)
  expect(gravou({ ...u, text: COM_ERRO }, 'Cena atual.md')).toBe(false)
})

test('rolagem de comando com erro também pede registro, velada ou não', () => {
  const u = sh('python Mestre/scripts/rolar.py 1d20 -r "Percepção"; ls falta')
  const linhas = '# Percepção\n1d20: [9] -> soma 9 = 9'
  for (const extra of [{ isError: true, result: 'Error', text: `Exit code 2\n${linhas}` }, { result: { stdout: `${COM_ERRO}\n${linhas}` } }]) {
    expect(rolagens(porRever([...INICIO, ...vez('rola', [{ ...u, ...extra }])], undefined))).toEqual([{ rotulo: 'Percepção', totais: [9] }])
  }
})

test('cena lida por um comando velado com erro não lembra as pendências', async ($, on) => {
  const { itens } = juntar([], [ACHADO], () => 'h1')
  motor(on, () => INICIO, new Map([[`${V}/${SEG}/Revisão.md`, escreverRevisao(itens)], [`${V}/${CAMP}/Cena atual.md`, 'x']]), () => '[]')
  on('tool.call', () => ({ result: { stdout: COM_ERRO, stderr: '' } }))
  expect(((await $.tool.call({ tool: 'Bash', command: `cat "${CAMP}/Cena atual.md"` } as never)) as any).context).toBeUndefined()
})

test('o registro do disco vale mais que o texto e que o erro', () => {
  const u = sh(`echo x >> "${CAMP}/Cena atual.md"; ls falta`)
  const arq = (extra: Partial<Uso>) => arquivou(vezes(vez('x', [{ ...u, ...extra }]))[0]!)
  expect(arq({})).toBe(true)
  expect(arq({ gravou: { cena: false, diario: false } })).toBe(false)
  expect(arq({ isError: true })).toBe(false)
  expect(arq({ isError: true, gravou: { cena: true, diario: false } })).toBe(true)
  // Com o disco, um comando também mostra que a conversa é de jogo.
  expect(emJogo(vez('x', [u]))).toBe(false)
  expect(emJogo(vez('x', [{ ...u, gravou: { cena: true, diario: false } }]))).toBe(true)
  expect(emJogo(vez('x', [{ ...CENA, gravou: { cena: false, diario: false } }]))).toBe(false)
})

test('abrir sessão é ler a cena e o guia; citar ou buscar não é', () => {
  const abre = (c: string) => abriu(vezes(vez('bora', [sh(c)]))[0]!)
  expect(abre(`cat "Mestre/Guia do mestre.md" "${CAMP}/Cena atual.md"`)).toBe(true)
  expect(abre(`grep -n x "Mestre/Guia do mestre.md" "${CAMP}/Cena atual.md"`)).toBe(false)
  expect(abre(`sed -n 1,9p "${CAMP}/Cena atual.md"`)).toBe(false)
})

test('o que a chamada gravou fica guardado por id', async ($, on) => {
  const arquivos = new Map([[`${V}/${CAMP}/Cena atual.md`, 'x']])
  const cofre = new Map<string, unknown>()
  motor(on, () => [], arquivos, () => '[]', cofre)
  on('store.keys', () => ({ value: [...cofre.keys()] }))
  on('tool.call', () => ({ result: { stdout: '' } }))
  await $.tool.call({ tool: 'Bash', command: `echo x >> "${CAMP}/Cena atual.md"`, tool_use_id: 't1' } as never)
  expect((cofre.get('gravou:s1') as any)?.ids).toEqual([['t1', '']])
})
