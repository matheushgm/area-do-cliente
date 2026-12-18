// Central de Landing Pages: toda página que recebeu tráfego de anúncio entra sozinha
// (src/lib/lpsTrafego.js, calculado na hora) ao lado das cadastradas à mão. Mesma
// leitura da Central de anúncios: barra de etapas, lista com o próximo passo e painel.
import { useMemo, useState } from 'react'
import { Plus, ExternalLink, X, Link2, Globe, Search, AlertTriangle, Loader2 } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../../hooks/useToast'
import { useLpsTrafego } from '../../hooks/useLpsTrafego'
import Toast from '../UI/Toast'
import EmptyState from '../UI/EmptyState'
import LPCentralModal from './LPCentralModal'
import PainelLp from './PainelLp'
import { FUNNELS, FUNNELS_BY_ID } from '../Kickoff/KickoffFunnelRecommendations'
import { fmtDataLp, nomeDaLinha, taxaDe } from './lpCentralData'
import { FASES_LP, ETAPAS_LP, DIAS_JANELA, paginasComTrafego, juntarLps, chaveDaPagina, linkSeguro } from '../../lib/lpsTrafego'
import { fmtCurrency, fmtNum } from '../../lib/utils'
import { useI18n } from '../../i18n'

const EMPTY = { lps: [] }
const POR_VEZ = 50
const CANAIS = { meta: 'Meta', google: 'Google' } // nome de produto, não se traduz
const hojeISO = () => new Date().toISOString().slice(0, 10)

export default function LPCentralModule({ project }) {
  const { updateProject } = useApp()
  const { toast, showToast } = useToast()
  const { t, locale } = useI18n()
  const trafego = useLpsTrafego(project.id)

  const persisted = project.lpCentral || EMPTY
  const [nova, setNova] = useState(false)
  const [abertaKey, setAbertaKey] = useState(null)
  const [etapaEscolhida, setEtapaEscolhida] = useState(null) // null = a primeira em que é a vez do time
  const [busca, setBusca] = useState('')
  const [filterCanal, setFilterCanal] = useState('')
  const [filterFunil, setFilterFunil] = useState('')
  const [mostrando, setMostrando] = useState(POR_VEZ)

  const linhas = useMemo(
    () => juntarLps(persisted.lps, paginasComTrafego(trafego.entradas), hojeISO()),
    [persisted.lps, trafego.entradas],
  )
  const contagem = Object.fromEntries(ETAPAS_LP.map((e) => [e.id, linhas.filter((l) => l.etapa === e.id).length]))

  const vezDoTime = ETAPAS_LP.filter((e) => e.time && contagem[e.id] > 0)
  const etapa = etapaEscolhida || vezDoTime[0]?.id || (contagem.no_ar > 0 ? 'no_ar' : ETAPAS_LP.find((e) => contagem[e.id] > 0)?.id) || 'producao'

  const q = busca.trim().toLowerCase()
  const visiveis = linhas.filter((l) => l.etapa === etapa
    && (!q || `${l.nome} ${l.chave}`.toLowerCase().includes(q))
    && (!filterCanal || l.trafego?.canais[filterCanal])
    && (!filterFunil || l.lp?.funilId === filterFunil))

  const aberta = abertaKey ? linhas.find((l) => l.key === abertaKey) : null

  function persist(lps) {
    updateProject(project.id, { lpCentral: { ...persisted, lps } })
  }

  // Edita a LP da linha; a que só existia pelo tráfego vira cadastro aqui.
  function salvar(linha, patch) {
    if (patch.url !== undefined) patch = { ...patch, url: linkSeguro(patch.url) } // só http(s) vai para o banco
    const agora = new Date().toISOString()
    const lista = persisted.lps || []
    persist(linha.lp
      ? lista.map((x) => (x.id === linha.lp.id ? { ...x, ...patch, updatedAt: agora } : x))
      : [...lista, {
        id: crypto.randomUUID(), nome: nomeDaLinha(linha), url: linha.url, funilId: '', observacao: '', status: 'no_ar',
        origem: 'trafego', createdAt: linha.trafego?.primeiro || agora.slice(0, 10), addedAt: agora, updatedAt: agora, ...patch,
      }])
  }

  function tirarDoCadastro(linha) {
    if (!linha.lp || !window.confirm(t('lpCentral.confirmarExcluir'))) return
    persist((persisted.lps || []).filter((x) => x.id !== linha.lp.id))
    setAbertaKey(null)
    showToast(t('lpCentral.toastRemovida'))
  }

  function enviarAoCliente(linha) {
    salvar(linha, { aprovacao: { status: 'pendente', enviadoEm: new Date().toISOString() } })
    showToast(t('lpCentral.toastEnviada'))
  }

  // Link público de aprovação (mesmo client_share_token dos criativos)
  function copiarLinkDoCliente() {
    let token = project.clientShareToken
    if (!token) { token = crypto.randomUUID(); updateProject(project.id, { clientShareToken: token }) }
    const url = `${window.location.origin}/aprovacao/${token}`
    navigator.clipboard.writeText(url)
      .then(() => showToast(t('lpCentral.toastLinkCopiado')))
      .catch(() => showToast(t('lpCentral.toastLink', { url })))
  }

  // O próximo passo de cada etapa: o botão da linha.
  function acaoDe(l) {
    if (l.etapa === 'producao' && l.url) return { rotulo: t('lpCentral.fluxo.acao.enviarCliente'), fazer: () => enviarAoCliente(l) }
    if (l.etapa === 'cliente') return { rotulo: t('lpCentral.fluxo.acao.linkCliente'), fazer: copiarLinkDoCliente }
    return { rotulo: t('lpCentral.fluxo.acao.abrir'), fazer: () => setAbertaKey(l.key) }
  }

  const hasFilters = busca || filterCanal || filterFunil
  const escolherEtapa = (id) => { setEtapaEscolhida(id); setMostrando(POR_VEZ) }

  function linha(l) {
    const tr = l.trafego
    const acao = acaoDe(l)
    const funil = FUNNELS_BY_ID[l.lp?.funilId]?.label
    const motivo = l.etapa === 'ajustar' ? l.lp?.aprovacao?.motivo : null
    const time = ETAPAS_LP.find((e) => e.id === l.etapa)?.time
    return (
      <div
        key={l.key}
        onClick={() => setAbertaKey(l.key)}
        className="grid grid-cols-[36px_minmax(0,1fr)] md:grid-cols-[36px_minmax(0,1fr)_110px_190px_auto] gap-x-4 gap-y-2 items-center px-5 py-3 border-t border-rl-border/60 cursor-pointer transition-colors hover:bg-rl-surface/50"
      >
        <span className="w-9 h-9 rounded-lg bg-rl-surface flex items-center justify-center text-rl-muted"><Globe className="w-4 h-4" /></span>
        <div className="min-w-0">
          <p className="flex items-center gap-2 min-w-0">
            <span className="text-13 font-semibold text-rl-text truncate" title={nomeDaLinha(l)}>{nomeDaLinha(l)}</span>
            {funil && <span className="shrink-0 text-2xs font-semibold px-2 py-0.5 rounded-full bg-rl-blue/10 text-rl-blue">{funil}</span>}
          </p>
          {motivo
            ? <p className="text-xs text-rl-gold truncate" title={motivo}>{t('lpCentral.fluxo.motivo', { texto: motivo })}</p>
            : l.nome && l.chave && <p className="text-xs text-rl-muted truncate" title={l.url}>{l.chave}</p>}
        </div>
        <span className="hidden md:flex gap-1">
          {tr && Object.keys(CANAIS).filter((c) => tr.canais[c]).map((c) => (
            <span key={c} className="text-2xs text-rl-subtle border border-rl-border rounded-full px-2 py-0.5">{CANAIS[c]}</span>
          ))}
        </span>
        <span className="hidden md:block text-xs text-rl-subtle tabular-nums whitespace-nowrap">
          {tr ? (
            <>
              <span className="font-semibold text-rl-text">{fmtCurrency(tr.gasto)}</span>
              {' · '}{t('lpCentral.fluxo.conv', { count: Math.round(tr.conv), n: fmtNum(tr.conv) })}{' · '}{taxaDe(tr, locale)}
              {l.etapa === 'parada' && <span className="block text-2xs text-rl-muted">{t('lpCentral.fluxo.ultimoTrafego', { data: fmtDataLp(tr.ultimo) })}</span>}
            </>
          ) : <span className="text-rl-muted">{t('lpCentral.fluxo.semTrafego')}</span>}
        </span>
        <div className="col-span-2 md:col-span-1 flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {linkSeguro(l.url) && (
            <a href={linkSeguro(l.url)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" aria-label={t('lpCentral.abrirLp')} title={l.url}>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button type="button" onClick={acao.fazer} className={time ? 'btn-secondary btn-sm' : 'btn-ghost btn-sm'}>{acao.rotulo}</button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-rl-text">{t('lpCentral.titulo')}</h2>
          <p className="text-sm text-rl-subtle mt-1">
            {t('lpCentral.fluxo.subtitulo', { dias: DIAS_JANELA })}
            {vezDoTime.length > 0 && (
              <> <strong className="text-rl-purple">{t('lpCentral.fluxo.suaVez')}</strong>{' '}
                {vezDoTime.map((e) => `${t(`lpCentral.fluxo.etapa.${e.id}`)} ${contagem[e.id]}`).join(' · ')}</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={copiarLinkDoCliente} className="btn-secondary" title={t('lpCentral.linkAprovacaoTitulo')}>
            <Link2 className="w-4 h-4" /> {t('lpCentral.fluxo.linkDoCliente')}
          </button>
          <button type="button" onClick={() => setNova(true)} className="btn-primary">
            <Plus className="w-4 h-4" /> {t('lpCentral.novaLp')}
          </button>
        </div>
      </div>

      {/* Situação da leitura do tráfego */}
      {trafego.carregando && (
        <p className="flex items-center gap-2 text-xs text-rl-muted"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('lpCentral.fluxo.lendo')}</p>
      )}
      {(trafego.semContas || trafego.falhou.length > 0) && (
        <p className="flex items-start gap-2 text-xs text-rl-text rounded-lg bg-rl-gold/10 border border-rl-gold/30 px-3 py-2">
          <AlertTriangle className="w-4 h-4 text-rl-gold shrink-0" />
          {trafego.semContas
            ? t('lpCentral.fluxo.semContas')
            : t('lpCentral.fluxo.falhou', { canais: trafego.falhou.map((c) => CANAIS[c]).join(' e ') })}
        </p>
      )}

      {linhas.length === 0 ? (
        !trafego.carregando && (
          <EmptyState
            caixa icon={<Globe className="w-8 h-8" />} title={t('lpCentral.fluxo.vazioTitulo')} subtitle={t('lpCentral.fluxo.vazioTexto', { dias: DIAS_JANELA })}
            action={<button type="button" onClick={() => setNova(true)} className="btn-primary"><Plus className="w-4 h-4" /> {t('lpCentral.novaLp')}</button>}
          />
        )
      ) : (
        <>
          {/* Etapas: saem do tráfego e da aprovação; clicar filtra a lista */}
          <section className="glass-card p-3 flex flex-wrap gap-x-3 gap-y-4">
            {FASES_LP.map((fase, i) => (
              <div key={fase.id} className={`flex-1 min-w-[280px] ${i > 0 ? 'lg:border-l lg:border-rl-border lg:pl-3' : ''}`}>
                <p className="text-2xs font-bold uppercase tracking-wide text-rl-muted px-2.5 mb-1.5">{t(`lpCentral.fluxo.fase.${fase.id}`)}</p>
                <div className="flex gap-1">
                  {fase.etapas.map((e) => {
                    const n = contagem[e.id]
                    const ativa = e.id === etapa
                    const ajustar = e.id === 'ajustar' && n > 0
                    const corN = n === 0 ? 'text-rl-muted' : ajustar ? 'text-rl-gold' : e.time ? 'text-rl-purple' : 'text-rl-text'
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => escolherEtapa(e.id)}
                        aria-pressed={ativa}
                        className={`flex-1 min-w-0 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          ativa ? 'bg-rl-purple/10 ring-2 ring-inset ring-rl-purple' : ajustar ? 'bg-rl-gold/10 hover:bg-rl-gold/15' : 'hover:bg-rl-surface'
                        }`}
                      >
                        <span className={`block text-xl font-bold tabular-nums leading-tight ${ativa ? 'text-rl-purple' : corN}`}>{n}</span>
                        <span className={`block text-xs leading-tight ${ativa ? 'text-rl-purple font-semibold' : 'text-rl-subtle'}`}>{t(`lpCentral.fluxo.etapa.${e.id}`)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <p className="basis-full text-xs text-rl-muted px-2.5">{t('lpCentral.fluxo.legenda', { dias: DIAS_JANELA })}</p>
          </section>

          {/* Filtros */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <label className="relative">
                <Search className="w-3.5 h-3.5 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('lpCentral.fluxo.buscar')} aria-label={t('lpCentral.fluxo.buscar')} className="input-field text-xs py-1.5 pl-8 pr-3 w-56" />
              </label>
              <select value={filterCanal} onChange={(e) => setFilterCanal(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('lpCentral.fluxo.canal')}>
                <option value="">{t('lpCentral.fluxo.todosCanais')}</option>
                {Object.entries(CANAIS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
              </select>
              <select value={filterFunil} onChange={(e) => setFilterFunil(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('lpCentral.col.funil')}>
                <option value="">{t('lpCentral.todosFunis')}</option>
                {FUNNELS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              {hasFilters && (
                <button type="button" onClick={() => { setBusca(''); setFilterCanal(''); setFilterFunil('') }} className="text-2xs text-rl-muted hover:text-rl-red transition-colors flex items-center gap-1">
                  <X className="w-3 h-3" /> {t('lpCentral.limpar')}
                </button>
              )}
            </div>
            <span className="text-xs text-rl-muted">
              {t('lpCentral.fluxo.nNaEtapa', { count: visiveis.length, etapa: t(`lpCentral.fluxo.etapa.${etapa}`) })}
            </span>
          </div>

          {/* Lista da etapa */}
          <section className="glass-card overflow-hidden">
            {visiveis.length === 0
              ? <p className="text-sm text-rl-muted text-center py-10">{t(hasFilters ? 'lpCentral.semResultadoFiltro' : 'lpCentral.fluxo.vazioEtapa')}</p>
              : <div className="-mt-px">{visiveis.slice(0, mostrando).map(linha)}</div>}
            {visiveis.length > mostrando && (
              <button type="button" onClick={() => setMostrando((n) => n + POR_VEZ)} className="w-full border-t border-rl-border/60 py-2.5 text-xs font-semibold text-rl-purple hover:bg-rl-surface/50">
                {t('lpCentral.fluxo.mostrarMais', { count: visiveis.length - mostrando })}
              </button>
            )}
          </section>
        </>
      )}

      {aberta && (
        <PainelLp
          linha={aberta}
          onClose={() => setAbertaKey(null)}
          onSalvar={(patch) => {
            salvar(aberta, patch)
            // Link novo = outra página: o painel segue a linha.
            if (patch.url !== undefined && chaveDaPagina(patch.url)) setAbertaKey(`u:${chaveDaPagina(patch.url)}`)
          }}
          onTirar={() => tirarDoCadastro(aberta)}
        />
      )}

      {nova && (
        <LPCentralModal
          initial={null}
          onSave={(lp) => { persist([...(persisted.lps || []), { ...lp, url: linkSeguro(lp.url) }]); setNova(false); showToast(t('lpCentral.toastCadastrada')) }}
          onClose={() => setNova(false)}
        />
      )}

      <Toast toast={toast} />
    </div>
  )
}
