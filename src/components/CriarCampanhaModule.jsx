import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Rocket, Target, Building2, Wallet, Users, LayoutGrid, MapPin, Image as ImageIcon, ClipboardCheck,
  ChevronLeft, ChevronRight, Loader2, RefreshCw, Check, X, Search, AlertTriangle, ExternalLink,
  CheckCircle2, CircleDashed, Video, Copy, Plus, Power, Send, Bot, Undo2,
} from 'lucide-react'
import { useI18n } from '../i18n'
import { useApp } from '../context/AppContext'
import { apiFetch } from '../lib/api'
import { supabase } from '../lib/supabase'
import { fmtNum } from '../lib/utils'
import { orcamentoDoRoi, calcularResultadoRoi } from '../lib/orcamentoSync'
import { fmtBRL, impostoMetaDe, cartaoMeta } from './CampaignPlanner/campaignHelpers'
import { pullMonthSpend } from './CampaignPlanner/pullFromDashboard'
import { useDashboardData } from '../hooks/useDashboardData'
import {
  OBJETIVOS, OBJETIVO_MAP, ETAPAS, EVENTOS_PIXEL, CTAS, ANGULOS, POSICOES, POSICOES_PADRAO_MANUAL,
  PISO_TOPO_DIA, PISO_META_DIA, verbaMinimaPorConjunto, conjuntosQueCabem, custoIdealDoRoi,
  nomeCampanha, nomeConjunto, nomeAnuncio, hojeISO, rotuloPublico, calcularRemanejamento,
  diasRestantesNoMes, montarPlano,
} from '../lib/criarCampanha'

// Seção "Criar campanha" do cliente: passo a passo que monta campanha, conjuntos
// e anúncios no Meta. O caminho principal (10/12/2026) é "Enviar para o gestor": grava
// a campanha pré-estruturada (montarPlano) em campanhas_meta_criadas com status
// 'pedido', e o gestor de tráfego do Escritório dos Agentes confere e sobe pausada.
// "Subir eu mesmo" continua subindo pela tela (api/meta-campanha.js). Ligar é sempre
// de uma pessoa: o histórico mostra a verba pela Calculadora de ROI e só liga a
// campanha (reduzindo as outras, nunca aumentando) quando a pessoa confirma.

const API = '/api/meta-campanha'
const PASSOS = [
  { id: 'objetivo', icon: Target },
  { id: 'ativos', icon: Building2 },
  { id: 'verba', icon: Wallet },
  { id: 'publico', icon: Users },
  { id: 'posicionamento', icon: LayoutGrid },
  { id: 'regiao', icon: MapPin },
  { id: 'criativos', icon: ImageIcon },
  { id: 'revisao', icon: ClipboardCheck },
]

function escolhasIniciais() {
  return {
    objetivo: null, etapa: 'FUNDO', descricao: '',
    actId: '', paginaId: '', instagramId: '', pixelId: '', evento: '', formularioId: '', whatsapp: '', link: '',
    cbo: true, verbaDia: '', pisoTopo: PISO_TOPO_DIA, angulos: [], angulosTocados: false,
    publico: { modo: 'advantage', interesses: [], personalizados: [], excluidos: [] },
    posicionamento: { modo: 'advantage', ids: POSICOES_PADRAO_MANUAL },
    regiao: { paises: [], estados: [], cidades: [] },
    idade: { min: 18, max: 65 }, genero: 'todos',
    criativos: {},
  }
}

const criativoVazio = (cta) => ({ drive: '', arquivos: [], lendo: false, erro: '', texto: '', titulo: '', descricao: '', cta })

function linkMeta(actId, campanhaId) {
  const act = String(actId || '').replace(/^act_/, '')
  return `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${act}${campanhaId ? `&selected_campaign_ids=${campanhaId}` : ''}`
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

export default function CriarCampanhaModule({ project }) {
  const { t, locale } = useI18n()
  const { user } = useApp()
  const [ctx, setCtx] = useState({ loading: true, erro: '', contas: [] })
  const [passo, setPasso] = useState(0)
  const [e, setE] = useState(escolhasIniciais)
  const [historico, setHistorico] = useState([])
  const [exec, setExec] = useState({ fase: 'idle', log: [], campanhaId: null, registroId: null, erro: '' })
  const [ligar, setLigar] = useState(null) // { registro, fase, erro }: ligar uma campanha do histórico

  const set = useCallback((patch) => setE((p) => ({ ...p, ...(typeof patch === 'function' ? patch(p) : patch) })), [])

  // ── Contexto da conta ──────────────────────────────────────────────────────
  const carregar = useCallback(async () => {
    setCtx((c) => ({ ...c, loading: true, erro: '' }))
    try {
      const d = await apiFetch(`${API}?acao=contexto&projectId=${project.id}`)
      const contas = (d.contas || []).filter((c) => !c.erro || c.paginas)
      setCtx({ loading: false, erro: '', contas: d.contas || [] })
      const primeira = contas.find((c) => !c.somenteLeitura) || contas[0]
      if (primeira) set((p) => (p.actId ? {} : { actId: primeira.actId }))
    } catch (err) {
      setCtx({ loading: false, erro: err.message, contas: [] })
    }
  }, [project.id, set])

  const carregarHistorico = useCallback(async () => {
    if (!supabase) return
    const { data } = await supabase.from('campanhas_meta_criadas')
      .select('id,campaign_id,campaign_name,account_id,status,erro,created_at,pedido_por,subida_por,gestor_nota,gestor_log,criados,plano,escolhas')
      .eq('project_id', project.id).order('created_at', { ascending: false }).limit(8)
    setHistorico(data || [])
  }, [project.id])

  useEffect(() => { carregar(); carregarHistorico() }, [carregar, carregarHistorico])

  // Pedido na fila ou subindo pelo gestor: relê o histórico a cada 15 s até assentar.
  const andando = historico.some((h) => h.status === 'pedido' || h.status === 'criando')
  useEffect(() => {
    if (!andando) return undefined
    const id = setInterval(carregarHistorico, 15000)
    return () => clearInterval(id)
  }, [andando, carregarHistorico])

  const conta = ctx.contas.find((c) => c.actId === e.actId) || null
  const objetivo = e.objetivo ? OBJETIVO_MAP[e.objetivo] : null

  // Ao trocar de conta, sugere página, Instagram, pixel, WhatsApp e formulário dela.
  useEffect(() => {
    if (!conta) return
    set((p) => ({
      paginaId: conta.paginas?.some((x) => x.id === p.paginaId) ? p.paginaId : (conta.paginas?.[0]?.id || ''),
      instagramId: conta.instagrams?.some((x) => x.id === p.instagramId) ? p.instagramId : (conta.instagrams?.[0]?.id || ''),
      pixelId: conta.pixels?.some((x) => x.id === p.pixelId) ? p.pixelId : (conta.pixels?.[0]?.id || ''),
      whatsapp: p.whatsapp || conta.whatsapps?.[0]?.numero || '',
      formularioId: p.formularioId || conta.formularios?.[0]?.id || '',
    }))
  }, [conta, set])

  // ── Verba e conjuntos ──────────────────────────────────────────────────────
  const imposto = impostoMetaDe(project.campaignPlan)
  const resultadoRoi = useMemo(() => project.roiResult || calcularResultadoRoi(project.roiCalc), [project.roiResult, project.roiCalc])
  const topo = objetivo ? !objetivo.custo : false
  const custoIdeal = objetivo ? custoIdealDoRoi(resultadoRoi, objetivo) : null
  const minimo = verbaMinimaPorConjunto(custoIdeal, { topo: topo || !custoIdeal, pisoTopo: e.pisoTopo })
  const verbaDia = Number(e.verbaDia) || 0
  const cabem = conjuntosQueCabem(verbaDia, minimo)

  // Enquanto a pessoa não mexe nos ângulos, a seleção acompanha o que cabe.
  useEffect(() => {
    if (e.angulosTocados) return
    const alvo = ANGULOS.slice(0, Math.max(1, cabem))
    if (alvo.join() !== e.angulos.join()) set({ angulos: alvo })
  }, [cabem, e.angulosTocados, e.angulos, set])

  const nConj = e.angulos.length
  const verbaPorConjunto = nConj ? verbaDia / nConj : 0
  const nomeCamp = objetivo ? nomeCampanha({ etapa: e.etapa, cbo: e.cbo, objetivo: e.objetivo, descricao: e.descricao }) : ''
  const nomesConj = e.angulos.map((a, i) => nomeConjunto({ indice: i, etapa: e.etapa, publico: rotuloPublico(e.publico), angulo: a }))
  const hoje = hojeISO()

  function arquivosValidos(c) {
    return (c?.arquivos || []).filter((f) => f.usar && f.tipo && (objetivo?.midia !== 'video' || f.tipo === 'video'))
  }
  const anunciosPorConj = e.angulos.map((a) => arquivosValidos(e.criativos[a]).map((f, i) => ({
    ...f, arquivoNome: f.nome, nome: nomeAnuncio({ data: hoje, formato: f.tipo, angulo: a, numero: i + 1 }),
  })))
  const totalAnuncios = anunciosPorConj.reduce((s, l) => s + l.length, 0)

  // ── Validação por passo ────────────────────────────────────────────────────
  function falta(i) {
    const id = PASSOS[i].id
    if (id === 'objetivo') {
      if (!objetivo) return t('criarCampanha.passos.objetivo')
      if (!e.descricao.trim()) return t('criarCampanha.objetivo.descricao')
    }
    if (id === 'ativos') {
      if (!conta || conta.somenteLeitura) return t('criarCampanha.ativos.conta')
      if (!e.paginaId) return t('criarCampanha.ativos.pagina')
      if (objetivo?.precisa.includes('pixel') && !e.pixelId) return t('criarCampanha.ativos.pixel')
      if (objetivo?.precisa.includes('formulario') && !e.formularioId.trim()) return t('criarCampanha.ativos.formulario')
      if (objetivo?.precisa.includes('whatsapp') && !e.whatsapp.replace(/\D/g, '')) return t('criarCampanha.ativos.whatsapp')
      if (objetivo?.precisa.includes('link') && !/^https?:\/\/\S+\.\S+/i.test(e.link.trim())) return t('criarCampanha.ativos.link')
    }
    if (id === 'verba') {
      if (!(verbaDia >= PISO_META_DIA)) return t('criarCampanha.verba.verbaDia')
      if (!nConj) return t('criarCampanha.verba.escolha')
      if (!e.cbo && verbaPorConjunto < PISO_META_DIA) return t('criarCampanha.verba.porConjunto', { valor: fmtBRL(PISO_META_DIA) })
    }
    if (id === 'publico') {
      if (e.publico.modo === 'interesses' && !e.publico.interesses.length) return t('criarCampanha.publico.interesses')
      if (e.publico.modo === 'personalizados' && !e.publico.personalizados.length) return t('criarCampanha.publico.personalizados')
    }
    if (id === 'posicionamento' && e.posicionamento.modo === 'manual' && !e.posicionamento.ids.length) return t('criarCampanha.posicionamento.nenhum')
    if (id === 'regiao' && Number(e.idade.min) > Number(e.idade.max)) return t('criarCampanha.regiao.idade')
    if (id === 'criativos') {
      for (const a of e.angulos) {
        const c = e.criativos[a]
        if (!arquivosValidos(c).length || !c?.texto?.trim()) return t('criarCampanha.criativos.falta', { conjunto: t(`criarCampanha.angulos.${a}.nome`) })
      }
    }
    return null
  }
  const faltaAgora = falta(passo)
  const travado = exec.fase !== 'idle'

  function irPara(i) {
    if (travado && i !== PASSOS.length - 1) return
    // Só deixa pular para frente se os passos do caminho estão completos.
    for (let k = 0; k < i; k++) if (falta(k)) { setPasso(k); return }
    setPasso(i)
  }

  // ── Execução ───────────────────────────────────────────────────────────────
  const logar = (texto, tipo = 'info') => setExec((x) => ({ ...x, log: [...x.log, { texto, tipo }] }))

  async function gravarRegistro(patch, id) {
    if (!supabase) return id
    if (id) {
      await supabase.from('campanhas_meta_criadas').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
      return id
    }
    const { data } = await supabase.from('campanhas_meta_criadas').insert({ project_id: project.id, account_id: e.actId, ...patch }).select('id').single()
    return data?.id || null
  }

  function escolhasParaGravar() {
    const { criativos, angulosTocados: _a, ...resto } = e
    return {
      ...resto,
      criativos: Object.fromEntries(e.angulos.map((a) => {
        const c = criativos[a] || {}
        return [a, { drive: c.drive, texto: c.texto, titulo: c.titulo, descricao: c.descricao, cta: c.cta, arquivos: arquivosValidos(c).map((f) => ({ id: f.id, nome: f.nome, tipo: f.tipo })) }]
      })),
    }
  }

  async function esperarVideo(videoId, nome) {
    const fim = Date.now() + 10 * 60 * 1000
    while (Date.now() < fim) {
      const v = await apiFetch(`${API}?acao=video&id=${videoId}&projectId=${project.id}&actId=${e.actId}`)
      if (v.pronto) return v.capa
      if (v.erro) throw new Error(t('criarCampanha.progresso.videoErro', { nome }))
      await esperar(6000)
    }
    throw new Error(t('criarCampanha.progresso.videoDemorou', { nome }))
  }

  async function subir() {
    setExec({ fase: 'subindo', log: [], campanhaId: null, registroId: null, erro: '' })
    const base = { projectId: project.id, actId: e.actId, objetivo: e.objetivo }
    let registroId = null
    const criados = { campanha: null, conjuntos: [], anuncios: [], falhas: [] }
    try {
      registroId = await gravarRegistro({ campaign_name: nomeCamp, status: 'criando', escolhas: escolhasParaGravar() })

      // 1) Mídias (uma vez por arquivo, mesmo que dois conjuntos usem o mesmo).
      const unicos = new Map()
      anunciosPorConj.flat().forEach((f) => unicos.set(f.id, f))
      const midias = new Map()
      let n = 0
      for (const f of unicos.values()) {
        n += 1
        logar(t('criarCampanha.progresso.midia', { n, total: unicos.size, nome: f.nome }))
        const m = await apiFetch(API, { body: { ...base, acao: 'midia', fileId: f.id, tipo: f.tipo, nome: f.nome } })
        midias.set(f.id, m)
      }
      for (const [id, m] of midias) {
        if (m.tipo !== 'video') continue
        const nome = unicos.get(id).nome
        logar(t('criarCampanha.progresso.video', { nome }))
        m.capa = await esperarVideo(m.videoId, nome)
      }

      // 2) Campanha (pausada).
      logar(t('criarCampanha.progresso.campanha'))
      const camp = await apiFetch(API, { body: { ...base, acao: 'campanha', nome: nomeCamp, cbo: e.cbo, verbaDia } })
      criados.campanha = camp.id
      setExec((x) => ({ ...x, campanhaId: camp.id }))
      await gravarRegistro({ campaign_id: camp.id, criados }, registroId)

      // 3) Conjuntos e anúncios.
      for (let i = 0; i < e.angulos.length; i++) {
        const a = e.angulos[i]
        logar(t('criarCampanha.progresso.conjunto', { nome: nomesConj[i] }))
        const conj = await apiFetch(API, {
          body: {
            ...base, acao: 'conjunto', campanhaId: camp.id, nome: nomesConj[i], cbo: e.cbo,
            verbaDia: Math.round(verbaPorConjunto * 100) / 100,
            pixelId: e.pixelId, evento: e.evento || objetivo.meta.evento, paginaId: e.paginaId, whatsapp: e.whatsapp,
            publico: e.publico, regiao: e.regiao, idade: e.idade, genero: e.genero, posicionamento: e.posicionamento,
          },
        })
        criados.conjuntos.push({ id: conj.id, nome: nomesConj[i], angulo: a })
        const c = e.criativos[a]
        for (const f of anunciosPorConj[i]) {
          logar(t('criarCampanha.progresso.anuncio', { nome: f.nome }))
          try {
            const ad = await apiFetch(API, {
              body: {
                ...base, acao: 'anuncio', conjuntoId: conj.id, nome: f.nome, paginaId: e.paginaId, instagramId: e.instagramId,
                cta: c.cta, link: e.link.trim(), texto: c.texto, titulo: c.titulo, descricao: c.descricao,
                formularioId: e.formularioId.trim(), midia: midias.get(f.id),
              },
            })
            criados.anuncios.push({ id: ad.id, nome: f.nome, conjunto: conj.id })
          } catch (err) {
            criados.falhas.push({ nome: f.nome, erro: err.message })
            logar(t('criarCampanha.progresso.erroAnuncio', { nome: f.nome, erro: err.message }), 'erro')
          }
        }
      }
      await gravarRegistro({ status: 'pausada', criados }, registroId)
      logar(t('criarCampanha.progresso.ok'), 'ok')
      setExec((x) => ({ ...x, fase: 'pausada', registroId }))
    } catch (err) {
      logar(t('criarCampanha.progresso.erroGeral', { erro: err.message }), 'erro')
      await gravarRegistro({ status: 'erro', erro: err.message, criados }, registroId).catch(() => {})
      setExec((x) => ({ ...x, fase: criados.campanha ? 'pausada' : 'erro', erro: err.message, registroId }))
    }
    carregarHistorico()
  }

  // Caminho principal: a campanha inteira vai pronta para o gestor de tráfego do Escritório.
  async function enviarAoGestor() {
    setExec({ fase: 'enviando', log: [], campanhaId: null, registroId: null, erro: '' })
    try {
      if (!supabase) throw new Error(t('criarCampanha.gestor.semBanco'))
      const plano = montarPlano({ e, conta, objetivo, nomeCamp, nomesConj, anunciosPorConj, verbaDia, verbaPorConjunto, custoIdeal, minimo, cabem, imposto })
      const { data, error } = await supabase.from('campanhas_meta_criadas').insert({
        project_id: project.id, account_id: e.actId, campaign_name: nomeCamp, status: 'pedido',
        escolhas: escolhasParaGravar(), plano, pedido_por: user?.name || user?.email || null,
      }).select('id').single()
      if (error) throw new Error(error.message)
      setExec((x) => ({ ...x, fase: 'enviado', registroId: data.id }))
      carregarHistorico()
    } catch (err) {
      setExec((x) => ({ ...x, fase: 'idle', erro: err.message }))
    }
  }

  async function ativar(ajustes, remanejamento) {
    setExec((x) => ({ ...x, fase: 'ativando' }))
    try {
      const feitos = await ligarCampanha({ actId: e.actId, campanhaId: exec.campanhaId, registroId: exec.registroId }, ajustes, remanejamento)
      setExec((x) => ({ ...x, fase: 'ativa', erro: '', feitos }))
    } catch (err) {
      setExec((x) => ({ ...x, fase: 'pausada', erro: err.message }))
    }
  }

  async function ligarCampanha({ actId, campanhaId, registroId }, ajustes, remanejamento) {
    const r = await apiFetch(API, {
      body: { acao: 'ativar', projectId: project.id, actId, campanhaId, ajustes: ajustes.map((a) => ({ id: a.id, para: a.para })) },
    })
    await gravarRegistro({ status: 'ativa', remanejamento: { ...remanejamento, feitos: r.ajustes }, ativada_em: new Date().toISOString() }, registroId)
    carregarHistorico()
    carregar()
    return r.ajustes
  }

  // Campanha que o gestor subiu (ou que ficou pausada antes): ligar pelo histórico.
  async function ativarDoHistorico(ajustes, remanejamento) {
    const h = ligar?.registro
    if (!h) return
    setLigar((l) => ({ ...l, fase: 'ativando', erro: '' }))
    try {
      await ligarCampanha({ actId: h.account_id, campanhaId: h.campaign_id, registroId: h.id }, ajustes, remanejamento)
      setLigar((l) => ({ ...l, fase: 'ativa' }))
    } catch (err) {
      setLigar((l) => ({ ...l, fase: 'pausada', erro: err.message }))
    }
  }

  function recomecar() {
    setE(escolhasIniciais())
    setExec({ fase: 'idle', log: [], campanhaId: null, registroId: null, erro: '' })
    setPasso(0)
    carregar()
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  const contasMeta = ctx.contas
  const props = {
    t, locale, e, set, conta, contasMeta, objetivo, project, custoIdeal, minimo, cabem, verbaDia, nConj,
    verbaPorConjunto, imposto, topo, nomeCamp, nomesConj, anunciosPorConj, totalAnuncios, exec, subir, ativar,
    recomecar, resultadoRoi, enviarAoGestor,
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-rl-text flex items-center gap-2">
            <Rocket className="w-5 h-5 text-rl-purple" /> {t('criarCampanha.titulo')}
          </h2>
          <p className="text-sm text-rl-muted mt-1 max-w-2xl">{t('criarCampanha.subtitulo')}</p>
        </div>
        <button onClick={carregar} disabled={ctx.loading || travado} className="btn-secondary flex items-center gap-2 text-sm">
          <RefreshCw className={`w-4 h-4 ${ctx.loading ? 'animate-spin' : ''}`} /> {t('criarCampanha.recarregar')}
        </button>
      </div>

      {ctx.loading && !contasMeta.length ? (
        <div className="glass-card p-8 flex items-center gap-3 text-rl-muted text-sm">
          <Loader2 className="w-4 h-4 animate-spin" /> {t('criarCampanha.carregando')}
        </div>
      ) : ctx.erro ? (
        <Aviso tom="erro">{t('criarCampanha.erroContexto', { erro: ctx.erro })}</Aviso>
      ) : !contasMeta.length ? (
        <Aviso tom="aviso">{t('criarCampanha.semConta')}</Aviso>
      ) : (
        <>
          {!resultadoRoi && <Aviso tom="aviso">{t('criarCampanha.semRoi')}</Aviso>}
          <Trilha t={t} passo={passo} irPara={irPara} falta={falta} />
          <div className="glass-card p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-rl-muted mb-1">
              {t('criarCampanha.passoDe', { n: passo + 1, total: PASSOS.length })}
            </p>
            {passo === 0 && <PassoObjetivo {...props} />}
            {passo === 1 && <PassoAtivos {...props} />}
            {passo === 2 && <PassoVerba {...props} />}
            {passo === 3 && <PassoPublico {...props} />}
            {passo === 4 && <PassoPosicionamento {...props} />}
            {passo === 5 && <PassoRegiao {...props} />}
            {passo === 6 && <PassoCriativos {...props} />}
            {passo === 7 && <PassoRevisao {...props} />}

            {passo < PASSOS.length - 1 && (
              <div className="mt-6 pt-4 border-t border-rl-border flex flex-wrap items-center justify-between gap-3">
                <button onClick={() => setPasso((p) => Math.max(0, p - 1))} disabled={passo === 0} className="btn-secondary flex items-center gap-1 text-sm disabled:opacity-40">
                  <ChevronLeft className="w-4 h-4" /> {t('criarCampanha.voltar')}
                </button>
                <div className="flex items-center gap-3">
                  {faltaAgora && <span className="text-xs text-rl-muted">{t('criarCampanha.obrigatorio', { campo: faltaAgora })}</span>}
                  <button onClick={() => setPasso((p) => p + 1)} disabled={!!faltaAgora} className="btn-primary flex items-center gap-1 text-sm disabled:opacity-40">
                    {t('criarCampanha.continuar')} <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
            {passo === PASSOS.length - 1 && exec.fase === 'idle' && (
              <div className="mt-6 pt-4 border-t border-rl-border">
                <button onClick={() => setPasso((p) => p - 1)} className="btn-secondary flex items-center gap-1 text-sm">
                  <ChevronLeft className="w-4 h-4" /> {t('criarCampanha.voltar')}
                </button>
              </div>
            )}
          </div>
        </>
      )}

      <Historico
        t={t} locale={locale} itens={historico}
        onLigar={(h) => setLigar({ registro: h, fase: 'pausada', erro: '' })}
        ligandoId={ligar?.registro?.id}
      />

      {ligar && (
        <div className="glass-card p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-rl-text">{t('criarCampanha.gestor.ligarTitulo')}</h3>
              <code className="font-mono text-xs text-rl-muted">{ligar.registro.campaign_name}</code>
            </div>
            <button onClick={() => setLigar(null)} className="text-rl-muted hover:text-rl-text" aria-label={t('criarCampanha.gestor.fechar')}>
              <X className="w-4 h-4" />
            </button>
          </div>
          {ligar.fase === 'ativa' ? (
            <Aviso tom="ok">{t('criarCampanha.revisao.ativa')}</Aviso>
          ) : (
            <>
              <PainelVerba
                t={t} project={project} imposto={imposto}
                conta={ctx.contas.find((c) => c.actId === ligar.registro.account_id) || null}
                verbaDia={Number(ligar.registro.plano?.campanha?.verbaDia ?? ligar.registro.escolhas?.verbaDia) || 0}
                exec={{ fase: ligar.fase, campanhaId: ligar.registro.campaign_id }}
                ativar={ativarDoHistorico}
              />
              {ligar.erro && <Aviso tom="erro">{ligar.erro}</Aviso>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

// ─── Peças ───────────────────────────────────────────────────────────────────

function Aviso({ tom = 'aviso', children }) {
  const cls = tom === 'erro'
    ? 'border-red-500/30 bg-red-500/5 text-red-500'
    : tom === 'ok' ? 'border-rl-green/30 bg-rl-green/5 text-rl-green' : 'border-amber-500/30 bg-amber-500/5 text-amber-600 dark:text-amber-400'
  const Icon = tom === 'ok' ? CheckCircle2 : AlertTriangle
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm flex items-start gap-2 ${cls}`}>
      <Icon className="w-4 h-4 mt-0.5 shrink-0" /> <div>{children}</div>
    </div>
  )
}

function Trilha({ t, passo, irPara, falta }) {
  return (
    <ol className="flex gap-1.5 overflow-x-auto pb-1">
      {PASSOS.map((p, i) => {
        const feito = i < passo && !falta(i)
        const ativo = i === passo
        const Icon = p.icon
        return (
          <li key={p.id} className="shrink-0">
            <button
              onClick={() => irPara(i)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium border transition-colors ${
                ativo ? 'border-rl-purple bg-rl-purple/10 text-rl-purple'
                  : feito ? 'border-rl-border text-rl-text hover:bg-rl-surface' : 'border-rl-border text-rl-muted hover:bg-rl-surface'
              }`}
            >
              {feito ? <Check className="w-3.5 h-3.5 text-rl-green" /> : <Icon className="w-3.5 h-3.5" />}
              <span>{i + 1}. {t(`criarCampanha.passos.${p.id}`)}</span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}

function Titulo({ children }) {
  return <h3 className="text-lg font-semibold text-rl-text mb-4">{children}</h3>
}

function Campo({ label, dica, children }) {
  return (
    <label className="block">
      <span className="label-field">{label}</span>
      {children}
      {dica && <span className="block text-xs text-rl-muted mt-1">{dica}</span>}
    </label>
  )
}

function Cartao({ ativo, onClick, titulo, desc, extra, disabled }) {
  return (
    <button
      type="button" onClick={onClick} disabled={disabled}
      className={`text-left rounded-xl border p-4 transition-colors disabled:opacity-40 ${
        ativo ? 'border-rl-purple bg-rl-purple/10 ring-1 ring-rl-purple/40' : 'border-rl-border hover:bg-rl-surface'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold text-sm text-rl-text">{titulo}</span>
        {ativo ? <CheckCircle2 className="w-4 h-4 text-rl-purple shrink-0" /> : <CircleDashed className="w-4 h-4 text-rl-muted shrink-0" />}
      </div>
      {desc && <p className="text-xs text-rl-muted mt-1.5 leading-relaxed">{desc}</p>}
      {extra}
    </button>
  )
}

function Chip({ children, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rl-purple/10 text-rl-purple text-xs px-2.5 py-1">
      {children}
      {onRemove && <button type="button" onClick={onRemove} className="hover:text-red-500"><X className="w-3 h-3" /></button>}
    </span>
  )
}

// Busca com debounce em /api/meta-campanha?acao=busca.
function useBusca(tipo, q) {
  const [itens, setItens] = useState([])
  const [carregando, setCarregando] = useState(false)
  useEffect(() => {
    const termo = q.trim()
    if (termo.length < 2) { setItens([]); return undefined }
    let vivo = true
    setCarregando(true)
    const id = setTimeout(async () => {
      try {
        const d = await apiFetch(`${API}?acao=busca&tipo=${tipo}&q=${encodeURIComponent(termo)}`)
        if (vivo) setItens(d.itens || [])
      } catch { if (vivo) setItens([]) } finally { if (vivo) setCarregando(false) }
    }, 350)
    return () => { vivo = false; clearTimeout(id) }
  }, [tipo, q])
  return { itens, carregando }
}

// ─── Passo 1: objetivo ───────────────────────────────────────────────────────
function PassoObjetivo({ t, e, set, nomeCamp }) {
  return (
    <div>
      <Titulo>{t('criarCampanha.objetivo.pergunta')}</Titulo>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {OBJETIVOS.map((o) => (
          <Cartao
            key={o.id} ativo={e.objetivo === o.id}
            onClick={() => set((p) => ({ objetivo: o.id, etapa: o.etapa, evento: o.meta.evento || '', angulosTocados: p.objetivo === o.id ? p.angulosTocados : false }))}
            titulo={t(`criarCampanha.objetivos.${o.id}.nome`)} desc={t(`criarCampanha.objetivos.${o.id}.desc`)}
            extra={<span className="inline-block mt-2 text-[10px] font-bold tracking-wide rounded bg-rl-surface px-1.5 py-0.5 text-rl-muted">{o.etapa}</span>}
          />
        ))}
      </div>
      {e.objetivo && (
        <div className="grid sm:grid-cols-[180px_1fr] gap-4 mt-6">
          <Campo label={t('criarCampanha.objetivo.etapa')}>
            <select className="input-field" value={e.etapa} onChange={(ev) => set({ etapa: ev.target.value })}>
              {ETAPAS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Campo>
          <Campo label={t('criarCampanha.objetivo.descricao')} dica={t('criarCampanha.objetivo.etapaDica')}>
            <input className="input-field" value={e.descricao} maxLength={60} placeholder={t('criarCampanha.objetivo.descricaoPh')} onChange={(ev) => set({ descricao: ev.target.value })} />
          </Campo>
          <div className="sm:col-span-2 text-sm">
            <span className="text-rl-muted">{t('criarCampanha.objetivo.nomeFinal')}: </span>
            <code className="font-mono text-rl-text">{nomeCamp}</code>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Passo 2: ativos ─────────────────────────────────────────────────────────
function PassoAtivos({ t, locale, e, set, conta, contasMeta, objetivo }) {
  const precisa = objetivo?.precisa || []
  const nenhum = <option value="">{t('criarCampanha.ativos.nenhum')}</option>
  const dataCurta = (iso) => (iso ? new Date(iso).toLocaleDateString(locale) : '')
  return (
    <div>
      <Titulo>{t('criarCampanha.passos.ativos')}</Titulo>
      <p className="text-sm text-rl-muted mb-4">{t('criarCampanha.ativos.intro')}</p>
      <div className="grid sm:grid-cols-2 gap-4">
        <Campo label={t('criarCampanha.ativos.conta')}>
          <select className="input-field" value={e.actId} onChange={(ev) => set({ actId: ev.target.value, paginaId: '', instagramId: '', pixelId: '', whatsapp: '', formularioId: '' })}>
            {contasMeta.map((c) => <option key={c.actId} value={c.actId}>{c.nome} ({c.actId})</option>)}
          </select>
        </Campo>
        <Campo label={t('criarCampanha.ativos.pagina')}>
          <select className="input-field" value={e.paginaId} onChange={(ev) => set({ paginaId: ev.target.value })}>
            {!conta?.paginas?.length && nenhum}
            {(conta?.paginas || []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Campo>
        <Campo label={t('criarCampanha.ativos.instagram')}>
          <select className="input-field" value={e.instagramId} onChange={(ev) => set({ instagramId: ev.target.value })}>
            <option value="">{t('criarCampanha.ativos.semInstagram')}</option>
            {(conta?.instagrams || []).map((p) => <option key={p.id} value={p.id}>@{p.nome}</option>)}
          </select>
        </Campo>

        {precisa.includes('pixel') && (
          <>
            <Campo label={t('criarCampanha.ativos.pixel')}>
              <select className="input-field" value={e.pixelId} onChange={(ev) => set({ pixelId: ev.target.value })}>
                {!conta?.pixels?.length && nenhum}
                {(conta?.pixels || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome} · {p.ultimoEvento ? t('criarCampanha.ativos.ultimoEvento', { data: dataCurta(p.ultimoEvento) }) : t('criarCampanha.ativos.nuncaDisparou')}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label={t('criarCampanha.ativos.evento')}>
              <select className="input-field" value={e.evento || objetivo.meta.evento} onChange={(ev) => set({ evento: ev.target.value })}>
                {EVENTOS_PIXEL.map((x) => (
                  <option key={x} value={x}>{x}{conta?.eventosUsados?.includes(x) ? ` · ${t('criarCampanha.ativos.eventoUsado')}` : ''}</option>
                ))}
              </select>
            </Campo>
          </>
        )}

        {precisa.includes('formulario') && (
          <Campo label={t('criarCampanha.ativos.formulario')} dica={t('criarCampanha.ativos.formularioDica')}>
            <div className="space-y-2">
              {!!conta?.formularios?.length && (
                <select className="input-field" value={conta.formularios.some((f) => f.id === e.formularioId) ? e.formularioId : ''} onChange={(ev) => set({ formularioId: ev.target.value })}>
                  <option value="">{t('criarCampanha.ativos.formularioId')}</option>
                  {conta.formularios.map((f) => <option key={f.id} value={f.id}>{f.nome || f.id}</option>)}
                </select>
              )}
              <input className="input-field font-mono" placeholder={t('criarCampanha.ativos.formularioId')} value={e.formularioId} onChange={(ev) => set({ formularioId: ev.target.value.replace(/\D/g, '') })} />
            </div>
          </Campo>
        )}

        {precisa.includes('whatsapp') && (
          <Campo label={t('criarCampanha.ativos.whatsapp')} dica={t('criarCampanha.ativos.whatsappDica')}>
            <div className="space-y-2">
              {(conta?.whatsapps || []).length > 1 && (
                <select className="input-field" value={e.whatsapp} onChange={(ev) => set({ whatsapp: ev.target.value })}>
                  {conta.whatsapps.map((w) => <option key={w.numero} value={w.numero}>{w.numero}</option>)}
                </select>
              )}
              <input className="input-field font-mono" inputMode="numeric" value={e.whatsapp} onChange={(ev) => set({ whatsapp: ev.target.value.replace(/\D/g, '') })} />
            </div>
          </Campo>
        )}

        {(precisa.includes('link') || objetivo?.id === 'video_view') && (
          <Campo label={precisa.includes('link') ? t('criarCampanha.ativos.link') : t('criarCampanha.ativos.linkVideo')} dica={t('criarCampanha.ativos.linkDica')}>
            <input className="input-field" type="url" placeholder={t('criarCampanha.ativos.linkPh')} value={e.link} onChange={(ev) => set({ link: ev.target.value })} />
          </Campo>
        )}
      </div>
      {conta?.somenteLeitura && <div className="mt-4"><Aviso tom="erro">{t('criarCampanha.ativos.somenteLeitura')}</Aviso></div>}
      {conta?.erro && <div className="mt-4"><Aviso tom="erro">{t('criarCampanha.erroContexto', { erro: conta.erro })}</Aviso></div>}
    </div>
  )
}

// ─── Passo 3: verba e conjuntos ──────────────────────────────────────────────
function PassoVerba({ t, e, set, objetivo, custoIdeal, minimo, cabem, verbaDia, nConj, verbaPorConjunto, imposto, topo }) {
  const proximo = Math.min(ANGULOS.length, Math.max(cabem + 1, nConj))
  function alternar(a) {
    set((p) => {
      const tem = p.angulos.includes(a)
      const angulos = tem ? p.angulos.filter((x) => x !== a) : ANGULOS.filter((x) => p.angulos.includes(x) || x === a)
      return { angulos, angulosTocados: true }
    })
  }
  return (
    <div className="space-y-6">
      <div>
        <Titulo>{t('criarCampanha.passos.verba')}</Titulo>
        <div className="grid sm:grid-cols-2 gap-3">
          <Cartao ativo={e.cbo} onClick={() => set({ cbo: true })} titulo={t('criarCampanha.verba.cbo')} desc={t('criarCampanha.verba.cboDesc')} />
          <Cartao ativo={!e.cbo} onClick={() => set({ cbo: false })} titulo={t('criarCampanha.verba.abo')} desc={t('criarCampanha.verba.aboDesc')} />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Campo label={t('criarCampanha.verba.verbaDia')} dica={verbaDia > 0 ? t('criarCampanha.verba.noCartao', { valor: fmtBRL(cartaoMeta(verbaDia, imposto)), pct: fmtNum(imposto) }) : null}>
          <input className="input-field" type="number" min={PISO_META_DIA} step="1" value={e.verbaDia} onChange={(ev) => set({ verbaDia: ev.target.value })} />
        </Campo>
        {topo || !custoIdeal ? (
          <Campo label={t('criarCampanha.verba.pisoTopo')}>
            <input className="input-field" type="number" min={PISO_META_DIA} step="1" value={e.pisoTopo} onChange={(ev) => set({ pisoTopo: ev.target.value })} />
          </Campo>
        ) : (
          <div>
            <span className="label-field">{t('criarCampanha.verba.custoIdeal')}</span>
            <p className="text-lg font-semibold text-rl-text">{fmtBRL(custoIdeal)}</p>
            <p className="text-xs text-rl-muted">{t('criarCampanha.verba.custoIdealDe', { tipo: t(objetivo.custo === 'venda' ? 'criarCampanha.verba.tipoVenda' : 'criarCampanha.verba.tipoLead') })}</p>
          </div>
        )}
      </div>

      <div className="rounded-xl bg-rl-surface/60 border border-rl-border p-4 text-sm space-y-1">
        <p className="text-rl-muted">{topo || !custoIdeal ? t('criarCampanha.verba.regraTopo', { minimo: fmtBRL(minimo) }) : t('criarCampanha.verba.regra', { minimo: fmtBRL(minimo) })}</p>
        <p className="font-semibold text-rl-text">{t('criarCampanha.verba.cabem', { count: cabem, minimo: fmtBRL(minimo) })}</p>
        {cabem < ANGULOS.length && <p className="text-rl-muted">{t('criarCampanha.verba.paraMais', { n: proximo, valor: fmtBRL(minimo * proximo) })}</p>}
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm text-rl-text">{t('criarCampanha.verba.escolha')}</p>
          <span className="text-xs text-rl-muted">{t('criarCampanha.verba.selecionados', { n: nConj, max: cabem })}</span>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ANGULOS.map((a) => (
            <Cartao key={a} ativo={e.angulos.includes(a)} onClick={() => alternar(a)} titulo={t(`criarCampanha.angulos.${a}.nome`)} desc={t(`criarCampanha.angulos.${a}.desc`)} />
          ))}
        </div>
        {nConj > cabem && <div className="mt-3"><Aviso tom="aviso">{t('criarCampanha.verba.acimaDoQueCabe')}</Aviso></div>}
        {!e.cbo && nConj > 0 && verbaDia > 0 && <p className="text-xs text-rl-muted mt-2">{t('criarCampanha.verba.porConjunto', { valor: fmtBRL(verbaPorConjunto) })}</p>}
      </div>
    </div>
  )
}

// ─── Passo 4: público ────────────────────────────────────────────────────────
function PassoPublico({ t, e, set, conta }) {
  const [q, setQ] = useState('')
  const [filtro, setFiltro] = useState('')
  const busca = useBusca('interesse', e.publico.modo === 'interesses' ? q : '')
  const pub = e.publico
  const setPub = (patch) => set((p) => ({ publico: { ...p.publico, ...(typeof patch === 'function' ? patch(p.publico) : patch) } }))
  const publicos = (conta?.publicos || []).filter((p) => !filtro || p.nome.toLowerCase().includes(filtro.toLowerCase()))
  const alterna = (lista, item) => (lista.some((x) => x.id === item.id) ? lista.filter((x) => x.id !== item.id) : [...lista, { id: item.id, name: item.nome || item.name }])

  return (
    <div className="space-y-5">
      <Titulo>{t('criarCampanha.publico.pergunta')}</Titulo>
      <div className="grid sm:grid-cols-3 gap-3">
        {['advantage', 'interesses', 'personalizados'].map((m) => (
          <Cartao key={m} ativo={pub.modo === m} onClick={() => setPub({ modo: m })} titulo={t(`criarCampanha.publico.${m}`)} desc={t(`criarCampanha.publico.${m}Desc`)} disabled={m === 'personalizados' && !conta?.publicos?.length} />
        ))}
      </div>

      {pub.modo === 'interesses' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-rl-muted" />
            <input className="input-field pl-9" value={q} placeholder={t('criarCampanha.publico.buscarInteresse')} onChange={(ev) => setQ(ev.target.value)} />
            {busca.carregando && <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-rl-muted" />}
          </div>
          {!!busca.itens.length && (
            <ul className="rounded-xl border border-rl-border divide-y divide-rl-border max-h-64 overflow-y-auto">
              {busca.itens.map((i) => {
                const marcado = pub.interesses.some((x) => x.id === i.id)
                return (
                  <li key={i.id}>
                    <button type="button" onClick={() => setPub((p) => ({ interesses: alterna(p.interesses, i) }))} className="w-full text-left px-3 py-2 text-sm hover:bg-rl-surface flex items-center justify-between gap-3">
                      <span>
                        <span className="text-rl-text">{i.name}</span>
                        {i.caminho && <span className="block text-xs text-rl-muted">{i.caminho}</span>}
                      </span>
                      <span className="flex items-center gap-2 text-xs text-rl-muted shrink-0">
                        {i.tamanho ? t('criarCampanha.publico.pessoas', { n: fmtNum(i.tamanho) }) : null}
                        {marcado ? <Check className="w-4 h-4 text-rl-purple" /> : <Plus className="w-4 h-4" />}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <div>
            <span className="label-field">{t('criarCampanha.publico.escolhidos')}</span>
            <div className="flex flex-wrap gap-2">
              {pub.interesses.length ? pub.interesses.map((i) => (
                <Chip key={i.id} onRemove={() => setPub((p) => ({ interesses: p.interesses.filter((x) => x.id !== i.id) }))}>{i.name}</Chip>
              )) : <span className="text-xs text-rl-muted">{t('criarCampanha.publico.nenhumEscolhido')}</span>}
            </div>
          </div>
        </div>
      )}

      {(pub.modo === 'personalizados' || !!conta?.publicos?.length) && (
        <div className="space-y-3">
          <input className="input-field" value={filtro} placeholder={t('criarCampanha.publico.buscarPublico')} onChange={(ev) => setFiltro(ev.target.value)} />
          <div className="grid gap-4 lg:grid-cols-2">
            {pub.modo === 'personalizados' && (
              <ListaPublicos titulo={t('criarCampanha.publico.personalizados')} itens={publicos} marcados={pub.personalizados} t={t}
                onAlternar={(p) => setPub((x) => ({ personalizados: alterna(x.personalizados, p) }))} />
            )}
            <ListaPublicos titulo={t('criarCampanha.publico.excluir')} dica={t('criarCampanha.publico.excluirDica')} itens={publicos} marcados={pub.excluidos} t={t}
              onAlternar={(p) => setPub((x) => ({ excluidos: alterna(x.excluidos, p) }))} />
          </div>
        </div>
      )}
    </div>
  )
}

function ListaPublicos({ titulo, dica, itens, marcados, onAlternar, t }) {
  return (
    <div>
      <span className="label-field">{titulo}</span>
      {dica && <p className="text-xs text-rl-muted -mt-1 mb-2">{dica}</p>}
      <ul className="rounded-xl border border-rl-border divide-y divide-rl-border max-h-56 overflow-y-auto">
        {itens.map((p) => {
          const marcado = marcados.some((x) => x.id === p.id)
          return (
            <li key={p.id}>
              <label className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-rl-surface">
                <input type="checkbox" checked={marcado} onChange={() => onAlternar(p)} />
                <span className="flex-1 text-rl-text truncate">{p.nome}</span>
                {p.tamanho ? <span className="text-xs text-rl-muted">{t('criarCampanha.publico.pessoas', { n: fmtNum(p.tamanho) })}</span> : null}
              </label>
            </li>
          )
        })}
        {!itens.length && <li className="px-3 py-2 text-xs text-rl-muted">{t('criarCampanha.ativos.nenhum')}</li>}
      </ul>
    </div>
  )
}

// ─── Passo 5: posicionamento ─────────────────────────────────────────────────
function PassoPosicionamento({ t, e, set }) {
  const pos = e.posicionamento
  const setPos = (patch) => set((p) => ({ posicionamento: { ...p.posicionamento, ...patch } }))
  const grupos = [
    { id: 'facebook', itens: POSICOES.filter((p) => p.plataforma === 'facebook') },
    { id: 'instagram', itens: POSICOES.filter((p) => p.plataforma === 'instagram') },
    { id: 'outros', itens: POSICOES.filter((p) => !['facebook', 'instagram'].includes(p.plataforma)) },
  ]
  const alterna = (id) => setPos({ ids: pos.ids.includes(id) ? pos.ids.filter((x) => x !== id) : [...pos.ids, id] })
  return (
    <div className="space-y-5">
      <Titulo>{t('criarCampanha.posicionamento.pergunta')}</Titulo>
      <div className="grid sm:grid-cols-2 gap-3">
        <Cartao ativo={pos.modo === 'advantage'} onClick={() => setPos({ modo: 'advantage' })} titulo={t('criarCampanha.posicionamento.advantage')} desc={t('criarCampanha.posicionamento.advantageDesc')} />
        <Cartao ativo={pos.modo === 'manual'} onClick={() => setPos({ modo: 'manual' })} titulo={t('criarCampanha.posicionamento.manual')} desc={t('criarCampanha.posicionamento.manualDesc')} />
      </div>
      {pos.modo === 'manual' && (
        <div className="grid sm:grid-cols-3 gap-4">
          {grupos.map((g) => (
            <div key={g.id} className="rounded-xl border border-rl-border p-3">
              <p className="text-sm font-semibold text-rl-text mb-2">{t(`criarCampanha.posicionamento.${g.id}`)}</p>
              {g.itens.map((p) => (
                <label key={p.id} className="flex items-center gap-2 py-1 text-sm text-rl-text cursor-pointer">
                  <input type="checkbox" checked={pos.ids.includes(p.id)} onChange={() => alterna(p.id)} />
                  {t(`criarCampanha.posicionamento.pos.${p.id}`)}
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Passo 6: região, idade e gênero ─────────────────────────────────────────
function PassoRegiao({ t, e, set, project, objetivo }) {
  const [q, setQ] = useState('')
  const busca = useBusca('local', q)
  const [alcance, setAlcance] = useState({ carregando: false, valor: null, erro: '' })
  const r = e.regiao
  const setReg = (patch) => set((p) => ({ regiao: { ...p.regiao, ...(typeof patch === 'function' ? patch(p.regiao) : patch) } }))
  const idades = Array.from({ length: 48 }, (_, i) => 18 + i)

  function adicionar(l) {
    setQ('')
    if (l.tipo === 'city') setReg((x) => ({ cidades: x.cidades.some((c) => c.key === l.key) ? x.cidades : [...x.cidades, { key: l.key, name: `${l.name}${l.regiao ? `, ${l.regiao}` : ''}`, raio: 15 }] }))
    else if (l.tipo === 'region') setReg((x) => ({ estados: x.estados.some((c) => c.key === l.key) ? x.estados : [...x.estados, { key: l.key, name: l.name }] }))
    else if (l.tipo === 'country') setReg((x) => ({ paises: x.paises.includes(l.key) ? x.paises : [...x.paises, l.key] }))
  }

  async function estimar() {
    setAlcance({ carregando: true, valor: null, erro: '' })
    try {
      const d = await apiFetch(API, {
        body: { acao: 'alcance', projectId: project.id, actId: e.actId, objetivo: objetivo?.id, pixelId: e.pixelId, publico: e.publico, regiao: e.regiao, idade: e.idade, genero: e.genero, posicionamento: e.posicionamento },
      })
      setAlcance({ carregando: false, valor: d, erro: '' })
    } catch (err) {
      setAlcance({ carregando: false, valor: null, erro: err.message })
    }
  }

  const vazio = !r.cidades.length && !r.estados.length && !r.paises.length
  return (
    <div className="space-y-5">
      <Titulo>{t('criarCampanha.regiao.pergunta')}</Titulo>
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-rl-muted" />
        <input className="input-field pl-9" value={q} placeholder={t('criarCampanha.regiao.buscar')} onChange={(ev) => setQ(ev.target.value)} />
        {busca.carregando && <Loader2 className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-rl-muted" />}
        {!!busca.itens.length && q && (
          <ul className="absolute z-20 mt-1 w-full rounded-xl border border-rl-border bg-rl-card shadow-lg divide-y divide-rl-border max-h-64 overflow-y-auto">
            {busca.itens.map((l) => (
              <li key={`${l.tipo}-${l.key}`}>
                <button type="button" onClick={() => adicionar(l)} className="w-full text-left px-3 py-2 text-sm hover:bg-rl-surface flex justify-between gap-3">
                  <span className="text-rl-text">{l.name}{l.regiao ? `, ${l.regiao}` : ''}{l.pais && l.tipo !== 'country' ? ` (${l.pais})` : ''}</span>
                  <span className="text-xs text-rl-muted">{t(`criarCampanha.regiao.tipo.${l.tipo}`)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap gap-2 items-center">
        {vazio && (
          <span className="text-sm text-rl-text"><b>{t('criarCampanha.regiao.brasil')}</b> <span className="text-rl-muted">· {t('criarCampanha.regiao.brasilDesc')}</span></span>
        )}
        {r.paises.map((p) => <Chip key={p} onRemove={() => setReg((x) => ({ paises: x.paises.filter((y) => y !== p) }))}>{p}</Chip>)}
        {r.estados.map((s) => <Chip key={s.key} onRemove={() => setReg((x) => ({ estados: x.estados.filter((y) => y.key !== s.key) }))}>{s.name}</Chip>)}
        {r.cidades.map((c) => (
          <span key={c.key} className="inline-flex items-center gap-1.5 rounded-full bg-rl-purple/10 text-rl-purple text-xs pl-2.5 pr-1.5 py-1">
            {c.name}
            <select
              className="bg-transparent text-xs border-0 p-0 pr-4 focus:ring-0" value={c.raio}
              onChange={(ev) => setReg((x) => ({ cidades: x.cidades.map((y) => (y.key === c.key ? { ...y, raio: Number(ev.target.value) } : y)) }))}
            >
              {[1, 5, 10, 15, 20, 30, 40, 50, 80].map((km) => <option key={km} value={km}>{t('criarCampanha.regiao.raio', { km })}</option>)}
            </select>
            <button type="button" onClick={() => setReg((x) => ({ cidades: x.cidades.filter((y) => y.key !== c.key) }))} className="hover:text-red-500"><X className="w-3 h-3" /></button>
          </span>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Campo label={t('criarCampanha.regiao.idade')} dica={e.publico.modo === 'advantage' ? t('criarCampanha.regiao.idadeAdvantage') : null}>
          <div className="flex items-center gap-2">
            <select className="input-field" value={e.idade.min} onChange={(ev) => set((p) => ({ idade: { ...p.idade, min: Number(ev.target.value) } }))}>
              {idades.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="text-sm text-rl-muted">{t('criarCampanha.regiao.ate')}</span>
            <select className="input-field" value={e.idade.max} onChange={(ev) => set((p) => ({ idade: { ...p.idade, max: Number(ev.target.value) } }))}>
              {idades.map((n) => <option key={n} value={n}>{n === 65 ? '65+' : n}</option>)}
            </select>
          </div>
        </Campo>
        <Campo label={t('criarCampanha.regiao.genero')}>
          <div className="flex gap-2">
            {['todos', 'homens', 'mulheres'].map((g) => (
              <button key={g} type="button" onClick={() => set({ genero: g })}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm ${e.genero === g ? 'border-rl-purple bg-rl-purple/10 text-rl-purple' : 'border-rl-border text-rl-text hover:bg-rl-surface'}`}>
                {t(`criarCampanha.regiao.generos.${g}`)}
              </button>
            ))}
          </div>
        </Campo>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={estimar} disabled={alcance.carregando} className="btn-secondary text-sm flex items-center gap-2">
          {alcance.carregando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />} {t('criarCampanha.regiao.alcance')}
        </button>
        {alcance.valor?.min != null && (
          <span className="text-sm text-rl-text">{t('criarCampanha.regiao.alcanceValor', { min: fmtNum(alcance.valor.min), max: fmtNum(alcance.valor.max) })}</span>
        )}
        {alcance.erro && <span className="text-sm text-red-500">{t('criarCampanha.regiao.alcanceErro', { erro: alcance.erro })}</span>}
      </div>
    </div>
  )
}

// ─── Passo 7: criativos ──────────────────────────────────────────────────────
function PassoCriativos({ t, e, set, objetivo, anunciosPorConj }) {
  const ctas = CTAS[objetivo?.destino] || CTAS.site
  const cria = (a) => e.criativos[a] || criativoVazio(objetivo?.cta || ctas[0])
  const setCria = (a, patch) => set((p) => {
    const atual = p.criativos[a] || criativoVazio(objetivo?.cta || ctas[0])
    return { criativos: { ...p.criativos, [a]: { ...atual, ...(typeof patch === 'function' ? patch(atual) : patch) } } }
  })

  async function ler(a, url = cria(a).drive) {
    setCria(a, { lendo: true, erro: '', drive: url })
    try {
      const d = await apiFetch(API, { body: { acao: 'drive', url } })
      const arquivos = (d.arquivos || []).map((f) => ({ ...f, usar: !!f.tipo && (objetivo?.midia !== 'video' || f.tipo === 'video') }))
      setCria(a, { lendo: false, arquivos })
      return arquivos
    } catch (err) {
      setCria(a, { lendo: false, erro: err.message, arquivos: [] })
      return null
    }
  }

  function usarEmTodos(origem) {
    const c = cria(origem)
    set((p) => ({
      criativos: Object.fromEntries(p.angulos.map((a) => [a, { ...(p.criativos[a] || criativoVazio(c.cta)), drive: c.drive, arquivos: c.arquivos.map((f) => ({ ...f })), erro: '' }])),
    }))
  }
  function copiarTextos(origem) {
    const c = cria(origem)
    set((p) => ({
      criativos: Object.fromEntries(p.angulos.map((a) => [a, { ...(p.criativos[a] || criativoVazio(c.cta)), texto: c.texto, titulo: c.titulo, descricao: c.descricao, cta: c.cta }])),
    }))
  }

  return (
    <div className="space-y-5">
      <Titulo>{t('criarCampanha.passos.criativos')}</Titulo>
      <p className="text-sm text-rl-muted -mt-2">{t('criarCampanha.criativos.intro')}</p>
      {e.angulos.map((a, i) => {
        const c = cria(a)
        return (
          <div key={a} className="rounded-xl border border-rl-border p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-rl-text">{i + 1}. {t(`criarCampanha.angulos.${a}.nome`)}</p>
              {e.angulos.length > 1 && (
                <div className="flex gap-2">
                  <button type="button" disabled={!c.arquivos.length} onClick={() => usarEmTodos(a)} className="text-xs text-rl-purple hover:underline disabled:opacity-40 flex items-center gap-1"><Copy className="w-3 h-3" />{t('criarCampanha.criativos.usarMesmo')}</button>
                  <button type="button" disabled={!c.texto} onClick={() => copiarTextos(a)} className="text-xs text-rl-purple hover:underline disabled:opacity-40 flex items-center gap-1"><Copy className="w-3 h-3" />{t('criarCampanha.criativos.copiarTextos')}</button>
                </div>
              )}
            </div>

            <div className="flex gap-2">
              <input className="input-field flex-1" placeholder={t('criarCampanha.criativos.drive')} value={c.drive}
                onChange={(ev) => setCria(a, { drive: ev.target.value })}
                onKeyDown={(ev) => { if (ev.key === 'Enter' && c.drive.trim()) ler(a) }} />
              <button type="button" onClick={() => ler(a)} disabled={!c.drive.trim() || c.lendo} className="btn-secondary text-sm flex items-center gap-2 shrink-0">
                {c.lendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />} {c.lendo ? t('criarCampanha.criativos.lendo') : t('criarCampanha.criativos.ler')}
              </button>
            </div>
            {c.erro && <p className="text-sm text-red-500">{c.erro}</p>}
            {!!c.arquivos.length && (
              <div>
                <p className="text-xs text-rl-muted mb-1">{t('criarCampanha.criativos.arquivos', { count: c.arquivos.length })}</p>
                <ul className="grid sm:grid-cols-2 gap-1.5">
                  {c.arquivos.map((f) => {
                    const bloqueado = !f.tipo || (objetivo?.midia === 'video' && f.tipo !== 'video')
                    return (
                      <li key={f.id}>
                        <label className={`flex items-center gap-2 rounded-lg border border-rl-border px-2.5 py-1.5 text-xs ${bloqueado ? 'opacity-50' : 'cursor-pointer hover:bg-rl-surface'}`}>
                          <input type="checkbox" disabled={bloqueado} checked={!!f.usar && !bloqueado}
                            onChange={() => setCria(a, (x) => ({ arquivos: x.arquivos.map((y) => (y.id === f.id ? { ...y, usar: !y.usar } : y)) }))} />
                          {f.tipo === 'video' ? <Video className="w-3.5 h-3.5 text-rl-muted" /> : <ImageIcon className="w-3.5 h-3.5 text-rl-muted" />}
                          <span className="truncate flex-1 text-rl-text">{f.nome}</span>
                          {bloqueado && <span className="text-rl-muted">{!f.tipo ? t('criarCampanha.criativos.naoSuportado') : t('criarCampanha.criativos.soVideo')}</span>}
                        </label>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <Campo label={t('criarCampanha.criativos.texto')}>
                <textarea className="input-field min-h-[110px]" placeholder={t('criarCampanha.criativos.textoPh')} value={c.texto} onChange={(ev) => setCria(a, { texto: ev.target.value })} />
              </Campo>
              <div className="space-y-3">
                <Campo label={t('criarCampanha.criativos.tituloCampo')}>
                  <input className="input-field" maxLength={60} placeholder={t('criarCampanha.criativos.tituloPh')} value={c.titulo} onChange={(ev) => setCria(a, { titulo: ev.target.value })} />
                </Campo>
                <Campo label={t('criarCampanha.criativos.descricao')}>
                  <input className="input-field" maxLength={60} value={c.descricao} onChange={(ev) => setCria(a, { descricao: ev.target.value })} />
                </Campo>
                <Campo label={t('criarCampanha.criativos.cta')}>
                  <select className="input-field" value={ctas.includes(c.cta) ? c.cta : ctas[0]} onChange={(ev) => setCria(a, { cta: ev.target.value })}>
                    {ctas.map((x) => <option key={x} value={x}>{t(`criarCampanha.criativos.ctas.${x}`)}</option>)}
                  </select>
                </Campo>
              </div>
            </div>
            {!!anunciosPorConj[i]?.length && (
              <ul className="text-xs text-rl-muted font-mono space-y-0.5">
                {anunciosPorConj[i].map((f) => <li key={f.id}>{t('criarCampanha.criativos.nomeAnuncio', { nome: f.nome })}</li>)}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Passo 8: revisão, verba e subida ────────────────────────────────────────
function PassoRevisao(props) {
  const { t, e, conta, objetivo, nomeCamp, nomesConj, anunciosPorConj, totalAnuncios, verbaDia, verbaPorConjunto, exec, subir, recomecar, enviarAoGestor } = props
  const subindo = exec.fase === 'subindo'
  return (
    <div className="space-y-6">
      <div>
        <Titulo>{t('criarCampanha.revisao.resumo')}</Titulo>
        <div className="rounded-xl border border-rl-border divide-y divide-rl-border text-sm">
          <Linha rotulo={t('criarCampanha.revisao.campanha')}>
            <code className="font-mono">{nomeCamp}</code>
            <span className="block text-xs text-rl-muted">
              {t(`criarCampanha.objetivos.${objetivo.id}.nome`)} · {e.cbo ? 'CBO' : 'ABO'} · {t('criarCampanha.revisao.porDia', { valor: fmtBRL(verbaDia) })} · {conta?.nome}
            </span>
          </Linha>
          <Linha rotulo={t('criarCampanha.revisao.conjuntos')}>
            <ul className="space-y-1">
              {nomesConj.map((n, i) => (
                <li key={n}>
                  <code className="font-mono">{n}</code>
                  <span className="text-xs text-rl-muted"> · {t('criarCampanha.revisao.anuncios', { count: anunciosPorConj[i].length })}{!e.cbo ? ` · ${t('criarCampanha.revisao.porDia', { valor: fmtBRL(verbaPorConjunto) })}` : ''}</span>
                </li>
              ))}
            </ul>
          </Linha>
          <Linha rotulo={t('criarCampanha.passos.publico')}>
            {t(`criarCampanha.publico.${e.publico.modo}`)}
            {e.publico.interesses.length > 0 && e.publico.modo === 'interesses' && <span className="text-rl-muted"> · {e.publico.interesses.map((i) => i.name).join(', ')}</span>}
            {e.publico.modo === 'personalizados' && <span className="text-rl-muted"> · {e.publico.personalizados.map((i) => i.name).join(', ')}</span>}
            {' · '}{t(e.posicionamento.modo === 'advantage' ? 'criarCampanha.posicionamento.advantage' : 'criarCampanha.posicionamento.manual')}
          </Linha>
          <Linha rotulo={t('criarCampanha.passos.regiao')}>
            {[...e.regiao.paises, ...e.regiao.estados.map((s) => s.name), ...e.regiao.cidades.map((c) => `${c.name} (${c.raio} km)`)].join(', ') || t('criarCampanha.regiao.brasil')}
            {' · '}{e.idade.min}-{e.idade.max === 65 ? '65+' : e.idade.max} · {t(`criarCampanha.regiao.generos.${e.genero}`)}
          </Linha>
        </div>
      </div>

      <PainelVerba {...props} />

      {(exec.fase === 'idle' || exec.fase === 'enviando') && (
        <div className="rounded-xl border border-rl-purple/30 bg-rl-purple/5 p-4 space-y-3">
          <div className="flex items-start gap-3">
            <Bot className="w-5 h-5 text-rl-purple shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-rl-text">{t('criarCampanha.gestor.titulo')}</p>
              <p className="text-sm text-rl-muted">{t('criarCampanha.gestor.explica')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={enviarAoGestor} disabled={!totalAnuncios || exec.fase === 'enviando'} className="btn-primary flex items-center gap-2 disabled:opacity-40">
              {exec.fase === 'enviando' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {exec.fase === 'enviando' ? t('criarCampanha.gestor.enviando') : t('criarCampanha.gestor.enviar')}
            </button>
            <button onClick={subir} disabled={!totalAnuncios || exec.fase === 'enviando'} className="text-sm text-rl-muted hover:text-rl-text underline underline-offset-2 disabled:opacity-40">
              {t('criarCampanha.gestor.euMesmo')}
            </button>
          </div>
        </div>
      )}

      {exec.fase === 'enviado' && (
        <div className="space-y-3">
          <Aviso tom="ok">{t('criarCampanha.gestor.enviado')}</Aviso>
          <button onClick={recomecar} className="btn-secondary flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4" /> {t('criarCampanha.revisao.novaCampanha')}
          </button>
        </div>
      )}

      {exec.log.length > 0 && (
        <ul className="rounded-xl bg-rl-surface/60 border border-rl-border p-3 text-xs space-y-1 max-h-64 overflow-y-auto">
          {exec.log.map((l, i) => (
            <li key={i} className={`flex items-start gap-2 ${l.tipo === 'erro' ? 'text-red-500' : l.tipo === 'ok' ? 'text-rl-green' : 'text-rl-muted'}`}>
              {l.tipo === 'erro' ? <X className="w-3.5 h-3.5 shrink-0" /> : l.tipo === 'ok' ? <Check className="w-3.5 h-3.5 shrink-0" />
                : i === exec.log.length - 1 && subindo ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
              <span>{l.texto}</span>
            </li>
          ))}
        </ul>
      )}

      {exec.fase === 'pausada' && exec.campanhaId && <Aviso tom="ok">{t('criarCampanha.revisao.pronta')}</Aviso>}
      {exec.fase === 'ativa' && <Aviso tom="ok">{t('criarCampanha.revisao.ativa')}</Aviso>}
      {exec.erro && exec.fase !== 'erro' && <Aviso tom="erro">{exec.erro}</Aviso>}

      {['pausada', 'ativa', 'erro'].includes(exec.fase) && (
        <div className="flex flex-wrap gap-3">
          {exec.campanhaId && (
            <a href={linkMeta(e.actId, exec.campanhaId)} target="_blank" rel="noreferrer" className="btn-secondary flex items-center gap-2 text-sm">
              <ExternalLink className="w-4 h-4" /> {t('criarCampanha.revisao.abrirMeta')}
            </a>
          )}
          <button onClick={recomecar} className="btn-secondary flex items-center gap-2 text-sm">
            <Plus className="w-4 h-4" /> {t('criarCampanha.revisao.novaCampanha')}
          </button>
        </div>
      )}
    </div>
  )
}

function Linha({ rotulo, children }) {
  return (
    <div className="grid sm:grid-cols-[140px_1fr] gap-1 sm:gap-3 px-4 py-3">
      <span className="text-rl-muted">{rotulo}</span>
      <div className="text-rl-text min-w-0 break-words">{children}</div>
    </div>
  )
}

// Verba pela Calculadora de ROI. Monta só no último passo: é aqui que se lê o gasto
// do mês (dash_insights) e o orçamento configurado nas campanhas (Meta + Google).
function PainelVerba({ t, conta, project, verbaDia, imposto, exec, ativar }) {
  const dash = useDashboardData({ source: 'api', projectId: project.id, dias: 40 })
  const [budgets, setBudgets] = useState(null)
  const [marcadas, setMarcadas] = useState(() => new Set((conta?.campanhas || []).filter((c) => c.ajustavel).map((c) => c.id)))
  const [confirmo, setConfirmo] = useState(false)
  const pediu = useRef(false)

  const nomes = useMemo(() => {
    const s = new Set()
    Object.entries(dash.accounts || {}).forEach(([nome, a]) => { if (a.projectId === project.id) s.add(nome) })
    return s
  }, [dash.accounts, project.id])

  useEffect(() => {
    if (!nomes.size || pediu.current) return
    pediu.current = true
    const qs = new URLSearchParams({ accounts: [...nomes].slice(0, 10).join('|') })
    apiFetch(`/api/campaign-budgets?${qs}`).then(setBudgets).catch(() => setBudgets({ perChannel: { meta: null, google: 0 } }))
  }, [nomes])

  const orcamentoMes = orcamentoDoRoi(project.roiCalc)
  const dias = diasRestantesNoMes()
  const gasto = useMemo(() => (dash.loading ? null : pullMonthSpend(dash.raw, nomes, imposto)), [dash.loading, dash.raw, nomes, imposto])
  const campanhas = (conta?.campanhas || []).filter((c) => c.id !== exec.campanhaId)
  // Meta: o orçamento lido em todas as contas do cliente; sem essa leitura, o da conta escolhida.
  const metaDia = budgets?.perChannel?.meta ?? campanhas.reduce((a, c) => a + c.daily, 0)
  const googleDia = budgets?.perChannel?.google || 0
  const pronto = !!gasto && !!budgets

  const r = useMemo(() => (pronto ? calcularRemanejamento({
    orcamentoMes, gastoMes: gasto.total, diasRestantes: dias, metaDia, googleDia, novaDia: verbaDia, imposto, campanhas, marcadas,
  }) : null), [pronto, orcamentoMes, gasto, dias, metaDia, googleDia, verbaDia, imposto, campanhas, marcadas])

  const ajustesPorId = new Map((r?.ajustes || []).map((a) => [a.id, a]))
  const ativando = exec.fase === 'ativando'
  const podeAtivar = exec.fase === 'pausada' && !!exec.campanhaId

  return (
    <div className="rounded-xl border border-rl-border p-4 sm:p-5 space-y-4">
      <div>
        <h4 className="font-semibold text-rl-text">{t('criarCampanha.revisao.verbaTitulo')}</h4>
        <p className="text-xs text-rl-muted">{t('criarCampanha.revisao.verbaIntro')}</p>
      </div>
      {!orcamentoMes ? (
        <Aviso tom="aviso">{t('criarCampanha.semRoi')}</Aviso>
      ) : !pronto ? (
        <p className="text-sm text-rl-muted flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> {t('criarCampanha.revisao.carregandoGasto')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Numero rotulo={t('criarCampanha.revisao.orcamentoMes')} valor={fmtBRL(orcamentoMes)} />
            <Numero rotulo={t('criarCampanha.revisao.gastoMes')} valor={fmtBRL(gasto.total)} sub={t('criarCampanha.revisao.diasRestantes', { count: dias })} />
            <Numero rotulo={t('criarCampanha.revisao.idealDia')} valor={fmtBRL(r.idealDia)} destaque />
            <Numero rotulo={t('criarCampanha.revisao.atualDia')} valor={fmtBRL(r.atualDia)} sub={t('criarCampanha.revisao.google', { valor: fmtBRL(googleDia) })} />
            <Numero rotulo={t('criarCampanha.revisao.novaDia')} valor={`+ ${fmtBRL(r.novaCartao)}`} />
            <Numero rotulo={t('criarCampanha.revisao.depoisDia')} valor={fmtBRL(r.depoisDia)} destaque={r.cabe} alerta={!r.cabe} />
          </div>

          {r.excessoCartao < 0.5 ? (
            <Aviso tom="ok">{t('criarCampanha.revisao.semExcesso')}</Aviso>
          ) : r.cabe ? (
            <Aviso tom="aviso">{t('criarCampanha.revisao.excesso', { valor: fmtBRL(r.excessoCartao) })}</Aviso>
          ) : (
            <Aviso tom="erro">{t('criarCampanha.revisao.naoCabe', { valor: fmtBRL(cartaoMeta(r.sobraExcessoMidia, imposto)), folga: fmtBRL(r.folgaMidia) })}</Aviso>
          )}

          <div>
            <p className="text-sm font-semibold text-rl-text mb-2">{t('criarCampanha.revisao.campanhasAtivas')} · {conta?.nome}</p>
            {!campanhas.length ? (
              <p className="text-xs text-rl-muted">{t('criarCampanha.revisao.semCampanhas')}</p>
            ) : (
              <ul className="rounded-xl border border-rl-border divide-y divide-rl-border text-sm">
                {campanhas.map((c) => {
                  const ajs = (r.ajustes || []).filter((a) => a.campanhaId === c.id)
                  const novo = c.modo === 'CBO' ? ajustesPorId.get(c.id)?.para : ajs.reduce((s, a) => s + a.para, 0) + c.adsets.filter((s) => !ajustesPorId.has(s.id)).reduce((s, x) => s + x.daily, 0)
                  return (
                    <li key={c.id} className="px-3 py-2 flex items-center gap-3">
                      <input type="checkbox" disabled={!c.ajustavel || (!podeAtivar && exec.fase !== 'idle')} checked={c.ajustavel && marcadas.has(c.id)}
                        onChange={() => setMarcadas((m) => { const n = new Set(m); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n })} />
                      <span className="flex-1 min-w-0">
                        <span className="block truncate font-mono text-xs text-rl-text">{c.nome}</span>
                        <span className="text-xs text-rl-muted">{c.modo}{c.vitalicio ? ` · ${t('criarCampanha.revisao.vitalicio')}` : ''}</span>
                      </span>
                      <span className="text-xs text-right whitespace-nowrap">
                        {ajs.length ? (
                          <>
                            <span className="text-rl-muted line-through mr-1">{fmtBRL(c.daily)}</span>
                            <span className="font-semibold text-amber-600 dark:text-amber-400">{fmtBRL(novo)}</span>
                          </>
                        ) : (
                          <span className="text-rl-muted">{fmtBRL(c.daily)} · {t('criarCampanha.revisao.semMudanca')}</span>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            {googleDia > 0 && <p className="text-xs text-rl-muted mt-2">{t('criarCampanha.revisao.googleNaoMexe')}</p>}
          </div>

          {podeAtivar && (
            <div className="space-y-3 pt-2 border-t border-rl-border">
              <p className="text-sm text-rl-text">
                {r.ajustes.length ? t('criarCampanha.revisao.ativarAviso', { n: r.ajustes.length }) : t('criarCampanha.revisao.ativarSemAjuste')}
              </p>
              <label className="flex items-center gap-2 text-sm text-rl-text cursor-pointer">
                <input type="checkbox" checked={confirmo} onChange={(ev) => setConfirmo(ev.target.checked)} /> {t('criarCampanha.revisao.confirmar')}
              </label>
              <button
                onClick={() => ativar(r.ajustes, { orcamentoMes, gastoMes: gasto.total, dias, idealDia: r.idealDia, atualDia: r.atualDia, novaDia: r.novaCartao, depoisDia: r.depoisDia, ajustes: r.ajustes })}
                disabled={!confirmo || ativando || !r.cabe}
                className="btn-primary flex items-center gap-2 disabled:opacity-40"
              >
                {ativando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
                {ativando ? t('criarCampanha.revisao.ativando') : t('criarCampanha.revisao.ativar')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Numero({ rotulo, valor, sub, destaque, alerta }) {
  return (
    <div className={`rounded-lg border px-3 py-2 ${alerta ? 'border-red-500/40 bg-red-500/5' : destaque ? 'border-rl-purple/40 bg-rl-purple/5' : 'border-rl-border'}`}>
      <p className="text-[11px] text-rl-muted leading-tight">{rotulo}</p>
      <p className={`text-base font-semibold ${alerta ? 'text-red-500' : 'text-rl-text'}`}>{valor}</p>
      {sub && <p className="text-[11px] text-rl-muted">{sub}</p>}
    </div>
  )
}

function Historico({ t, locale, itens, onLigar, ligandoId }) {
  if (!itens.length) return null
  const cor = {
    pedido: 'text-rl-purple', criando: 'text-rl-muted', pausada: 'text-amber-600 dark:text-amber-400', ativa: 'text-rl-green',
    erro: 'text-red-500', devolvida: 'text-red-500',
  }
  return (
    <div className="glass-card p-5">
      <h3 className="font-semibold text-rl-text mb-3">{t('criarCampanha.historico.titulo')}</h3>
      <ul className="divide-y divide-rl-border text-sm">
        {itens.map((h) => {
          const ultimo = Array.isArray(h.gestor_log) && h.gestor_log.length ? h.gestor_log[h.gestor_log.length - 1] : null
          const falhas = h.criados?.falhas?.length || 0
          return (
            <li key={h.id} className="py-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <code className="font-mono text-xs text-rl-text flex-1 min-w-0 truncate">{h.campaign_name}</code>
              <span className={`text-xs font-medium flex items-center gap-1 ${cor[h.status] || ''}`}>
                {h.status === 'pedido' && <Bot className="w-3.5 h-3.5" />}
                {h.status === 'devolvida' && <Undo2 className="w-3.5 h-3.5" />}
                {(h.status === 'criando') && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {t(`criarCampanha.historico.status.${h.status}`)}
              </span>
              <span className="text-xs text-rl-muted">
                {new Date(h.created_at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}
                {h.pedido_por ? ` · ${t('criarCampanha.historico.pedidoPor', { nome: h.pedido_por })}` : ''}
                {h.subida_por === 'gestor' ? ` · ${t('criarCampanha.historico.subidaGestor')}` : ''}
              </span>
              {h.campaign_id && (
                <a href={linkMeta(h.account_id, h.campaign_id)} target="_blank" rel="noreferrer" className="text-xs text-rl-purple hover:underline flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" /> {t('criarCampanha.historico.abrir')}
                </a>
              )}
              {h.status === 'pausada' && h.campaign_id && onLigar && (
                <button onClick={() => onLigar(h)} disabled={ligandoId === h.id} className="text-xs font-medium text-rl-green hover:underline flex items-center gap-1 disabled:opacity-50">
                  <Power className="w-3 h-3" /> {t('criarCampanha.historico.ligar')}
                </button>
              )}
              {h.status === 'criando' && ultimo && <span className="basis-full text-xs text-rl-muted">{ultimo.texto}</span>}
              {h.gestor_nota && (
                <span className={`basis-full text-xs ${h.status === 'devolvida' ? 'text-red-500' : 'text-rl-muted'}`}>
                  <strong>{t('criarCampanha.historico.gestorDisse')}</strong> {h.gestor_nota}
                </span>
              )}
              {falhas > 0 && <span className="basis-full text-xs text-amber-600 dark:text-amber-400">{t('criarCampanha.historico.falhas', { count: falhas })}</span>}
              {h.erro && <span className="basis-full text-xs text-red-500">{h.erro}</span>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
