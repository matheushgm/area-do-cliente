// Renderizadores somente leitura do portal, um por módulo liberado.
// Recebem o payload já filtrado por api/portal.js (nunca o projeto inteiro).
import { useState } from 'react'
import { ExternalLink, FileText, Loader2, Star } from 'lucide-react'
import { rotuloNegocio, rotuloMaturidade, rotuloSegmento, rotuloServico, rotuloOpcaoServico, SERVICES_CONFIG } from '../../lib/constants'
import { escopoDoProjeto } from '../../lib/escopoContratado'
import { ComIndice, LeituraBriefing, LeituraPerfil } from '../Fichas/Leitura'
import { Leitor, Abas, Linhas, Secao } from './PortalLeitor'
import { fmtCurrency, corToken } from '../../lib/utils'
import { portalFileUrl } from '../../lib/portal'
import { CampanhasView } from '../../pages/CampanhasPublico'
import { CriativosTool } from '../../pages/CriativosPublico'
import { QUESTIONS as PERSONA_QUESTIONS } from '../../pages/PersonaCreator'
import { QUESTIONS as PRODUTO_QUESTIONS } from '../ProdutoServicoModule'
import { TEMPLATE_SECTIONS, etiquetaDaAcao, RetratoAta } from '../MeetingMinutesModule'
import { getQuestionsFor, PILLARS_BY_ID, STAGES, NEXT_STEPS } from '../Kickoff/KickoffQuestions'
import KickoffRadar from '../Kickoff/KickoffRadar'
import KickoffPillarBars from '../Kickoff/KickoffPillarBars'
import { APROVACAO_BY_ID } from '../Debriefing/debriefingData'
import { LP_STATUS_BY_ID } from '../LPCentral/lpCentralData'
import { hydrateOferta, DRIVER_BY_ID } from '../OfertaWizard/ofertaShared'
import { getPeriodLabel } from '../CampaignPlanner/campaignHelpers'
import PortalResultados from './PortalResultados'
import { PortalOtimizacoes, PortalTarefas } from './PortalApresentacao'
import CallsAnalise from './CallsAnalise'
import MetodologiaEditor from '../Calls/MetodologiaEditor'
import PortalExtensao from './PortalExtensao'
import { Section, Field, Empty, Pill, Chips, Md, PreText, ExtLink, fmtDate, fmtDateTime, fmtBytes } from './PortalUI'
import { rotuloOpcaoNps } from '../../lib/npsOpcoes'
import { useI18n, localeAtual } from '../../i18n'

// ─── Arquivo privado (URL assinada sob demanda) ──────────────────────────────
function FileButton({ projectId, token, bucket, path, label }) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  if (!path) return null
  async function open() {
    setBusy(true)
    try {
      const { url } = await portalFileUrl(projectId, token, bucket, path)
      window.open(url, '_blank', 'noopener')
    } catch { /* sem acesso ou arquivo ausente */ } finally { setBusy(false) }
  }
  return (
    <button onClick={open} disabled={busy} className="btn-secondary btn-sm">
      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ExternalLink className="w-3.5 h-3.5" />} {label || t('portal.abrir')}
    </button>
  )
}

// ─── Dados do Cliente ────────────────────────────────────────────────────────
function Dados({ data }) {
  const { t } = useI18n()
  if (!data) return <Empty />
  const people = (data.other_people || []).filter((p) => p?.name)
  // Escopo contratado: os mesmos grupos, quantidades e período da tela Dados do cliente
  const escopo = escopoDoProjeto({ services: data.services, servicesData: data.services_data }, SERVICES_CONFIG)
  return (
    <div className="space-y-4">
      <Section title={t('portal.dados.empresa')}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Field label={t('portal.dados.empresa')} value={data.company_name} />
          <Field label={t('portal.dados.tipoNegocio')} value={rotuloNegocio(data.business_type)} />
          <Field label={t('portal.dados.segmento')} value={rotuloSegmento(data.segmento)} />
          <Field label={t('portal.dados.responsavel')} value={data.responsible_name} />
          <Field label={t('portal.dados.cargo')} value={data.responsible_role} />
          <Field label={t('portal.dados.maturidade')} value={rotuloMaturidade(data.digital_maturity)} />
          <Field label={t('portal.dados.timeVendas')} value={data.has_sales_team === true ? t('portal.dados.sim') : data.has_sales_team === false ? t('portal.dados.nao') : null} />
          <Field label={t('portal.dados.clienteDesde')} value={fmtDate(data.client_since || data.created_at)} />
          <Field label={t('portal.dados.dashboard')} value={data.dashboard_url ? <ExtLink href={data.dashboard_url}>{t('portal.dados.abrirDashboard')}</ExtLink> : null} />
        </div>
      </Section>
      {escopo.length > 0 && (
        <Section title={t('portal.dados.servicos')}>
          <div className="space-y-4">
            {escopo.map((g) => (
              <div key={g.id}>
                <p className="text-2xs font-semibold uppercase tracking-wider text-rl-muted mb-2">{t(`dadosCliente.grupo.${g.id}`)}</p>
                <div className="space-y-2">
                  {g.servicos.map((sv) => (
                    <div key={sv.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3 rounded-xl border border-rl-border">
                      <div className="min-w-[180px] sm:w-56">
                        <p className="text-sm font-semibold text-rl-text">{rotuloServico(sv.id)}</p>
                        {sv.itens.length > 0 && <p className="text-xs text-rl-muted">{t(`dadosCliente.periodo.${sv.periodo}`)}</p>}
                      </div>
                      {sv.itens.map(({ key, valor, texto }) => (
                        <p key={key} className="text-13 text-rl-subtle">
                          {texto
                            ? <span className="font-semibold text-rl-text">{rotuloOpcaoServico(valor)}</span>
                            : <span className="text-xl font-bold text-rl-text tabular-nums mr-1">{valor}</span>}
                          {' '}{t(`cliente.dados.entregaveis.${key}`)}
                        </p>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
      {(data.competitors || []).length > 0 && <Section title={t('portal.dados.concorrentes')}><Chips items={data.competitors} /></Section>}
      {people.length > 0 && (
        <Section title={t('portal.dados.outrasPessoas')}>
          <div className="grid sm:grid-cols-2 gap-2">
            {people.map((p, i) => <Field key={i} label={p.role || t('portal.dados.contato')} value={p.name} />)}
          </div>
        </Section>
      )}
    </div>
  )
}

// ─── Kickoff ─────────────────────────────────────────────────────────────────
function Kickoff({ data }) {
  const { t } = useI18n()
  if (!data?.completedAt) return <Empty text={t('portal.kickoff.vazio')} />
  const questions = getQuestionsFor(data.businessType)
  // Estágio e próximos passos são gravados em pt; na tela vêm do id no idioma atual.
  const stage = STAGES.find((s) => s.id === data.stageId)
  const passosIdioma = (data.weaknesses || []).map((w) => NEXT_STEPS[w]?.[data.businessType]).filter(Boolean)
  const nextSteps = passosIdioma.length === (data.nextSteps || []).length ? passosIdioma : (data.nextSteps || [])
  const color = data.stageColor || corToken('fill')
  return (
    <div className="space-y-4">
      <Section>
        <div className="flex items-start gap-4 flex-wrap">
          <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-black text-white shrink-0" style={{ background: color }}>{Math.round(data.totalScore ?? 0)}</div>
          <div className="min-w-0 flex-1">
            <p className="text-2xs uppercase tracking-wider text-rl-muted font-semibold">{t('portal.kickoff.diagnostico', { tipo: ({ b2b: 'B2B', b2c: 'B2C', hibrido: t('portal.kickoff.hibrido') })[data.businessType] || '' })}</p>
            <h3 className="text-lg font-bold text-rl-text">{stage?.label || data.stageLabel}</h3>
            {(stage?.desc || data.stageDesc) && <p className="text-sm text-rl-muted mt-1">{stage?.desc || data.stageDesc}</p>}
            <p className="text-2xs text-rl-muted mt-2">{t('portal.kickoff.concluidoEm', { data: fmtDate(data.completedAt) })}</p>
          </div>
        </div>
      </Section>
      <div className="grid lg:grid-cols-2 gap-4">
        <Section title={t('portal.kickoff.radar')}><div className="flex justify-center"><KickoffRadar pillarScores={data.scores || {}} width={380} height={380} fillColor={color} /></div></Section>
        <Section title={t('portal.kickoff.scorePilar')}><KickoffPillarBars pillarScores={data.scores || {}} questions={questions} answers={data.answers || {}} /></Section>
      </div>
      {nextSteps.length > 0 && (
        <Section title={t('portal.kickoff.proximosPassos')}>
          <ol className="space-y-3">
            {nextSteps.map((step, i) => {
              const pillar = data.weaknesses?.[i] ? PILLARS_BY_ID[data.weaknesses[i]] : null
              return (
                <li key={i} className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-rl-purple/10 border border-rl-purple/30 text-rl-purple text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</div>
                  <div>
                    {pillar && <p className="text-2xs uppercase tracking-wide text-rl-muted font-semibold mb-0.5">{t('portal.kickoff.pilar', { nome: pillar.label })}</p>}
                    <p className="text-sm text-rl-text leading-snug">{step}</p>
                  </div>
                </li>
              )
            })}
          </ol>
        </Section>
      )}
      {data.aiAnalysis && <Section title={t('portal.kickoff.analise')}><Md content={data.aiAnalysis} /></Section>}
    </div>
  )
}

// ─── Produtos / Serviços ─────────────────────────────────────────────────────
function Produtos({ data }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.produtos.vazio')} />
  const itens = list.map((p) => ({ ...p, titulo: p.nome || t('portal.produtos.semNome'), meta: p.tipo === 'servico' ? t('portal.produtos.servico') : t('portal.produtos.produto') }))
  return (
    <Leitor itens={itens} label={t('compartilhamento.modulos.produtos')}>
      {(p) => {
        const respostas = PRODUTO_QUESTIONS.filter((q) => p.answers?.[q.id]).map((q) => ({ rotulo: q.label, valor: String(p.answers[q.id]) }))
        return (
          <Abas
            label={p.titulo} vazio={<p className="text-sm text-rl-muted">{t('portal.leitor.semTexto')}</p>}
            abas={[
              { id: 'doc', label: t('portal.leitor.briefing'), conteudo: p.summary && <LeituraBriefing texto={p.summary} /> },
              { id: 'respostas', label: t('fichas.respostas'), n: respostas.length, conteudo: respostas.length > 0 && <Linhas itens={respostas} /> },
            ]}
          />
        )
      }}
    </Leitor>
  )
}

// ─── Personas ────────────────────────────────────────────────────────────────
function Personas({ data }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.personas.vazio')} />
  return (
    <Leitor itens={list.map((p) => ({ ...p, titulo: p.name || t('portal.personas.persona') }))} label={t('compartilhamento.modulos.icp')}>
      {(p) => {
        const respostas = PERSONA_QUESTIONS.map((q) => {
          const v = p.answers?.[q.id]
          const itens = (Array.isArray(v) ? v : [v]).filter(Boolean).map(String)
          return itens.length ? { rotulo: q.label, valor: itens.length > 1 ? itens : itens[0] } : null
        }).filter(Boolean)
        return (
          <Abas
            label={p.titulo} vazio={<p className="text-sm text-rl-muted">{t('portal.personas.semPerfil')}</p>}
            abas={[
              { id: 'doc', label: t('portal.leitor.perfil'), conteudo: p.generatedProfile && <LeituraPerfil texto={p.generatedProfile} /> },
              { id: 'respostas', label: t('fichas.respostas'), n: respostas.length, conteudo: respostas.length > 0 && <Linhas itens={respostas} /> },
            ]}
          />
        )
      }}
    </Leitor>
  )
}

// ─── Oferta Matadora ─────────────────────────────────────────────────────────
function Oferta({ data }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.oferta.vazio')} />
  const itens = list.map((raw, idx) => {
    const o = hydrateOferta(raw)
    return {
      ...o, id: o.id || `oferta-${idx}`, titulo: o.nome || t('portal.oferta.oferta', { n: idx + 1 }),
      meta: o.createdAt ? t('portal.oferta.criadaEm', { data: fmtDate(o.createdAt) }) : null,
      selo: raw.principal ? <Pill>{t('portal.oferta.principal')}</Pill> : null,
    }
  })
  return (
    <Leitor itens={itens} label={t('compartilhamento.modulos.oferta')}>
      {(o) => {
        const lista = (v) => (v.length ? v : null)
        const estrutura = [
          ...['dorAtual', 'resultadoSonho', 'nucleo', 'preco', 'garantia', 'urgencia', 'escassez'].map((k) => ({ rotulo: t(`portal.oferta.${k}`), valor: o[k] })),
          { rotulo: t('portal.oferta.problemas'), valor: lista((o.problemas || []).map((p) => [p.texto, DRIVER_BY_ID?.[p.driver]?.label].filter(Boolean).join(' · '))) },
          { rotulo: t('portal.oferta.stack'), valor: lista((o.itensStack || []).map((it) => [it.nome, it.valor].filter(Boolean).join(' · '))) },
          { rotulo: t('portal.oferta.bonus'), valor: lista((o.bonus || []).filter(Boolean)) },
        ].filter((l) => l.valor)
        return (
          <Abas
            label={o.titulo} vazio={<p className="text-sm text-rl-muted">{t('portal.leitor.semTexto')}</p>}
            abas={[
              { id: 'doc', label: t('portal.oferta.gerada'), conteudo: o.generatedOffer && <LeituraBriefing texto={o.generatedOffer} /> },
              { id: 'estrutura', label: t('portal.leitor.estrutura'), conteudo: estrutura.length > 0 && <Linhas itens={estrutura} /> },
            ]}
          />
        )
      }}
    </Leitor>
  )
}

// ─── ROI ─────────────────────────────────────────────────────────────────────
function RoiBlock({ calc, result }) {
  const { t } = useI18n()
  if (!calc && !result) return null
  const r = result || {}
  const money = (v) => (v || v === 0 ? fmtCurrency(v) : null)
  const int = (v) => (v || v === 0 ? Math.ceil(v).toLocaleString(localeAtual()) : null)
  return (
    <>
      {calc && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          <Field label={t('portal.roi.orcamentoMidia')} value={money(calc.media_orcamento ?? calc.mediaOrcamento)} />
          <Field label={t('portal.roi.custoMarketing')} value={money(calc.custo_marketing ?? calc.custoMarketing)} />
          <Field label={t('portal.roi.ticketMedio')} value={money(calc.ticket_medio ?? calc.ticketMedio)} />
          <Field label={t('portal.roi.comprasCliente')} value={calc.qtd_compras ?? calc.qtdCompras} />
          <Field label={t('portal.roi.margemBruta')} value={(calc.margem_bruta ?? calc.margemBruta) != null ? `${calc.margem_bruta ?? calc.margemBruta}%` : null} />
          <Field label={t('portal.roi.roiDesejado')} value={(calc.roi_desejado ?? calc.roiDesejado) != null ? `${calc.roi_desejado ?? calc.roiDesejado}%` : null} />
        </div>
      )}
      {result && r.funil === 'ecommerce' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label={t('roi.calc.cliquesNec')} value={int(r.cliquesNecessarios)} />
          <Field label={t('roi.calc.checkoutsNec')} value={int(r.checkoutsNecessarios)} />
          {r.etapaPagamento !== false && <Field label={t('roi.calc.pagamentosNec')} value={int(r.pagamentosNecessarios)} />}
          <Field label={t('roi.calc.comprasNec')} value={int(r.vendasNecessarias)} />
          <Field label={t('roi.calc.cpcMidia')} value={money(r.cpc)} />
          <Field label={t('roi.calc.custoCheckoutMidia')} value={money(r.custoPorCheckout)} />
          {r.etapaPagamento !== false && <Field label={t('roi.calc.custoPagamentoMidia')} value={money(r.custoPorPagamento)} />}
          <Field label={t('roi.calc.cpaAlvo')} value={money(r.cpa)} />
          <Field label={t('portal.roi.investimento')} value={money(r.totalInvestimento)} />
          <Field label={t('portal.roi.faturamento')} value={money(r.faturamento)} />
          <Field label={t('portal.roi.lucroBruto')} value={money(r.lucroBruto)} />
          <Field label={t('portal.roi.lucroLiquido')} value={money(r.lucroLiquido)} />
        </div>
      )}
      {result && r.funil !== 'ecommerce' && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Field label={t('portal.roi.leads')} value={int(r.leadsNecessarios)} />
          <Field label={t('portal.roi.mqls')} value={int(r.mqlsNecessarios)} />
          <Field label={t('portal.roi.sqls')} value={int(r.sqlsNecessarios)} />
          <Field label={t('portal.roi.vendas')} value={int(r.vendasNecessarias)} />
          <Field label={t('portal.roi.custoLead')} value={money(r.custoPorLead)} />
          <Field label={t('portal.roi.custoMql')} value={money(r.custoPorMQL)} />
          <Field label={t('portal.roi.custoSql')} value={money(r.custoPorSQL)} />
          <Field label={t('portal.roi.cac')} value={money(r.cac)} />
          <Field label={t('portal.roi.investimento')} value={money(r.totalInvestimento)} />
          <Field label={t('portal.roi.faturamento')} value={money(r.faturamento)} />
          <Field label={t('portal.roi.lucroBruto')} value={money(r.lucroBruto)} />
          <Field label={t('portal.roi.lucroLiquido')} value={money(r.lucroLiquido)} />
        </div>
      )}
    </>
  )
}
function Roi({ data }) {
  const { t } = useI18n()
  if (!data || (!data.calc && !data.result && !(data.cenarios || []).length)) return <Empty text={t('portal.roi.vazio')} />
  const cenarios = (data.cenarios || []).filter((c) => c?.calc || c?.result)
  return (
    <div className="space-y-4">
      {(data.calc || data.result) && <Section title={t('portal.roi.cenarioPrincipal')}><RoiBlock calc={data.calc} result={data.result} /></Section>}
      {cenarios.slice(data.calc ? 1 : 0).map((c) => (
        <Section key={c.id} title={c.nome || t('portal.roi.cenario')}><RoiBlock calc={c.calc} result={c.result} /></Section>
      ))}
    </div>
  )
}

// ─── Campanhas ───────────────────────────────────────────────────────────────
function Campanhas({ data }) {
  const { t } = useI18n()
  if (!data) return <Empty text={t('portal.campanhas.vazio')} />
  const period = getPeriodLabel(data.startDate, data.endDate)
  return (
    <div className="space-y-4">
      <Section title={data.name || t('portal.campanhas.titulo')} subtitle={period} />
      <CampanhasView plan={data} />
    </div>
  )
}

// ─── Central de Landing Pages ────────────────────────────────────────────────
function LPCentral({ data }) {
  const { t } = useI18n()
  const lps = data?.lps || []
  if (!lps.length) return <Empty text={t('portal.lps.vazio')} />
  return (
    <div className="space-y-3">
      {lps.map((lp) => {
        const st = LP_STATUS_BY_ID[lp.status]
        const ap = lp.aprovacao?.status ? APROVACAO_BY_ID[lp.aprovacao.status] : null
        return (
          <Section key={lp.id}>
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-rl-text">{lp.nome || t('portal.lps.lp')}</p>
                {lp.url && <ExtLink href={lp.url} className="text-xs" />}
                {lp.createdAt && <p className="text-2xs text-rl-muted mt-0.5">{fmtDate(lp.createdAt)}</p>}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {st && <Pill color={st.color} bg={st.bgColor}>{st.label}</Pill>}
                {ap && <Pill color={ap.color} bg={ap.bgColor}>{ap.label}</Pill>}
              </div>
            </div>
            {lp.observacao && <p className="text-sm text-rl-muted mt-2">{lp.observacao}</p>}
          </Section>
        )
      })}
    </div>
  )
}

// ─── Landing pages geradas (IA) ──────────────────────────────────────────────
function LandingPages({ data }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.lps.vazioGeradas')} />
  const itens = list.map((lp, i) => ({ ...lp, titulo: lp.name || t('portal.lps.lpN', { n: i + 1 }), meta: [lp.personaName, lp.productName, lp.createdAt && fmtDate(lp.createdAt)].filter(Boolean).join(' · ') }))
  return (
    <Leitor itens={itens} label={t('compartilhamento.modulos.landingpage')}>
      {(lp) => (lp.content ? <LeituraBriefing texto={lp.content} /> : <p className="text-sm text-rl-muted">{t('portal.leitor.semTexto')}</p>)}
    </Leitor>
  )
}

// ─── Google Ads ──────────────────────────────────────────────────────────────
function GoogleAds({ data }) {
  const { t } = useI18n()
  const tipoGads = (id) => (['marca', 'generico', 'concorrentes', 'problema'].includes(id) ? t(`portal.googleAds.tipos.${id}`) : id)
  const list = data || []
  if (!list.length) return <Empty text={t('portal.googleAds.vazio')} />
  const itens = list.map((g, i) => ({ ...g, titulo: t('portal.googleAds.geracao', { n: list.length - i }), meta: [g.createdAt && fmtDateTime(g.createdAt), (g.campaignTypes || []).map(tipoGads).join(', ')].filter(Boolean).join(' · ') }))
  return (
    <Leitor itens={itens} label={t('compartilhamento.modulos.googleads')}>
      {(g) => {
        const grupos = (g.keywordGroups || []).map((grp) => ({ rotulo: grp.name || t('portal.googleAds.grupo'), valor: (grp.keywords || []).map((k) => k.keyword).filter(Boolean).join(' · ') })).filter((l) => l.valor)
        return (
          <Abas
            label={g.titulo} vazio={<p className="text-sm text-rl-muted">{t('portal.leitor.semTexto')}</p>}
            abas={[
              { id: 'doc', label: t('portal.leitor.anuncios'), conteudo: g.content && <LeituraBriefing texto={g.content} /> },
              { id: 'palavras', label: t('portal.leitor.palavras'), n: grupos.length, conteudo: grupos.length > 0 && <Linhas itens={grupos} /> },
            ]}
          />
        )
      }}
    </Leitor>
  )
}

// ─── Lab. Meta Ads ───────────────────────────────────────────────────────────
function MetaLab({ data }) {
  const { t } = useI18n()
  if (!data?.budget) return <Empty text={t('portal.metaLab.vazio')} />
  const phases = [0, 1, 2].map((i) => [t(`portal.metaLab.fases.${i}.titulo`), t(`portal.metaLab.fases.${i}.dias`), t(`portal.metaLab.fases.${i}.desc`)])
  const publico = ['remarketing', 'lookalike', 'interesses'].includes(data.audienceType) ? t(`portal.metaLab.publicos.${data.audienceType}`) : data.audienceType
  return (
    <div className="space-y-4">
      <Section title={t('portal.metaLab.titulo')}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('portal.metaLab.orcamento')} value={fmtCurrency(data.budget)} />
          <Field label={t('portal.metaLab.tipoPublico')} value={publico} />
        </div>
      </Section>
      <div className="grid md:grid-cols-3 gap-3">
        {phases.map(([titulo, d, desc]) => (
          <Section key={titulo}><p className="text-sm font-semibold text-rl-text">{titulo}</p><p className="text-2xs text-rl-muted">{d}</p><p className="text-sm text-rl-text mt-2">{desc}</p></Section>
        ))}
      </div>
    </div>
  )
}

// ─── Estratégia ──────────────────────────────────────────────────────────────
const SWOT = [['forcas', 'text-rl-green'], ['fraquezas', 'text-rl-red'], ['oportunidades', 'text-rl-blue'], ['ameacas', 'text-rl-gold']]
function Estrategia({ data }) {
  const { t } = useI18n()
  const nivel = (n) => (['baixo', 'medio', 'alto'].includes(n) ? t(`portal.estrategia.niveis.${n}`) : n)
  if (!data) return <Empty text={t('portal.estrategia.vazio')} />
  const problemas = data.problemas || []
  const swot = data.swot || {}
  const showSwot = !swot.oculto && SWOT.some(([k]) => swot[k])
  const concorrentes = data.concorrentes || []
  const riscos = data.riscos || []
  const funis = data.funis || []
  if (!problemas.length && !showSwot && !concorrentes.length && !riscos.length && !funis.length) return <Empty text={t('portal.estrategia.vazio')} />
  return (
    <div className="space-y-4">
      {problemas.length > 0 && <Section title={t('portal.estrategia.problemas')}><ol className="space-y-1.5">{problemas.map((p, i) => <li key={i} className="text-sm text-rl-text flex gap-2"><span className="text-rl-purple font-semibold">{i + 1}.</span><span>{p}</span></li>)}</ol></Section>}
      {showSwot && (
        <Section title={t('portal.estrategia.swot')}>
          <div className="grid sm:grid-cols-2 gap-3">
            {SWOT.map(([k, cls]) => swot[k] ? <div key={k} className="rounded-xl bg-rl-surface p-3"><p className={`text-2xs font-semibold ${cls} mb-1`}>{t(`portal.estrategia.${k}`)}</p><PreText text={swot[k]} /></div> : null)}
          </div>
        </Section>
      )}
      {concorrentes.length > 0 && (
        <Section title={t('portal.estrategia.concorrentes')}>
          <div className="space-y-3">
            {concorrentes.map((c, i) => (
              <div key={c.id || i} className="rounded-xl bg-rl-surface p-3">
                <p className="text-sm font-semibold text-rl-text">{c.nome || t('portal.estrategia.concorrente', { n: i + 1 })}</p>
                {c.grandePromessa && <p className="text-sm text-rl-text mt-1">{c.grandePromessa}</p>}
                <div className="flex flex-wrap gap-3 mt-1.5 text-xs">
                  {c.linkSite && <ExtLink href={c.linkSite}>{t('portal.estrategia.site')}</ExtLink>}
                  {c.linkInstagram && <ExtLink href={c.linkInstagram}>Instagram</ExtLink>}
                  {c.linkBiblioteca && <ExtLink href={c.linkBiblioteca}>{t('portal.estrategia.bibliotecaMeta')}</ExtLink>}
                  {c.linkBibliotecaGoogle && <ExtLink href={c.linkBibliotecaGoogle}>{t('portal.estrategia.bibliotecaGoogle')}</ExtLink>}
                </div>
                {c.comunicacao && <div className="mt-2"><PreText text={c.comunicacao} /></div>}
              </div>
            ))}
          </div>
        </Section>
      )}
      {riscos.length > 0 && (
        <Section title={t('portal.estrategia.riscos')}>
          <div className="space-y-2">
            {riscos.map((r, i) => (
              <div key={r.id || i} className="rounded-xl bg-rl-surface p-3 flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-sm font-medium text-rl-text">{r.problema}</p>{r.riscoGerado && <p className="text-sm text-rl-muted mt-0.5">{r.riscoGerado}</p>}{r.impacto && <p className="text-xs text-rl-muted mt-0.5">{t('portal.estrategia.impacto', { texto: r.impacto })}</p>}</div>
                {r.nivel && <Pill>{nivel(r.nivel)}</Pill>}
              </div>
            ))}
          </div>
        </Section>
      )}
      {funis.length > 0 && <Section title={t('portal.estrategia.funis')}><Chips items={funis} /></Section>}
    </div>
  )
}

// ─── NPS ─────────────────────────────────────────────────────────────────────
function npsScore(resps) {
  const scored = resps.filter((r) => typeof r.score === 'number')
  if (!scored.length) return null
  const prom = scored.filter((r) => r.score >= 9).length
  const det  = scored.filter((r) => r.score <= 6).length
  return Math.round(((prom - det) / scored.length) * 100)
}
function Nps({ data }) {
  const { t } = useI18n()
  const marcos = data || []
  const withResp = marcos.filter((m) => (m.respostas || []).length)
  if (!withResp.length) return <Empty text={t('portal.nps.vazio')} />
  return (
    <div className="space-y-4">
      {withResp.map((m) => {
        const score = npsScore(m.respostas)
        return (
          <Section key={m.id} title={m.label} subtitle={m.descricao} right={score !== null ? <div className="text-right"><p className="text-2xs uppercase tracking-wider text-rl-muted">NPS</p><p className={`text-xl font-bold ${score >= 50 ? 'text-rl-green' : score >= 0 ? 'text-rl-gold' : 'text-rl-red'}`}>{score}</p></div> : null}>
            <div className="space-y-2">
              {m.respostas.map((r) => (
                <div key={r.id} className="rounded-xl bg-rl-surface p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-rl-text">{r.name || t('portal.nps.anonimo')}</p>
                    <span className="inline-flex items-center gap-1 text-sm font-bold text-rl-text"><Star className="w-3.5 h-3.5 text-rl-gold" />{r.score}</span>
                  </div>
                  {r.q2 && <p className="text-sm text-rl-text mt-1">{r.q2}</p>}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {r.q3 && <Pill>{t('portal.nps.comunicacao', { valor: rotuloOpcaoNps(r.q3) })}</Pill>}
                    {r.q4 && <Pill>{t('portal.nps.resultados', { valor: rotuloOpcaoNps(r.q4) })}</Pill>}
                    {r.q5 && <Pill>{t('portal.nps.transparencia', { valor: rotuloOpcaoNps(r.q5) })}</Pill>}
                  </div>
                  {r.q6 && <p className="text-xs text-rl-muted mt-2">{r.q6}</p>}
                  {r.submittedAt && <p className="text-2xs text-rl-muted mt-1">{fmtDateTime(r.submittedAt)}</p>}
                </div>
              ))}
            </div>
          </Section>
        )
      })}
    </div>
  )
}

// ─── Atas ────────────────────────────────────────────────────────────────────
function Atas({ data }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.atas.vazio')} />
  const itens = list.map((a) => ({ ...a, titulo: a.title || t('portal.atas.ata'), meta: [a.meeting_date && fmtDate(a.meeting_date), (a.attendees || []).length ? t('portal.atas.participantes', { count: a.attendees.length }) : null].filter(Boolean).join(' · ') }))
  return (
    <Leitor itens={itens} label={t('compartilhamento.modulos.atas')}>
      {(a) => {
        const tpl = a.template || {}
        const actions = a.next_actions || []
        const secoes = [
          ...TEMPLATE_SECTIONS.filter((s) => tpl[s.id]).map((s) => ({ titulo: s.title, corpo: <PreText text={tpl[s.id]} /> })),
          actions.length > 0 && {
            titulo: t('portal.atas.proximasAcoes'),
            corpo: (
              <ul className="space-y-1.5">
                {actions.map((ac, i) => {
                  const area = etiquetaDaAcao(ac)
                  return (
                    <li key={ac.id || i} className={`text-sm flex items-start gap-2 ${ac.done ? 'line-through text-rl-muted' : 'text-rl-text'}`}>
                      <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${ac.done ? 'bg-rl-green' : 'bg-rl-yellow'}`} />
                      <span>{ac.title}{ac.owner && <span className="text-rl-muted"> · {ac.owner}</span>}{ac.due_date && <span className="text-rl-muted"> · {fmtDate(ac.due_date)}</span>}{area && <span className="text-rl-muted"> · {area.label}</span>}</span>
                    </li>
                  )
                })}
              </ul>
            ),
          },
          a.notes && { titulo: t('portal.atas.observacoes'), corpo: <PreText text={a.notes} /> },
        ].filter(Boolean)
        return (
          <ComIndice titulos={secoes.map((s) => s.titulo)} seletor="[data-secao]">
            <div className="space-y-7">
              {(a.attendees || []).length > 0 && <Chips items={a.attendees} />}
              {secoes.map((s, i) => <Secao key={i} titulo={s.titulo}>{s.corpo}</Secao>)}
              <RetratoAta retrato={tpl.retrato} />
              {a.recording_url && <ExtLink href={a.recording_url} className="text-xs">{t('portal.atas.gravacao')}</ExtLink>}
            </div>
          </ComIndice>
        )
      }}
    </Leitor>
  )
}

// ─── Links ───────────────────────────────────────────────────────────────────
function Links({ data }) {
  const { t } = useI18n()
  const l = data || {}
  const fixed = [['Instagram', l.instagram], ['Website', l.website], ['Google Drive', l.googleDrive]].filter(([, u]) => u)
  const outros = (l.outros || []).filter((o) => o?.url)
  if (!fixed.length && !outros.length) return <Empty text={t('portal.links.vazio')} />
  return (
    <Section title={t('portal.links.titulo')}>
      <div className="grid sm:grid-cols-2 gap-2">
        {[...fixed, ...outros.map((o) => [o.label || o.url, o.url])].map(([label, url], i) => (
          <a key={i} href={/^https?:\/\//i.test(url) ? url : `https://${url}`} target="_blank" rel="noreferrer" className="rounded-xl bg-rl-surface p-3 hover:bg-rl-bg transition-colors flex items-center gap-3">
            <ExternalLink className="w-4 h-4 text-rl-cyan shrink-0" />
            <div className="min-w-0"><p className="text-sm font-medium text-rl-text truncate">{label}</p><p className="text-2xs text-rl-muted truncate">{url}</p></div>
          </a>
        ))}
      </div>
    </Section>
  )
}

// ─── Anexos ──────────────────────────────────────────────────────────────────
function Anexos({ data, projectId, token }) {
  const { t } = useI18n()
  const list = data || []
  if (!list.length) return <Empty text={t('portal.anexos.vazio')} />
  return (
    <Section title={t('portal.anexos.titulo')}>
      <div className="divide-y divide-rl-border/60">
        {list.map((a) => (
          <div key={a.id} className="py-2.5 flex items-center gap-3">
            <FileText className="w-4 h-4 text-rl-muted shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-rl-text truncate">{a.name}</p>
              <p className="text-2xs text-rl-muted">{[fmtBytes(a.size), (a.uploaded_at || a.uploadedAt) && fmtDate(a.uploaded_at || a.uploadedAt)].filter(Boolean).join(' · ')}</p>
            </div>
            <FileButton projectId={projectId} token={token} bucket="attachments" path={a.storage_path} />
          </div>
        ))}
      </div>
    </Section>
  )
}

// ─── Interativos (usam a sessão do portal nas próprias APIs) ─────────────────
function Criativos({ projectId, token }) {
  return <CriativosTool auth={{ projectId, portal: token }} embedded />
}

// ─── Dispatcher ──────────────────────────────────────────────────────────────
const RENDERERS = {
  dados: Dados, kickoff: Kickoff, produtos: Produtos, icp: Personas, oferta: Oferta, roi: Roi,
  campaign: Campanhas, lpcentral: LPCentral, landingpage: LandingPages,
  googleads: GoogleAds, metalab: MetaLab, estrategiav2: Estrategia, resultados: PortalResultados,
  nps: Nps, atas: Atas, links: Links, anexos: Anexos, otimizacoes: PortalOtimizacoes, tarefas: PortalTarefas,
  criativos: Criativos, calls: CallsAnalise, metodologia: MetodologiaEditor, extensao: PortalExtensao,
}

// Telas que já trazem o próprio título
const COM_TITULO = new Set(['otimizacoes', 'tarefas'])

// `modules` = os dados de todos os módulos liberados (um renderizador pode ler o vizinho, ex.: os
// Resultados leem o plano da Calculadora de ROI); `dash` = linhas do dashboard, quando a chave as tem.
export default function PortalModule({ moduleId, label, data, modules, dash, project, projectId, token, level }) {
  const { t } = useI18n()
  const R = RENDERERS[moduleId]
  return (
    <div className="space-y-4">
      {!COM_TITULO.has(moduleId) && <h2 className="text-lg font-bold text-rl-text px-1">{label}</h2>}
      {R ? <R data={data} modules={modules} dash={dash} project={project} projectId={projectId} token={token} level={level} /> : <Empty text={t('portal.moduloIndisponivel')} />}
    </div>
  )
}
