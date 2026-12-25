import { Power, TrendingUp, ImagePlus, Replace, FileText, Search, ArrowLeftRight, TrendingDown, Ban, Pause, Target, Megaphone } from 'lucide-react'
import { tituloSemConta } from '../../lib/playbookSugestoes'
import { regraDaChave } from '../../lib/otimizacoesAgente'

export const CANAL_LABEL = { meta: 'Meta Ads', google: 'Google Ads' }

// Regra do motor → ícone. O título curto da ação está em otimizacoes.acoes.<regra com _ no lugar do :>
const ICONES = {
  'meta:ad_sem_conv': Pause, 'meta:ad_cpl_alto': Pause, 'meta:ad_ctr_baixo': Pause, 'meta:ad_pausar': Pause, 'meta:topo_gancho': Pause,
  'meta:conj_remanejar': ArrowLeftRight, 'meta:camp_remanejar': ArrowLeftRight, 'meta:conj_desligar': Power, 'meta:escalar': TrendingUp,
  'meta:ad_trocar': Replace, 'meta:ctr_baixo': ImagePlus, 'meta:saturacao': ImagePlus, 'meta:poucos_criativos': ImagePlus,
  'meta:cpl_piorou': Search, 'meta:sem_entrega': Search, 'meta:cpl_indefinido': Target,
  'meta:sem_fundo': Megaphone, 'meta:sem_topo': Megaphone,
  'google:camp_sem_conv': Search, 'google:camp_cpl_alto': TrendingDown, 'google:perda_orcamento': TrendingUp,
  'meta:trocar_verba': ArrowLeftRight, 'google:trocar_verba': ArrowLeftRight,
  'google:ctr_baixo': FileText, 'google:conv_rate': FileText, 'google:negativar_termo': Ban,
}
export const iconeDa = (regra) => ICONES[regra] || Search

/** "Aumentar a verba em 20%": a ação curta da regra; regra sem título próprio usa o do motor. */
export function tituloAcao(s, t) {
  if (s.gravacao) return t('otimizacoes.acoes.gravar_topo')
  const regra = regraDaChave(s.chave)
  return ICONES[regra] ? t(`otimizacoes.acoes.${regra.replace(':', '_')}`) : tituloSemConta(s) || s.chave
}

export function fmtDataHora(iso, locale) {
  if (!iso) return ''
  return new Date(iso).toLocaleString(locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

// Dias corridos até hoje, no fuso de São Paulo (0 = hoje, 1 = ontem).
export function diasAtras(iso) {
  const dia = (d) => Date.parse(new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }))
  return Math.round((dia(new Date()) - dia(iso)) / 864e5)
}
