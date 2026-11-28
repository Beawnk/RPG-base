import { expect, test } from 'claude-code/testing'
import { lerCena, lerPersonagem, resumo } from '../hooks/ler'

// Notas de mentira, no formato dos templates do vault.
const CENA = `---
tipo: cena
---
# Cena atual

- Onde: o prédio da [[Agência Norte|agência]], **sala do R.H.** Fulana no segundo monitor.
- Quando: sábado, 02/03/2030, ~9h. Chove.
- Quem está presente: [[Fulana Teste]] e o [[Beltrano Silva|Beltrano]], no R.H. O [[Ciclano]] no corredor.
- O que está em jogo agora: o arquivo perdido (p. 12 do livro). Nada urgente.
- Perigos à vista: nenhum.
- Relógios correndo: à tarde, a reunião com o [[Ciclano]]. Domingo, a entrega (só desta vez; \`_campanha.md\`). Segunda, 7h, a viagem.
- Sinais já usados nesta sessão: (zera no \`/fim\`)
`

const FICHA = `---
tipo: personagem
campanha: Campanha B
status: viva
---
# Fulana Teste

## Estado
- Vida / HP: HP 17/17 · Mana 3/6 (2 gastos, sessão 1; +1 dormindo) · Sanidade 4/16 (−12, sessão 2) · Exausta
- Como voltam (livro, p. 40): dormindo.
- Condições: nenhuma
- Recursos: 12 moedas · kit: ainda não tem; taser 2/2

## Inventário
- HP 1/1 aqui não conta
`

test('a cena sai em uma frase por linha, sem wikilink nem negrito', () => {
  const cena = lerCena(CENA, 'Campanha B')
  expect(cena.onde).toBe('o prédio da agência, sala do R.H.')
  expect(cena.quando).toBe('sábado, 02/03/2030, ~9h.')
  expect(cena.quem).toBe('Fulana Teste e o Beltrano, no R.H.')
  expect(cena.emJogo).toBe('o arquivo perdido (p. 12 do livro).')
  expect(cena.perigos).toBe('nenhum.')
  expect(cena.relogios).toEqual([
    'à tarde, a reunião com o Ciclano.',
    'Domingo, a entrega (só desta vez; _campanha.md).',
    'Segunda, 7h, a viagem.',
  ])
})

test('cada NOME a/b da linha de vida vira barra; o resto fica como texto', () => {
  const p = lerPersonagem(FICHA, 'Fulana Teste.md')
  expect(p.nome).toBe('Fulana Teste')
  expect(p.barras).toEqual([
    { nome: 'HP', atual: 17, maximo: 17 },
    { nome: 'Mana', atual: 3, maximo: 6 },
    { nome: 'Sanidade', atual: 4, maximo: 16 },
  ])
  expect(p.outros).toEqual(['Exausta'])
  expect(p.condicoes).toBe('nenhuma')
  expect(p.recursos).toBe('12 moedas')
})

test('campo vazio do template não aparece', () => {
  const cena = lerCena('- Onde:\n- Quando: (dia, hora, clima)\n', 'X')
  expect(cena.onde).toBeUndefined()
  expect(cena.quando).toBeUndefined()
  expect(cena.relogios).toEqual([])
})

test('o resumo do /cena traz cena, barras e relógios', () => {
  const texto = resumo(lerCena(CENA, 'Campanha B'), [lerPersonagem(FICHA, 'Fulana Teste.md')])
  expect(texto).toContain('**Cena · Campanha B**')
  expect(texto).toContain('📍 o prédio da agência, sala do R.H.')
  expect(texto).toContain('**Fulana Teste**: HP 17/17 · Mana 3/6 · Sanidade 4/16 · Exausta · Condições: nenhuma · 12 moedas')
  expect(texto).toContain('⏳ **Relógios (3)**')
})

test('o painel mostra a campanha da Cena atual mais recente e nunca abre Segredos', async ($, on) => {
  const abertos: string[] = []
  const pasta = (name: string) => ({ name, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false })
  const arquivo = (name: string, mtimeMs = 0) => ({ name, kind: 'file' as const, size: 1, mtimeMs, isLink: false })
  const normal = (p: string) => p.replace(/\\/g, '/')

  on('fs.exists', (_, e) => ({ value: /\/Campanhas$|\/Personagens$/.test(normal(e.path)) }))
  on('fs.list', (_, e) => {
    const p = normal(e.path ?? '')
    abertos.push(p)
    if (p.endsWith('/Campanhas')) return { value: [pasta('Saga X'), arquivo('_leia.md')] }
    if (p.endsWith('/Saga X')) return { value: [pasta('Campanha A'), pasta('Campanha B'), pasta('Personagens'), pasta('Segredos')] }
    if (p.endsWith('/Campanha A')) return { value: [arquivo('Cena atual.md', 100)] }
    if (p.endsWith('/Campanha B')) return { value: [arquivo('Cena atual.md', 200)] }
    if (p.endsWith('/Personagens')) return { value: [arquivo('Fulana Teste.md')] }
    return { value: [] }
  })
  on('fs.read', (_, e) => {
    const p = normal(e.path)
    abertos.push(p)
    if (p.endsWith('/Campanha B/Cena atual.md')) return { value: CENA }
    if (p.endsWith('/Personagens/Fulana Teste.md')) return { value: FICHA }
    return { value: '' }
  })
  on('command.register', () => ({ value: { command: 'cena' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('session.cwd', () => ({ value: '/vault' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/vault', surface: 'desktop', isInteractive: true })

  const painel = {
    plugin: 'painel-da-cena',
    component: 'Pane',
    requestId: 'painel-da-cena',
    props: { title: 'Cena', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
  } as const

  // Terminal: texto e barras de texto.
  const terminal = await $.ui.mount({ ...painel, surface: 'terminal' })
  expect((await terminal.find({ type: 'Text', text: /^Cena · / }))?.text).toBe('Cena · Campanha B')
  expect((await terminal.find({ type: 'Text', text: /^📍/ }))?.text).toBe('📍 o prédio da agência, sala do R.H.')
  expect((await terminal.find({ type: 'Text', text: /^3\/6$/ }))?.text).toBe('3/6')
  expect((await terminal.find({ type: 'Text', text: /relógios/ }))?.text).toBe('⏳ 3 relógios (/cena lista)')
  await terminal.unmount()

  // App: cartões, barras em SVG, relógios que abrem e fecham.
  const app = await $.ui.mount({ ...painel, surface: 'desktop' })
  expect((await app.find({ type: 'Text', text: /^Campanha B$/ }))?.text).toBe('Campanha B')
  expect((await app.find({ type: 'Text', text: /^o prédio/ }))?.text).toBe('o prédio da agência, sala do R.H.')
  expect((await app.find({ type: 'Text', text: /Exausta/ }))?.text).toBe('Exausta · 12 moedas')
  expect(await app.find({ type: 'Text', text: /^Segunda/ })).toBeUndefined()
  await app.press({ key: 'relogios' })
  expect((await app.find({ type: 'Text', text: /^Segunda/ }))?.text).toBe('Segunda, 7h, a viagem.')
  await app.press({ key: 'relogios' })
  await app.unmount()

  // Widget: a forma pequena.
  const widget = await $.ui.mount({ ...painel, surface: 'desktop', props: { ...painel.props, placement: 'widget' } })
  expect((await widget.find({ type: 'Text', text: /^📍/ }))?.text).toBe('📍 o prédio da agência, sala do R.H.')
  expect((await widget.find({ type: 'Text', text: /perigo/ }))?.text).toBe('Sem perigo à vista  ·  ⏳ 3')
  await widget.unmount()

  expect(abertos.some(p => /\/Segredos(\/|$)/.test(p))).toBe(false)
})
