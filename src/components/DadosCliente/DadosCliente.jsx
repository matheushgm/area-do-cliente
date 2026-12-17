// Cliente › Cadastro › Dados do cliente (redesign de 17/12/2026, pedido do Matheus).
// Ordem: escopo contratado, contrato (com Raio-X e SLA), empresa e contatos, contexto
// comercial e observações; na lateral, o que falta no cadastro e o formulário do cliente.
// Cada bloco se edita no lugar (EditarDados com `bloco`); o escopo tem editor próprio.
import { useState, useEffect, useMemo } from 'react'
import { Pencil, FileDown, FileText, Link2, Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n'
import { getSignedUrl } from '../../lib/supabase'
import { canaisDasContas, canaisPorConta } from '../../hooks/useDashboardData'
import {
  SERVICES_CONFIG, rotuloNegocio, rotuloSegmento, rotuloMaturidade, rotuloModeloContrato,
  rotuloTipoPlano, rotuloCobranca, rotuloPagamento, rotuloServico,
} from '../../lib/constants'
import { fmtCurrency, accelerationMonths } from '../../lib/utils'
import { contasPorCanal, pendenciasDoCadastro } from '../../lib/escopoContratado'
import { exportarDadosPDF } from './dadosPDF'
import { ObservacoesEditor } from '../UI/ObservacoesCampo'
import Pill from '../UI/Pill'
import EscopoContratado from './EscopoContratado'
import EditarDados from './EditarDados'

function Bloco({ titulo, onEditar, editando, children }) {
  const { t } = useI18n()
  return (
    <section className="glass-card p-5 min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="text-base font-semibold text-rl-text">{titulo}</h2>
        {!editando && (
          <button type="button" onClick={onEditar} className="btn-ghost btn-sm"><Pencil className="w-3.5 h-3.5" />{t('comum.editar')}</button>
        )}
      </div>
      {children}
    </section>
  )
}

// Campo vazio não some: vira "+ Adicionar", que abre o bloco.
function Campo({ label, valor, nota, onAdicionar }) {
  const { t } = useI18n()
  return (
    <div className="min-w-0">
      <p className="text-xs text-rl-muted mb-0.5">{label}</p>
      {valor
        ? <p className="text-sm font-semibold text-rl-text break-words">{valor}</p>
        : <button type="button" onClick={onAdicionar} className="text-13 font-semibold text-rl-purple hover:underline">+ {t('dadosCliente.adicionar')}</button>}
      {valor && nota && <p className="text-xs text-rl-muted">{nota}</p>}
    </div>
  )
}

const Grade = ({ children }) => <div className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-x-6 gap-y-4">{children}</div>

const fmtData = (iso, locale) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString(locale) : null)
// O rótulo do modelo vem com emoji na frente ("📅 Assessoria Mensal").
const semEmoji = (v) => (v ? String(v).replace(/^[^\p{L}\d]+/u, '') : v)
const simNao = (v, t) => (v === true ? t('comum.sim') : v === false ? t('comum.nao') : null)

export default function DadosCliente({ project, dash, onSave, onIrPara, showToast }) {
  const { updateProject } = useApp()
  const { t, locale } = useI18n()
  const [editando, setEditando] = useState(null) // 'empresa' | 'contrato' | 'contexto'
  const [linkCopiado, setLinkCopiado] = useState(false)
  const [docs, setDocs] = useState({ raioX: null, sla: null })

  // Observações: estado local semeado por cliente (reseta ao trocar de projeto), para não
  // sobrescrever o que a pessoa digita quando o realtime devolve a própria gravação.
  const [observacoes, setObservacoes] = useState(project.observacoes || '')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setObservacoes(project.observacoes || ''); setEditando(null) }, [project.id])

  useEffect(() => {
    let vivo = true
    Promise.all([
      project.raioXFileName ? getSignedUrl('project-docs', project.raioXFileName) : null,
      project.slaFileName ? getSignedUrl('project-docs', project.slaFileName) : null,
    ]).then(([raioX, sla]) => { if (vivo) setDocs({ raioX, sla }) })
    return () => { vivo = false }
  }, [project.raioXFileName, project.slaFileName])

  // Contas de anúncio do projeto por canal. O canal vem do dash quando já carregado (seção
  // Tráfego, /dev/hub); senão, 1 linha por conta e canal no dash_daily. null = lendo.
  const nomesContas = useMemo(() => Object.entries(dash?.accounts || {})
    .filter(([, a]) => a.projectId === project.id && !a.hidden).map(([n]) => n).sort(), [dash?.accounts, project.id])
  const [canais, setCanais] = useState(null)
  const chaveContas = nomesContas.join('|')
  useEffect(() => {
    if (!dash || dash.loading) return
    const conhecidos = dash.accountChannels || {}
    const faltam = nomesContas.filter((n) => !conhecidos[n])
    if (!faltam.length) { setCanais(conhecidos); return }
    let vivo = true
    canaisDasContas(faltam)
      .then((r) => { if (vivo) setCanais({ ...conhecidos, ...canaisPorConta(r.data) }) })
      .catch(() => { if (vivo) setCanais(conhecidos) })
    return () => { vivo = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveContas, dash?.loading])
  const contas = canais ? contasPorCanal(dash.accounts, canais, project.id) : null
  const pend = pendenciasDoCadastro(project, SERVICES_CONFIG, contas)

  function mudarObservacoes(e) {
    setObservacoes(e.target.value)
    updateProject(project.id, { observacoes: e.target.value }) // local na hora, Supabase com debounce
  }

  function copiarLink() {
    let token = project.clientShareToken
    if (!token) {
      token = crypto.randomUUID()
      updateProject(project.id, { clientShareToken: token })
    }
    navigator.clipboard.writeText(`${window.location.origin}/client/${token}`)
    setLinkCopiado(true)
    setTimeout(() => setLinkCopiado(false), 2500)
  }

  function irParaPendencia(p) {
    if (p.chave === 'conta') return onIrPara('links')
    if (p.bloco === 'escopo') return document.getElementById('dados-escopo')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    setEditando(p.bloco)
  }

  const formulario = (bloco) => editando === bloco && (
    <EditarDados project={project} bloco={bloco} onSave={(d) => { onSave(d); setEditando(null) }} onCancel={() => setEditando(null)} />
  )
  const abrir = (bloco) => () => setEditando(bloco)

  const aceleracao = project.contractModel === 'aceleracao'
  const pessoas = [
    ...(project.responsibleName ? [{ name: project.responsibleName, role: project.responsibleRole, principal: true }] : []),
    ...(project.otherPeople || []).filter((p) => p.name),
  ]
  const concorrentes = (project.competitors || []).filter(Boolean)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-rl-subtle">{t('dadosCliente.intro')}</p>
        <button type="button" onClick={() => exportarDadosPDF(project, contas)} className="btn-secondary btn-sm"><FileDown className="w-4 h-4" />{t('cliente.dados.exportarPdf')}</button>
      </div>

      <div className="flex flex-wrap gap-5 items-start">
        <div className="flex-[999_1_560px] min-w-0 space-y-5">
          <div id="dados-escopo" className="scroll-mt-4">
            <EscopoContratado project={project} contas={contas} onIrPara={onIrPara}
              onSalvar={(d) => { updateProject(project.id, d); showToast(t('cliente.toast.entregaveisAtualizados')) }} />
          </div>

          <Bloco titulo={t('dadosCliente.blocos.contrato')} onEditar={abrir('contrato')} editando={editando === 'contrato'}>
            {formulario('contrato') || (
              <>
                <Grade>
                  <Campo label={t('cliente.dados.modelo')} valor={semEmoji(rotuloModeloContrato(project.contractModel))} onAdicionar={abrir('contrato')} />
                  <Campo label={aceleracao ? t('cliente.dados.valorContrato') : t('cliente.dados.valorMensal')}
                    valor={project.contractValue ? fmtCurrency(project.contractValue) : null} onAdicionar={abrir('contrato')} />
                  <Campo label={t('cliente.dados.prePos')} valor={rotuloCobranca(project.billingMode)} onAdicionar={abrir('contrato')} />
                  <Campo label={t('cliente.dados.programaOuPlanoCampo')} valor={rotuloTipoPlano(project.planType)} onAdicionar={abrir('contrato')} />
                  {aceleracao && <Campo label={t('cliente.dados.tipoPagamento')} valor={rotuloPagamento(project.contractPaymentType)} onAdicionar={abrir('contrato')} />}
                  {aceleracao && <Campo label={t('cliente.dados.duracao')} valor={t('cliente.dados.meses', { count: accelerationMonths(project) })} />}
                  <Campo label={t('cliente.dados.dataAssinatura')} valor={fmtData(project.contractDate, locale)} onAdicionar={abrir('contrato')} />
                  {project.clientSince && project.clientSince !== project.contractDate && (
                    <Campo label={t('dadosCliente.clienteDesde')} valor={fmtData(project.clientSince, locale)} nota={t('dadosCliente.renovacao')} />
                  )}
                </Grade>
                <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-rl-border">
                  {[
                    { chave: 'raioX', label: t('cliente.dados.raioXCliente'), path: project.raioXFileName },
                    { chave: 'sla', label: t('cliente.dados.slaPassagem'), path: project.slaFileName },
                  ].map((d) => d.path ? (
                    <div key={d.chave} className="flex items-center gap-2 rounded-lg border border-rl-border px-3 py-2 min-w-0">
                      <FileText className="w-4 h-4 text-rl-purple shrink-0" />
                      <span className="text-13 text-rl-text truncate" title={d.path.split('/').pop()}>{d.label}</span>
                      {docs[d.chave] && <a href={docs[d.chave]} target="_blank" rel="noopener noreferrer" className="text-13 font-semibold text-rl-purple hover:underline">{t('comum.abrir')}</a>}
                    </div>
                  ) : (
                    <div key={d.chave} className="flex items-center gap-2 rounded-lg border border-dashed border-rl-border px-3 py-2">
                      <span className="text-13 text-rl-muted">{d.label}</span>
                      <button type="button" onClick={abrir('contrato')} className="text-13 font-semibold text-rl-purple hover:underline">{t('cliente.dados.anexar')}</button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Bloco>

          <Bloco titulo={t('dadosCliente.blocos.empresa')} onEditar={abrir('empresa')} editando={editando === 'empresa'}>
            {formulario('empresa') || (
              <>
                <Grade>
                  <Campo label={t('cliente.dados.tipoNegocio')} valor={rotuloNegocio(project.businessType)} onAdicionar={abrir('empresa')} />
                  <Campo label={t('cliente.dados.segmento')} valor={rotuloSegmento(project.segmento)} onAdicionar={abrir('empresa')} />
                  <Campo label={t('cliente.dados.cnpj')} valor={project.cnpj} onAdicionar={abrir('empresa')} />
                </Grade>
                <div className="mt-4 pt-4 border-t border-rl-border">
                  <p className="text-2xs font-semibold uppercase tracking-wider text-rl-muted mb-2">{t('dadosCliente.pessoas')}</p>
                  {pessoas.map((p, i) => (
                    <div key={i} className="flex items-center gap-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-rl-text">{p.name}</p>
                        {p.role && <p className="text-xs text-rl-muted">{p.role}</p>}
                      </div>
                      {p.principal && <Pill cor="purple">{t('cliente.dados.responsavel')}</Pill>}
                    </div>
                  ))}
                  <button type="button" onClick={abrir('empresa')} className="text-13 font-semibold text-rl-purple hover:underline mt-1">+ {t('cliente.dados.adicionarPessoa')}</button>
                </div>
              </>
            )}
          </Bloco>

          <Bloco titulo={t('dadosCliente.blocos.contexto')} onEditar={abrir('contexto')} editando={editando === 'contexto'}>
            {formulario('contexto') || (
              <>
                <Grade>
                  <Campo label={t('cliente.dados.timeVendasInterno')} valor={simNao(project.hasSalesTeam, t)} onAdicionar={abrir('contexto')} />
                  <Campo label={t('cliente.dados.maturidadeDigital')} valor={rotuloMaturidade(project.digitalMaturity)} onAdicionar={abrir('contexto')} />
                  <Campo label={t('cliente.dados.potencialUpsell')} valor={simNao(project.upsellPotential, t)} nota={project.upsellPotential ? project.upsellNotes : null} onAdicionar={abrir('contexto')} />
                </Grade>
                <div className="mt-4">
                  <p className="text-xs text-rl-muted mb-1.5">{t('dadosCliente.concorrentes')}</p>
                  <div className="flex flex-wrap gap-2 items-center">
                    {concorrentes.map((c, i) => <Pill key={i}>{c}</Pill>)}
                    <button type="button" onClick={abrir('contexto')} className="text-13 font-semibold text-rl-purple hover:underline">+ {t('cliente.dados.adicionarConcorrente')}</button>
                  </div>
                </div>
              </>
            )}
          </Bloco>

          <section className="glass-card p-5">
            <div className="flex items-baseline justify-between gap-3 mb-3">
              <h2 className="text-base font-semibold text-rl-text">{t('cliente.dados.observacoes')}</h2>
              <span className="text-xs text-rl-muted">{t('dadosCliente.salvasSozinhas')}</span>
            </div>
            <ObservacoesEditor value={observacoes} onChange={mudarObservacoes} rows={10} placeholder={t('cliente.dados.observacoesInlinePh')} />
          </section>
        </div>

        <aside className="flex-[1_1_280px] min-w-0 space-y-5">
          <section className="glass-card p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-rl-text">{t('dadosCliente.cadastro.titulo')}</h2>
              <span className="text-13 font-semibold text-rl-subtle tabular-nums">{t('dadosCliente.cadastro.de', { feitos: pend.feitos, total: pend.total })}</span>
            </div>
            <div className="h-1.5 rounded-full bg-rl-surface mt-3 overflow-hidden" role="progressbar" aria-valuenow={pend.feitos} aria-valuemin={0} aria-valuemax={pend.total}>
              <div className="h-full rounded-full bg-rl-green" style={{ width: `${(pend.feitos / pend.total) * 100}%` }} />
            </div>
            {pend.faltando.length > 0 ? (
              <>
                <p className="text-xs text-rl-muted mt-4 mb-2">{t('dadosCliente.cadastro.falta')}</p>
                <ul className="space-y-1.5">
                  {pend.faltando.map((p) => (
                    <li key={p.chave + (p.servico || '')}>
                      <button type="button" onClick={() => irParaPendencia(p)} className="text-13 text-left text-rl-purple hover:underline">
                        {t(`dadosCliente.pendencia.${p.chave}`, { servico: p.servico ? rotuloServico(p.servico) : '' })}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-13 text-rl-green mt-3">{t('dadosCliente.cadastro.completo')}</p>
            )}
          </section>

          <section className="glass-card p-5">
            <h2 className="text-base font-semibold text-rl-text">{t('dadosCliente.formulario.titulo')}</h2>
            <p className="text-13 text-rl-subtle mt-1 mb-3">{t('dadosCliente.formulario.texto')}</p>
            <button type="button" onClick={copiarLink} className="btn-secondary btn-sm">
              {linkCopiado ? <Check className="w-4 h-4 text-rl-green" /> : <Link2 className="w-4 h-4" />}
              {linkCopiado ? t('cliente.dados.linkCopiado') : t('dadosCliente.formulario.copiar')}
            </button>
          </section>
        </aside>
      </div>
    </div>
  )
}
