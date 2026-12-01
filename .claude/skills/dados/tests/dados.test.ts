import { expect, test } from 'claude-code/testing'
import { cartaoSvg } from '../hooks/cartao'
import { gravaEROla } from '../hooks/gravacao'
import { conferir, lerLinha, lerSaida, pedeLembrete } from '../hooks/rolagem'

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

// O aviso da gravação. Caminhos de mentira.
const CENA = 'Campanhas/Saga Teste/Segredos/Camp/Cena.md'
const ROLA = 'python Mestre/scripts/rolar.py 3d20h+5 -r "Heroína: Percepção"'

test('aviso: o que é gravar a Cena.md e rolar', () => {
  for (const c of [
    `echo "x" >> "${CENA}" && ${ROLA}`,
    `python - <<'E'\np='${CENA}'\nopen(p,'a').write('x')\nE\n${ROLA}`,
    `sed -i 's/a/b/' "${CENA}"; ${ROLA}`,
    `Add-Content "${CENA.replace(/\//g, '\\')}" 'x'; ${ROLA}`,
    `cd "Campanhas/Saga Teste/Segredos/Camp" && cat >> Cena.md <<'E'\nx\nE\n${ROLA}`,
  ]) expect([c, gravaEROla(c)]).toEqual([c, true])
  for (const c of [
    ROLA,
    `cat "${CENA}" && ${ROLA}`,
    `grep -n DT "${CENA}" 2>/dev/null; ${ROLA}`,
    `${ROLA}; echo x >> "${CENA}"`,
    `echo x >> "Campanhas/Saga Teste/Camp/Diário da sessão.md" && ${ROLA}`,
    `echo x >> "Campanhas/Saga Teste/Camp/Outra Cena.md" && ${ROLA}`,
    `echo x >> "${CENA}"`,
  ]) expect([c, gravaEROla(c)]).toEqual([c, false])
  expect(gravaEROla(undefined)).toBe(false)
})

// Um vault de mentira: `cena` é a data da Cena.md (undefined: não existe).
const vault = (on: any, estado: { cena?: number; falha?: boolean }, roda: () => any) => {
  const raiz = 'X:/vault'
  const dirs: Record<string, string[]> = { '': ['Campanhas'], Campanhas: ['Saga Teste'], 'Campanhas/Saga Teste': ['Segredos'], 'Campanhas/Saga Teste/Segredos': ['Camp', 'Entidades'] }
  const rel = (p: string) => {
    const c = String(p).replace(/\\/g, '/')
    return c.startsWith(raiz) ? c.slice(raiz.length).replace(/^\//, '') : undefined
  }
  const lidos: string[] = []
  on('session.cwd', () => ({ value: raiz }))
  on('fs.exists', (_: unknown, e: any) => ({ value: rel(e.path) !== undefined && dirs[rel(e.path)!] !== undefined }))
  on('fs.read', (_: unknown, e: any) => (lidos.push(e.path), { value: '' }))
  on('fs.list', (_: unknown, e: any) => {
    if (estado.falha) throw new Error('disco')
    const r = rel(e.path)
    const entradas = (dirs[r ?? '-'] ?? []).map(name => ({ name, kind: 'dir', mtimeMs: 0, size: 0, isLink: false }))
    if (r === 'Campanhas/Saga Teste/Segredos/Camp' && estado.cena !== undefined) entradas.push({ name: 'Cena.md', kind: 'file', mtimeMs: estado.cena, size: 10, isLink: false })
    return { value: entradas }
  })
  on('tool.call', () => roda())
  return lidos
}
const chamar = ($: any, command: string, id: string): Promise<any> => $.tool.call({ tool: 'Bash', command, tool_use_id: id })
const CERTO = { result: { stdout: SAIDA, stderr: '', interrupted: false } }
const GRAVA_E_ROLA = `echo x >> "${CENA}"; ${ROLA}`
// O lembrete do dado pode vir junto; estes testes olham só o aviso.
const semLembrete = (c: string[] | undefined) => (c ?? []).filter(t => !t.includes('(lembrete)'))

test('aviso: rolou e nenhuma Cena.md mudou; nada é barrado nem lido', async ($, on) => {
  const lidos = vault(on, { cena: 1 }, () => CERTO)
  const r = await chamar($, GRAVA_E_ROLA, 'g1')
  expect(r.deny).toBeUndefined()
  expect(r.result.stdout).toBe(SAIDA)
  expect(r.context.join('')).toContain('aviso da gravação')
  expect(r.context.join('')).not.toContain('Camp')
  expect(lidos).toEqual([])
})

test('aviso: calado quando a Cena.md mudou ou nasceu', async ($, on) => {
  const estado: { cena?: number } = {}
  vault(on, estado, () => ((estado.cena = (estado.cena ?? 0) + 1), CERTO))
  expect(semLembrete((await chamar($, GRAVA_E_ROLA, 'g2')).context)).toEqual([])
  expect(semLembrete((await chamar($, GRAVA_E_ROLA, 'g3')).context)).toEqual([])
})

test('aviso: lê a rolagem também quando o resultado vem velado', async ($, on) => {
  vault(on, { cena: 1 }, () => ({ result: { stdout: '🔒 lado do mestre', stderr: '' }, context: [`guarda: resultado\n${SAIDA}`] }))
  const r = await chamar($, GRAVA_E_ROLA, 'g4')
  expect(semLembrete(r.context).length).toBe(2)
  expect(r.context[1]).toContain('aviso da gravação')
})

test('aviso: calado sem dado, em chamada recusada, sem gravação e com erro ao listar', async ($, on) => {
  const estado = { cena: 1, falha: false }
  let sai: any = { result: { stdout: 'Traceback', stderr: '' } }
  vault(on, estado, () => sai)
  expect((await chamar($, GRAVA_E_ROLA, 'g5')).context ?? []).toEqual([])
  sai = { deny: 'não' }
  expect((await chamar($, GRAVA_E_ROLA, 'g6')).deny).toBe('não')
  sai = CERTO
  expect(semLembrete((await chamar($, ROLA, 'g7')).context)).toEqual([])
  estado.falha = true
  expect(semLembrete((await chamar($, GRAVA_E_ROLA, 'g8')).context)).toEqual([])
})

// Com o guarda-dos-segredos, o resultado gravado é o cadeado e as linhas do dado.
test('o selo e o cartão leem a rolagem junto do cadeado', async ($, on) => {
  const velada = `🔒 lado do mestre\n${SAIDA}`
  on('session.messages', () => ({ value: mensagens(`\`\`\`\n${SAIDA}\`\`\``, [velada]) as never }))
  on('classic.Stop', () => ({}))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: '🔒 Bash' })
  })
  const r: any = await $.classic.Stop({ stop_hook_active: false })
  expect(r.block).toBeUndefined()
  const ui = await $.ui.mount({
    plugin: 'dados',
    component: 'ToolUse',
    surface: 'desktop',
    props: { tool_use_id: 'v1', tool: 'Bash', input: { command: ROLA }, output: { stdout: velada, stderr: '', interrupted: false }, isRunning: false, isErrored: false, isInterrupted: false },
  })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('🔒 Bash')
  expect(await ui.find({ type: 'Svg' })).toBeDefined()
  await ui.unmount()
})

test('lembrete: em que rolagem ele cabe', () => {
  expect(pedeLembrete(SAIDA)).toBe(true)
  expect(pedeLembrete(SAIDA_NAT)).toBe(true)
  expect(pedeLembrete('# zumbi: dano\n1d8: [3] -> soma 3 = 3')).toBe(false)
  expect(pedeLembrete('# Iniciativa dos três\n1d20: [3] -> soma 3 = 3')).toBe(false)
  expect(pedeLembrete('# Heroína: Vontade\n1d20: [3] -> soma 3 = 3\n# Heroína: dano\n1d4: [1] -> soma 1 = 1')).toBe(true)
  expect(pedeLembrete('# título\nsem dado')).toBe(false)
})

test('lembrete: uma vez por resposta, e de novo na seguinte', async ($, on) => {
  vault(on, { cena: 1 }, () => CERTO)
  on('classic.UserPromptSubmit', () => ({}))
  const tem = (r: any) => (r.context ?? []).some((t: string) => t.includes('dados (lembrete)'))
  await $.classic.UserPromptSubmit({ prompt: 'rola' } as never)
  expect(tem(await chamar($, ROLA, 'l1'))).toBe(true)
  expect(tem(await chamar($, ROLA, 'l2'))).toBe(false)
  await $.classic.UserPromptSubmit({ prompt: 'rola de novo' } as never)
  expect(tem(await chamar($, 'ls', 'l3'))).toBe(false)
  expect(tem(await chamar($, GRAVA_E_ROLA, 'l4'))).toBe(true)
})
