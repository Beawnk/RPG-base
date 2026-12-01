import { expect, test } from 'claude-code/testing'
import { anuncia, avisos, degrau, ehFim, falhou, foraDoJogo, imagensLigadas, ler, pastaDaCampanha, semOOC, vezes } from '../hooks/regras'
import type { Mensagem, Uso } from '../hooks/regras'
import { anotar, citaACena, mudou } from '../hooks/disco'

// Caminhos de mentira: nenhuma saga de verdade.
const V = 'C:\\Vault'
const CAMP = `${V}\\Campanhas\\Saga Teste\\Campanha`
const GUIA = `${V}\\Mestre\\Guia do mestre.md`

const uso = (tool: string, file_path: string, extra: Partial<Uso> = {}): Uso => ({ tool, input: { file_path }, ...extra })
const bash = (command: string): Uso => ({ tool: 'Bash', input: { command } })
const vez = (texto: string, usos: Uso[] = [], resposta = 'Narração.'): Mensagem[] => [
  { role: 'user', text: texto, toolUses: [] },
  ...(usos.length > 0
    ? [
        { role: 'assistant', text: '', toolUses: usos },
        { role: 'user', text: '', toolUses: [], toolResults: usos.map(() => ({})) },
      ]
    : []),
  { role: 'assistant', text: resposta, toolUses: [] },
]
const jogar = (n: number): Mensagem[] => Array.from({ length: n }, (_, i) => vez(`ela anda ${i}`)).flat()
const INICIO = vez('bora jogar', [uso('Read', `${CAMP}\\Cena atual.md`), uso('Read', GUIA)], 'Recap.')
const CENA = uso('Edit', `${CAMP}\\Cena atual.md`)
const DIARIO = uso('Edit', `${CAMP}\\Diário da sessão.md`)
const ARQUIVISTA = vez('ela sai', [CENA, uso('Read', GUIA)])
const tem = (m: Mensagem[], trecho: string, imagens = true) => avisos(ler(m), imagens).some(a => a.includes(trecho))

test('conversa que não é de jogo: nada, mesmo longa', () => {
  expect(ler(jogar(30)).jogo).toBe(false)
  expect(avisos(ler(jogar(30)), true)).toEqual([])
})

test('início de sessão liga; o recap não conta como resposta', () => {
  const s = ler([...INICIO, ...jogar(3)])
  expect(s.jogo).toBe(true)
  expect(s.respostas).toBe(3)
})

test('arquivista: perto na 8ª, silêncio na 9ª, vencido da 10ª em diante', () => {
  expect(tem([...INICIO, ...jogar(7)], 'arquivista')).toBe(false)
  expect(tem([...INICIO, ...jogar(8)], 'arquivista perto')).toBe(true)
  expect(tem([...INICIO, ...jogar(9)], 'arquivista')).toBe(false)
  expect(tem([...INICIO, ...jogar(10)], 'arquivista vencido: 10')).toBe(true)
  expect(tem([...INICIO, ...jogar(13)], 'arquivista vencido: 13')).toBe(true)
})

test('gravar a cena zera a conta, por Edit ou por comando; ler não zera', () => {
  expect(ler([...INICIO, ...jogar(12), ...ARQUIVISTA, ...jogar(2)]).desdeArquivista).toBe(2)
  const porComando = vez('ela sai', [bash(`python - <<'E'\np='Campanhas/Saga Teste/Campanha/Cena atual.md'\nopen(p,'w').write(t)\nE`)])
  expect(ler([...INICIO, ...jogar(12), ...porComando]).desdeArquivista).toBe(0)
  const soLeu = vez('ela olha', [uso('Read', `${CAMP}\\Cena atual.md`)])
  expect(ler([...INICIO, ...jogar(5), ...soLeu]).desdeArquivista).toBe(6)
  const soLeuPorComando = vez('ela olha', [bash('cat "Campanhas/Saga Teste/Campanha/Cena atual.md" 2>/dev/null')])
  expect(ler([...INICIO, ...jogar(5), ...soLeuPorComando]).desdeArquivista).toBe(6)
})

test('gravação que falhou não conta', () => {
  const falhou = vez('ela sai', [{ ...CENA, isError: true }])
  expect(ler([...INICIO, ...jogar(12), ...falhou]).desdeArquivista).toBe(13)
})

test('OOC, Cheat, Regra e comando não contam; OOC com jogo junto conta', () => {
  const fora = ['(OOC: que horas são?)', '(ooc (parêntese dentro) fim)', 'OOC: oi', 'Cheat: muda isso', 'Regra: tal', '/cena']
  for (const t of fora) expect(foraDoJogo(t)).toBe(true)
  for (const t of ['(OOC: pergunta) ela abre a porta', '"oi" (sussurra)', 'ela anda']) expect(foraDoJogo(t)).toBe(false)
  expect(ler([...INICIO, ...jogar(2), ...fora.flatMap(t => vez(t))]).respostas).toBe(2)
})

test('resposta que grava regra, mod ou template é criação e não conta; rolar dado conta', () => {
  const criacao = vez('muda o guia', [uso('Edit', GUIA)])
  expect(ler([...INICIO, ...jogar(2), ...criacao]).respostas).toBe(2)
  const rolagem = vez('rola', [bash('python Mestre/scripts/rolar.py 1d20 -r "x" 2>&1')])
  expect(ler([...INICIO, ...jogar(2), ...rolagem]).respostas).toBe(3)
})

test('criação seguida pausa sem zerar; gravar o diário retoma; uma só, ou "Regra:", não pausa', () => {
  const criacao = vez('cria um mod', [uso('Write', `${V}/.claude/skills/x/y.ts`)])
  const porComando = vez('muda o guia', [bash('sed -i s/a/b/ "Mestre/Guia do mestre.md"')])
  expect(ler([...INICIO, ...jogar(4), ...criacao, ...jogar(6)]).desdeArquivista).toBe(10)
  for (const c of [[...criacao, ...porComando], [...porComando, ...criacao]]) {
    expect(ler([...INICIO, ...jogar(4), ...c, ...jogar(9)]).jogo).toBe(false)
    const s = ler([...INICIO, ...jogar(4), ...c, ...jogar(9), ...vez('ela fala', [DIARIO]), ...jogar(1)])
    expect(s.jogo).toBe(true)
    expect(s.desdeArquivista).toBe(6)
  }
  const regra = vez('Regra: tal coisa', [uso('Edit', GUIA)])
  expect(ler([...INICIO, ...jogar(4), ...regra, ...jogar(6)]).desdeArquivista).toBe(10)
})

test('gravar a cena e reler o guia no mesmo comando é arquivista com releitura', () => {
  const tudo = vez('ela sai', [bash(`printf x > "Campanhas/Saga Teste/Campanha/Cena atual.md"; sed -n 13,28p "Mestre/Guia do mestre.md"`)])
  const s = ler([...INICIO, ...jogar(4), ...tudo])
  expect(s.jogo).toBe(true)
  expect(s.arquivistas).toBe(1)
  expect(s.semReleitura).toBe(false)
})

test('aviso do programa não é mensagem de quem joga', () => {
  const m: Mensagem[] = [...INICIO, ...jogar(1), { role: 'user', text: '<task-notification>x</task-notification>' }, { role: 'assistant', text: 'ok', toolUses: [] }, { role: 'user', text: 'Stop hook feedback: dados' }, { role: 'assistant', text: 'corrijo', toolUses: [] }]
  expect(ler(m).respostas).toBe(1)
  expect(vezes(m).length).toBe(2)
})

test('diário: avisa na 5ª sem linha e a cada 3; anotar zera', () => {
  expect(tem([...INICIO, ...jogar(4)], 'diário parado')).toBe(false)
  expect(tem([...INICIO, ...jogar(5)], 'diário parado: 5')).toBe(true)
  expect(tem([...INICIO, ...jogar(6)], 'diário parado')).toBe(false)
  expect(tem([...INICIO, ...jogar(8)], 'diário parado: 8')).toBe(true)
  expect(ler([...INICIO, ...jogar(8), ...vez('ela fala', [DIARIO])]).desdeDiario).toBe(0)
  const acrescenta = vez('ela fala', [bash(`cat >> "Campanhas/Saga Teste/Campanha/Diário da sessão.md" <<'E'\n- x\nE`)])
  expect(ler([...INICIO, ...jogar(8), ...acrescenta]).desdeDiario).toBe(0)
})

test('caminho com acento decomposto é o mesmo arquivo', () => {
  const nfd = vez('ela fala', [uso('Edit', `${CAMP}\\Diário da sessão.md`.normalize('NFD'))])
  expect(ler([...INICIO, ...jogar(6), ...nfd]).desdeDiario).toBe(0)
})

test('arquivista sem releitura avisa na vez seguinte, uma vez; com releitura, não', () => {
  const sem = vez('ela sai', [uso('Read', GUIA), CENA])
  expect(tem([...INICIO, ...jogar(3), ...sem], 'sem a releitura')).toBe(true)
  expect(tem([...INICIO, ...jogar(3), ...sem, ...jogar(1)], 'sem a releitura')).toBe(false)
  expect(tem([...INICIO, ...jogar(3), ...ARQUIVISTA], 'sem a releitura')).toBe(false)
  // A mensagem que acabou de chegar já na lista dá o mesmo resultado.
  expect(tem([...INICIO, ...jogar(3), ...sem, { role: 'user', text: 'ela entra' }], 'sem a releitura')).toBe(true)
})

test('NPC novo sem prompt: duas mensagens de aviso, e só com o módulo ligado', () => {
  const novo = vez('quem é?', [uso('Write', `${V}\\Campanhas\\Saga Teste\\NPCs\\Fulano.md`, { result: { type: 'create' } })])
  expect(tem([...INICIO, ...novo], 'nota de NPC')).toBe(true)
  expect(tem([...INICIO, ...novo, ...jogar(1)], 'nota de NPC')).toBe(true)
  expect(tem([...INICIO, ...novo, ...jogar(2)], 'nota de NPC')).toBe(false)
  expect(tem([...INICIO, ...novo], 'nota de NPC', false)).toBe(false)
  const prompt = vez('mostra', [uso('Write', `${V}\\Visual\\Prompts\\2026 - fulano.md`)])
  expect(tem([...INICIO, ...novo, ...prompt], 'nota de NPC')).toBe(false)
  const antigo = vez('quem é?', [uso('Write', `${V}\\Campanhas\\Saga Teste\\NPCs\\Fulano.md`, { result: { type: 'update' } })])
  expect(tem([...INICIO, ...antigo], 'nota de NPC')).toBe(false)
})

test('sessão sem prompt de imagem: avisa na 20ª', () => {
  expect(tem([...INICIO, ...jogar(20)], 'nenhum prompt de imagem nesta')).toBe(true)
  expect(tem([...INICIO, ...jogar(21)], 'nenhum prompt de imagem nesta')).toBe(false)
})

test('/fim para o relógio; abrir outra sessão na mesma conversa recomeça do zero', () => {
  expect(ehFim('/fim')).toBe(true)
  expect(ehFim('Fim de sessão')).toBe(true)
  expect(ehFim('/finge que não viu')).toBe(false)
  expect(ehFim('fim de sessões')).toBe(false)
  const fim = vez('/fim', [CENA, uso('Read', GUIA)])
  const avaliacao = vez('nota 9', [CENA])
  expect(ler([...INICIO, ...jogar(12), ...fim, ...avaliacao, ...jogar(12)]).jogo).toBe(false)
  const s = ler([...INICIO, ...jogar(12), ...fim, ...avaliacao, ...INICIO, ...jogar(3)])
  expect(s.jogo).toBe(true)
  expect(s.respostas).toBe(3)
})

test('conversa cortada no começo: gravar o diário ou a cena liga', () => {
  const m: Mensagem[] = [{ role: 'assistant', text: 'resto', toolUses: [] }, ...jogar(2), ...vez('ela fala', [DIARIO]), ...jogar(8)]
  expect(ler(m).desdeArquivista).toBe(9)
})

test('degraus de conversa longa', () => {
  expect([39, 40, 49, 50, 73].map(degrau)).toEqual([0, 40, 40, 50, 70])
})

test('módulo de imagens e pasta da campanha', () => {
  expect(imagensLigadas('## Módulos ligados\n- Chat: sim\n- Imagens: sim. Estilo em X')).toBe(true)
  expect(imagensLigadas('- Imagens: não | sim')).toBe(false)
  expect(pastaDaCampanha(INICIO)).toBe('Campanhas/Saga Teste/Campanha')
  expect(pastaDaCampanha(jogar(2))).toBeUndefined()
})

// Embaixo do mod não há motor: estes ganchos fazem o papel dele.
function motor(on: any, mensagens: Mensagem[], percent = 10) {
  on('session.messages', () => ({ value: mensagens as never }))
  on('session.usage', () => ({ value: { context: { tokens: 1, window: 100, percent } } as never }))
  on('session.cwd', () => ({ value: V }))
  on('fs.read', () => ({ value: '- Imagens: sim' }))
  on('classic.UserPromptSubmit', () => ({ additionalContext: ['de outro'] }))
}

test('o aviso chega junto da mensagem, sem apagar o de outro mod', async ($, on) => {
  motor(on, [...INICIO, ...jogar(10)])
  const r: any = await $.classic.UserPromptSubmit({ prompt: 'ela entra' } as never)
  expect(r.additionalContext[0]).toBe('de outro')
  expect(r.additionalContext[1]).toContain('arquivista vencido')
})

test('em OOC, no /fim e fora do jogo, nenhum aviso', async ($, on) => {
  motor(on, [...INICIO, ...jogar(10)])
  for (const prompt of ['(OOC: oi)', '/fim', 'Regra: x']) {
    const r: any = await $.classic.UserPromptSubmit({ prompt } as never)
    expect(r.additionalContext).toEqual(['de outro'])
  }
})

test('se a leitura falha, a mensagem passa', async ($, on) => {
  on('session.messages', () => {
    throw new Error('x')
  })
  on('classic.UserPromptSubmit', () => ({}))
  const r: any = await $.classic.UserPromptSubmit({ prompt: 'ela entra' } as never)
  expect(r.additionalContext).toBeUndefined()
})

test('/clock mostra a conta, e off/on desliga e liga', async ($, on) => {
  motor(on, [...INICIO, ...jogar(10)])
  on('command.register', () => ({ value: { command: 'clock' } }))
  const r1: any = await $.command.run({ command: 'clock', args: '' } as never)
  expect(r1.text).toContain('Desde o último arquivista: 10')
  const r2: any = await $.command.run({ command: 'clock', args: 'off' } as never)
  expect(r2.text).toContain('desligado')
  const calado: any = await $.classic.UserPromptSubmit({ prompt: 'ela entra' } as never)
  expect(calado.additionalContext).toEqual(['de outro'])
  const r3: any = await $.command.run({ command: 'clock', args: 'on' } as never)
  expect(r3.text).toContain('Respostas de jogo na sessão: 10')
  expect([r1, r2, r3].map(r => r.isTextDisplayOnly)).toEqual([true, true, true])
})

test('conversa longa avisa uma vez por degrau', async ($, on) => {
  motor(on, [...INICIO, ...jogar(2)], 43)
  const r1: any = await $.classic.UserPromptSubmit({ prompt: 'ela entra' } as never)
  expect(r1.additionalContext[1]).toContain('sessão longa')
  const r2: any = await $.classic.UserPromptSubmit({ prompt: 'ela senta' } as never)
  expect(r2.additionalContext).toEqual(['de outro'])
})

test('anúncio: o que acende e o que não', () => {
  for (const t of ['"Eu vou pro pátio, quem vem?" ela fala.', 'Ela se prepara pra tomar banho.', '"Bora" ela sorri.', '"Vou indo também, boa noite"', 'Ela vai em direção ao elevador.', 'Ela segue ele até a porta.', '"Vou até o porto."', 'ela vai pra cozinha']) expect([t, anuncia(t)]).toEqual([t, true])
  for (const t of ['Ela lê o bilhete de novo.', '"Vou te contar uma coisa"', '"Vamos ver no que dá"', 'Ela tem vontade de chorar.', '"Embora eu goste, não."', '(OOC: depois vou pro pátio) Ela senta.', '"Ele vai gostar"']) expect([t, anuncia(t)]).toEqual([t, false])
})

test('semOOC tira só os parênteses de OOC, com os de dentro', () => {
  expect(semOOC('(OOC: vou (já) sair) Ela (cansada) senta.')).toBe(' Ela (cansada) senta.')
  expect(semOOC('Ela senta. (ooc: bora')).toBe('Ela senta. ')
})

test('anúncio: o lembrete chega em jogo; fora dele, em OOC e com o relógio desligado, não', async ($, on) => {
  const m: Mensagem[] = [...INICIO, ...jogar(2)]
  motor(on, m)
  on('command.register', () => ({ value: { command: 'clock' } }))
  const avisa = async (prompt: string) => ((await $.classic.UserPromptSubmit({ prompt } as never)) as any).additionalContext.some((t: string) => t.includes('anunciar não é ir'))
  await $.command.run({ command: 'clock', args: 'on' } as never)
  expect(await avisa('"Eu vou pro pátio, quem vem?"')).toBe(true)
  expect(await avisa('ela senta')).toBe(false)
  expect(await avisa('(OOC: vou pro pátio)')).toBe(false)
  await $.command.run({ command: 'clock', args: 'off' } as never)
  expect(await avisa('"Eu vou pro pátio, quem vem?"')).toBe(false)
})

// O comando que toca os segredos e falha fica gravado sem a marca de erro.
const COM_ERRO = '🔒 lado do mestre · terminou com erro'

test('comando velado com erro não conta como gravação nem como leitura', () => {
  const grava = bash(`echo x >> "Campanhas/Saga Teste/Campanha/Cena atual.md" && echo y >> "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"`)
  const com = (extra: Partial<Uso>) => ler([...INICIO, ...jogar(12), ...vez('ela sai', [{ ...grava, ...extra }])]).desdeArquivista
  expect(com({ result: { stdout: '🔒 lado do mestre', stderr: '' } })).toBe(0)
  expect(com({ result: { stdout: COM_ERRO, stderr: '' } })).toBe(13)
  expect(com({ text: COM_ERRO })).toBe(13)
  expect(com({ result: { stdout: `${COM_ERRO}\n1d20: [3] -> soma 3 = 3`, stderr: '' } })).toBe(13)
  // O texto no meio de uma saída qualquer não é a marca.
  expect(falhou({ result: { stdout: `x\n${COM_ERRO}` } })).toBe(false)
  expect(falhou({ result: undefined })).toBe(false)
  const le = { ...bash('cat "Mestre/Guia do mestre.md" "Campanhas/Saga Teste/Campanha/Cena atual.md"'), text: COM_ERRO }
  expect(ler(vez('bora', [le])).jogo).toBe(false)
})

// O motor do disco: `cena` e `diario` são as datas dos arquivos da campanha de mentira.
const disco = (on: any, estado: { cena: number; diario: number; falha?: boolean }, loja: Map<string, unknown>, roda: () => unknown) => {
  const dirs: Record<string, string[]> = { Campanhas: ['Saga Teste'], 'Campanhas/Saga Teste': ['Campanha', 'Segredos'] }
  on('session.id', () => ({ value: 'conv-1' }))
  on('clock.now', () => ({ value: 1000 }))
  on('store.get', (_: unknown, e: any) => ({ value: loja.get(e.key) }))
  on('store.set', (_: unknown, e: any) => (loja.set(e.key, JSON.parse(JSON.stringify(e.value))), { value: undefined }))
  on('store.keys', () => ({ value: [...loja.keys()] }))
  on('store.delete', (_: unknown, e: any) => (loja.delete(e.key), { value: undefined }))
  on('fs.list', (_: unknown, e: any) => {
    if (estado.falha) throw new Error('disco')
    const r = String(e.path).replace(/\\/g, '/').replace(/^.*?(?=Campanhas)/, '')
    const l = (dirs[r] ?? []).map(name => ({ name, kind: 'dir', mtimeMs: 0, size: 0, isLink: false }))
    const arq = (name: string, mtimeMs: number) => l.push({ name, kind: 'file', mtimeMs, size: 1, isLink: false })
    if (r === 'Campanhas/Saga Teste/Campanha') arq('Cena atual.md', estado.cena), arq('Diário da sessão.md', estado.diario)
    return { value: l }
  })
  on('tool.call', () => (roda(), { result: { stdout: '' } }))
}

test('disco: que chamada é conferida, e o que mudou', () => {
  expect(citaACena({ tool: 'Bash', command: 'cat "$S/Cena atual.md"' })).toBe(true)
  expect(citaACena({ tool: 'Edit', file_path: `${CAMP}\\Diário da sessão.md`.normalize('NFD') })).toBe(true)
  expect(citaACena({ tool: 'Bash', command: 'ls' })).toBe(false)
  expect(citaACena({ tool: 'Read', file_path: `${CAMP}\\Cena atual.md` })).toBe(false)
  expect(citaACena({ tool: 'Bash', command: 'echo x > "Cena atual.md"', run_in_background: true })).toBe(false)
  const antes = new Map([['v/a/Cena atual.md', '1:1'], ['v/a/Diário da sessão.md', '1:1']])
  expect(mudou(antes, antes)).toEqual({ cena: false, diario: false })
  expect(mudou(antes, new Map([...antes, ['v/a/Cena atual.md', '2:1']]))).toEqual({ cena: true, diario: false })
  expect(mudou(antes, new Map([...antes, ['v/b/Diário da sessão.md', '1:1']]))).toEqual({ cena: false, diario: true })
})

test('o registro do disco vale mais que o texto e que o erro', () => {
  const escreve = bash(`echo x >> "Campanhas/Saga Teste/Campanha/Cena atual.md"`)
  const com = (extra: Partial<Uso>) => ler([...INICIO, ...jogar(12), ...vez('ela sai', [{ ...escreve, ...extra }])]).desdeArquivista
  expect(com({})).toBe(0)
  expect(com({ gravou: { cena: false, diario: false } })).toBe(13)
  // Gravou e falhou depois: conta.
  expect(com({ gravou: { cena: true, diario: false }, isError: true })).toBe(0)
  expect(com({ gravou: { cena: true, diario: false }, text: COM_ERRO })).toBe(0)
})

test('criação que cita a cena sem gravar não liga o relógio, e pausa', () => {
  const nada = { cena: false, diario: false }
  const ensaio = { ...bash(`python - <<'E'\nopen('teste.ts','w').write("Campanhas/Saga Teste/Campanha/Cena atual.md")\nE`), gravou: nada }
  expect(ler([...vez('faz o teste', [ensaio]), ...jogar(3)]).jogo).toBe(false)
  const mod = { ...bash(`sed -i s/a/b/ .claude/skills/x/regras.ts; echo "Cena atual.md"`), gravou: nada }
  expect(ler([...INICIO, ...jogar(2), ...vez('muda o mod', [mod]), ...vez('e o outro', [mod])]).jogo).toBe(false)
})

test('abrir sessão é ler a cena e o guia; citar ou buscar não é', () => {
  const abre = (c: string) => ler(vez('bora', [{ ...bash(c), gravou: { cena: false, diario: false } }], 'Recap.')).jogo
  const CENA_ARQ = '"Campanhas/Saga Teste/Campanha/Cena atual.md"'
  expect(abre(`cat "Mestre/Guia do mestre.md" ${CENA_ARQ}`)).toBe(true)
  expect(abre(`for f in "Mestre/Guia do mestre.md" "$S/Cena atual.md"; do cat "$f"; done`)).toBe(true)
  expect(abre(`grep -n porto "Mestre/Guia do mestre.md" ${CENA_ARQ}`)).toBe(false)
  expect(ler(vez('vê', [bash(`sed -n 1,9p ${CENA_ARQ}`), bash('git diff -- "Mestre/Guia do mestre.md"')])).jogo).toBe(false)
  // Um script que só leva os nomes dentro, e um `sed` com ponto e vírgula entre aspas.
  expect(abre(`cat > mede.py <<'E'\nfor f in ['Mestre/Guia do mestre.md', 'Cena atual.md']: pass\nE\ncat saida.txt`)).toBe(false)
  expect(abre(`sed -n '1,9p;20q' "Mestre/Guia do mestre.md"; head -3 ${CENA_ARQ}`)).toBe(true)
  // Reler com busca continua valendo como releitura.
  const s = ler([...INICIO, ...vez('ela sai', [CENA, bash('grep -A30 "Antes de enviar" "Mestre/Guia do mestre.md"')])])
  expect(s.semReleitura).toBe(false)
})

test('o mod guarda o que a chamada gravou, e anota nas mensagens', async ($, on) => {
  const estado = { cena: 1, diario: 1, falha: false }
  const loja = new Map<string, unknown>([['gravou:velha', { em: -40 * 24 * 3_600_000, ids: [] }]])
  let faz = () => {}
  disco(on, estado, loja, () => faz())
  const roda = (command: string, id: string): Promise<any> => $.tool.call({ tool: 'Bash', command, tool_use_id: id } as never) as never
  faz = () => { estado.cena = 2 }
  await roda('echo x >> "$S/Cena atual.md"', 'a')
  faz = () => {}
  await roda(`echo x >> "Outro vault/Campanhas/X/Y/Cena atual.md"`, 'b')
  faz = () => { estado.diario = 2 }
  await roda('echo x >> "$S/Diário da sessão.md"', 'c')
  await roda('ls', 'd')
  estado.falha = true
  expect((await roda('echo x >> "$S/Cena atual.md"', 'e')).deny).toBeUndefined()
  expect((loja.get('gravou:conv-1') as any).ids).toEqual([['a', 'c'], ['b', ''], ['c', 'd']])
  expect(loja.has('gravou:velha')).toBe(false)
  const m = [{ role: 'assistant', text: '', toolUses: [{ ...bash('x'), tool_use_id: 'a' }, { ...bash('x'), tool_use_id: 'z' }] }] as Mensagem[]
  const anotadas = anotar(m, new Map([['a', { cena: true, diario: false }]]))
  expect(anotadas[0]!.toolUses!.map(u => u.gravou)).toEqual([{ cena: true, diario: false }, undefined])
})
