// Retrato dos números na ata de reunião: investimento, conversões e custo por conversão
// das contas de anúncio do cliente nos 30 dias que terminam na véspera da reunião,
// contra a meta de CPL da Calculadora de ROI. Fica gravado em `template.retrato` da ata,
// então é o número do dia da reunião, e não muda depois.
//
// Mesma fonte e mesma conversão do portal (`carregarDashboard` em api/portal.js):
// `dash_daily.spend` e `dash_daily.conv` das contas não ocultas do projeto.
// Self-check das contas: node scripts/retrato_ata.check.mjs

export const DIAS_RETRATO = 30

const PAGINA = 1000

export function hojeSP(agora = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(agora)
}

function somaDias(iso, dias) {
  const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + dias); return d.toISOString().slice(0, 10)
}

// Termina na véspera da reunião, mas nunca depois de ontem: o dia de hoje é parcial.
export function periodoDoRetrato(dataReuniao, hoje = hojeSP()) {
  const vespera = somaDias(dataReuniao, -1)
  const ontem = somaDias(hoje, -1)
  const ate = vespera < ontem ? vespera : ontem
  return { de: somaDias(ate, -(DIAS_RETRATO - 1)), ate }
}

export function montarRetrato(linhas, periodo, cplMeta) {
  let investimento = 0
  let conversoes = 0
  for (const l of linhas) {
    investimento += Number(l.spend) || 0
    conversoes += Number(l.conv) || 0
  }
  investimento = Math.round(investimento * 100) / 100
  conversoes = Math.round(conversoes * 100) / 100
  return {
    ...periodo,
    investimento,
    conversoes,
    cpl: conversoes > 0 ? Math.round((investimento / conversoes) * 100) / 100 : null,
    cplMeta: Number(cplMeta) > 0 ? Number(cplMeta) : null,
  }
}

// Lê as contas, o rollup e a meta com o token de quem está logado.
// Devolve null quando o cliente não tem conta vinculada (a ata sai sem retrato).
export async function lerRetrato(supabase, projectId, dataReuniao) {
  const { data: contas, error: e1 } = await supabase
    .from('dashboard_accounts_public').select('account_name,hidden').eq('project_id', projectId)
  if (e1) throw e1
  const nomes = (contas || []).filter((c) => !c.hidden).map((c) => c.account_name).filter(Boolean)
  if (!nomes.length) return null

  const periodo = periodoDoRetrato(dataReuniao)
  const base = () => supabase.from('dash_daily').select('spend,conv', { count: 'exact' })
    .in('account', nomes).gte('day', periodo.de).lte('day', periodo.ate)
    .order('day').order('channel').order('account').order('campaign')
  const primeira = await base().range(0, PAGINA - 1)
  if (primeira.error) throw primeira.error
  const total = primeira.count ?? primeira.data.length
  const resto = []
  for (let off = PAGINA; off < total; off += PAGINA) resto.push(base().range(off, off + PAGINA - 1))
  const linhas = [...primeira.data]
  for (const p of await Promise.all(resto)) { if (p.error) throw p.error; linhas.push(...p.data) }

  const { data: meta } = await supabase
    .from('cpl_targets_public').select('cpl_target').eq('project_id', projectId).maybeSingle()
  return montarRetrato(linhas, periodo, meta?.cpl_target)
}
