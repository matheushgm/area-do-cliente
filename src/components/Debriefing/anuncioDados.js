// Tipos de anúncio, campanhas do Planejamento e o nome sugerido: usados pelo painel do
// anúncio, pelo "Novo anúncio" e pelo "Grupo de anúncios".
import { Video, Image as ImageIcon, Layers } from 'lucide-react'
import { t } from '../../i18n'

// `label` sai no idioma atual; id e code são gravados (tipo / nome do anúncio).
export const TIPOS_ANUNCIO = [
  { id: 'video',     get label() { return t('centralAnuncio.tipos.video') },     code: 'VID', Icon: Video },
  { id: 'imagem',    get label() { return t('centralAnuncio.tipos.imagem') },    code: 'IMG', Icon: ImageIcon },
  { id: 'carrossel', get label() { return t('centralAnuncio.tipos.carrossel') }, code: 'CAR', Icon: Layers },
]

// O código vai no nome do anúncio (gravado): não traduz.
const STAGE_CODE = { topo: 'TOPO', meio: 'MEIO', fundo: 'FUNDO' }

// As campanhas do projeto.campaignPlan numa lista só, para um select.
export function flattenCampaigns(campaignPlan) {
  const out = []
  for (const account of (campaignPlan?.accounts || [])) {
    for (const channel of (account.channels || [])) {
      for (const stageKey of ['topo', 'meio', 'fundo']) {
        for (const camp of (channel.stages?.[stageKey]?.campaigns || [])) {
          if (camp?.name?.trim()) {
            out.push({
              id:      camp.id,
              name:    camp.name.trim(),
              channel: channel.name || '',
              stage:   stageKey,
              // rótulo no idioma de quem lê (a lista é memorizada por campaignPlan)
              get stageLabel() { return t(`centralAnuncio.etapas.${stageKey}`) },
              stageCode: STAGE_CODE[stageKey] || stageKey.toUpperCase(),
            })
          }
        }
      }
    }
  }
  return out
}

// Nome padrão, tipo MEIO_VID_AD002_AD_07.04.
export function suggestNome({ tipo, campanha, dateStr, num, responsavel = 'AD' }) {
  const stageCode = campanha?.stageCode || 'MEIO'
  const typeCode  = TIPOS_ANUNCIO.find((x) => x.id === tipo)?.code || 'AD'
  const adNum     = String(num || 1).padStart(3, '0')
  const d = dateStr ? new Date(`${dateStr.slice(0, 10)}T12:00:00`) : new Date()
  const dd = String(d.getDate()).padStart(2, '0')
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  return `${stageCode}_${typeCode}_AD${adNum}_${responsavel.toUpperCase()}_${dd}.${mm}`
}
