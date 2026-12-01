import { expect, test } from 'claude-code/testing'
import { lerNota, lerPedido, listar, mostrar, parecidos, procurar, relacao, responder, ultimoMotivo } from '../hooks/reflect'
import type { Nota } from '../hooks/reflect'

// Notas e nomes de mentira, no formato dos templates do vault.
const NOTA = `---
tipo: npc
---
# Fulana Teste

> Cuida da **oficina**; conhece o [[Beltrano Silva|Beltrano]].
> Lado do mestre: Campanhas/Saga X/Segredos/Entidades/Fulana Teste (segredo).md
![[Fulana.png|200]]

## Agora
> O que vale hoje, tirado do resto da nota (que continua inteiro embaixo). Atualizado: sessão 3, sábado à noite. Como montar e manter: \`Mestre/references/notas.md\`.
- **Onde e como está:** na [[Lugares/Torre Alta#Sala|Torre]], cansada.
- **O que fez há pouco:** consertou o rádio.
- **Com a personagem:** aprovação 12, neutra; subiu ontem. Chama de "Fu". O momento que mais pesou: a chave.
- **Em aberto entre os dois:**
  - devolver a chave (s2)
  - ${'palavra '.repeat(70)}
  - o jantar
- **O que a personagem sabe dele:** gosta de xadrez.
- **Coisas:**

> [!segredo]- Só o mestre
> o vilão é X

## Aparência
- alta

## Histórico
- 2030-03-01 (ficção) — devolveu o rádio (+1). Aprovação: 7 (sessão 2).
- 2030-03-02 (ficção) — ficou do lado dela, "sem pressa" (+5, médio). Aprovação: 12 (sessão 3).
- 2030-03-03 (ficção) — jantou sozinha (sessão 3).
`
const nota = (nome: string, pasta = 'NPCs'): Nota => ({ nome, pasta, caminho: `${pasta}/${nome}.md` })
const NOTAS = [nota('Fulana Teste'), nota('Beltrano Silva'), nota('Ciclano Teste'), nota('Torre Alta', 'Lugares'), nota('Ação Conjunta', 'Facções')]
const nomes = (n: Nota[]) => n.map(x => x.nome)

test('o pedido: nome e "tudo" no fim', () => {
  expect(lerPedido('  fulana   teste ')).toEqual({ nome: 'fulana teste', tudo: false })
  expect(lerPedido('Fulana TUDO')).toEqual({ nome: 'Fulana', tudo: true })
  expect(lerPedido('tudo')).toEqual({ nome: '', tudo: true })
  expect(lerPedido('contudo')).toEqual({ nome: 'contudo', tudo: false })
})

test('acha por nome, pedaço, sem acento e sem artigo', () => {
  expect(nomes(procurar('FULANA teste', NOTAS))).toEqual(['Fulana Teste'])
  expect(nomes(procurar('belt', NOTAS))).toEqual(['Beltrano Silva'])
  expect(nomes(procurar('o beltrano', NOTAS))).toEqual(['Beltrano Silva'])
  expect(nomes(procurar('acao', NOTAS))).toEqual(['Ação Conjunta'])
  expect(nomes(procurar('trano', NOTAS))).toEqual(['Beltrano Silva'])
  expect(nomes(procurar('teste', NOTAS))).toEqual(['Fulana Teste', 'Ciclano Teste'])
  expect(procurar('zzz', NOTAS)).toEqual([])
  expect(procurar('../Segredos/x', NOTAS)).toEqual([])
})

test('mais de uma nota, nenhuma e parecidas', () => {
  expect(responder('teste', NOTAS)).toContain('Fulana Teste (NPCs) · Ciclano Teste (NPCs)')
  expect(nomes(parecidos('beltrana', NOTAS))).toEqual(['Beltrano Silva'])
  expect(responder('beltrana', NOTAS)).toContain('Parecidas: Beltrano Silva')
  expect(responder('zzzzzz', NOTAS)).not.toContain('Parecidas')
})

test('lê o essencial e os campos; segredo e imagem não entram', () => {
  const { essencial, agora } = lerNota(NOTA)
  expect(essencial).toBe('Cuida da **oficina**; conhece o Beltrano.')
  expect(agora?.atualizado).toBe('sessão 3, sábado à noite')
  expect(agora?.campos.map(c => [c.nome, c.itens.length])).toEqual([['Onde e como está', 1], ['O que fez há pouco', 1], ['Com a personagem', 1], ['Em aberto entre os dois', 3], ['O que a personagem sabe dele', 1]])
  expect(agora?.campos[0]?.itens[0]).toBe('na Torre, cansada.')
  expect(JSON.stringify(agora)).not.toMatch(/vilão|Segredos|png|alta/)
})

test('o resumo corta o comprido e diz o que ficou de fora; "tudo" mostra inteiro', () => {
  const resumo = mostrar(NOTAS[0]!, NOTA, false)
  expect(resumo).toContain('**Fulana Teste** · NPCs')
  expect(resumo).toContain('**Onde e como está:** na Torre, cansada.')
  expect(resumo).toContain('- devolver a chave (s2)')
  expect(resumo).toContain('- o jantar')
  expect(resumo).toContain('**Com a personagem:** aprovação 12, neutra. Última mudança: ficou do lado dela, "sem pressa" (+5, médio) (s3)')
  expect(resumo).not.toContain('O momento que mais pesou')
  expect(resumo).not.toContain('xadrez')
  expect(resumo).toContain('Fora do resumo: O que fez há pouco · Com a personagem (o resto) · O que a personagem sabe dele.')
  expect(resumo).toContain('`/reflect Fulana Teste tudo`')
  const tudo = mostrar(NOTAS[0]!, NOTA, true)
  expect(tudo).toContain('xadrez')
  expect(tudo).toContain('- o jantar')
  expect(tudo).not.toContain('Fora do resumo')
  expect(resumo + tudo).not.toMatch(/vilão|Segredos/)
})

test('o último motivo: linha por dia, linha por sessão, sem mudança', () => {
  expect(ultimoMotivo('- **Contagem:**\n  - s5: ajudou (+5); pediu o pastel (+1)\n  - s8: "te devo uma" (+1); apressou (−5); "a gente espera" (+1)\n')).toBe('"a gente espera" (+1) (s8)')
  expect(ultimoMotivo('- s5: ajudou (+5)')).toBe('ajudou (+5) (s5)')
  expect(ultimoMotivo('- 2030-03-01 — achou a loja (+2 de bônus no teste).')).toBe('')
  expect(ultimoMotivo('')).toBe('')
})

test('a relação: aprovação com e sem motivo; sem aprovação, a primeira frase', () => {
  expect(relacao('aprovação 62, muito alta; subiu de faixa. Chama de "x".', '')).toBe('aprovação 62, muito alta.')
  expect(relacao('aprovação −3, baixa (desde ontem).', 'mentiu (−5) (s2)')).toBe('aprovação −3, baixa. Última mudança: mentiu (−5) (s2)')
  expect(relacao('amigável, maternal. Chama de "filha" (s2).', 'x (+1)')).toBe('amigável, maternal.')
})

test('corta só os outros campos compridos; onde e como está e em aberto, nunca', () => {
  const longo = 'palavra '.repeat(70).trim()
  const campos = ['Onde e como está', 'Como está agora', 'Em aberto ali', 'Laços agora'].map(c => `- **${c}:**\n  - ${longo}\n  - fim de ${c}`)
  const texto = mostrar(NOTAS[3]!, `# T\n\n## Agora\n${campos.join('\n')}\n`, false)
  for (const c of ['Onde e como está', 'Como está agora', 'Em aberto ali']) expect(texto).toContain(`fim de ${c}`)
  expect(texto).not.toContain('fim de Laços agora')
  expect(texto).toContain('… (+1)')
})

test('sem Agora, só o essencial', () => {
  const texto = mostrar(NOTAS[3]!, '# Torre Alta\n\n> Um lugar.\n\n## Aparência\n- alta\n', false)
  expect(texto).toBe('**Torre Alta** · Lugares\n\nUm lugar.\n\nA nota ainda não tem o bloco Agora.')
})

test('a lista: quem está na cena e os nomes por pasta', () => {
  const texto = listar(NOTAS, ['Beltrano'])
  expect(texto).toContain('**Na cena:** Beltrano')
  expect(texto).toContain('**Lugares:** Torre Alta')
  expect(texto).not.toContain('**Itens:**')
})

// Pelo mod inteiro, num vault de mentira.
test('/reflect lê só a nota pública da saga ativa, e a resposta é só da tela', async ($, on) => {
  const S = 'Campanhas/Saga X'
  const arquivos = new Map([
    [`${S}/Camp/Cena atual.md`, '- Quem está presente: o [[Beltrano Silva|Beltrano]].'],
    [`${S}/NPCs/sub/Fulana Teste.md`, NOTA],
    [`${S}/NPCs/Beltrano Silva.md`, '# B'],
    [`${S}/Segredos/Entidades/Fulana Teste (segredo).md`, 'o vilão é X'],
    ['Campanhas/Outra/NPCs/Fulana Outra.md', '# O'],
  ])
  const lidos: string[] = []
  const rel = (p: string) => p.replace(/\\/g, '/').replace(/^.*?(?=Campanhas(\/|$))/, '')
  const dentro = (p: string) => [...arquivos.keys()].some(f => f.startsWith(`${p}/`))
  on('session.cwd', () => ({ value: 'X:/vault' }))
  on('fs.exists', (_: unknown, e: any) => ({ value: arquivos.has(rel(e.path)) || dentro(rel(e.path)) }))
  on('fs.read', (_: unknown, e: any) => (lidos.push(rel(e.path)), { value: arquivos.get(rel(e.path)) ?? '' }))
  on('fs.list', (_: unknown, e: any) => {
    const r = rel(e.path)
    lidos.push(r)
    const n = new Map<string, string>()
    for (const f of arquivos.keys()) if (f.startsWith(`${r}/`)) n.set(f.slice(r.length + 1).split('/')[0]!, f.slice(r.length + 1).includes('/') ? 'dir' : 'file')
    return { value: [...n].map(([name, kind]) => ({ name, kind, mtimeMs: 1, size: 1, isLink: false })) as never }
  })
  const roda = (args: string): Promise<any> => $.command.run({ command: 'reflect', args } as never)
  const r = await roda('fulana')
  expect(r.isTextDisplayOnly).toBe(true)
  expect(r.text).toContain('na Torre, cansada.')
  expect((await roda('')).text).toContain('**Na cena:** Beltrano')
  expect((await roda('outra')).text).toContain('Nenhuma nota')
  expect((await roda('vilão')).text).toContain('Nenhuma nota')
  expect(lidos.filter(l => /Segredos/.test(l))).toEqual([])
})
