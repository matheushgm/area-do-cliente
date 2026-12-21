// Páginas que receberam tráfego de anúncio nas contas vinculadas ao projeto (últimos
// DIAS_JANELA dias), para a Central de LPs. Google: canal `google_pages` do coletor.
// Meta: as linhas de anúncio + o link do criativo, lido por /api/meta-pages (o
// dash_insights só guarda o tipo de destino). Devolve as `entradas` de lpsTrafego.js.
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { apiFetch, sessionToken } from '../lib/api'
import { lerDash } from '../lib/dashCache'
import { parseCSV, num } from '../lib/dashboardData'
import { DIAS_JANELA, diaMenos } from '../lib/lpsTrafego'
import { hojeSP } from '../lib/inicial'
import { idiomaAtual } from '../i18n'

const MAX_ADS = 600 // teto de /api/meta-pages por chamada
const SEM_PAGINA = /WHATSAPP|MESSENGER|INSTAGRAM|PHONE_CALL/i // destino do conjunto que não tem LP
const linksDoMeta = new Map() // ad_id → link, pela sessão (o link do criativo não muda)

async function lerLinks(adIds) {
  const faltam = adIds.filter((id) => !linksDoMeta.has(id))
  for (let i = 0; i < faltam.length; i += MAX_ADS) {
    const lote = faltam.slice(i, i + MAX_ADS)
    const { links } = await apiFetch('/api/meta-pages', { body: { ad_ids: lote } })
    for (const id of lote) linksDoMeta.set(id, links?.[id]?.link || null)
  }
}

async function lerMeta(cfg, contas) {
  const rows = await lerDash({ ...cfg, fonte: 'data', canal: 'meta', contas, dias: DIAS_JANELA })
  const comClique = rows.filter((r) => r.ad_id && !SEM_PAGINA.test(r['Destino do conjunto de anúncio'] || '')
    && (num(r['Número de cliques no link']) > 0 || num(r['Visualizações da página de destino']) > 0))
  await lerLinks([...new Set(comClique.map((r) => r.ad_id))])
  return comClique.map((r) => ({
    canal: 'meta', url: linksDoMeta.get(r.ad_id), dia: r.Dia, adId: r.ad_id,
    gasto: num(r['Valor investido']), cliques: num(r['Número de cliques no link']),
    visitas: num(r['Visualizações da página de destino']), conv: num(r['Conversões']),
  }))
}

async function lerGoogle(cfg, contas, de) {
  const qs = contas.map((c) => `account=${encodeURIComponent(c)}`).join('&')
  const r = await fetch(`/api/dash-data?channel=google_pages&${qs}&de=${de}`, {
    headers: { Authorization: `Bearer ${cfg.token}`, 'X-Idioma': idiomaAtual() }, cache: 'no-store',
  })
  if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error(`Google: HTTP ${r.status}`)
  return parseCSV(await r.text()).map((x) => ({
    canal: 'google', url: x['Página'], dia: x.Data,
    gasto: num(x.Gasto), cliques: num(x.CLiques || x.Cliques), conv: num(x['Conversões']),
  }))
}

// { carregando, entradas, semContas, falhou: ['meta' | 'google'] }
export function useLpsTrafego(projectId) {
  const [estado, setEstado] = useState({ carregando: true, entradas: [], semContas: false, falhou: [] })

  useEffect(() => {
    // Preview sem login (/dev/hub): window.__DEV_HUB.lpsTrafego = entradas prontas.
    const dev = import.meta.env.DEV ? window.__DEV_HUB?.lpsTrafego : null
    if (dev) { setEstado({ carregando: false, entradas: dev, semContas: false, falhou: [] }); return undefined }
    let vivo = true
    setEstado((e) => ({ ...e, carregando: true }))
    ;(async () => {
      const fim = (patch) => vivo && setEstado({ carregando: false, entradas: [], semContas: false, falhou: [], ...patch })
      try {
        const { data, error } = await supabase.from('dashboard_accounts_public').select('account_name,hidden').eq('project_id', projectId)
        if (error) throw error
        const contas = (data || []).filter((r) => !r.hidden).map((r) => r.account_name).sort()
        if (!contas.length) return fim({ semContas: true })
        const cfg = { token: (await sessionToken()) || '', sbUrl: import.meta.env.SUPABASE_URL, sbKey: import.meta.env.SUPABASE_ANON_KEY, parseCSV }
        const hoje = hojeSP() // em UTC, das 21h às 24h a LP de hoje já contava como parada
        // Um canal fora do ar não esconde o outro.
        const [meta, google] = await Promise.allSettled([lerMeta(cfg, contas), lerGoogle(cfg, contas, diaMenos(hoje, DIAS_JANELA))])
        return fim({
          entradas: [...(meta.value || []), ...(google.value || [])],
          falhou: [meta.status === 'rejected' && 'meta', google.status === 'rejected' && 'google'].filter(Boolean),
        })
      } catch {
        return fim({ falhou: ['meta', 'google'] })
      }
    })()
    return () => { vivo = false }
  }, [projectId])

  return estado
}
