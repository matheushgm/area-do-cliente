// Corpo do painel lateral de uma tarefa (mesmo lugar e linguagem do painel
// de atividade do módulo Atividades): título, propriedades, descrição em
// markdown, subtarefas, checklists, anexos e a atividade (comentários).
// O container e o header ficam na página.
import { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import MarkdownView from '../Editor/MarkdownView'
import MarkdownEditor from '../Editor/MarkdownEditor'
import { X, Trash2, Plus, Check, Square, CheckSquare, Paperclip, Send, Loader2, CornerDownRight, CloudUpload, ChevronDown } from 'lucide-react'
import { supabase, uploadFile, deleteFile } from '../../lib/supabase'
import AnexoPreview from '../UI/AnexoPreview'
import { tipoDoAnexo, nomeDoAnexo } from '../../lib/anexos'
import { LIMITE_ANEXO_BYTES, LIMITE_ANEXO_MB } from '../../lib/anexosLimite'
import {
  ordenarSubtarefas, fmtDataHora, fmtDataNumerica, descricaoVazia, novoId, progressoChecklists, corDaPessoa, iniciais, DEPARTAMENTOS, rotuloDepartamento,
} from '../../lib/tarefas'
import { useI18n } from '../../i18n'
import {
  StatusCampo, StatusIcon, ResponsavelCampo, DataCampo, limitesInicio, limitesVencimento, propsRecorrencia, PrioridadeCampo, TipoTarefaCampo, DificuldadeCampo, EstimativaCampo, AdicionarInline,
  Avatar, Avatares, Popover, ListasBusca, FOCO,
} from './Campos'
import { TimerTarefa } from './TimerTarefa'
import { Secao } from './SecoesTarefa'
import SubtarefasTabela from './SubtarefasTabela'
import { RelacoesSecao, HistoricoSecao } from './TarefaExtras'
import { useConfirmar } from './Confirmacao'
import { extrairMencoes } from '../../lib/pessoas'
import { destacarMencoes } from '../../lib/mencoes'
import { urlDaImagem, altDaImagem } from '../../lib/imagensTexto'
import { apiFetch } from '../../lib/api'

const BUCKET = 'task-attachments'

function fmtBytes(n) {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${Math.round(n / 1024)} KB`
  return `${(n / 1048576).toFixed(1)} MB`
}

export function Propriedade({ label, children, topo = false }) {
  return (
    <div className={`flex ${topo ? 'items-start' : 'items-center'} min-h-[26px] gap-2`}>
      <dt className={`w-24 shrink-0 text-xs text-ln-t3 ${topo ? 'leading-7' : ''}`}>{label}</dt>
      <dd className="min-w-0 flex-1 flex items-center gap-1.5 text-xs text-ln-t2">{children}</dd>
    </div>
  )
}

function Vazio({ children }) {
  const { t } = useI18n()
  return <span className="text-ln-t4">{children ?? t('tarefaCampos.naoInformado')}</span>
}

/** `compacto`: uma linha só (o primeiro departamento e "+N"), para célula de lista. */
export function DepartamentoCampo({ valor = [], onChange, compacto = false, render = null }) {
  useI18n() // rotuloDepartamento lê o idioma na hora; o hook redesenha na troca
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const sel = new Set(valor)
  const chip = (d) => <span key={d} className="inline-flex items-center h-6 px-2 rounded-full ring-1 ring-inset ring-ln-line text-xs text-ln-t3 whitespace-nowrap min-w-0 truncate">{rotuloDepartamento(d)}</span>
  return (
    <>
      <button ref={ref} type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v) }} title={valor.map(rotuloDepartamento).join(', ') || undefined}
        className={`${compacto ? 'flex flex-nowrap items-center gap-1 min-w-0 max-w-full overflow-hidden' : 'flex flex-wrap gap-1'} text-left rounded-md ${FOCO}`}>
        {render || (!valor.length ? <Vazio>{compacto ? '–' : undefined}</Vazio>
          : compacto ? (<>{chip(valor[0])}{valor.length > 1 && <span className="text-xs text-ln-t4 tabular shrink-0">+{valor.length - 1}</span>}</>)
            : valor.map(chip))}
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={230}>
        <div className="p-1">
          {DEPARTAMENTOS.map((d) => (
            <button key={d} type="button" onClick={() => onChange(sel.has(d) ? valor.filter((x) => x !== d) : [...valor, d])} className="w-full flex items-center gap-2 h-8 px-2.5 rounded-md text-13 text-ln-t2 hover:bg-ln-ink/5">
              {sel.has(d) ? <CheckSquare className="w-3.5 h-3.5 text-ln-accent" /> : <Square className="w-3.5 h-3.5 text-ln-t4" />}
              {rotuloDepartamento(d)}
            </button>
          ))}
        </div>
      </Popover>
    </>
  )
}

// Rascunho da descrição no navegador: se a aba fecha ou o navegador trava no
// meio da edição, o texto volta na próxima vez que a tarefa abrir.
const RASCUNHO_PREFIXO = 'vt.descricao.rascunho:'
const RASCUNHO_VALIDADE_MS = 14 * 24 * 60 * 60 * 1000
const normDesc = (s) => (s || '').trim()
function lerRascunho(id) {
  if (!id) return null
  try {
    const r = JSON.parse(localStorage.getItem(RASCUNHO_PREFIXO + id) || 'null')
    if (!r || typeof r.txt !== 'string' || Date.now() - (r.em || 0) > RASCUNHO_VALIDADE_MS) return null
    return r.txt
  } catch {
    return null
  }
}
function gravarRascunho(id, txt) {
  if (!id) return
  try { localStorage.setItem(RASCUNHO_PREFIXO + id, JSON.stringify({ txt, em: Date.now() })) } catch { /* sem localStorage: segue sem rascunho */ }
}
function apagarRascunho(id) {
  if (!id) return
  try { localStorage.removeItem(RASCUNHO_PREFIXO + id) } catch { /* sem localStorage */ }
}

// Envia a descrição se mudou desde o valor salvo e desde o último envio (`enviado`
// é um ref). Gravou: o rascunho local deste texto sai na hora (senão sobraria até a
// tarefa abrir de novo e poderia voltar por cima de uma edição de outra pessoa).
function enviarDescricao({ texto, valor, onSalvar, enviado, rascunhoId }) {
  const novo = normDesc(texto)
  if (novo === normDesc(valor) || novo === enviado.current) return false
  enviado.current = novo
  Promise.resolve(onSalvar(novo || null)).then((r) => {
    if (!r?.error && normDesc(lerRascunho(rascunhoId)) === novo) apagarRascunho(rascunhoId)
  }, () => {})
  return true
}

// A descrição salva no botão, no ⌘/Ctrl+Enter, no Esc, ao sair do campo e ao
// fechar/trocar de tarefa. Antes só salvava no botão, e quem fechava o painel
// perdia o texto sem aviso. `rascunhoId` (id da tarefa) liga o rascunho local.
export function Descricao({ valor, onSalvar, rascunhoId = null, onImagem = null }) {
  const { t } = useI18n()
  const [inicial] = useState(() => {
    const r = lerRascunho(rascunhoId)
    if (r == null) return null
    if (normDesc(r) === normDesc(valor)) { apagarRascunho(rascunhoId); return null }
    return r
  })
  const [editando, setEditando] = useState(inicial != null)
  const [txt, setTxt] = useState(inicial ?? '')
  const [recuperado, setRecuperado] = useState(inicial != null)
  const atual = useRef({})
  const encerrou = useRef(false) // salvar/cancelar já fecharam o editor: o blur da remoção não salva de novo
  useEffect(() => { atual.current = { editando, texto: txt, valor, onSalvar, rascunhoId } }) // último estado, para a saída da tela

  // último texto enviado: Esc e Cmd+Enter também tiram o foco do editor, e o
  // blur + o atalho no mesmo evento mandariam o mesmo texto duas vezes
  const enviado = useRef(null)
  useEffect(() => { enviado.current = null }, [valor])
  // grava o que mudou; devolve false se não havia nada novo
  const persistir = () => enviarDescricao({ texto: txt, valor, onSalvar, enviado, rascunhoId })

  // o rascunho sai quando o valor salvo já é o texto dele
  useEffect(() => {
    const r = lerRascunho(rascunhoId)
    if (r != null && normDesc(r) === normDesc(valor)) apagarRascunho(rascunhoId)
  }, [valor, rascunhoId])

  // fechou o painel ou trocou de tarefa no meio da edição: salva. O salvar vai
  // num setTimeout que a remontagem cancela (o StrictMode desmonta e remonta de
  // mentira no dev), então só dispara quando a descrição sai da tela de verdade.
  const saidaPendente = useRef(null)
  useEffect(() => {
    clearTimeout(saidaPendente.current)
    return () => {
      const a = atual.current
      if (!a.editando) return
      saidaPendente.current = setTimeout(() => enviarDescricao({ ...a, enviado }), 0)
    }
  }, [])

  // recarregar/fechar a aba com texto pendente: tenta salvar e o navegador avisa
  useEffect(() => {
    if (!editando) return undefined
    const aoSair = (e) => {
      const a = atual.current
      if (normDesc(a.texto) === normDesc(a.valor)) return
      enviarDescricao({ ...a, enviado })
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', aoSair)
    return () => window.removeEventListener('beforeunload', aoSair)
  }, [editando])

  const abrir = () => { encerrou.current = false; setTxt(valor || ''); setEditando(true) }
  function mudar(v) {
    setTxt(v)
    gravarRascunho(rascunhoId, v)
  }
  function salvar() {
    encerrou.current = true
    setEditando(false)
    setRecuperado(false)
    if (normDesc(txt) === normDesc(valor)) apagarRascunho(rascunhoId) // nada pendente
    else persistir() // o rascunho só sai quando o valor salvo chegar (efeito acima)
  }
  function cancelar() {
    encerrou.current = true
    setEditando(false)
    setRecuperado(false)
    apagarRascunho(rascunhoId)
  }
  const semRoubarFoco = (e) => e.preventDefault() // o clique não tira o foco do editor (não dispara o salvar do onBlur)

  if (editando) {
    return (
      <div
        onBlur={(e) => { if (encerrou.current || e.currentTarget.contains(e.relatedTarget)) return; if (persistir()) setRecuperado(false) }}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); salvar() } if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); salvar() } }}
      >
        {recuperado && (
          <p className="mb-2 text-xs text-ln-t3 flex items-center gap-2">
            <span>{t('tarefaPainel.rascunhoRecuperado')}</span>
            <button type="button" onMouseDown={semRoubarFoco} onClick={cancelar} className="underline underline-offset-2 hover:text-ln-t2">{t('tarefaPainel.descartarRascunho')}</button>
          </p>
        )}
        <MarkdownEditor
          value={txt}
          onChange={mudar}
          minHeight={140}
          autoFocus
          placeholder={t('tarefaPainel.descricaoPlaceholder')}
          className="md-editor--13 text-ln-t2"
          onImagem={onImagem}
        />
        <div className="flex items-center gap-2 mt-2">
          <button type="button" onMouseDown={semRoubarFoco} onClick={salvar} className="ln-primary">{t('comum.salvar')}</button>
          <button type="button" onMouseDown={semRoubarFoco} onClick={cancelar} className="ln-pill">{t('comum.cancelar')}</button>
          <span className="text-2xs text-ln-t4 ml-auto flex items-center gap-1"><kbd className="ln-kbd">⌘</kbd><span>/</span><kbd className="ln-kbd">Ctrl</kbd>+<kbd className="ln-kbd">Enter</kbd> {t('tarefaPainel.atalhoSalva')} · {t('tarefaPainel.salvaAoSair')}</span>
        </div>
      </div>
    )
  }
  return (
    <div role="button" tabIndex={0} onClick={abrir} onKeyDown={(e) => { if (e.key === 'Enter') abrir() }} className={`min-h-[44px] -mx-2 px-2 py-1.5 rounded-lg cursor-text transition-colors duration-150 hover:bg-ln-ink/[0.03] ${FOCO}`}>
      {descricaoVazia(valor)
        ? <p className="text-sm text-ln-t4">{t('tarefaPainel.semDescricao')}</p>
        : <MarkdownView content={valor} className="md-prose--13 text-ln-t2" />}
    </div>
  )
}

export function Checklists({ checklists = [], onChange }) {
  const { t } = useI18n()
  const [novaLista, setNovaLista] = useState(false)
  const [novoItemEm, setNovoItemEm] = useState(null)
  const set = (next) => onChange(next)
  const toggleItem = (cid, iid) => set(checklists.map((c) => c.id !== cid ? c : { ...c, itens: (c.itens || []).map((i) => i.id === iid ? { ...i, feito: !i.feito } : i) }))
  const addItem = (cid, nome) => set(checklists.map((c) => c.id !== cid ? c : { ...c, itens: [...(c.itens || []), { id: novoId(), nome, feito: false }] }))
  const delItem = (cid, iid) => set(checklists.map((c) => c.id !== cid ? c : { ...c, itens: (c.itens || []).filter((i) => i.id !== iid) }))
  const delLista = (cid) => set(checklists.filter((c) => c.id !== cid))
  return (
    <div className="flex flex-col gap-3">
      {checklists.map((c) => {
        const p = progressoChecklists([c])
        return (
          <div key={c.id} className="group/cl">
            <div className="flex items-center gap-2 h-6">
              <span className="text-xs font-medium text-ln-t2">{c.nome || t('tarefaPainel.checklist')}</span>
              <span className="text-2xs text-ln-t4 tabular">{p.feitos}/{p.total}</span>
              <button type="button" onClick={() => delLista(c.id)} className="ln-iconbtn !w-6 !h-6 ml-auto opacity-0 group-hover/cl:opacity-100 focus-visible:opacity-100 hover:!text-ln-red" title={t('tarefaPainel.excluirChecklist')} aria-label={t('tarefaPainel.excluirChecklist')}><Trash2 className="w-3 h-3" /></button>
            </div>
            <ul>
              {(c.itens || []).map((i) => (
                <li key={i.id} className="group/ci flex items-center gap-2 h-7 -mx-1 px-1 rounded-md hover:bg-ln-ink/[0.03]">
                  <button type="button" onClick={() => toggleItem(c.id, i.id)} className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 transition-colors ${i.feito ? 'bg-ln-green border-ln-green text-white' : 'border-ln-t4/60'} ${FOCO}`} aria-label={i.feito ? t('tarefaPainel.desmarcar') : t('tarefaPainel.marcar')}>{i.feito && <Check className="w-2.5 h-2.5" />}</button>
                  <span className={`text-13 flex-1 min-w-0 truncate ${i.feito ? 'line-through text-ln-t4' : 'text-ln-t2'}`}>{i.nome}</span>
                  <button type="button" onClick={() => delItem(c.id, i.id)} className="ln-iconbtn !w-5 !h-5 opacity-0 group-hover/ci:opacity-100 focus-visible:opacity-100" aria-label={t('tarefaPainel.removerItem')}><X className="w-3 h-3" /></button>
                </li>
              ))}
            </ul>
            {novoItemEm === c.id ? (
              <div className="pt-1"><AdicionarInline autoFocus placeholder={t('tarefaPainel.novoItem')} onCriar={async (nome) => addItem(c.id, nome)} /></div>
            ) : (
              <button type="button" onClick={() => setNovoItemEm(c.id)} className={`flex items-center gap-1 h-6 px-1 -mx-1 rounded-md text-xs text-ln-t4 hover:text-ln-t2 ${FOCO}`}><Plus className="w-3 h-3" /> {t('tarefaPainel.novoItem')}</button>
            )}
          </div>
        )
      })}
      {novaLista ? (
        <AdicionarInline autoFocus placeholder={t('tarefaPainel.nomeChecklist')} onCriar={async (nome) => { set([...checklists, { id: novoId(), nome, itens: [] }]); setNovaLista(false) }} />
      ) : (
        <button type="button" onClick={() => setNovaLista(true)} className={`self-start inline-flex items-center gap-1.5 h-7 px-2 -mx-2 rounded-md text-xs text-ln-t4 hover:text-ln-t2 hover:bg-ln-ink/[0.03] ${FOCO}`}><Plus className="w-3.5 h-3.5" /> {t('tarefaPainel.adicionarChecklist')}</button>
      )}
    </div>
  )
}

// Relê antes de gravar: a lista inteira vai no patch, e o push pode ter acabado de gravar o id do
// ClickUp numa entrada (ou o webhook, trazido um anexo novo).
async function anexosAtuais(item) {
  const { data } = await supabase.from('tarefas_itens').select('anexos').eq('id', item.id).maybeSingle()
  return data?.anexos || item.anexos || []
}

// Imagem colada ou arrastada na descrição ou num comentário: sobe como anexo da tarefa (vai ao ClickUp
// como os outros) e devolve o endereço que entra no texto. As gravações dos anexos vão uma de cada vez,
// senão duas imagens coladas juntas leriam a mesma lista e uma apagaria a outra.
function useEnviarImagem(item, onAtualizar, onErro) {
  const { t } = useI18n()
  const fila = useRef(Promise.resolve())
  const id = item?.id
  return useCallback(async (f) => {
    if (!id) return null
    if (f.size > LIMITE_ANEXO_BYTES) { onErro?.(t('tarefaPainel.imagemGrande', { nome: f.name, mb: LIMITE_ANEXO_MB })); return null }
    const safe = (f.name || 'imagem.png').replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `${id}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safe}`
    if (!(await uploadFile(BUCKET, path, f))) { onErro?.(t('tarefaPainel.falhaEnviar', { nome: f.name })); return null }
    const entrada = { path, name: f.name, type: f.type, size: f.size }
    const gravou = fila.current.then(async () => {
      // sem ler a lista não grava: gravar só esta entrada apagaria os outros anexos
      const { data, error } = await supabase.from('tarefas_itens').select('anexos').eq('id', id).maybeSingle()
      if (error || !data) return false
      return !(await onAtualizar(id, { anexos: [...(data.anexos || []), entrada] }))?.error
    })
    fila.current = gravou.catch(() => false)
    if (!(await fila.current)) { onErro?.(t('tarefaPainel.falhaEnviar', { nome: f.name })); return null }
    return { src: urlDaImagem(path, window.location.origin), alt: altDaImagem(f.name) }
  }, [id, onAtualizar, onErro, t])
}

function Anexos({ item, onChange, onErro }) {
  const { t } = useI18n()
  const [enviando, setEnviando] = useState(false)
  const [aberto, setAberto] = useState(null) // { lista, indice } em pré-visualização
  const [trazendo, setTrazendo] = useState(null) // id do anexo do ClickUp sendo trazido
  const [trazidos, setTrazidos] = useState(() => new Map()) // id do ClickUp → entrada local, até o realtime chegar
  const [confirmar, dialogo] = useConfirmar()
  async function upload(e) {
    const escolhidos = Array.from(e.target.files || [])
    e.target.value = ''
    const grandes = escolhidos.filter((f) => f.size > LIMITE_ANEXO_BYTES)
    if (grandes.length) onErro?.(grandes.length > 1
      ? t('tarefaPainel.anexoGrandeVarios', { n: grandes.length, mb: LIMITE_ANEXO_MB })
      : t('tarefaPainel.anexoGrandeUm', { nome: grandes[0].name, mb: LIMITE_ANEXO_MB }))
    const files = escolhidos.filter((f) => f.size <= LIMITE_ANEXO_BYTES)
    if (!files.length) return
    setEnviando(true)
    const novos = []
    for (const f of files) {
      const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const path = `${item.id}/${Date.now()}-${safe}`
      const url = await uploadFile(BUCKET, path, f)
      if (url) novos.push({ path, name: f.name, type: f.type, size: f.size })
      else onErro?.(t('tarefaPainel.falhaEnviar', { nome: f.name }))
    }
    if (novos.length) onChange([...(await anexosAtuais(item)), ...novos])
    setEnviando(false)
  }
  // O arquivo é apagado do Storage. A cópia do ClickUp, se houver, fica lá (a API não exclui anexo) e a
  // entrada { excluido, clickup_id } impede a volta de trazê-la de novo.
  async function remover(a) {
    const ok = await confirmar({ titulo: t('tarefaPainel.excluirAnexoTitulo'), texto: t('tarefaPainel.excluirAnexoTexto', { nome: nomeDoAnexo(a) }), acao: t('tarefaPainel.excluirAnexo'), perigo: true })
    if (ok !== true) return
    const mesmo = (x) => (a.path ? x.path === a.path : x.source === 'clickup' && x.id === a.id)
    const clickupId = a.clickup_id || (a.source === 'clickup' ? a.id : null)
    const resto = (await anexosAtuais(item)).filter((x) => !mesmo(x))
    onChange(clickupId ? [...resto, { excluido: true, clickup_id: clickupId, name: nomeDoAnexo(a) }] : resto)
    if (a.path) await deleteFile(BUCKET, a.path)
  }
  const anexos = (item.anexos || []).filter((a) => !a.excluido).map((a) => (a.source === 'clickup' && trazidos.get(a.id)) || a)
  // A pré-visualização navega só entre os que abrem (o link guardado do anexo antigo do ClickUp já venceu)
  // e fica com a lista do momento: a entrada trazida muda de posição quando o realtime chega.
  function preVisualizar(a) {
    const lista = anexos.filter((x) => x.source !== 'clickup')
    setAberto({ lista, indice: Math.max(0, lista.indexOf(a)) })
  }
  // Anexo antigo do ClickUp: o servidor o traz para o Storage na hora (e os outros da tarefa, em segundo plano).
  async function abrir(a) {
    if (a.source !== 'clickup') return preVisualizar(a)
    if (trazendo) return
    setTrazendo(a.id)
    try {
      const { entrada } = await apiFetch('/api/tarefas-push?acao=migrar-anexo', { body: { tarefa: item.id, anexo: a.id } })
      setTrazidos((m) => new Map(m).set(a.id, entrada))
      const lista = [...anexos.filter((x) => x.source !== 'clickup'), entrada]
      setAberto({ lista, indice: lista.length - 1 })
    } catch (e) {
      const codigo = ['sumiu', 'grande', 'limite'].includes(e.data?.codigo) ? e.data.codigo : 'falhou'
      onErro?.(t(`tarefaPainel.migrar.${codigo}`, { nome: nomeDoAnexo(a), mb: LIMITE_ANEXO_MB }))
    } finally { setTrazendo(null) }
  }
  return (
    <div className="flex flex-col gap-1">
      {anexos.map((a, i) => {
        const doClickUp = a.source === 'clickup'
        const imagem = !doClickUp && tipoDoAnexo(a) === 'imagem' && (a.thumbnail || a.url)
        return (
          <div key={a.path || a.url || a.id || i} className="group/an ln-card flex items-center gap-2 h-9 px-2.5 text-xs">
            {trazendo === a.id ? <Loader2 className="w-3.5 h-3.5 text-ln-t4 shrink-0 animate-spin" /> : imagem ? <img src={a.thumbnail || a.url} alt="" className="w-6 h-6 rounded object-cover shrink-0" loading="lazy" /> : <Paperclip className="w-3.5 h-3.5 text-ln-t4 shrink-0" />}
            <button type="button" onClick={() => abrir(a)} disabled={!!trazendo} aria-busy={trazendo === a.id} className={`flex-1 min-w-0 text-left truncate text-ln-t2 hover:text-ln-accent disabled:cursor-wait ${FOCO}`} title={doClickUp ? t('tarefaPainel.trazerDoClickup') : t('tarefaPainel.preVisualizar')}>{trazendo === a.id ? t('tarefaPainel.trazendo', { nome: nomeDoAnexo(a) }) : nomeDoAnexo(a)}</button>
            {!doClickUp && !a.clickup_id && item.clickup_task_id && <span className="inline-flex items-center gap-1 text-2xs text-ln-yellow shrink-0" title={t('tarefaPainel.indoClickup')}><CloudUpload className="w-3 h-3" /> {t('tarefaPainel.enviandoMin')}</span>}
            <span className="text-2xs text-ln-t4 tabular">{fmtBytes(a.size)}</span>
            <button type="button" onClick={() => remover(a)} className="ln-iconbtn !w-5 !h-5 opacity-0 group-hover/an:opacity-100 focus-visible:opacity-100 hover:!text-ln-red" title={t('tarefaPainel.excluirAnexo')} aria-label={t('tarefaPainel.excluirAnexo')}><X className="w-3 h-3" /></button>
          </div>
        )
      })}
      {aberto && <AnexoPreview anexos={aberto.lista} indice={aberto.indice} bucket={BUCKET} onFechar={() => setAberto(null)} />}
      {dialogo}
      <label className={`self-start inline-flex items-center gap-1.5 h-7 px-2 -mx-2 rounded-md text-xs text-ln-t4 hover:text-ln-t2 hover:bg-ln-ink/[0.03] cursor-pointer ${FOCO}`}>
        {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
        {enviando ? t('tarefaPainel.enviando') : t('tarefaPainel.anexarArquivo')}
        <input type="file" multiple className="hidden" onChange={upload} disabled={enviando} />
      </label>
    </div>
  )
}

function Comentarios({ item, comentarios, user, membrosMap, onComentar, onExcluir, onImagem = null }) {
  const { t } = useI18n()
  const [txt, setTxt] = useState('')
  const [enviando, setEnviando] = useState(false)
  // Pessoas para o `@` (time ativo, menos você) e para destacar as menções no texto.
  const pessoas = useMemo(() => [...membrosMap.values()].filter((m) => m?.name && !m.disabled), [membrosMap])
  const paraMencao = useMemo(() => pessoas.filter((m) => m.id !== user?.id), [pessoas, user?.id])
  async function enviar() {
    if (!txt.trim()) return
    setEnviando(true)
    await onComentar(txt, extrairMencoes(txt, pessoas))
    setTxt('')
    setEnviando(false)
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-ln-t4">
        {t('tarefaPainel.criadaPor')} <span className="text-ln-t3">{item.criador_nome || membrosMap.get(item.criado_por)?.name || t('tarefaPainel.alguemMin')}</span> {t('tarefaPainel.criadaEm', { quando: fmtDataHora(item.created_at) })}
      </p>
      {!comentarios && <p className="text-xs text-ln-t4 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('tarefaPainel.carregandoComentarios')}</p>}
      {comentarios?.map((c) => {
        const m = c.autor_id ? membrosMap.get(c.autor_id) : null
        const nome = m?.name || c.autor_nome || t('tarefaPainel.alguem')
        const p = { nome, iniciais: m?.avatar || iniciais(nome), cor: corDaPessoa(c.autor_id || nome) }
        const meu = c.autor_id && c.autor_id === user?.id
        return (
          <div key={c.id} className="group/com flex gap-2.5">
            <Avatar pessoa={p} size={22} className="mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-ln-t2">{nome}</span>
                <span className="text-2xs text-ln-t4 tabular">{fmtDataHora(c.created_at)}</span>
                {meu && <button type="button" onClick={() => onExcluir(c.id)} className="ln-iconbtn !w-5 !h-5 ml-auto opacity-0 group-hover/com:opacity-100 focus-visible:opacity-100 hover:!text-ln-red" title={t('comum.excluir')} aria-label={t('tarefaPainel.excluirComentario')}><Trash2 className="w-3 h-3" /></button>}
              </div>
              <MarkdownView content={destacarMencoes(c.texto, pessoas)} className="md-prose--13 text-ln-t2 mt-0.5" />
            </div>
          </div>
        )
      })}
      {comentarios && !comentarios.length && <p className="text-xs text-ln-t4">{t('tarefaPainel.semComentarios')}</p>}
      <div
        className="ln-card flex items-end gap-2 px-3 py-2 focus-within:border-ln-accent/60"
        onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); enviar() } }}
      >
        <MarkdownEditor
          value={txt}
          onChange={setTxt}
          minHeight={24}
          placeholder={t('tarefaPainel.escrevaComentario')}
          className="md-editor--nu md-editor--13 flex-1 min-w-0 text-ln-t1"
          mencoes={paraMencao}
          onImagem={onImagem}
        />
        <button type="button" onClick={enviar} disabled={enviando || !txt.trim()} className="ln-primary !px-2" title={t('tarefaPainel.enviarAtalho')} aria-label={t('tarefaPainel.enviarComentario')}>
          {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  )
}


// Colunas das linhas de irmã na Hierarquia: status editável antes do título; vencimento e responsáveis depois.
const inicioSub = (s, statuses, onMudarStatus) => (
  <span onClick={(e) => e.stopPropagation()}><StatusCampo item={s} statuses={statuses} modo="icon" onChange={(st) => onMudarStatus(s, st)} /></span>
)
const fimSub = (s, membrosMap, onAtualizar) => (<>
  <DataCampo valor={s.data_vencimento} item={s} carga membrosMap={membrosMap} formato="curta" placeholder="" {...limitesVencimento(s)} onChange={(v) => onAtualizar(s.id, { data_vencimento: v })} />
  <Avatares item={s} membrosMap={membrosMap} size={16} max={2} vazio={false} />
</>)
const RECUO = 18

/**
 * Onde a subtarefa fica na árvore: os pais da raiz até o pai direto, as irmãs na ordem
 * da lista com esta destacada no meio delas, e as subtarefas desta logo abaixo dela.
 */
function Hierarquia({ item, subs, ctxSubs, ancestrais, irmas, statuses, membrosMap, onAbrir, onAtualizar, onMudarStatus, onCriarSub }) {
  const { t } = useI18n()
  const nivel = ancestrais.length
  const lista = ordenarSubtarefas(irmas?.length ? irmas : [item])
  const recuo = (n) => ({ paddingLeft: 8 + n * RECUO })
  return (
    <div className="flex flex-col">
      {ancestrais.map((a, i) => (
        <div
          key={a.id} role="button" tabIndex={0} onClick={() => onAbrir(a.id)} onKeyDown={(e) => { if (e.key === 'Enter') onAbrir(a.id) }}
          className={`ln-row-hover flex items-center gap-2 h-8 -mx-2 pr-2 cursor-pointer ${FOCO}`} style={recuo(i)} title={t('tarefaPainel.abrirEstaTarefa')}
        >
          {i > 0 && <CornerDownRight className="w-3 h-3 text-ln-t4 shrink-0" />}
          <StatusIcon status={a.status} statuses={statuses} />
          <span className={`text-13 flex-1 min-w-0 truncate ${a.status_tipo === 'closed' ? 'line-through text-ln-t4' : 'text-ln-t3'}`}>{a.titulo || t('tarefaPainel.semTitulo')}</span>
          {i === nivel - 1 && <span className="text-2xs text-ln-t4 shrink-0">{t('tarefaPainel.pai')}</span>}
        </div>
      ))}
      {lista.map((s) => s.id === item.id ? (
        <div key={s.id}>
          <div className="flex items-center gap-2 h-8 -mx-2 pr-2 rounded-md bg-ln-accent/[0.07]" style={recuo(nivel)} aria-current="true">
            <CornerDownRight className="w-3 h-3 text-ln-accent shrink-0" />
            <StatusIcon status={s.status} statuses={statuses} />
            <span className={`text-13 font-medium flex-1 min-w-0 truncate ${s.status_tipo === 'closed' ? 'line-through text-ln-t4' : 'text-ln-t1'}`}>{nomeDe(s, t)}</span>
            <span className="text-2xs text-ln-accent shrink-0">{t('tarefaPainel.estaTarefa')}</span>
          </div>
          {subs.length > 0 && (
            <div style={{ paddingLeft: (nivel + 1) * RECUO }}>
              <SubtarefasTabela itens={subs} ctx={ctxSubs} onAbrir={onAbrir} />
            </div>
          )}
        </div>
      ) : (
        <div
          key={s.id} role="button" tabIndex={0} onClick={() => onAbrir(s.id)} onKeyDown={(e) => { if (e.key === 'Enter') onAbrir(s.id) }}
          className={`ln-row-hover flex items-center gap-2 h-8 -mx-2 pr-2 cursor-pointer ${FOCO}`} style={recuo(nivel)}
        >
          <CornerDownRight className="w-3 h-3 text-ln-t4 shrink-0" />
          {inicioSub(s, statuses, onMudarStatus)}
          <span className={`text-13 flex-1 min-w-0 truncate ${s.status_tipo === 'closed' ? 'line-through text-ln-t4' : 'text-ln-t2'}`}>{nomeDe(s, t)}</span>
          <span className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>{fimSub(s, membrosMap, onAtualizar)}</span>
        </div>
      ))}
      {/* Cria irmã (subtarefa do pai), não neta: o pai pode não estar em `ancestrais`, então monta pelo parent_id. */}
      <div className="-mx-2" style={recuo(nivel)}>
        <AdicionarInline placeholder={t('tarefaPainel.adicionarSubtarefa')} onCriar={(nome) => onCriarSub({ id: item.parent_id, lista_id: item.lista_id }, nome)} />
      </div>
    </div>
  )
}
const nomeDe = (s, t) => s.titulo || t('tarefaPainel.semTitulo')

/** Lista da tarefa no painel: mostra "Cliente / Lista" e, na tarefa de topo, abre a busca para
 *  mover (criada no lugar errado). Subtarefa só mostra: ela vai junto quando o pai muda de lista. */
function ListaDaTarefa({ item, grupos, onMover }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const g = grupos.find((x) => x.listas.some((l) => l.id === item.lista_id))
  const lista = g?.listas.find((l) => l.id === item.lista_id)
  const rotulo = lista ? (<>
    {g.pasta && <span className="truncate text-ln-t3">{g.pasta.nome}</span>}
    {g.pasta && <span className="text-ln-t4">/</span>}
    <span className="truncate">{lista.nome}</span>
  </>) : <span className="text-ln-t4">-</span>
  if (item.parent_id || !onMover) return <span className="inline-flex items-center gap-1 min-w-0 text-13" title={item.parent_id ? t('tarefaPainel.listaSegueOPai') : undefined}>{rotulo}</span>
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className={`inline-flex items-center gap-1 min-w-0 max-w-full h-7 px-1.5 -mx-1.5 rounded-md text-13 text-ln-t2 hover:bg-ln-ink/[0.04] ${FOCO}`} title={t('tarefaPainel.menu.moverLista')} aria-haspopup="listbox" aria-expanded={open}>
        {rotulo}
        <ChevronDown className="w-3 h-3 shrink-0 text-ln-t4" />
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={300} alturaMax={380}>
        <ListasBusca grupos={grupos} valor={item.lista_id} desabilitada={item.lista_id} onEscolher={(id) => { setOpen(false); onMover(item, id) }} />
      </Popover>
    </>
  )
}

export default function TarefaPanel({
  item, subtarefas, ancestrais = [], irmas = null, statuses, membros, membrosMap, comentarios, user,
  onAtualizar, onMudarStatus, onCriarSub, onAbrir, onComentar, onExcluirComentario, onCarregarComentarios, onErro, onRelacoesMudaram,
  entrega = null, // bloco "Entrega" (EntregaPainel), montado por quem tem os dados da família
  gruposListas = null, onMoverLista = null, // propriedade Lista (mover a tarefa de lista)
  onAviso = null, // toast do timer (iniciar/parar/trocar)
}) {
  const { t } = useI18n()
  const [titulo, setTitulo] = useState(item?.titulo || '')
  const tituloRef = useRef(null)
  const enviarImagem = useEnviarImagem(item, onAtualizar, onErro)
  useEffect(() => { if (item?.id) onCarregarComentarios(item.id) }, [item?.id, onCarregarComentarios])
  useEffect(() => {
    const el = tituloRef.current
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px` }
  }, [titulo])

  if (!item) return <p className="p-4 text-13 text-ln-t4">{t('tarefaPainel.selecioneTarefa')}</p>
  const subs = subtarefas || []
  const feitas = subs.filter((s) => s.status_tipo === 'closed').length

  const ctxSubs = {
    statuses, membros, membrosMap, onAtualizar, onMudarStatus,
    renderCelula: (k, s) => {
      if (k === 'departamento') return <DepartamentoCampo compacto valor={s.departamento || []} onChange={(v) => onAtualizar(s.id, { departamento: v })} />
      if (k === 'dificuldade') return <DificuldadeCampo valor={s.dificuldade} placeholder="–" onChange={(v) => onAtualizar(s.id, { dificuldade: v })} />
      return undefined
    },
  }

  function salvarTitulo() {
    const novo = titulo.trim()
    if (!novo) { setTitulo(item.titulo); return }
    if (novo !== item.titulo) onAtualizar(item.id, { titulo: novo })
  }

  return (
    <div className="flex flex-col gap-5 p-4">
      <header>
        <textarea
          ref={tituloRef}
          data-titulo-tarefa={item.id}
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          onBlur={salvarTitulo}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur() } if (e.key === 'Escape') { e.stopPropagation(); setTitulo(item.titulo); e.target.blur() } }}
          rows={1}
          aria-label={t('tarefaPainel.tituloTarefa')}
          className={`w-full bg-transparent text-xl font-semibold tracking-[-0.01em] leading-tight outline-none resize-none rounded-md -mx-1 px-1 hover:bg-ln-ink/[0.03] focus:bg-ln-ink/[0.04] ${item.status_tipo === 'closed' ? 'text-ln-t4 line-through' : 'text-ln-t2'}`}
        />
      </header>

      {entrega}

      <section>
        <p className="ln-label">{t('tarefaPainel.propriedades')}</p>
        <dl className="flex flex-col">
          {gruposListas && <Propriedade label={t('tarefaPainel.prop.lista')}><ListaDaTarefa item={item} grupos={gruposListas} onMover={onMoverLista} /></Propriedade>}
          <Propriedade label={t('tarefaPainel.prop.status')}><StatusCampo item={item} statuses={statuses} onChange={(s) => onMudarStatus(item, s)} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.responsaveis')}>
            <ResponsavelCampo item={item} membros={membros} membrosMap={membrosMap} size={16} max={4} comNome onChange={(ids, extra) => onAtualizar(item.id, extra ? { responsaveis: ids, responsaveis_extra: extra } : { responsaveis: ids })} />
          </Propriedade>
          <Propriedade label={t('tarefaPainel.prop.prioridade')}><PrioridadeCampo valor={item.prioridade} onChange={(v) => onAtualizar(item.id, { prioridade: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.inicio')}><DataCampo valor={item.data_inicio} placeholder={t('tarefaPainel.definir')} {...limitesInicio(item)} onChange={(v) => onAtualizar(item.id, { data_inicio: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.vencimento')}><DataCampo valor={item.data_vencimento} item={item} carga membrosMap={membrosMap} placeholder={t('tarefaPainel.definir')} {...limitesVencimento(item)} {...propsRecorrencia(item, onAtualizar, statuses)} onChange={(v) => onAtualizar(item.id, { data_vencimento: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.estimativa')}><EstimativaCampo valor={item.estimativa_min} onChange={(v) => onAtualizar(item.id, { estimativa_min: v })} /></Propriedade>
          {!user?.restrito && <Propriedade topo label={t('horas.timer.prop')}><TimerTarefa item={item} user={user} membrosMap={membrosMap} onAviso={onAviso || onErro} /></Propriedade>}
          <Propriedade label={t('tarefaPainel.prop.tipo')}><TipoTarefaCampo valor={item.tipo_tarefa} onChange={(v) => onAtualizar(item.id, { tipo_tarefa: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.dificuldade')}><DificuldadeCampo valor={item.dificuldade} onChange={(v) => onAtualizar(item.id, { dificuldade: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.departamento')}><DepartamentoCampo valor={item.departamento || []} onChange={(v) => onAtualizar(item.id, { departamento: v })} /></Propriedade>
          <Propriedade label={t('tarefaPainel.prop.concluida')}>{item.data_conclusao ? <span className="tabular">{fmtDataNumerica(item.data_conclusao)}</span> : <Vazio>{t('tarefaPainel.emAberto')}</Vazio>}</Propriedade>
          {(item.tags || []).length > 0 && (
            <Propriedade label={t('tarefaPainel.prop.tags')}><span className="flex flex-wrap gap-1">{item.tags.map((tag) => <span key={tag} className="inline-flex items-center h-6 px-2 rounded-full ring-1 ring-inset ring-ln-line text-xs text-ln-t3">{tag}</span>)}</span></Propriedade>
          )}
          {item.campos && Object.entries(item.campos).map(([k, v]) => (
            <Propriedade key={k} label={k}><span className="truncate">{Array.isArray(v) ? v.join(', ') : String(v)}</span></Propriedade>
          ))}
        </dl>
      </section>

      <Secao titulo={t('tarefaPainel.secao.descricao')}>
        <Descricao valor={item.descricao} rascunhoId={item.id} onSalvar={(v) => onAtualizar(item.id, { descricao: v })} onImagem={enviarImagem} />
      </Secao>

      <Secao
        titulo={item.parent_id ? t('tarefaPainel.secao.hierarquia') : t('tarefaPainel.secao.subtarefas')}
        extra={subs.length > 0 && <span className="text-2xs text-ln-t4 tabular" title={t('tarefaPainel.subtarefasConcluidas')}>{feitas}/{subs.length}</span>}
      >
        {item.parent_id ? (
          <Hierarquia
            item={item} subs={subs} ctxSubs={ctxSubs} ancestrais={ancestrais} irmas={irmas} statuses={statuses} membrosMap={membrosMap}
            onAbrir={onAbrir} onAtualizar={onAtualizar} onMudarStatus={onMudarStatus} onCriarSub={onCriarSub}
          />
        ) : (
          <SubtarefasTabela itens={subs} ctx={ctxSubs} onAbrir={onAbrir} onAdicionar={(nome) => onCriarSub(item, nome)} />
        )}
      </Secao>

      <Secao titulo={t('tarefaPainel.secao.relacoes')}>
        <RelacoesSecao tarefaId={item.id} user={user} onAbrir={onAbrir} onErro={onErro} onMudou={onRelacoesMudaram} membrosMap={membrosMap} />
      </Secao>

      <Secao titulo={t('tarefaPainel.secao.checklists')}>
        <Checklists checklists={item.checklists || []} onChange={(v) => onAtualizar(item.id, { checklists: v })} />
      </Secao>

      <Secao titulo={t('tarefaPainel.secao.anexos')}>
        <Anexos item={item} onChange={(v) => onAtualizar(item.id, { anexos: v })} onErro={onErro} />
      </Secao>

      <Secao titulo={t('tarefaPainel.secao.historico')}>
        <HistoricoSecao tarefaId={item.id} versao={item.updated_at} membrosMap={membrosMap} />
      </Secao>

      <Secao titulo={t('tarefaPainel.secao.atividade')}>
        <Comentarios item={item} comentarios={comentarios} user={user} membrosMap={membrosMap} onComentar={(txt, mencionados) => onComentar(item.id, txt, mencionados)} onExcluir={(id) => onExcluirComentario(item.id, id)} onImagem={enviarImagem} />
      </Secao>
    </div>
  )
}
