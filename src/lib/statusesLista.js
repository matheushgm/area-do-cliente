// Editor de status da lista do VertaTask (21/12/2026). Regras puras, sem React.
// A chave (`key`) é o valor gravado na tarefa e, nos status que vieram do ClickUp, o nome de lá:
// renomear muda só o `label`, então nenhuma tarefa é regravada e o push continua mandando o
// status certo. Status novo ganha `local: true` (não existe no ClickUp; o push não o envia) e
// pode ter o tipo mudado; o tipo dos que vieram do ClickUp fica como lá.

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Chave de um status novo, sem repetir as que já existem. */
export function chaveNova(label, usadas) {
  const base = String(label || '').trim().toLowerCase() || 'status'
  let k = base
  for (let i = 2; [...usadas].some((u) => norm(u) === norm(k)); i++) k = `${base} ${i}`
  return k
}

/**
 * Valida e fecha a edição. `editados`: [{ key?, label, cor, tipo, local? }] na ordem da tela.
 * `contagem`: { key: nº de tarefas }. `destinos`: { key removida: key (ou label de novo) }.
 * Devolve { statuses, trocas, erros, removidosComTarefas }.
 */
export function prepararStatuses(originais, editados, contagem = {}, destinos = {}) {
  const erros = []
  const usadas = new Set(originais.map((s) => s.key))
  const statuses = editados.map((s, i) => {
    const label = String(s.label || '').trim()
    const key = s.key || chaveNova(label, usadas)
    usadas.add(key)
    return { key, label, cor: s.cor, tipo: s.tipo, ordem: i, ...(s.key && !s.local ? {} : { local: true }) }
  })
  if (statuses.some((s) => !s.label)) erros.push('semNome')
  const nomes = statuses.map((s) => norm(s.label))
  if (new Set(nomes).size !== nomes.length) erros.push('nomeRepetido')
  if (!statuses.some((s) => s.tipo !== 'closed')) erros.push('semAberto')
  if (!statuses.some((s) => s.tipo === 'closed')) erros.push('semFechado')

  const ficam = new Set(statuses.map((s) => s.key))
  const removidosComTarefas = originais.filter((s) => !ficam.has(s.key) && (contagem[s.key] || 0) > 0)
  const trocas = {}
  for (const s of removidosComTarefas) {
    const d = statuses.find((x) => x.key === destinos[s.key] || (destinos[s.key] && x.label === destinos[s.key]))
    if (d) trocas[s.key] = d.key
    else erros.push('semDestino')
  }
  return { statuses, trocas, erros: [...new Set(erros)], removidosComTarefas }
}
