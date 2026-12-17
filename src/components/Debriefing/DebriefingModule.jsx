import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Megaphone, Plus, Trash2, ExternalLink, Video, Image as ImageIcon, Layers,
  X, Paperclip, FlaskConical, Link2, ChevronDown, FolderOpen, ShieldCheck, MoreHorizontal, Search,
} from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../../hooks/useToast'
import { deleteFile } from '../../lib/supabase'
import Toast from '../UI/Toast'
import DebriefingAdModal, { TIPOS_ANUNCIO } from './DebriefingAdModal'
import CreativeTestModal from './CreativeTestModal'
import GrupoAnunciosModal from './GrupoAnunciosModal'
import AnexoPreview from '../UI/AnexoPreview'
import { arquivosDoAd } from './arquivosCriativo'
import { FUNNELS, FUNNELS_BY_ID } from '../Kickoff/KickoffFunnelRecommendations'
import {
  dataDoAd, agruparPorMes, semanaDoMes, pastasDoProjeto, normalizarPasta, todayISO,
} from './debriefingData'
import { linkDaLeva, linkDaRevisao, podeIrPraRevisao } from '../../lib/copyLevas'
import {
  FASES_CENTRAL, ETAPAS_CENTRAL, etapaDoAnuncio, desdeQuando, ganchoDoRoteiro, funilDoRoteiro,
} from '../../lib/etapasCentral'
import CentralAprovacaoModal from './CentralAprovacaoModal'
import { useI18n } from '../../i18n'
import EmptyState from '../UI/EmptyState'

const ATTACHMENT_BUCKET = 'attachments'

const EMPTY = { ads: [] }
const TIPO_ICON = { video: Video, imagem: ImageIcon, carrossel: Layers }
const LINHAS_POR_SEMANA = 8
const TIME_DA_ETAPA = Object.fromEntries(ETAPAS_CENTRAL.map((e) => [e.id, e.time]))
const AJUSTAR = new Set(['roteiro_ajustar', 'peca_ajustar'])

// Dias inteiros entre uma data (ISO ou yyyy-mm-dd) e hoje, no fuso local.
function diasDesde(iso) {
  if (!iso) return null
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const hoje = new Date(`${todayISO()}T00:00:00`)
  d.setHours(0, 0, 0, 0)
  return Math.max(0, Math.round((hoje - d) / 86400000))
}

export default function DebriefingModule({ project }) {
  const { updateProject } = useApp()
  const { toast, showToast } = useToast()
  const { t, lang } = useI18n()
  const persisted = project.debriefing || EMPTY

  const [editingAd, setEditingAd] = useState(null) // ad obj | {} | null
  const [showTest, setShowTest] = useState(false)  // modal "Subir teste no Meta"
  const [showGrupo, setShowGrupo] = useState(false) // modal "Grupo de anúncios"
  // Modal "Aprovação de copy" (revisão do time e depois o cliente): ids que já vêm marcados.
  const [aprovacaoCopy, setAprovacaoCopy] = useState(null)
  const [menuNovo, setMenuNovo] = useState(false)
  const [menuMais, setMenuMais] = useState(false)
  const [verArquivos, setVerArquivos] = useState(null) // { anexos, indice } na pré-visualização

  const [busca, setBusca] = useState('')
  const [filterMes, setFilterMes] = useState('')
  const [filterTipo, setFilterTipo] = useState('')
  const [filterFunil, setFilterFunil] = useState('')
  const [filterPasta, setFilterPasta] = useState('')
  const [etapaEscolhida, setEtapaEscolhida] = useState(null) // null = a primeira em que é a vez do time
  const [semanasAbertas, setSemanasAbertas] = useState(() => new Set()) // mostram todas as linhas

  const ads = useMemo(() => persisted.ads || [], [persisted.ads])
  const pastas = useMemo(() => pastasDoProjeto(ads), [ads])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const meses = useMemo(() => agruparPorMes(ads).filter((g) => g.chave), [ads, lang])

  // Filtros (tudo menos a etapa), do mais recente pro mais antigo.
  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase()
    return ads
      .slice()
      .sort((a, b) => (dataDoAd(b) || '').localeCompare(dataDoAd(a) || ''))
      .filter((ad) => {
        if (filterMes && !(dataDoAd(ad) || '').startsWith(filterMes)) return false
        if (filterTipo && ad.tipo !== filterTipo) return false
        if (filterFunil && ad.funilId !== filterFunil) return false
        if (filterPasta && normalizarPasta(ad.pasta) !== filterPasta) return false
        if (q && !`${ad.nome || ''}\n${ad.copy || ''}`.toLowerCase().includes(q)) return false
        return true
      })
  }, [ads, busca, filterMes, filterTipo, filterFunil, filterPasta])

  const etapaDe = useMemo(() => new Map(ads.map((ad) => [ad.id, etapaDoAnuncio(ad)])), [ads])
  const contagem = useMemo(() => {
    const acc = Object.fromEntries(ETAPAS_CENTRAL.map((e) => [e.id, 0]))
    for (const ad of filtrados) acc[etapaDe.get(ad.id)] += 1
    return acc
  }, [filtrados, etapaDe])

  const etapa = etapaEscolhida
    || ETAPAS_CENTRAL.find((e) => e.time && contagem[e.id] > 0)?.id
    || ETAPAS_CENTRAL.find((e) => contagem[e.id] > 0)?.id
    || 'roteiro_revisar'
  const visibleAds = useMemo(() => filtrados.filter((ad) => etapaDe.get(ad.id) === etapa), [filtrados, etapaDe, etapa])

  // Blocos por semana (a leva do agente sai aos domingos), mais recente primeiro, "Sem data" no fim.
  const semanas = useMemo(() => {
    const porSemana = new Map()
    for (const ad of visibleAds) {
      const s = semanaDoMes(dataDoAd(ad))
      const chave = s?.chave || 'sem-data'
      if (!porSemana.has(chave)) porSemana.set(chave, { chave, rotulo: s ? s.periodo : t('central.semData'), ads: [] })
      porSemana.get(chave).ads.push(ad)
    }
    return [...porSemana.values()].sort((a, b) => (a.chave === 'sem-data') - (b.chave === 'sem-data') || b.chave.localeCompare(a.chave))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleAds, lang])

  // Seleção pelas caixas, pra mover vários de uma vez. Só conta o que está visível.
  const [selecionados, setSelecionados] = useState(() => new Set())
  const [pastaDestino, setPastaDestino] = useState('')
  const selecionadosVisiveis = visibleAds.filter((ad) => selecionados.has(ad.id))

  function selecionar(ids, marcar) {
    setSelecionados((prev) => {
      const next = new Set(prev)
      ids.forEach((id) => (marcar ? next.add(id) : next.delete(id)))
      return next
    })
  }

  function copiarLink(url, aviso) {
    navigator.clipboard?.writeText(url)
      .then(() => showToast(aviso))
      .catch(() => showToast(t('central.link', { url })))
  }

  function persist(next) {
    updateProject(project.id, { debriefing: next })
  }

  function handleSaveAd(ad) {
    const list = persisted.ads || []
    const exists = list.some((x) => x.id === ad.id)
    const next = exists ? list.map((x) => (x.id === ad.id ? ad : x)) : [...list, ad]
    persist({ ...persisted, ads: next })
    setEditingAd(null)
    showToast(exists ? t('central.anuncioAtualizado') : t('central.anuncioCadastrado'))
  }

  // Grupo de anúncios: entram todos de uma vez, já com os arquivos no Storage.
  function handleSaveGrupo(novos, grupo) {
    persist({ ...persisted, ads: [...(persisted.ads || []), ...novos] })
    setShowGrupo(false)
    setEtapaEscolhida(null)
    showToast(t('central.grupoCriado', { count: novos.length, nome: grupo.nome }))
  }

  function handleDelete(id) {
    if (!window.confirm(t('central.confirmarExcluir'))) return
    const target = (persisted.ads || []).find((x) => x.id === id)
    // Remove os arquivos do Storage (best-effort) pra não deixar lixo
    for (const arq of arquivosDoAd(target)) {
      deleteFile(ATTACHMENT_BUCKET, arq.path).catch(() => {})
    }
    persist({ ...persisted, ads: (persisted.ads || []).filter((x) => x.id !== id) })
    showToast(t('central.anuncioRemovido'))
  }

  // Atualiza um anúncio; mudar o status grava as datas de início e fim, como o modal.
  function updateAd(id, patch) {
    const next = (persisted.ads || []).map((x) => {
      if (x.id !== id) return x
      const merged = { ...x, ...patch, updatedAt: new Date().toISOString() }
      if ('status' in patch) {
        const today = todayISO()
        if (patch.status === 'em_andamento' && !merged.startedAt) merged.startedAt = today
        if (patch.status === 'finalizado') {
          if (!merged.startedAt) merged.startedAt = today
          if (!merged.finishedAt) merged.finishedAt = today
        }
      }
      return merged
    })
    persist({ ...persisted, ads: next })
  }

  function moverParaPasta(nome) {
    const pasta = normalizarPasta(nome) || null
    const ids = new Set(selecionadosVisiveis.map((ad) => ad.id))
    if (!ids.size) return
    const now = new Date().toISOString()
    persist({ ...persisted, ads: (persisted.ads || []).map((x) => (ids.has(x.id) ? { ...x, pasta, updatedAt: now } : x)) })
    setSelecionados(new Set())
    setPastaDestino('')
    showToast(pasta ? t('central.movidos', { count: ids.size, pasta }) : t('central.sairamDaPasta', { count: ids.size }))
  }

  // ── Link público de aprovação das peças (mesmo client_share_token de /campanhas etc.) ─
  function handleShareAprovacao() {
    let token = project.clientShareToken
    if (!token) {
      token = crypto.randomUUID()
      updateProject(project.id, { clientShareToken: token })
    }
    copiarLink(`${window.location.origin}/aprovacao/${token}`, t('central.linkAprovacaoCopiado'))
  }

  // O próximo passo de cada etapa: o botão da linha.
  function acaoDe(ad, etapaAd) {
    const token = ad.copyAprovacao?.token
    const abrir = { rotulo: t('central.fluxo.acao.abrir'), fazer: () => setEditingAd(ad) }
    switch (etapaAd) {
      case 'roteiro_revisar':
        return podeIrPraRevisao(ad) ? { rotulo: t('central.fluxo.acao.enviarRevisao'), fazer: () => setAprovacaoCopy({ ids: [ad.id] }) } : abrir
      case 'roteiro_revisao':
        return token ? { rotulo: t('central.fluxo.acao.linkRevisao'), fazer: () => copiarLink(linkDaRevisao(token), t('central.linkRevisaoCopiado')) } : abrir
      case 'roteiro_cliente':
        return token ? { rotulo: t('central.fluxo.acao.linkCliente'), fazer: () => copiarLink(linkDaLeva(token), t('central.linkClienteCopiado')) } : abrir
      case 'roteiro_ajustar':
        return podeIrPraRevisao(ad) ? { rotulo: t('central.fluxo.acao.enviarDeNovo'), fazer: () => setAprovacaoCopy({ ids: [ad.id] }) } : abrir
      case 'peca_produzir':
        return { rotulo: t('central.fluxo.acao.anexarPeca'), fazer: () => setEditingAd(ad) }
      case 'peca_pronta':
        return { rotulo: t('central.fluxo.acao.enviarCliente'), fazer: () => {
          updateAd(ad.id, { aprovacao: { status: 'pendente', enviadoEm: new Date().toISOString() } })
          showToast(t('central.enviadoAprovacao'))
        } }
      case 'peca_cliente':
        return { rotulo: t('central.fluxo.acao.linkCliente'), fazer: handleShareAprovacao }
      case 'peca_ajustar':
        return { rotulo: t('central.fluxo.acao.ajustar'), fazer: () => setEditingAd(ad) }
      case 'subir':
        return { rotulo: t('central.fluxo.acao.marcarNoAr'), fazer: () => updateAd(ad.id, { status: 'em_andamento' }) }
      case 'no_ar':
        return { rotulo: t('central.fluxo.acao.encerrar'), fazer: () => updateAd(ad.id, { status: 'finalizado' }) }
      default:
        return abrir
    }
  }

  const vezDoTime = ETAPAS_CENTRAL.filter((e) => e.time && contagem[e.id] > 0)
  const hasFilters = busca || filterMes || filterTipo || filterFunil || filterPasta
  const isRoteiro = etapa.startsWith('roteiro_')

  function linha(ad) {
    const etapaAd = etapaDe.get(ad.id)
    const TipoIcon = TIPO_ICON[ad.tipo] || Layers
    const arquivos = arquivosDoAd(ad)
    const acao = acaoDe(ad, etapaAd)
    const etapaFunil = funilDoRoteiro(ad.copy)
    const funil = etapaFunil ? t(`central.fluxo.funil.${etapaFunil}`) : FUNNELS_BY_ID[ad.funilId]?.label
    const motivo = AJUSTAR.has(etapaAd) ? (etapaAd === 'peca_ajustar' ? ad.aprovacao?.motivo : ad.copyAprovacao?.motivo) : null
    const gancho = ganchoDoRoteiro(ad.copy)
    const dias = diasDesde(desdeQuando(ad, etapaAd))
    const marcado = selecionados.has(ad.id)
    return (
      <div
        key={ad.id}
        onClick={() => setEditingAd(ad)}
        className={`group grid grid-cols-[16px_36px_minmax(0,1fr)] md:grid-cols-[16px_36px_minmax(0,1fr)_110px_90px_auto] gap-x-4 gap-y-2 items-center px-5 py-3 border-t border-rl-border/60 cursor-pointer transition-colors ${marcado ? 'bg-rl-purple/5' : 'hover:bg-rl-surface/50'}`}
      >
        <Caixa marcada={marcado} onChange={() => selecionar([ad.id], !marcado)} label={t('central.selecionar', { nome: ad.nome || t('central.anuncio') })} />
        <span className="w-9 h-9 rounded-lg bg-rl-surface flex items-center justify-center text-rl-muted" title={TIPOS_ANUNCIO.find((x) => x.id === ad.tipo)?.label}>
          <TipoIcon className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-13 font-semibold text-rl-text truncate" title={ad.nome || ''}>{ad.nome || '—'}</span>
            {normalizarPasta(ad.pasta) && <span className="shrink-0 text-2xs text-rl-muted border border-rl-border rounded-full px-2">{normalizarPasta(ad.pasta)}</span>}
          </p>
          {motivo
            ? <p className="text-xs text-rl-gold truncate" title={motivo}>{t('central.motivo', { texto: motivo })}</p>
            : gancho && <p className="text-13 text-rl-subtle truncate" title={gancho}>“{gancho}”</p>}
        </div>
        <span className="hidden md:block">
          {funil && <span className="inline-block text-2xs font-semibold px-2 py-0.5 rounded-full bg-rl-blue/10 text-rl-blue whitespace-nowrap">{funil}</span>}
        </span>
        <span className="hidden md:block text-xs text-rl-muted whitespace-nowrap">{dias != null && t('central.fluxo.ha', { count: dias })}</span>
        <div className="col-span-3 md:col-span-1 flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          {arquivos.length > 0 && (
            <button type="button" onClick={() => setVerArquivos({ anexos: arquivos, indice: 0 })} className="btn-ghost btn-sm" aria-label={t('central.fluxo.verPeca')} title={t('central.fluxo.verPeca')}>
              <Paperclip className="w-3.5 h-3.5" />
            </button>
          )}
          {ad.url && (
            <a href={ad.url} target="_blank" rel="noreferrer" className="btn-ghost btn-sm" aria-label={t('central.linkCurto')} title={ad.url}>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <button type="button" onClick={acao.fazer} className={TIME_DA_ETAPA[etapaAd] ? 'btn-secondary btn-sm' : 'btn-ghost btn-sm'}>{acao.rotulo}</button>
          <button type="button" onClick={() => handleDelete(ad.id)} className="btn-ghost btn-sm opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-rl-red" aria-label={t('comum.excluir')} title={t('comum.excluir')}>
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-2xl font-bold text-rl-text">{t('central.titulo')}</h2>
          <p className="text-sm text-rl-subtle mt-1">
            {t('central.fluxo.subtitulo')}
            {vezDoTime.length > 0 && (
              <> <strong className="text-rl-purple">{t('central.fluxo.suaVez')}</strong>{' '}
                {vezDoTime.map((e) => `${t(`central.fluxo.etapa.${e.id}`)} ${contagem[e.id]}`).join(' · ')}</>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={handleShareAprovacao} className="btn-secondary" title={t('central.linkAprovacaoDica')}>
            <Link2 className="w-4 h-4" /> {t('central.fluxo.linkDoCliente')}
          </button>
          <div className="relative">
            <button type="button" onClick={() => setMenuMais((v) => !v)} className="btn-secondary" aria-label={t('central.fluxo.maisAcoes')} aria-expanded={menuMais}>
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {menuMais && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuMais(false)} />
                <div className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-rl-border bg-rl-surface shadow-xl p-1">
                  <MenuItem Icon={FlaskConical} titulo={t('central.subirTeste')} texto={t('central.fluxo.subirTesteTexto')} onClick={() => { setMenuMais(false); setShowTest(true) }} />
                </div>
              </>
            )}
          </div>
          <div className="relative">
            <button type="button" onClick={() => setMenuNovo((v) => !v)} className="btn-primary" aria-expanded={menuNovo}>
              <Plus className="w-4 h-4" /> {t('central.novoAnuncio')}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${menuNovo ? 'rotate-180' : ''}`} />
            </button>
            {menuNovo && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setMenuNovo(false)} />
                <div className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-rl-border bg-rl-surface shadow-xl p-1">
                  <MenuItem Icon={Plus} titulo={t('central.anuncioUnico')} texto={t('central.anuncioUnicoTexto')} onClick={() => { setMenuNovo(false); setEditingAd({}) }} />
                  <MenuItem Icon={Layers} titulo={t('central.grupoAnuncios')} texto={t('central.grupoAnunciosTexto')} onClick={() => { setMenuNovo(false); setShowGrupo(true) }} />
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {ads.length === 0 ? (
        <Vazio onCreate={() => setEditingAd({})} />
      ) : (
        <>
          {/* Etapas: a etapa sai do próprio anúncio; clicar filtra a lista */}
          <section className="glass-card p-3 flex flex-wrap gap-x-3 gap-y-4">
            {FASES_CENTRAL.map((fase, i) => (
              <div key={fase.id} className={`flex-1 min-w-[280px] ${i > 0 ? 'lg:border-l lg:border-rl-border lg:pl-3' : ''}`}>
                <p className="text-2xs font-bold uppercase tracking-wide text-rl-muted px-2.5 mb-1.5">{t(`central.fluxo.fase.${fase.id}`)}</p>
                <div className="flex gap-1">
                  {fase.etapas.map((e) => {
                    const n = contagem[e.id]
                    const ativa = e.id === etapa
                    const ajustar = AJUSTAR.has(e.id) && n > 0
                    const corN = n === 0 ? 'text-rl-muted' : ajustar ? 'text-rl-gold' : e.time ? 'text-rl-purple' : 'text-rl-text'
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => { setEtapaEscolhida(e.id); setSelecionados(new Set()) }}
                        aria-pressed={ativa}
                        className={`flex-1 min-w-0 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          ativa ? 'bg-rl-purple/10 ring-2 ring-inset ring-rl-purple' : ajustar ? 'bg-rl-gold/10 hover:bg-rl-gold/15' : 'hover:bg-rl-surface'
                        }`}
                      >
                        <span className={`block text-xl font-bold tabular-nums leading-tight ${ativa ? 'text-rl-purple' : corN}`}>{n}</span>
                        <span className={`block text-xs leading-tight ${ativa ? 'text-rl-purple font-semibold' : 'text-rl-subtle'}`}>{t(`central.fluxo.etapa.${e.id}`)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <p className="basis-full text-xs text-rl-muted px-2.5">{t('central.fluxo.legenda')}</p>
          </section>

          {/* Filtros */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <label className="relative">
                <Search className="w-3.5 h-3.5 text-rl-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('central.fluxo.buscar')} aria-label={t('central.fluxo.buscar')} className="input-field text-xs py-1.5 pl-8 pr-3 w-56" />
              </label>
              <select value={filterMes} onChange={(e) => setFilterMes(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('central.fluxo.periodo')}>
                <option value="">{t('central.fluxo.todosMeses')}</option>
                {meses.map((m) => <option key={m.chave} value={m.chave}>{m.rotulo}</option>)}
              </select>
              <select value={filterTipo} onChange={(e) => setFilterTipo(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('central.colunas.tipo')}>
                <option value="">{t('central.todosTipos')}</option>
                {TIPOS_ANUNCIO.map((tp) => <option key={tp.id} value={tp.id}>{tp.label}</option>)}
              </select>
              <select value={filterFunil} onChange={(e) => setFilterFunil(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('central.colunas.funil')}>
                <option value="">{t('central.todosFunis')}</option>
                {FUNNELS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
              {pastas.length > 0 && (
                <select value={filterPasta} onChange={(e) => setFilterPasta(e.target.value)} className="input-field text-xs py-1.5 pl-3 pr-8 w-auto" aria-label={t('central.fluxo.pasta')}>
                  <option value="">{t('central.fluxo.todasPastas')}</option>
                  {pastas.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              )}
              {hasFilters && (
                <button
                  type="button"
                  onClick={() => { setBusca(''); setFilterMes(''); setFilterTipo(''); setFilterFunil(''); setFilterPasta('') }}
                  className="text-2xs text-rl-muted hover:text-rl-red transition-colors flex items-center gap-1"
                >
                  <X className="w-3 h-3" /> {t('comum.limpar')}
                </button>
              )}
            </div>
            <span className="text-xs text-rl-muted">
              {t('central.fluxo.nNaEtapa', { count: visibleAds.length, etapa: t(`central.fluxo.etapa.${etapa}`).toLowerCase() })}
            </span>
          </div>

          {/* Selecionados: mover pra uma pasta, mandar pra revisão */}
          {selecionadosVisiveis.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap px-4 py-2.5 rounded-xl border border-rl-purple/30 bg-rl-purple/5">
              <span className="text-sm font-semibold text-rl-text">{t('central.nSelecionados', { count: selecionadosVisiveis.length })}</span>
              <span className="text-xs text-rl-muted ml-2">{t('central.moverParaPasta')}</span>
              <input
                list="central-pastas"
                value={pastaDestino}
                onChange={(e) => setPastaDestino(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && normalizarPasta(pastaDestino)) moverParaPasta(pastaDestino) }}
                placeholder={t('central.pastaPlaceholder')}
                className="input-field text-xs py-1.5 px-3 w-64"
                maxLength={60}
              />
              <datalist id="central-pastas">
                {pastas.map((p) => <option key={p} value={p} />)}
              </datalist>
              <button type="button" onClick={() => moverParaPasta(pastaDestino)} disabled={!normalizarPasta(pastaDestino)} className="btn-primary btn-sm">
                <FolderOpen className="w-3.5 h-3.5" /> {t('central.mover')}
              </button>
              {selecionadosVisiveis.some((ad) => normalizarPasta(ad.pasta)) && (
                <button type="button" onClick={() => moverParaPasta('')} className="btn-secondary btn-sm">{t('central.tirarDaPasta')}</button>
              )}
              {isRoteiro && selecionadosVisiveis.some(podeIrPraRevisao) && (
                <button type="button" onClick={() => setAprovacaoCopy({ ids: selecionadosVisiveis.filter(podeIrPraRevisao).map((ad) => ad.id) })} className="btn-soft btn-sm">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t('central.fluxo.enviarNRevisao', { count: selecionadosVisiveis.filter(podeIrPraRevisao).length })}
                </button>
              )}
              <button type="button" onClick={() => setSelecionados(new Set())} className="ml-auto text-xs text-rl-muted hover:text-rl-text flex items-center gap-1 transition-colors">
                <X className="w-3 h-3" /> {t('central.limparSelecao')}
              </button>
            </div>
          )}

          {/* Lista por semana */}
          {visibleAds.length === 0 ? (
            <div className="rounded-xl border border-dashed border-rl-border bg-rl-surface/30 py-10 text-center">
              <p className="text-sm text-rl-muted">{hasFilters ? t('central.nenhumComFiltros') : t('central.fluxo.etapaVazia')}</p>
            </div>
          ) : semanas.map((sem) => {
            const ids = sem.ads.map((a) => a.id)
            const nSel = ids.filter((id) => selecionados.has(id)).length
            const livres = etapa === 'roteiro_revisar' ? sem.ads.filter(podeIrPraRevisao) : []
            const todas = semanasAbertas.has(sem.chave)
            const mostrar = todas ? sem.ads : sem.ads.slice(0, LINHAS_POR_SEMANA)
            return (
              <section key={sem.chave} className="glass-card overflow-hidden">
                <div className="flex items-center gap-3 px-5 py-3 flex-wrap">
                  <Caixa
                    marcada={nSel > 0 && nSel === ids.length}
                    parcial={nSel > 0 && nSel < ids.length}
                    onChange={() => selecionar(ids, nSel < ids.length)}
                    label={t('central.selecionarSemana', { semana: sem.rotulo })}
                  />
                  <h3 className="text-base font-semibold text-rl-text tabular-nums">{sem.rotulo}</h3>
                  <span className="text-xs text-rl-muted">{t('central.nAnuncios', { count: sem.ads.length })}</span>
                  {livres.length > 0 && (
                    <button type="button" onClick={() => setAprovacaoCopy({ ids: livres.map((a) => a.id) })} className="btn-soft btn-sm ml-auto" title={t('central.enviarLevaDica')}>
                      <ShieldCheck className="w-3.5 h-3.5" /> {t('central.fluxo.enviarNRevisao', { count: livres.length })}
                    </button>
                  )}
                </div>
                {mostrar.map(linha)}
                {sem.ads.length > mostrar.length && (
                  <button
                    type="button"
                    onClick={() => setSemanasAbertas((prev) => new Set(prev).add(sem.chave))}
                    className="w-full text-left px-5 py-3 border-t border-rl-border/60 text-13 font-semibold text-rl-purple hover:bg-rl-surface/50"
                  >
                    {t('central.fluxo.mostrarOutros', { count: sem.ads.length - mostrar.length })}
                  </button>
                )}
              </section>
            )
          })}
        </>
      )}

      {/* Modais */}
      {editingAd !== null && (
        <DebriefingAdModal
          initial={editingAd.id ? editingAd : null}
          campaignPlan={project.campaignPlan}
          projectId={project.id}
          existingAdsCount={ads.length}
          pastas={pastas}
          onSave={handleSaveAd}
          onClose={() => setEditingAd(null)}
        />
      )}
      {aprovacaoCopy && (
        <CentralAprovacaoModal
          project={project}
          preselecionados={aprovacaoCopy.ids}
          onClose={() => { setAprovacaoCopy(null); setSelecionados(new Set()) }}
          onToast={showToast}
        />
      )}
      {showTest && <CreativeTestModal project={project} onClose={() => setShowTest(false)} onToast={showToast} />}
      {showGrupo && (
        <GrupoAnunciosModal
          projectId={project.id}
          campaignPlan={project.campaignPlan}
          existingAds={ads}
          pastas={pastas}
          onSave={handleSaveGrupo}
          onClose={() => setShowGrupo(false)}
        />
      )}
      {verArquivos && (
        <AnexoPreview anexos={verArquivos.anexos} indice={verArquivos.indice} bucket={ATTACHMENT_BUCKET} onFechar={() => setVerArquivos(null)} />
      )}
      <Toast toast={toast} />
    </div>
  )
}

// Caixa de seleção da tabela; `parcial` mostra o traço quando só parte do
// mês ou da pasta está marcada.
function Caixa({ marcada, parcial = false, onChange, label }) {
  const ref = useRef(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = parcial && !marcada
  }, [parcial, marcada])
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={!!marcada}
      onChange={onChange}
      onClick={(e) => e.stopPropagation()}
      aria-label={label}
      className="w-3.5 h-3.5 cursor-pointer accent-rl-fill align-middle"
    />
  )
}

function MenuItem({ Icon, titulo, texto, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full flex items-start gap-2.5 px-3 py-2.5 rounded-lg text-left hover:bg-rl-purple/10 transition-all"
    >
      <Icon className="w-4 h-4 mt-0.5 text-rl-purple shrink-0" />
      <span>
        <span className="text-sm font-semibold text-rl-text block">{titulo}</span>
        <span className="text-2xs text-rl-muted">{texto}</span>
      </span>
    </button>
  )
}

function Vazio({ onCreate }) {
  const { t } = useI18n()
  return (
    <EmptyState
      caixa icon={<Megaphone className="w-8 h-8" />} title={t('central.vazioTitulo')} subtitle={t('central.vazioTexto')}
      action={<button type="button" onClick={onCreate} className="btn-primary"><Plus className="w-4 h-4" /> {t('central.adicionarPrimeiro')}</button>}
    />
  )
}
