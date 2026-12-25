// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/lib/otimizacoesAgente.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Quem executa cada otimização da Central (/otimizacoes) desde 24/11/2026, quando o
// gestor de tráfego do Escritório dos Agentes passou a rodar a fila todo dia:
//
//   auto     o agente executa sozinho na rodada diária (pausar anúncio identificado
//            pelo ad_id, remanejar 20% entre conjuntos ABO, reduzir 20% da verba de
//            campanha do Google). Dentro dos guardrails (✅ PODE SOZINHO).
//   critica  o agente não executa sem aprovação: vai para a aba Crítico. Desligar
//            conjunto/campanha, AUMENTAR verba (o maior risco, pedido de 23/10/2026) e mover
//            verba entre campanhas (24/12/2026).
//            Exceção: conjunto com um anúncio só, acima do custo de corte, é auto.
//   manual   precisa de uma pessoa (subir criativo, investigar, criar campanha). Fica
//            em Pendentes e o agente comenta o que falta.
//
// Arquivo puro, sem imports: o Escritório (Node) importa este mesmo arquivo do
// checkout da main, então a regra é uma só para a tela e para o agente.

export const MODO_POR_REGRA = {
  'meta:ad_sem_conv': 'auto',
  'meta:ad_cpl_alto': 'auto',
  // CTR de link ≤ 0,5% depois de gastar 1× o CPL alvo (regra do Matheus, 15/12/2026)
  'meta:ad_ctr_baixo': 'auto',
  // Só pausa sozinho quando não há Reel para pôr no lugar; com Reel, a troca espera aprovação (topoSubstituto.js).
  'meta:topo_gancho': 'auto',
  'meta:conj_remanejar': 'auto',
  'google:camp_cpl_alto': 'auto',
  // Pedido do time no Dashboard de Tráfego (botão Negativar na aba Termos, 08/12/2026):
  // não sai do motor; a pessoa decide e o agente só executa (negativa exata por padrão).
  'google:negativar_termo': 'auto',
  // Pedido do time no Dashboard de Tráfego (botão Pausar na tabela de anúncios do Meta,
  // 09/12/2026): a pessoa decide, o agente só executa (pelo ad_id, com _TESTADO).
  'meta:ad_pausar': 'auto',
  'meta:conj_desligar': 'critica',
  'meta:escalar': 'critica',
  // Entre campanhas sempre com aprovação (regra do Matheus, 24/12/2026)
  'meta:camp_remanejar': 'critica',
  'google:perda_orcamento': 'critica',
  // Aumento sem folga no orçamento do cliente: a verba sai de quem está pior (25/12/2026)
  'meta:trocar_verba': 'critica',
  'google:trocar_verba': 'critica',
}

// Por que cada regra crítica precisa de aprovação (vai no cartão da aba Crítico).
export const MOTIVO_CRITICA = {
  'meta:conj_desligar': 'Desliga um conjunto inteiro (o anúncio é o último ativo dele).',
  'meta:escalar': 'Aumenta a verba em 20%, dentro da folga do orçamento do cliente.',
  'meta:camp_remanejar': 'Move verba de uma campanha para outra: confira se as duas vendem a mesma oferta e se o cliente não fixou a verba de cada uma.',
  'google:perda_orcamento': 'Aumenta a verba diária da campanha em 20%, dentro da folga do orçamento do cliente.',
  'meta:trocar_verba': 'Tira verba de um conjunto ou campanha e passa para outro: confira se os dois vendem a mesma oferta e se o cliente não fixou a verba de cada um.',
  'google:trocar_verba': 'Tira verba de uma campanha e passa para outra: confira se as duas vendem a mesma oferta e se o cliente não fixou a verba de cada uma.',
}

/** "meta:ad_sem_conv" a partir da chave (com ou sem o prefixo "conta|"). */
export function regraDaChave(chave = '') {
  const m = String(chave).match(/(?:^|\|)((?:meta|google):[a-z_]+):/)
  return m ? m[1] : null
}

/**
 * 'auto' | 'critica' | 'manual' para uma sugestão (o objeto do motor ou o payload
 * gravado). Uma regra 'auto' sem o ID de que o agente precisa vira 'manual'.
 */
export function modoDoAgente(sug) {
  const regra = regraDaChave(sug?.chave)
  let modo = MODO_POR_REGRA[regra] || 'manual'
  // Regra do Matheus (24/12/2026): conjunto cujo único anúncio passou do custo de corte o agente
  // desliga sozinho. Se era o único conjunto ativo, a campanha pararia: segue para aprovação.
  if (regra === 'meta:conj_desligar' && sug.porCusto && !sug.paraCampanha) modo = 'auto'
  const c = sug?.caminho || {}
  if (modo === 'auto') {
    if (/^meta:(ad_|topo_)/.test(regra) && !c.adId) return 'manual'
    if (regra === 'meta:conj_desligar' && !(c.adId && c.adsetId)) return 'manual'
    if (regra === 'meta:conj_remanejar' && !(sug.remanejar?.de?.adsetId && sug.remanejar?.para?.adsetId)) return 'manual'
    if (regra === 'google:camp_cpl_alto' && !(c.campaignId && c.customerId)) return 'manual'
    if (regra === 'google:negativar_termo' && !(sug.negativa?.termo && c.customerId && (c.campaignId || c.campanha))) return 'manual'
  }
  if (modo === 'critica') {
    if (regra === 'meta:conj_desligar' && !(c.adId && c.adsetId)) return 'manual'
    if (regra === 'meta:camp_remanejar' && !(sug.remanejar?.de?.campaignId && sug.remanejar?.para?.campaignId)) return 'manual'
    if (regra === 'meta:escalar' && !(c.adsetId || c.campaignId)) return 'manual'
    if (regra === 'google:perda_orcamento' && !(c.campaignId && c.customerId)) return 'manual'
    if (/:trocar_verba$/.test(regra)) {
      const { de, para } = sug.remanejar || {}
      const id = (x) => x?.adsetId || x?.campaignId
      if (!id(de) || !id(para) || (regra.startsWith('google') && !c.customerId)) return 'manual'
    }
  }
  return modo
}

// Nome com que o agente assina decisões e comentários.
export const NOME_AGENTE = 'Gestor de Tráfego (agente)'
