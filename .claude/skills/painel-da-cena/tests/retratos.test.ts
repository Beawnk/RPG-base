import { expect, test } from 'claude-code/testing'
import { curto, faixaSvg, fotoDe, imagemDoLugar, imagens, inteiraSvg, lugarDaCena, MAXIMO, plantaSvg, presentes, retratoSvg } from '../hooks/retratos'

// Notas e nomes de mentira, no formato dos templates do vault.
const CENA = `# Cena atual
- Onde: a base ([[Lugares/Torre Alta#Sala|Torre]]), sala 2.
- Quando: sábado, 9h.
- Quem está presente: [[Fulana Teste]] e o [[Beltrano Silva|Beltrano]], no T.I. O [[Ciclano]] no corredor. [[Fulana Teste]] de novo.
- Perigos à vista: nenhum.
`
const nomes = (cena: string) => presentes(cena).map(l => `${l.nota}=${l.nome}`)

test('presentes: só os links da primeira frase, sem repetir', () => {
  expect(nomes(CENA)).toEqual(['Fulana Teste=Fulana Teste', 'Beltrano Silva=Beltrano'])
  expect(nomes('- Quem está presente: só a [[Fulana Teste]]. [[Ciclano]] saiu.')).toEqual(['Fulana Teste=Fulana Teste'])
  expect(nomes('- Quem está presente: ninguém')).toEqual([])
  expect(nomes('- Quem está presente: (nomes)')).toEqual([])
})

test('o lugar é o primeiro link de Onde, sem pasta nem seção', () => {
  expect(lugarDaCena(CENA)).toEqual({ nota: 'Torre Alta', nome: 'Torre' })
  expect(lugarDaCena('- Onde: na rua.')).toBeUndefined()
})

test('a foto: perfil, depois ref 1, depois o topo da nota', () => {
  const nota = '![[Fulana - antes.jpg|200]] ![[nada.pdf]]\n\n## Aparência\n![[Fulana - depois.png]]\n'
  expect(fotoDe('Fulana', nota, ['Fulana - ref 1.png', 'Fulana - perfil.webp', 'Fulana - antes.jpg'])).toBe('Fulana - perfil.webp')
  expect(fotoDe('Fulana', nota, ['Fulana - ref 1.png', 'Fulana - antes.jpg'])).toBe('Fulana - ref 1.png')
  expect(fotoDe('Fulana', nota, ['Fulana - antes.jpg', 'Fulana - depois.png'])).toBe('Fulana - antes.jpg')
  expect(fotoDe('Fulana', nota, ['Fulana - depois.png'])).toBeUndefined()
  expect(fotoDe('Fulana', '', ['Fulana Silva - perfil.png'])).toBeUndefined()
})

test('a imagem do lugar é a primeira da nota, em qualquer seção', () => {
  const nota = '# Torre\n## Planta\n![[some.svg]]\n![[Visual/Mapas/Torre.svg|400]]\n'
  expect(imagens(nota)).toEqual(['some.svg', 'Torre.svg'])
  expect(imagemDoLugar(nota, ['Torre.svg'])).toBe('Torre.svg')
  expect(imagemDoLugar(nota, [])).toBeUndefined()
})

test('retrato com foto, sem foto e com foto grande demais', () => {
  const com = retratoSvg('Fulana', { mime: 'image/jpeg', base64: 'QUJD' }, 0)
  expect(com).toContain('data:image/jpeg;base64,QUJD')
  expect(retratoSvg('<x>', undefined, 0)).toContain('>&lt;</text>')
  expect(curto('Um nome comprido demais', 14)).toBe('Um nome compr…')
  const sem = retratoSvg('Fulana', undefined, 1)
  expect(sem).toContain('<circle')
  expect(sem).toContain('>F</text>')
  expect(retratoSvg('Fulana', { mime: 'image/png', base64: 'A'.repeat(MAXIMO) }, 1)).toContain('<circle')
})

test('faixa e planta: a proporção, e nada quando passa do limite', () => {
  expect(faixaSvg({ mime: 'image/jpeg', base64: 'QUJD' })?.width).toBe(320)
  expect(faixaSvg({ mime: 'image/jpeg', base64: 'A'.repeat(MAXIMO) })).toBeUndefined()
  expect(plantaSvg('<?xml version="1.0"?><svg viewBox="0 0 640 400"><g/></svg>')).toEqual({ source: '<svg viewBox="0 0 640 400"><g/></svg>', width: 320, height: 200 })
  expect(plantaSvg('<svg width="100" height="50"></svg>')?.height).toBe(160)
  expect(plantaSvg('<svg viewBox="0 0 640 400"></svg>', 800)?.height).toBe(500)
  expect(inteiraSvg({ mime: 'image/jpeg', base64: 'QUJD' }, 700)?.source).toContain('meet')
  expect(inteiraSvg({ mime: 'image/jpeg', base64: 'A'.repeat(MAXIMO) }, 700)).toBeUndefined()
  expect(plantaSvg('<svg></svg>')).toBeUndefined()
  expect(plantaSvg(`<svg viewBox="0 0 1 1">${'a'.repeat(MAXIMO)}</svg>`)).toBeUndefined()
})

// Daqui pra baixo, pelo mod inteiro, num vault de mentira.
const BASE64 = 'QUJD'.repeat(40)

function vault(on: any, rodar: (e: any) => string) {
  const S = 'Campanhas/Saga X'
  const a = new Map<string, string>([
    [`${S}/Camp/Cena atual.md`, CENA],
    [`${S}/Personagens/Fulana Teste.md`, '# Fulana Teste\n'],
    [`${S}/NPCs/Beltrano Silva.md`, '# Beltrano\n'],
    [`${S}/NPCs/Ciclano.md`, '# Ciclano\n'],
    [`${S}/Lugares/Torre Alta.md`, '![[Torre.svg]]'],
    [`${S}/Segredos/Camp/Cena.md`, 'x'],
    ['Visual/Fulana Teste - perfil.webp', 'foto'],
    ['Visual/Ciclano - perfil.webp', 'foto'],
    ['Visual/Mapas/Torre.svg', '<svg viewBox="0 0 640 400"></svg>'],
  ])
  const abertos: string[] = []
  const rel = (p: string) => {
    const c = p.replace(/\\/g, '/').normalize('NFC')
    const i = c.search(/\/(Campanhas|Visual)(\/|$)/)
    return i < 0 ? c : c.slice(i + 1)
  }
  on('session.cwd', () => ({ value: 'C:/Vault' }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'cena' } }))
  on('store.get', () => ({ value: undefined }))
  on('store.set', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.close', () => ({ value: undefined }))
  on('fs.exists', (_: unknown, e: any) => {
    const r = rel(e.path)
    return { value: [...a.keys()].some(k => k === r || k.startsWith(`${r}/`)) }
  })
  on('fs.list', (_: unknown, e: any) => {
    const base = `${rel(e.path)}/`
    const nomes = new Map<string, unknown>()
    for (const k of a.keys()) {
      if (!k.startsWith(base)) continue
      const resto = k.slice(base.length)
      nomes.set(resto.split('/')[0]!, { name: resto.split('/')[0], kind: resto.includes('/') ? 'dir' : 'file', mtimeMs: 1, size: 200_000, isLink: false })
    }
    return { value: [...nomes.values()] }
  })
  on('fs.read', (_: unknown, e: any) => {
    abertos.push(rel(e.path))
    return { value: a.get(rel(e.path)) ?? '' }
  })
  on('process.run', (_: unknown, e: any) => ({ value: { exitCode: 0, stdout: rodar(e), stderr: '' } }))
  return { abertos }
}

const PAINEL = {
  plugin: 'painel-da-cena', component: 'Pane', requestId: 'painel-da-cena', surface: 'desktop',
  props: { title: 'Cena', isFocused: false, bodyColumns: 48, placement: 'dock', scroll: { offset: 0, bodyRows: 30 }, view: {} },
} as const

async function svgs($: any): Promise<{ alt: string; source: string }[]> {
  await $.session.start({ cwd: 'C:/Vault', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 40; i++) {
    const ui = await $.ui.mount(PAINEL)
    const achados = (await ui.findAll({ type: 'Svg' })).map((s: any) => s.props)
    await ui.unmount()
    if (achados.some((s: any) => String(s.alt).includes('Fulana'))) return achados
  }
  return []
}

test('o painel mostra o lugar e quem está junto; quem está longe, não; e nunca abre Segredos', async ($, on) => {
  let pedido = ''
  const { abertos } = vault(on, e => {
    pedido = JSON.stringify(e)
    return `${BASE64}\r\n`
  })
  const achados = await svgs($)
  expect(achados.map(s => s.alt).slice(0, 3)).toEqual(['Imagem: Torre', 'Retrato: Fulana Teste', 'Beltrano'])
  expect(achados[1]?.source).toContain(BASE64)
  expect(achados[2]?.source).toContain('<circle')
  expect(pedido).toContain('Fulana Teste - perfil.webp')
  expect(pedido).not.toContain('Ciclano')
  expect(abertos.filter(p => p.includes('Segredos'))).toEqual([])
})

test('sem encolher e com foto grande, ficam as iniciais', async ($, on) => {
  vault(on, () => {
    throw new Error('sem powershell')
  })
  const achados = await svgs($)
  expect(achados.find(s => s.alt === 'Retrato: Fulana Teste')?.source).toContain('<circle')
})

test('clicar no nome abre a imagem maior num painel à parte; em outro botão, fora do app', async ($, on) => {
  const rodou: string[] = []
  vault(on, e => {
    rodou.push(JSON.stringify(e))
    return `${BASE64}\r\n`
  })
  await svgs($)
  const ui = await $.ui.mount(PAINEL as never)
  await ui.press({ key: 'maior-0-0' })
  await ui.unmount()
  let grande: any
  for (let i = 0; i < 40 && grande === undefined; i++) {
    const outra = await $.ui.mount({ ...PAINEL, requestId: 'painel-da-cena-imagem' } as never)
    grande = (await outra.findAll({ type: 'Svg' }))[0]
    if (grande !== undefined) await outra.press({ key: 'fora' })
    await outra.unmount()
  }
  expect(grande?.props.alt).toBe('Imagem: Fulana Teste')
  expect(grande?.props.width).toBe(760)
  for (let i = 0; i < 20 && !rodou.some(r => r.includes('Invoke-Item')); i++) await (await $.ui.mount(PAINEL as never)).unmount()
  expect(rodou.find(r => r.includes('Invoke-Item'))).toContain('Fulana Teste - perfil.webp')
})
