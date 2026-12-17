// Regras da tela Dados do cliente (escopo contratado e pendências do cadastro).
// Puro, sem imports: roda no Node (self-check: node scripts/escopo_contratado.check.mjs).
// Quem chama passa o SERVICES_CONFIG de src/lib/constants.js.

// Ordem dos grupos na tela. Serviço novo sem grupo cai em "outros".
export const GRUPOS_ESCOPO = [
  { id: 'midia',    servicos: ['meta_ads', 'google_ads', 'tiktok_ads'] },
  { id: 'producao', servicos: ['criacao_roteiros', 'edicao_criativos', 'landing_page', 'social_media'] },
  { id: 'outros',   servicos: [] },
]

// Serviço de mídia → canal do Dashboard de Tráfego. TikTok não tem conta no dashboard.
export const CANAL_DO_SERVICO = { meta_ads: 'meta', google_ads: 'google' }

// Landing page é vendida por contrato; o resto, por mês. Gravado em services_data[id].periodo.
export const periodoDe = (id, dados) => dados?.periodo || (id === 'landing_page' ? 'contrato' : 'mes')

const temValor = (v) => v !== '' && v != null && v !== '0' && v !== 0

// project.services guarda o rótulo em pt ("Gestão de Meta Ads"); services_data, o id.
// Devolve os ids na ordem do SERVICES_CONFIG, sem repetir.
export function idsDosServicos(project, config) {
  const ids = new Set()
  for (const s of project?.services || []) {
    const cfg = config.find((c) => c.label === s || c.id === s)
    if (cfg) ids.add(cfg.id)
  }
  for (const id of Object.keys(project?.servicesData || {})) if (config.some((c) => c.id === id)) ids.add(id)
  return config.filter((c) => ids.has(c.id)).map((c) => c.id)
}

// Linhas do escopo, agrupadas. Cada serviço com sub-campos diz o que tem preenchido.
export function escopoDoProjeto(project, config) {
  const ids = idsDosServicos(project, config)
  const conhecidos = new Set(GRUPOS_ESCOPO.flatMap((g) => g.servicos))
  return GRUPOS_ESCOPO.map((g) => ({
    id: g.id,
    servicos: ids
      .filter((id) => (g.id === 'outros' ? !conhecidos.has(id) : g.servicos.includes(id)))
      .map((id) => {
        const cfg = config.find((c) => c.id === id)
        const dados = project?.servicesData?.[id] || {}
        const itens = (cfg.sub || []).filter(({ key }) => temValor(dados[key])).map(({ key, type }) => ({ key, valor: dados[key], texto: type === 'select' }))
        return { id, temSub: !!cfg.sub?.length, itens, periodo: periodoDe(id, dados), canal: CANAL_DO_SERVICO[id] || null }
      }),
  })).filter((g) => g.servicos.length)
}

// Contas do projeto por canal. `canais` = { conta: ['meta'] }. Conta sem dado ainda não tem
// canal e entra nos dois, como no cartão de Softwares conectados (melhor que um falso "sem conta").
export function contasPorCanal(accounts, canais, projectId) {
  const out = { meta: [], google: [] }
  for (const [nome, a] of Object.entries(accounts || {})) {
    if (a.projectId !== projectId || a.hidden) continue
    const cs = canais?.[nome]?.length ? canais[nome] : ['meta', 'google']
    for (const c of cs) if (out[c]) out[c].push(nome)
  }
  return out
}

// O que falta no cadastro, na ordem da tela. `contas` = contasPorCanal (null = ainda lendo:
// as pendências de conta não entram). Cada item: { chave, bloco, servico? }.
export function pendenciasDoCadastro(project, config, contas) {
  const p = project || {}
  const checks = [
    ['escopo', 'servicos', idsDosServicos(p, config).length > 0],
    ['contrato', 'modelo', !!p.contractModel],
    ['contrato', 'valor', !!p.contractValue],
    ['contrato', 'dataContrato', !!p.contractDate],
    ['contrato', 'raioX', !!p.raioXFileName],
    ['contrato', 'sla', !!p.slaFileName],
    ['empresa', 'tipoNegocio', !!p.businessType],
    ['empresa', 'segmento', !!p.segmento],
    ['empresa', 'cnpj', !!p.cnpj],
    ['empresa', 'responsavel', !!p.responsibleName],
    ['contexto', 'timeVendas', p.hasSalesTeam === true || p.hasSalesTeam === false],
    ['contexto', 'maturidade', !!p.digitalMaturity],
  ].map(([bloco, chave, ok]) => ({ bloco, chave, ok }))

  for (const g of escopoDoProjeto(p, config)) {
    for (const s of g.servicos) {
      if (s.temSub) checks.push({ bloco: 'escopo', chave: 'quantidade', servico: s.id, ok: s.itens.length > 0 })
      if (s.canal && contas) checks.push({ bloco: 'escopo', chave: 'conta', servico: s.id, ok: contas[s.canal].length > 0 })
    }
  }
  return { total: checks.length, feitos: checks.filter((c) => c.ok).length, faltando: checks.filter((c) => !c.ok) }
}
