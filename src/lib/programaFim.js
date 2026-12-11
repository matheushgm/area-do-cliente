// Data fim dos clientes de programa (pedido do Matheus em 08/12/2026).
// Programa = Programa de Aceleração (contract_model) ou "Programa" na pergunta
// programa/plano (plan_type). Funções puras: a tela de clientes e os formulários
// de cadastro e edição leem daqui.

export function ehPrograma(p) {
  if (!p) return false
  const modelo = p.contractModel ?? p.contract_model
  const plano = p.planType ?? p.plan_type
  return modelo === 'aceleracao' || plano === 'programa'
}

const pad = (n) => String(n).padStart(2, '0')
const isoLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

// Sugestão de data fim: assinatura + N meses (mesmo dia; dia que não existe no mês
// final, como 31/02, vira o último dia do mês). Sem assinatura ou duração, null.
export function sugerirDataFim(dataAssinatura, meses) {
  const n = Number(meses)
  if (!dataAssinatura || !Number.isFinite(n) || n <= 0) return null
  const [y, m, d] = String(dataAssinatura).slice(0, 10).split('-').map(Number)
  if (!y || !m || !d) return null
  const ultimoDia = new Date(y, m - 1 + n + 1, 0).getDate()
  return isoLocal(new Date(y, m - 1 + n, Math.min(d, ultimoDia)))
}

// Programas da carteira ativa (sem churn) separados para o aviso:
//  - doMes: data fim no mês corrente (já passou ou ainda vai passar)
//  - vencidos: data fim antes do mês corrente e o cliente segue ativo
//  - semData: programa sem data fim
export function programasPorFim(projetos, hoje = new Date()) {
  const hojeIso = isoLocal(hoje)
  const mesIso = hojeIso.slice(0, 7)
  const doMes = [], vencidos = [], semData = []
  for (const p of projetos || []) {
    if (p.momento === 'churn' || !ehPrograma(p)) continue
    const fim = p.contractEndDate ? String(p.contractEndDate).slice(0, 10) : null
    if (!fim) { semData.push(p); continue }
    if (fim.slice(0, 7) === mesIso) doMes.push({ ...p, fim, passou: fim < hojeIso })
    else if (fim < hojeIso) vencidos.push({ ...p, fim, passou: true })
  }
  const porFim = (a, b) => a.fim.localeCompare(b.fim)
  return { doMes: doMes.sort(porFim), vencidos: vencidos.sort(porFim), semData }
}
