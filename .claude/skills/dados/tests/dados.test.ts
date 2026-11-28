import { expect, test } from 'claude-code/testing'
import { cartaoSvg } from '../hooks/cartao'
import { conferir, lerLinha, lerSaida } from '../hooks/rolagem'

// Saídas no formato do rolar.py, com números de mentira.
const SAIDA = '# ataque do zumbi\n3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23\n1d8-1: [7] -> soma 7 - 1 = 6\n'
const SAIDA_NAT = '1d20: [20] -> soma 20 = 20  (20 natural)\n'

test('lê uma linha do script, também dentro de bloco de código', () => {
  const l = lerLinha('  `3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23`')
  expect(l?.dados).toEqual([18, 4, 2])
  expect(l?.como).toBe('maior')
  expect(l?.modificador).toBe(5)
  expect(l?.total).toBe(23)
  expect(lerLinha('1d8-1: [7] -> soma 7 - 1 = 6')?.modificador).toBe(-1)
  expect(lerLinha(SAIDA_NAT.trim())?.natural20).toBe(true)
  expect(lerLinha('o zumbi tirou 23')).toBeUndefined()
})

test('lê o rótulo e as linhas de uma saída', () => {
  const r = lerSaida(SAIDA)
  expect(r.rotulo).toBe('ataque do zumbi')
  expect(r.linhas.map(l => l.total)).toEqual([23, 6])
})

test('selo: resposta com a saída real passa', () => {
  const texto = 'O zumbi ataca.\n```\n# ataque do zumbi\n3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23\n1d8-1: [7] -> soma 7 - 1 = 6\n```\nAcerta.'
  expect(conferir(texto, [lerSaida(SAIDA)], [])).toEqual([])
})

test('selo: linha com número trocado é pega', () => {
  const texto = '```\n3d20h+5: [18, 4, 2] -> maior 18 + 5 = 22\n1d8-1: [7] -> soma 7 - 1 = 6\n```'
  const problemas = conferir(texto, [lerSaida(SAIDA)], [])
  expect(problemas.some(p => p.includes('= 22') && p.includes('não deu esse resultado'))).toBe(true)
  expect(problemas.some(p => p.includes('= 23') && p.includes('não aparece'))).toBe(true)
})

test('selo: rolagem inventada, sem script, é pega', () => {
  const problemas = conferir('```\n1d20: [15] -> soma 15 = 15\n```', [], [])
  expect(problemas.length).toBe(1)
})

test('selo: rolagem feita e não mostrada é pega', () => {
  const problemas = conferir('O zumbi erra.', [lerSaida(SAIDA)], [])
  expect(problemas.length).toBe(2)
})

test('selo: citar uma rolagem de um turno anterior passa', () => {
  expect(conferir('Lembra: `1d20: [20] -> soma 20 = 20  (20 natural)`', [], [lerSaida(SAIDA_NAT)])).toEqual([])
})

test('selo: o mesmo rótulo rolado duas vezes no turno é pego', () => {
  const outra = '# ataque do zumbi\n3d20h+5: [3, 9, 11] -> maior 11 + 5 = 16\n1d8-1: [2] -> soma 2 - 1 = 1\n'
  const texto = [SAIDA, outra].join('\n')
  const problemas = conferir(texto, [lerSaida(SAIDA), lerSaida(outra)], [])
  expect(problemas.length).toBe(1)
  expect(problemas[0]).toContain('2 vezes')
})

test('cartão: o dado mantido é o único preenchido; o 20 natural ganha marca', () => {
  const svg = cartaoSvg(lerSaida(SAIDA))
  expect(svg.match(/url\(#d0\)/g)?.length).toBe(1)
  expect(svg).toContain('>23<')
  expect(svg).toContain('ATAQUE DO ZUMBI')
  expect(cartaoSvg(lerSaida(SAIDA_NAT))).toContain('20 NATURAL')
})

// As mensagens do turno, como o engine entrega.
const mensagens = (texto: string, saidas: string[]) => [
  { role: 'user', text: 'eu ataco', toolUses: [] },
  {
    role: 'assistant',
    text: '',
    toolUses: saidas.map((s, i) => ({ tool_use_id: `t${i}`, tool: 'Bash', input: { command: 'python Mestre/scripts/rolar.py 3d20h+5 1d8-1 -r "ataque do zumbi"' }, result: { stdout: s, stderr: '', interrupted: false } })),
  },
  { role: 'user', text: '', toolUses: [], toolResults: saidas.map((s, i) => ({ tool_use_id: `t${i}`, text: s })) },
  { role: 'assistant', text: texto, toolUses: [] },
]

test('o selo barra a resposta com rolagem que não bate', async ($, on) => {
  on('session.messages', () => ({ value: mensagens('O zumbi tira `1d20: [19] -> soma 19 = 19`.', [SAIDA]) as never }))
  on('classic.Stop', () => ({}))
  const r: any = await $.classic.Stop({ stop_hook_active: false })
  expect(String(r.block)).toContain('selo dos dados')
})

test('o selo deixa passar a resposta certa, e não barra duas vezes', async ($, on) => {
  on('session.messages', () => ({ value: mensagens(`\`\`\`\n${SAIDA}\`\`\``, [SAIDA]) as never }))
  on('classic.Stop', () => ({}))
  const certo: any = await $.classic.Stop({ stop_hook_active: false })
  expect(certo.block).toBeUndefined()
  const segunda: any = await $.classic.Stop({ stop_hook_active: true })
  expect(segunda.block).toBeUndefined()
})

test('o cartão aparece embaixo da linha do rolar.py no app, e só nela', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'linha do motor' })
  })
  const linha = (command: string, stdout: string) => ({
    plugin: 'dados',
    component: 'ToolUse',
    surface: 'desktop',
    props: { tool_use_id: 'x', tool: 'Bash', input: { command }, output: { stdout, stderr: '', interrupted: false }, isRunning: false, isErrored: false, isInterrupted: false },
  }) as const

  const rolagem = await $.ui.mount(linha('python Mestre/scripts/rolar.py 3d20h+5 1d8-1', SAIDA))
  expect((await rolagem.find({ type: 'Text' }))?.text).toBe('linha do motor')
  expect(await rolagem.find({ type: 'Svg' })).toBeDefined()
  await rolagem.unmount()

  const outro = await $.ui.mount(linha('ls', 'a\nb'))
  expect(await outro.find({ type: 'Svg' })).toBeUndefined()
  await outro.unmount()
})

test('o cartão aparece mesmo quando a linha chega sem a saída (busca pelo id)', async ($, on) => {
  on('tool.call', () => ({ result: { stdout: SAIDA, stderr: '', interrupted: false } }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'linha do motor' })
  })
  await $.tool.call({ tool: 'Bash', command: 'python Mestre/scripts/rolar.py 3d20h+5 1d8-1', tool_use_id: 'r1' } as never)
  const ui = await $.ui.mount({
    plugin: 'dados',
    component: 'ToolUse',
    surface: 'desktop',
    props: { tool_use_id: 'r1', tool: 'Bash', input: { command: 'python Mestre/scripts/rolar.py 3d20h+5 1d8-1' }, isRunning: false, isErrored: false, isInterrupted: false },
  })
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})

test('cartão: a conta aparece por extenso (modificador e "=")', () => {
  const svg = cartaoSvg(lerSaida(SAIDA))
  expect(svg).toContain('>+5<')
  expect(svg).toContain('>−1<')
  expect(svg.match(/>=</g)?.length).toBe(2)
  expect(cartaoSvg(lerSaida(SAIDA_NAT))).not.toContain('>+0<')
})
