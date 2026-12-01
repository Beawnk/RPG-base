// O aviso da gravação: o mestre costuma gravar a dificuldade na `Cena.md` dos
// segredos e rolar no mesmo comando. Se a gravação falha e o comando segue, o
// dado sai sem a dificuldade no disco. Aqui só se decide pelo texto do comando e
// pela data e o tamanho do arquivo: o conteúdo dele nunca é lido.

const ROLADOR = /rolar\.py\b/
// Mesmo padrão do revisor: redirecionamento, sed -i, tee, escrita por Python ou
// por PowerShell. `2>/dev/null`, `>&2` e `->` não contam.
const GRAVA = /(^|[^0-9&>=-])>{1,2}\s*(?!\/dev\/null|&|\$null)["'\w./$~]|\bsed\s+-\w*i|\btee\b|write_text|\.write\(|open\([^)]*["'][wa]\+?["']|(Set|Add)-Content|Out-File/
// No fim de um caminho, entre aspas ou como alvo do comando; "Outra Cena.md" não.
const CENA = /(^|[\/"'=(]\s?|>\s*|\btee(?: -a)? )Cena\.md\b/

// O comando grava a Cena.md e só depois rola?
export function gravaEROla(comando: unknown): boolean {
  if (typeof comando !== 'string') return false
  const i = comando.search(ROLADOR)
  if (i < 0) return false
  const antes = comando.slice(0, i).replace(/\\+/g, '/')
  return CENA.test(antes) && GRAVA.test(antes)
}

// Só o que se vê de um arquivo sem abrir: caminho -> data e tamanho.
export type Marcas = ReadonlyMap<string, string>

export function mudou(antes: Marcas, depois: Marcas): boolean {
  if (antes.size !== depois.size) return true
  for (const [caminho, marca] of depois) if (antes.get(caminho) !== marca) return true
  return false
}

export const AVISO =
  'dados (aviso da gravação): este comando ia gravar a `Cena.md` dos segredos e rolar, mas nenhuma `Cena.md` mudou no disco. Confira e, se a linha não está lá, grave agora a que você já tinha escrito, com a mesma dificuldade e o mesmo efeito no sucesso e na falha, antes de narrar. A rolagem vale: não role de novo. Da próxima vez, ligue a gravação ao dado com `&&`. Não comente com quem joga.'
