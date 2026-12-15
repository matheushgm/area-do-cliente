// Regras puras do VertaTask: dias e origens do Intake.
// Dias são 'YYYY-MM-DD' em horário local, sem fuso.
import { t, localeAtual } from '../i18n'

const DIA = 86400000

export function paraDiaLocal(s) {
  if (!s) return null
  const [a, b, c] = String(s).slice(0, 10).split('-').map(Number)
  return new Date(a, b - 1, c)
}

export function paraISODia(d) {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function hojeISO() { return paraISODia(new Date()) }

export function somarDias(iso, n) {
  const d = paraDiaLocal(iso)
  d.setDate(d.getDate() + n)
  return paraISODia(d)
}

export function diasEntre(a, b) {
  return Math.round((paraDiaLocal(b) - paraDiaLocal(a)) / DIA)
}

// "09/11" em pt-BR, "11/09" em en-US: segue o idioma de quem vê
export function fmtDiaMes(iso) {
  const d = paraDiaLocal(iso)
  return d ? d.toLocaleDateString(localeAtual(), { day: '2-digit', month: '2-digit' }) : ''
}

// valores gravados em tarefas_intake.origem: não mudam; a tela mostra rotuloOrigemIntake
export const ORIGENS_INTAKE = ['Cliente', 'Aprovação de anúncios', 'Central de Otimizações', 'Playbook', 'Interno', 'Manual']
const CHAVE_ORIGEM = { Cliente: 'cliente', 'Aprovação de anúncios': 'aprovacaoAnuncios', 'Central de Otimizações': 'centralOtimizacoes', Playbook: 'playbook', Interno: 'interno', Manual: 'manual' }
/** Origem conhecida traduzida; a que não conhecemos (gravada por outra rota) aparece como veio. */
export const rotuloOrigemIntake = (o) => (CHAVE_ORIGEM[o] ? t(`intake.origens.${CHAVE_ORIGEM[o]}`) : o)
