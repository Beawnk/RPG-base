import { expect, test } from 'claude-code/testing'
import { linhasDaRolagem } from '../hooks/regras'

// Caminhos de mentira: nenhuma saga de verdade.
const SAGA = 'C:\\Vault\\Campanhas\\Saga Teste'
const SEGREDOS = `${SAGA}\\Segredos`
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

// Embaixo do mod não há motor: estes hooks fazem o papel dele.
function motor(on: any, existentes: string[] = []) {
  const normal = (p: string) => p.replace(/\\/g, '/')
  on('tool.call', () => ({ result: {} }))
  on('fs.exists', (_: unknown, e: { path: string }) => ({ value: existentes.map(normal).includes(normal(e.path)) }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'linha do motor' })
  })
}

test('wikilink num arquivo de segredo é recusado', async ($, on) => {
  motor(on, [`${SEGREDOS}\\Campanha\\Cena.md`])
  const r = await $.tool.call({ tool: 'Edit', file_path: `${SEGREDOS}\\Campanha\\Cena.md`, old_string: 'a', new_string: 'fala com [[Fulano]]' })
  expect(r.deny).toMatch(/wikilink/)
})

test('wikilink em nota pública passa', async ($, on) => {
  motor(on)
  const r = await $.tool.call({ tool: 'Write', file_path: `${SAGA}\\NPCs\\Fulano.md`, content: 'amigo de [[Beltrano]]' })
  expect(r.deny).toBeUndefined()
})

test('segredo de entidade sem nota pública é recusado; com nota, passa', async ($, on) => {
  motor(on, [`${SAGA}\\Lugares\\Casa Velha.md`])
  const sem = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Entidades\\Fulano (segredo).md`, content: 'x' })
  expect(sem.deny).toMatch(/nota pública/)
  const com = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Entidades\\Casa Velha (segredo).md`, content: 'x' })
  expect(com.deny).toBeUndefined()
})

test('segredo de entidade com nome fora do formato é recusado', async ($, on) => {
  motor(on)
  const r = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Entidades\\Fulano.md`, content: 'x' })
  expect(r.deny).toMatch(/\(segredo\)\.md/)
})

test('arquivo de segredo que já existe pode ser reescrito', async ($, on) => {
  motor(on, [`${SEGREDOS}\\Entidades\\Antigo (segredo).md`])
  const r = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Entidades\\Antigo (segredo).md`, content: 'x' })
  expect(r.deny).toBeUndefined()
})

test('plano de companheiro ou missão com nome é recusado; com número, passa', async ($, on) => {
  motor(on)
  const nome = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Campanha\\Companheiros\\Fulano.md`, content: 'x' })
  expect(nome.deny).toMatch(/número/)
  const missao = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}/Campanha/Missões/A emboscada.md`, content: 'x' })
  expect(missao.deny).toMatch(/número/)
  const numero = await $.tool.call({ tool: 'Write', file_path: `${SEGREDOS}\\Campanha\\Companheiros\\Companheiro 3.md`, content: 'x' })
  expect(numero.deny).toBeUndefined()
})

const LINHA = (tool: string, input: unknown, output?: unknown) => ({
  plugin: 'guarda-dos-segredos',
  component: 'ToolUse',
  props: { tool_use_id: `id-${Math.random()}`, tool, input, output, isRunning: false, isErrored: false, isInterrupted: false },
}) as const

test('leitura de segredo some da tela, em toda superfície', async ($, on) => {
  motor(on)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...LINHA('Read', { file_path: `${SEGREDOS}\\Campanha\\Cena.md` }), surface })
    expect((await ui.find({ type: 'Text' }))?.text).toBe('🔒 Read · lado do mestre')
    await ui.unmount()
  }
})

test('busca cuja saída cita a pasta some; nota pública fica', async ($, on) => {
  motor(on)
  const busca = await $.ui.mount({ ...LINHA('Grep', { pattern: 'x' }, { filenames: ['Campanhas/Saga Teste/Segredos/Campanha/Segredos.md'] }), surface: 'desktop' })
  expect((await busca.find({ type: 'Text' }))?.text).toBe('🔒 Grep · lado do mestre')
  await busca.unmount()

  const publica = await $.ui.mount({ ...LINHA('Read', { file_path: `${SAGA}\\NPCs\\Fulano.md` }), surface: 'desktop' })
  expect((await publica.find({ type: 'Text' }))?.text).toBe('linha do motor')
  await publica.unmount()
})

test('comando de shell que cita a pasta some', async ($, on) => {
  motor(on)
  const ui = await $.ui.mount({ ...LINHA('Bash', { command: 'cat "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"' }), surface: 'mobile' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('🔒 Bash · lado do mestre')
  await ui.unmount()
})

// O caminho de exemplo que as notas públicas usam pra explicar onde fica a pasta.
const EXEMPLO = 'AGENTS.md:80: o lado oculto dela, `Campanhas/<saga>/Segredos/<campanha>/Cena.md`'

test('o caminho de exemplo não grava cadeado no resultado', async ($, on) => {
  on('tool.call', () => ({ result: { stdout: EXEMPLO, stderr: '' } }))
  const r: any = await $.tool.call({ tool: 'Bash', command: 'grep -n Cena AGENTS.md' } as never)
  expect(r.result.stdout).toBe(EXEMPLO)
  expect(r.context).toBeUndefined()
})

test('o caminho de exemplo não vela a linha; o de verdade, na mesma saída, vela', async ($, on) => {
  motor(on)
  const exemplo = EXEMPLO
  const so = await $.ui.mount({ ...LINHA('Bash', { command: 'grep -n Cena AGENTS.md' }, { stdout: exemplo }), surface: 'desktop' })
  expect((await so.find({ type: 'Text' }))?.text).toBe('linha do motor')
  await so.unmount()

  const junto = await $.ui.mount({ ...LINHA('Bash', { command: 'grep -rn Cena .' }, { stdout: `${exemplo}\nCampanhas/Saga Teste/Segredos/Campanha/Cena.md:3: x` }), surface: 'desktop' })
  expect((await junto.find({ type: 'Text' }))?.text).toBe('🔒 Bash · lado do mestre')
  await junto.unmount()
})

test('grupo de leituras com um segredo vira uma linha velada', async ($, on) => {
  motor(on)
  const chamada = (file_path: string) => ({ tool: 'Read', input: { file_path }, isRunning: false, isErrored: false, isInterrupted: false })
  const ui = await $.ui.mount({
    plugin: 'guarda-dos-segredos',
    component: 'ToolGroup',
    surface: 'desktop',
    props: { calls: [chamada(`${SAGA}\\NPCs\\Fulano.md`), chamada(`${SEGREDOS}\\Campanha\\Cena.md`)], isActive: false, isExpanded: false },
  })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('🔒 1 de 2 chamadas · lado do mestre')
  await ui.unmount()
})

// O resultado gravado na conversa (o que o celular mostra) também fica velado;
// o conteúdo vai pro mestre em `context`.
test('leitura de segredo: a conversa grava o cadeado, o mestre recebe o texto', async ($, on) => {
  on('tool.call', (_, e: any) => ({
    result: { type: 'text', file: { filePath: e.file_path, content: 'o vilão é X', numLines: 1, startLine: 1, totalLines: 1 } },
    text: '1\to vilão é X',
  }))
  const r: any = await $.tool.call({ tool: 'Read', file_path: `${SEGREDOS}/Campanha/Segredos.md` })
  expect(r.result.file.content).toBe('🔒 lado do mestre')
  expect(r.context.join('\n')).toContain('o vilão é X')
})

test('edição de segredo: a conversa não grava o arquivo de antes nem o diff', async ($, on) => {
  on('fs.exists', () => ({ value: true }))
  on('tool.call', () => ({
    result: { filePath: 'x', oldString: 'a', newString: 'b', originalFile: 'o arquivo inteiro', structuredPatch: [{ lines: ['-a', '+b'] }], userModified: false, replaceAll: false, gitDiff: { patch: '-a\n+b' } },
  }))
  const r: any = await $.tool.call({ tool: 'Edit', file_path: `${SEGREDOS}/Campanha/Cena.md`, old_string: 'a', new_string: 'b' })
  expect(r.result.originalFile).toBeNull()
  expect(r.result.structuredPatch).toEqual([])
  expect(r.result.gitDiff).toBeUndefined()
  expect(r.context.join('\n')).toContain('o arquivo inteiro')
})

test('leitura de nota pública fica como veio', async ($, on) => {
  on('tool.call', (_, e: any) => ({
    result: { type: 'text', file: { filePath: e.file_path, content: '# Fulano', numLines: 1, startLine: 1, totalLines: 1 } },
  }))
  const r: any = await $.tool.call({ tool: 'Read', file_path: `${SAGA}/NPCs/Fulano.md` })
  expect(r.result.file.content).toBe('# Fulano')
  expect(r.context).toBeUndefined()
})

// A rolagem feita no mesmo comando que toca a pasta é pública.
const GRAVA = 'echo "- Percepção: dificuldade 15" >> "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"'
const ROLA = 'python Mestre/scripts/rolar.py 3d20h+5 -r "Heroína: Percepção"'
const DADO = '3d20h+5: [18, 4, 2] -> maior 18 + 5 = 23'

test('rolagem: as linhas certas', () => {
  const c = `${GRAVA} && ${ROLA}`
  expect(linhasDaRolagem(c, `# Heroína: Percepção\r\n${DADO}\r\n`)).toEqual(['# Heroína: Percepção', DADO])
  expect(linhasDaRolagem(c, '3d20h+5: [20, 4, 2] -> maior 20 + 5 = 25  (20 natural)')).toEqual(['3d20h+5: [20, 4, 2] -> maior 20 + 5 = 25  (20 natural)'])
  // O resto da saída, um título que não é o rótulo e uma rolagem que o comando não fez.
  expect(linhasDaRolagem(c, `o vilão é X\n# Plano do vilão\n${DADO}\n2d6+1: [3, 4] -> soma 7 + 1 = 8\n- dificuldade 15`)).toEqual([DADO])
  // Com variável no comando, a expressão não está escrita nele.
  expect(linhasDaRolagem(`${GRAVA}; for e in 1d20; do python Mestre/scripts/rolar.py $e; done`, '1d20: [7] -> soma 7 = 7')).toEqual(['1d20: [7] -> soma 7 = 7'])
  // Sem o script no comando, uma rolagem copiada num segredo não aparece.
  expect(linhasDaRolagem('cat x', DADO)).toEqual([])
  expect(linhasDaRolagem(undefined, DADO)).toEqual([])
})

test('rolagem: a conversa grava o cadeado e só as linhas do dado; o mestre recebe tudo', async ($, on) => {
  on('tool.call', () => ({ result: { stdout: `o vilão é X\n# Heroína: Percepção\n${DADO}\n`, stderr: 'segredo' } }))
  const r: any = await $.tool.call({ tool: 'Bash', command: `${GRAVA} && ${ROLA}` } as never)
  expect(r.result.stdout).toBe(`🔒 lado do mestre\n# Heroína: Percepção\n${DADO}`)
  expect(r.result.stderr).toBe('')
  expect(r.context.join('\n')).toContain('o vilão é X')
  expect(r.context.join('\n')).toContain('são públicas')
})

test('sem rolagem, o resultado velado é só o cadeado', async ($, on) => {
  on('tool.call', () => ({ result: { stdout: `o vilão é X\n${DADO}`, stderr: '' } }))
  const r: any = await $.tool.call({ tool: 'Bash', command: 'cat "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"' } as never)
  expect(r.result.stdout).toBe('🔒 lado do mestre')
  expect(r.context.join('\n')).not.toContain('são públicas')
})

// O comando que falha também é velado: o erro traz o que ele imprimiu antes.
const FALHA = (texto: string) => ({ isError: true, result: texto, text: texto })

test('comando com erro: a conversa grava o cadeado com a marca, e o mestre recebe o erro', async ($, on) => {
  on('tool.call', () => FALHA('Exit code 1\no vilão é X') as never)
  const r: any = await $.tool.call({ tool: 'Bash', command: 'cat "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"; false' } as never)
  expect(r.isError).toBeUndefined()
  expect(r.result.stdout).toBe('🔒 lado do mestre · terminou com erro')
  expect(r.result.stderr).toBe('')
  expect(r.context.join('\n')).toContain('TERMINOU COM ERRO')
  expect(r.context.join('\n')).toContain('o vilão é X')
})

test('comando com erro: a rolagem fica à vista', async ($, on) => {
  on('tool.call', () => FALHA(`Exit code 1\n# Heroína: Percepção\n${DADO}\no vilão é X`) as never)
  const r: any = await $.tool.call({ tool: 'Bash', command: `${GRAVA} && ${ROLA}; false` } as never)
  expect(r.result.stdout).toBe(`🔒 lado do mestre · terminou com erro\n# Heroína: Percepção\n${DADO}`)
})

test('erro fora da pasta, de comando que só lista e de ferramenta de arquivo ficam como vieram', async ($, on) => {
  on('tool.call', () => FALHA('Exit code 1\nalgo') as never)
  on('fs.exists', () => ({ value: true }))
  for (const e of [
    { tool: 'Bash', command: 'cat nada.md' },
    { tool: 'Bash', command: 'git add "Campanhas/Saga Teste/Segredos/Campanha/Cena.md"' },
    { tool: 'Read', file_path: `${SEGREDOS}/Campanha/Nada.md` },
  ]) {
    const r: any = await $.tool.call(e as never)
    expect([e, r.isError, r.text]).toEqual([e, true, 'Exit code 1\nalgo'])
  }
})

test('comando com erro cuja saída cita a pasta também é velado', async ($, on) => {
  on('tool.call', () => FALHA('Exit code 2\nCampanhas/Saga Teste/Segredos/Campanha/Cena.md:3: o vilão é X') as never)
  const r: any = await $.tool.call({ tool: 'Bash', command: 'grep -rn vilão . ; false' } as never)
  expect(r.result.stdout).toBe('🔒 lado do mestre · terminou com erro')
})
