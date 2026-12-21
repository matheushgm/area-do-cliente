// Client helper para chamar a Edge Function /api/clickup (fail-soft).
import { apiFetch } from './api'
import { t } from '../i18n'

/**
 * Lista membros do workspace do ClickUp (id + name + email).
 * Usado para popular o dropdown de mapeamento na gestão de usuários.
 */
export async function listClickUpMembers() {
  try {
    const data = await apiFetch('/api/clickup', { body: { action: 'list_workspace_members' } })
    return { ok: true, members: data.members || [] }
  } catch (e) {
    return { ok: false, error: e?.message || t('comum.erroInesperado'), members: [] }
  }
}
