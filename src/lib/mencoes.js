// Menções (sino da sidebar): as notificações de quando alguém marca você com @ num comentário
// de tarefa do VertaTask ou vindo do ClickUp (`notifications.type = 'tarefa_mencao'`, migration 139).
// O chat gerava 'mention' até a migration 151 (04/12/2026), que desligou isso e apagou as antigas.
import { supabase } from './supabase'
import { t, localeAtual } from '../i18n'

export const CATEGORIAS = {
  comentarios: { tipos: ['tarefa_mencao'] },
}
export const TIPOS_MENCAO = Object.values(CATEGORIAS).flatMap((c) => c.tipos)

export const categoriaDoTipo = (tipo) =>
  Object.keys(CATEGORIAS).find((k) => CATEGORIAS[k].tipos.includes(tipo)) || null

// Avisa o sino (e outras abas da mesma tela) que algo foi lido aqui, sem esperar o realtime.
export const EVENTO_MENCOES = 'mencoes-mudaram'
export function avisarMencoes() {
  try { window.dispatchEvent(new Event(EVENTO_MENCOES)) } catch { /* sem window (teste em Node) */ }
}

/**
 * Marca menções como lidas. Uma das chaves:
 *   { ids }       as notificações clicadas
 *   { categoria } todas as não lidas da categoria ("Marcar todas como lidas")
 *   { tarefaId }  as dos comentários daquela tarefa (abrir a tarefa = ver os comentários)
 * A RLS de `notifications` só deixa mexer nas da própria pessoa.
 */
export async function marcarMencoesLidas({ ids, categoria, tarefaId } = {}) {
  if (!supabase) return
  let q = supabase.from('notifications').update({ read_at: new Date().toISOString() }).is('read_at', null)
  if (ids?.length) q = q.in('id', ids)
  else if (categoria) q = q.in('type', CATEGORIAS[categoria].tipos)
  else if (tarefaId) q = q.eq('type', 'tarefa_mencao').eq('data->>tarefa_id', tarefaId)
  else return
  const { error } = await q
  if (error) console.error('[menções]', error)
  else avisarMencoes()
}

// Texto da menção para a lista: @Nome_Sobrenome vira @Nome Sobrenome e o markdown sai
// (negrito, itálico, links, títulos, listas), numa linha só.
export function resumoDaMencao(texto = '') {
  return String(texto || '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)@([\p{L}\p{N}.]+(?:_[\p{L}\p{N}.]+)+)/gu, (_, antes, slug) => `${antes}@${slug.replace(/_/g, ' ')}`)
    .replace(/[*_`~]+/g, '')
    .replace(/^\s*(#{1,6}|[-+>]|\d+\.)\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Hora da menção na lista: "9:04" hoje, "Ontem às 10:49", "sexta-feira às 7:00", "12 de ago. às 9:30"
// (no locale de quem lê).
export function horaRelativa(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const loc = localeAtual()
  const dia = (x) => { const y = new Date(x); y.setHours(0, 0, 0, 0); return y }
  const diff = Math.round((dia(new Date()) - dia(d)) / 86400000)
  const hora = d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' })
  if (diff === 0) return hora
  if (diff === 1) return t('mencoes.ontemAs', { hora })
  const quando = diff > 1 && diff < 7
    ? d.toLocaleDateString(loc, { weekday: 'long' })
    : d.toLocaleDateString(loc, { day: 'numeric', month: 'short' })
  return t('mencoes.diaAs', { dia: quando, hora })
}

// Destaque das menções num texto markdown que vai para o MarkdownView (comentário de tarefa):
// @Nome_Sobrenome de quem é do time vira **@Nome Sobrenome**.
export function destacarMencoes(texto, membros = []) {
  if (!texto || !texto.includes('@') || !membros.length) return texto
  const porSlug = new Map(membros.map((m) => [m.name?.trim().replace(/\s+/g, '_'), m]))
  return texto.replace(/(^|[^\w[*])@([\p{L}\p{N}_.]+)/gu, (tudo, antes, bruto) => {
    let slug = bruto
    let sufixo = ''
    while (slug && /[.,;:!?]$/.test(slug)) { sufixo = slug.slice(-1) + sufixo; slug = slug.slice(0, -1) }
    const m = porSlug.get(slug)
    return m ? `${antes}**@${m.name}**${sufixo}` : tudo
  })
}
