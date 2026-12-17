// Edição de um bloco da tela Dados do cliente (empresa, contrato ou contexto), no lugar.
// O escopo contratado tem editor próprio (EscopoContratado) e as observações salvam sozinhas.
import { useState, useRef, useEffect } from 'react'
import { X, CheckCircle2, FileText, Plus } from 'lucide-react'
import { useI18n } from '../../i18n'
import Field from '../UI/Field'
import Tabs from '../UI/Tabs'
import { supabase, getSignedUrl, deleteFile } from '../../lib/supabase'
import {
  SEGMENTOS, EDIT_BUSINESS_TYPES, EDIT_MATURITY_OPTIONS, PLAN_TYPE_OPTIONS, BILLING_MODE_OPTIONS,
  rotuloNegocio, rotuloSegmento, rotuloMaturidade, rotuloModeloContrato, rotuloTipoPlano, rotuloCobranca, rotuloPagamento,
} from '../../lib/constants'

const CAMPOS_DO_BLOCO = {
  empresa:  ['businessType', 'companyName', 'segmento', 'cnpj', 'responsibleName', 'responsibleRole', 'otherPeople'],
  contrato: ['contractModel', 'contractPaymentType', 'contractValue', 'contractDurationMonths', 'contractDate', 'clientSince', 'planType', 'billingMode', 'raio_x_file_url', 'sla_file_url'],
  contexto: ['competitors', 'hasSalesTeam', 'digitalMaturity', 'upsellPotential', 'upsellNotes'],
}

// Lista editável de linhas (concorrentes, outras pessoas).
function Lista({ itens, render, onAdd, onRemove, rotuloAdd }) {
  const { t } = useI18n()
  return (
    <div className="space-y-2">
      {itens.map((it, i) => (
        <div key={i} className="flex gap-2 items-center">
          {render(it, i)}
          <button type="button" onClick={() => onRemove(i)} aria-label={t('comum.remover')} className="btn-ghost btn-sm shrink-0"><X className="w-4 h-4" /></button>
        </div>
      ))}
      <button type="button" onClick={onAdd} className="text-13 font-semibold text-rl-purple hover:underline inline-flex items-center gap-1"><Plus className="w-3.5 h-3.5" />{rotuloAdd}</button>
    </div>
  )
}

function Documento({ rotulo, atual, url, inputRef, onArquivo, onRemover }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-3 rounded-lg border border-rl-border px-3 py-2.5 min-w-0">
      <FileText className="w-4 h-4 text-rl-purple shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-13 font-semibold text-rl-text">{rotulo}</p>
        <p className={`text-xs truncate ${atual ? 'text-rl-subtle' : 'text-rl-muted'}`}>{atual || t('cliente.dados.nenhumArquivo')}</p>
      </div>
      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="btn-ghost btn-sm">{t('comum.abrir')}</a>}
      <button type="button" onClick={() => inputRef.current?.click()} className="btn-ghost btn-sm">{atual ? t('cliente.alterar') : t('cliente.dados.anexar')}</button>
      {atual && <button type="button" onClick={onRemover} className="btn-ghost btn-sm text-rl-red">{t('comum.remover')}</button>}
      <input ref={inputRef} type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg" className="hidden"
        onChange={(e) => { const f = e.target.files[0]; if (f) onArquivo(f) }} />
    </div>
  )
}

export default function EditarDados({ project, bloco, onSave, onCancel }) {
  const { t } = useI18n()

  const [form, setForm] = useState({
    businessType:        project.businessType        || '',
    companyName:         project.companyName         || '',
    segmento:            project.segmento            || '',
    cnpj:                project.cnpj                || '',
    responsibleName:     project.responsibleName     || '',
    responsibleRole:     project.responsibleRole     || '',
    contractModel:       project.contractModel       || '',
    contractPaymentType: project.contractPaymentType || '',
    contractValue:       project.contractValue       ?? '',
    contractDurationMonths: project.contractDurationMonths ?? '',
    contractDate:        project.contractDate        || '',
    clientSince:         project.clientSince         || '',
    planType:            project.planType            || '',
    billingMode:         project.billingMode         || '',
    competitors:         project.competitors?.length ? [...project.competitors] : [],
    hasSalesTeam:        project.hasSalesTeam        ?? null,
    digitalMaturity:     project.digitalMaturity     || '',
    otherPeople:         project.otherPeople?.length ? [...project.otherPeople] : [],
    upsellPotential:     project.upsellPotential     ?? null,
    upsellNotes:         project.upsellNotes         || '',
  })

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }))

  // ── File state ──────────────────────────────────────────────────────────────
  const raioXInputRef = useRef(null)
  const slaInputRef   = useRef(null)
  const [raioXNewFile,   setRaioXNewFile]   = useState(null)   // File para upload
  const [slaNewFile,     setSlaNewFile]     = useState(null)
  const [raioXRemoved,   setRaioXRemoved]   = useState(false)  // remover existente
  const [slaRemoved,     setSlaRemoved]     = useState(false)
  const [savingFiles,    setSavingFiles]    = useState(false)
  const [signedUrls,     setSignedUrls]     = useState({ raioX: null, sla: null })

  useEffect(() => {
    async function loadUrls() {
      const [raioX, sla] = await Promise.all([
        project.raioXFileName ? getSignedUrl('project-docs', project.raioXFileName) : null,
        project.slaFileName   ? getSignedUrl('project-docs', project.slaFileName)   : null,
      ])
      setSignedUrls({ raioX, sla })
    }
    if (project.raioXFileName || project.slaFileName) loadUrls()
  }, [project.raioXFileName, project.slaFileName])

  const currentRaioX = raioXRemoved ? null : (raioXNewFile ? raioXNewFile.name : project.raioXFileName?.split('/').pop())
  const currentSla   = slaRemoved   ? null : (slaNewFile   ? slaNewFile.name   : project.slaFileName?.split('/').pop())

  async function handleSave() {
    setSavingFiles(true)

    async function uploadDoc(file, prefix) {
      if (!file || !supabase) return null
      const ext  = file.name.split('.').pop()
      const path = `${project.id}/${prefix}.${ext}`
      const { error } = await supabase.storage.from('project-docs').upload(path, file, { upsert: true })
      if (error) { console.error('[Storage] upload:', error.message); return null }
      return path
    }

    // Raio-X
    let raioXPath = project.raioXFileName ?? null
    if (raioXRemoved) {
      if (project.raioXFileName) await deleteFile('project-docs', project.raioXFileName)
      raioXPath = null
    } else if (raioXNewFile) {
      if (project.raioXFileName) await deleteFile('project-docs', project.raioXFileName)
      raioXPath = await uploadDoc(raioXNewFile, 'raio-x')
    }

    // SLA
    let slaPath = project.slaFileName ?? null
    if (slaRemoved) {
      if (project.slaFileName) await deleteFile('project-docs', project.slaFileName)
      slaPath = null
    } else if (slaNewFile) {
      if (project.slaFileName) await deleteFile('project-docs', project.slaFileName)
      slaPath = await uploadDoc(slaNewFile, 'sla')
    }

    setSavingFiles(false)
    // Grava só os campos do bloco aberto: os outros podem ter mudado em outra aba ou bloco.
    onSave(Object.fromEntries(Object.entries({
      businessType:        form.businessType,
      companyName:         form.companyName,
      segmento:            form.segmento,
      cnpj:                form.cnpj,
      responsibleName:     form.responsibleName,
      responsibleRole:     form.responsibleRole,
      contractModel:       form.contractModel,
      contractPaymentType: form.contractPaymentType,
      contractValue:       Number(form.contractValue) || null,
      contractDurationMonths: form.contractDurationMonths ? Number(form.contractDurationMonths) : null,
      contractDate:        form.contractDate,
      clientSince:         form.clientSince,
      planType:            form.planType,
      billingMode:         form.billingMode,
      competitors:         form.competitors.filter(Boolean),
      hasSalesTeam:        form.hasSalesTeam,
      digitalMaturity:     form.digitalMaturity,
      otherPeople:         form.otherPeople.filter((p) => p.name),
      upsellPotential:     form.upsellPotential,
      upsellNotes:         form.upsellNotes,
      raio_x_file_url:     raioXPath,
      sla_file_url:        slaPath,
    }).filter(([k]) => CAMPOS_DO_BLOCO[bloco].includes(k))))
  }

  // Sim / Não como grupo de opções; null = sem resposta (nenhum ativo).
  const simNao = (campo) => (
    <Tabs label={campo} valor={form[campo] === true ? 'sim' : form[campo] === false ? 'nao' : null}
      onChange={(v) => set(campo, v === 'sim')}
      opcoes={[{ id: 'sim', label: t('comum.sim') }, { id: 'nao', label: t('comum.nao') }]} />
  )
  const escolha = (campo, opcoes, rotular) => (
    <Tabs label={campo} valor={form[campo]} onChange={(v) => set(campo, v)}
      opcoes={opcoes.map((o) => ({ id: o.value, label: rotular(o.value) }))} />
  )
  const semEmoji = (v) => String(v || '').replace(/^[^\p{L}\d]+/u, '')

  return (
    <div className="space-y-5">
      {bloco === 'empresa' && (
        <>
          <Field label={t('cliente.dados.tipoNegocio')}>{escolha('businessType', EDIT_BUSINESS_TYPES, rotuloNegocio)}</Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('cliente.dados.nomeEmpresa')} envolve><input value={form.companyName} onChange={(e) => set('companyName', e.target.value)} className="input-field" /></Field>
            <Field label={t('cliente.dados.cnpj')} envolve><input value={form.cnpj} onChange={(e) => set('cnpj', e.target.value)} placeholder="00.000.000/0000-00" className="input-field" /></Field>
            <Field label={t('cliente.dados.segmento')} envolve>
              <input value={form.segmento} onChange={(e) => set('segmento', e.target.value)} list="dados-segmentos" placeholder={t('cliente.dados.segmentoPh')} className="input-field" />
              <datalist id="dados-segmentos">{SEGMENTOS.map((s) => <option key={s} value={s}>{rotuloSegmento(s)}</option>)}</datalist>
            </Field>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('cliente.dados.responsavel')} envolve><input value={form.responsibleName} onChange={(e) => set('responsibleName', e.target.value)} className="input-field" /></Field>
            <Field label={t('cliente.dados.cargo')} envolve><input value={form.responsibleRole} onChange={(e) => set('responsibleRole', e.target.value)} className="input-field" /></Field>
          </div>
          <Field label={t('cliente.dados.outrasPessoas')}>
            <Lista
              itens={form.otherPeople}
              rotuloAdd={t('cliente.dados.adicionarPessoa')}
              onAdd={() => set('otherPeople', [...form.otherPeople, { name: '', role: '' }])}
              onRemove={(i) => set('otherPeople', form.otherPeople.filter((_, idx) => idx !== i))}
              render={(p, i) => (
                <>
                  <input value={p.name} aria-label={t('cliente.dados.nome')} placeholder={t('cliente.dados.nome')} className="input-field flex-1 min-w-0"
                    onChange={(e) => { const n = [...form.otherPeople]; n[i] = { ...n[i], name: e.target.value }; set('otherPeople', n) }} />
                  <input value={p.role || ''} aria-label={t('cliente.dados.cargo')} placeholder={t('cliente.dados.cargo')} className="input-field flex-1 min-w-0"
                    onChange={(e) => { const n = [...form.otherPeople]; n[i] = { ...n[i], role: e.target.value }; set('otherPeople', n) }} />
                </>
              )}
            />
          </Field>
        </>
      )}

      {bloco === 'contrato' && (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <Field label={t('cliente.dados.modeloContratacao')}>
              {escolha('contractModel', [{ value: 'aceleracao' }, { value: 'assessoria' }], (v) => semEmoji(rotuloModeloContrato(v)))}
            </Field>
            <Field label={t('cliente.dados.programaOuPlanoCampo')}>{escolha('planType', PLAN_TYPE_OPTIONS, rotuloTipoPlano)}</Field>
            <Field label={t('cliente.dados.prePos')}>{escolha('billingMode', BILLING_MODE_OPTIONS, rotuloCobranca)}</Field>
            {form.contractModel === 'aceleracao' && (
              <Field label={t('cliente.dados.tipoPagamento')}>{escolha('contractPaymentType', [{ value: 'unico' }, { value: 'mensal' }], rotuloPagamento)}</Field>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label={form.contractModel === 'aceleracao' ? t('cliente.dados.valorContratoRs') : t('cliente.dados.valorMensalRs')} envolve>
              <input type="number" min="0" value={form.contractValue} onChange={(e) => set('contractValue', e.target.value)} placeholder="0" className="input-field" />
            </Field>
            {form.contractModel === 'aceleracao' && (
              <Field label={t('cliente.dados.duracaoPrograma')} envolve>
                <input type="number" min="1" step="1" value={form.contractDurationMonths} onChange={(e) => set('contractDurationMonths', e.target.value)} placeholder="3" className="input-field" />
              </Field>
            )}
            <Field label={t('cliente.dados.dataAssinatura')} envolve>
              <input type="date" value={form.contractDate} onChange={(e) => set('contractDate', e.target.value)} className="input-field" />
            </Field>
            <Field label={t('dadosCliente.clienteDesde')} envolve>
              <input type="date" value={form.clientSince} onChange={(e) => set('clientSince', e.target.value)} className="input-field" />
            </Field>
          </div>
          <p className="text-xs text-rl-muted -mt-2">{t('cliente.dados.clienteDesdeDica')}</p>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <Documento rotulo={t('cliente.dados.raioXCliente')} atual={currentRaioX} url={!raioXRemoved && !raioXNewFile ? signedUrls.raioX : null}
              inputRef={raioXInputRef} onArquivo={(f) => { setRaioXNewFile(f); setRaioXRemoved(false) }} onRemover={() => { setRaioXRemoved(true); setRaioXNewFile(null) }} />
            <Documento rotulo={t('cliente.dados.slaPassagem')} atual={currentSla} url={!slaRemoved && !slaNewFile ? signedUrls.sla : null}
              inputRef={slaInputRef} onArquivo={(f) => { setSlaNewFile(f); setSlaRemoved(false) }} onRemover={() => { setSlaRemoved(true); setSlaNewFile(null) }} />
          </div>
        </>
      )}

      {bloco === 'contexto' && (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <Field label={t('cliente.dados.timeVendasInterno')}>{simNao('hasSalesTeam')}</Field>
            <Field label={t('cliente.dados.potencialUpsell')}>{simNao('upsellPotential')}</Field>
            <Field label={t('cliente.dados.maturidadeDigital')} envolve className="min-w-[240px]">
              <select value={form.digitalMaturity} onChange={(e) => set('digitalMaturity', e.target.value)} className="input-field">
                <option value="">—</option>
                {EDIT_MATURITY_OPTIONS.map((m) => <option key={m.value} value={m.value}>{rotuloMaturidade(m.value)}</option>)}
              </select>
            </Field>
          </div>
          {form.upsellPotential === true && (
            <Field label={t('cliente.dados.obsUpsell')} envolve>
              <textarea value={form.upsellNotes} onChange={(e) => set('upsellNotes', e.target.value)} rows={2} className="input-field resize-none" placeholder={t('cliente.dados.upsellPh')} />
            </Field>
          )}
          <Field label={t('dadosCliente.concorrentes')}>
            <Lista
              itens={form.competitors}
              rotuloAdd={t('cliente.dados.adicionarConcorrente')}
              onAdd={() => set('competitors', [...form.competitors, ''])}
              onRemove={(i) => set('competitors', form.competitors.filter((_, idx) => idx !== i))}
              render={(c, i) => (
                <input value={c} aria-label={t('cliente.dados.nomeConcorrente')} placeholder={t('cliente.dados.nomeConcorrente')} className="input-field flex-1 min-w-0"
                  onChange={(e) => { const n = [...form.competitors]; n[i] = e.target.value; set('competitors', n) }} />
              )}
            />
          </Field>
        </>
      )}

      <div className="flex justify-end gap-2 pt-4 border-t border-rl-border">
        <button type="button" onClick={onCancel} className="btn-ghost" disabled={savingFiles}>{t('comum.cancelar')}</button>
        <button type="button" onClick={handleSave} className="btn-primary" disabled={savingFiles}>
          <CheckCircle2 className="w-4 h-4" />
          {savingFiles ? t('comum.salvando') : t('comum.salvar')}
        </button>
      </div>
    </div>
  )
}
