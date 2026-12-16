// Próximos passos da ata: cada um é o rascunho de uma tarefa do VertaTask, na mesma lista e no mesmo painel
// lateral de lá (ListaView e NovaTarefaPanel). Nada vai ao VertaTask até aprovar; sem responsável ou data a
// aprovação para e o aviso diz o que falta. Depois de aprovada, a tarefa é editada no VertaTask.
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, Check, CheckCircle2, CheckSquare, ChevronDown, ExternalLink, Loader2, Plus, Trash2, UserCircle2, X } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { camposFaltando, editarPasso, tarefaDoPasso } from '../../lib/atasTarefas'
import { perfilDoUsuarioCliente } from '../../lib/templates'
import { corToken, fmtDate } from '../../lib/utils'
import { useTarefas } from '../../hooks/useTarefas'
import { useI18n } from '../../i18n'
import Modal from '../UI/Modal'
import Pill from '../UI/Pill'
import ListaView from '../Tarefas/ListaView'
import NovaTarefaPanel from '../Tarefas/NovaTarefaPanel'
import { DataCampo, FOCO, OpcaoCampo, ResponsavelCampo, limitesVencimento } from '../Tarefas/Campos'
import { Propriedade } from '../Tarefas/TarefaPanel'

const LADOS = ['agencia', 'cliente']
const SEM_FILHOS = new Map()

/**
 * projetos = [{ id, companyName }], o principal primeiro; com mais de um, cada tarefa mostra para qual projeto vai.
 * onAprovar(ids, { criarTarefa, listaId, listas, clienteId }) grava a ata e cria as tarefas; aprovando = ids em criação.
 */
export default function TarefasDaAta({ passos, onPassos, projetos, user, membros, ocupado, aprovando, onAprovar }) {
  const { t } = useI18n()
  const vt = useTarefas(user)
  const [abertoId, setAbertoId] = useState(null)
  const [selecionadas, setSelecionadas] = useState(() => new Set())
  const [barradas, setBarradas] = useState([]) // ids que a última tentativa de aprovar parou
  const [criadas, setCriadas] = useState({}) // tarefa_id → { status_tipo }

  const membrosMap = useMemo(() => new Map(membros.map((m) => [m.id, m])), [membros])
  const clienteId = useMemo(() => perfilDoUsuarioCliente(membros), [membros])
  const idsProjetos = projetos.map((p) => p.id).join(',')
  const grupos = useMemo(() => idsProjetos.split(',').flatMap((id) => vt.pastas.filter((p) => p.project_id === id))
    .map((pasta) => ({ pasta, listas: vt.listas.filter((l) => l.pasta_id === pasta.id && !l.dono_id) }))
    .filter((g) => g.listas.length), [vt.pastas, vt.listas, idsProjetos])
  const listas = new Map(grupos.flatMap((g) => g.listas.map((l) => [l.id, g.pasta.project_id]))) // lista → projeto
  // lista padrão do projeto: a Geral, ou a primeira
  const listaDe = (projetoId) => {
    const dele = grupos.filter((g) => g.pasta.project_id === projetoId).flatMap((g) => g.listas)
    return (dele.find((l) => /^geral$/i.test(String(l.nome || '').trim())) || dele[0])?.id || null
  }
  const listaId = listaDe(projetos[0].id)
  const nomeDe = (id) => projetos.find((p) => p.id === id)?.companyName || ''
  const semLista = vt.loadingEstrutura ? [] : projetos.filter((p) => !listaDe(p.id))

  const idsCriadas = passos.map((p) => p.tarefa_id).filter(Boolean).join(',')
  useEffect(() => {
    if (!idsCriadas) return undefined
    let vivo = true
    supabase.from('tarefas_itens').select('id,status_tipo').in('id', idsCriadas.split(','))
      .then(({ data }) => { if (vivo) setCriadas(Object.fromEntries((data || []).map((x) => [x.id, x]))) })
    return () => { vivo = false }
  }, [idsCriadas])

  const porId = new Map(passos.map((p) => [p.id, p]))
  // `done`: marca "Feito" das atas antigas, que a tela não edita mais; fica riscado e fora do "Aprovar todas"
  const rascunhos = passos.filter((p) => !p.tarefa_id).map((p, i) => ({
    ...tarefaDoPasso(p, { listaId, listas, clienteId }), id: p.id, posicao: i, responsaveis_extra: [], status_tipo: p.done ? 'closed' : 'open',
  }))
  const aprovadas = passos.filter((p) => p.tarefa_id)
  const marcadas = rascunhos.filter((r) => selecionadas.has(r.id))
  const aprovaveis = marcadas.length ? marcadas : rascunhos.filter((r) => !porId.get(r.id).done)
  const paradas = rascunhos.filter((r) => barradas.includes(r.id) && camposFaltando(r).length)
  const aberta = rascunhos.find((r) => r.id === abertoId)
  const travado = ocupado || vt.loadingEstrutura

  const editar = (id, patch) => onPassos((lista) => lista.map((p) => (p.id === id ? editarPasso(p, patch, membrosMap) : p)))
  const mudarPasso = (id, patch) => onPassos((lista) => lista.map((p) => (p.id === id ? { ...p, ...patch } : p)))
  const remover = (id) => onPassos((lista) => lista.filter((p) => p.id !== id))
  const faltas = (r) => camposFaltando(r).map((k) => t(`atas.tarefas.campos.${k}`)).join(', ')

  function adicionar() {
    const id = crypto.randomUUID()
    onPassos((lista) => [...lista, { id, lado: 'agencia', title: '', due_date: '', owner: '', done: false }])
    setAbertoId(id)
  }

  function fechar() {
    const p = porId.get(abertoId)
    // passo novo fechado em branco não fica na ata
    if (p && !p.title.trim() && !p.due_date && !p.responsaveis?.length && !p.tarefa) remover(p.id)
    setAbertoId(null)
  }

  async function aprovar(linhas) {
    const semCampos = linhas.filter((r) => camposFaltando(r).length)
    setBarradas(semCampos.map((r) => r.id))
    if (semCampos.length) return { error: t('atas.tarefas.falta', { campos: faltas(semCampos[0]) }) }
    await onAprovar(linhas.map((r) => r.id), { criarTarefa: vt.criarTarefa, listaId, listas, clienteId })
    return {}
  }

  const falta = (Icone, texto) => (
    <span className="inline-flex items-center gap-1 text-13 font-medium text-ln-red whitespace-nowrap"><Icone className="w-3.5 h-3.5" />{texto}</span>
  )
  const ctx = {
    statuses: [], membros, membrosMap, itensMap: {}, agrupar: 'nenhum', listaPadraoId: null, contagemComentarios: {},
    selecionadaId: abertoId, semStatus: true, acoesHover: false, simples: true, nomeMin: 260,
    selecao: {
      ids: selecionadas,
      alternar: (id) => setSelecionadas((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n }),
      definir: (ids, marcar) => setSelecionadas((s) => { const n = new Set(s); for (const id of ids) { if (marcar) n.add(id); else n.delete(id) } return n }),
    },
    onAbrir: setAbertoId,
    onAtualizar: editar,
    onMudarStatus: () => {},
    // nome escrito na ata que não é um responsável do VertaTask: o contato do cliente ou texto livre das atas antigas
    rotuloPai: (r) => {
      const p = porId.get(r.id)
      return p?.owner && !p.responsaveis?.length ? <span className="ml-1.5 text-xs text-ln-t4 truncate">{p.owner}</span> : null
    },
    renderCelula: (k, r) => {
      if (k === 'lado') {
        const lado = porId.get(r.id)?.lado === 'cliente' ? 'cliente' : 'agencia'
        return <Pill cor={lado === 'cliente' ? 'gold' : 'purple'}>{t(`atas.lados.${lado}`)}</Pill>
      }
      if (k === 'projeto') {
        const atual = listas.get(r.lista_id)
        return (
          <OpcaoCampo
            valor={atual} opcoes={projetos.filter((p) => listaDe(p.id)).map((p) => ({ key: p.id, cor: corToken('purple') }))} rotulo={nomeDe} limpavel={false}
            onChange={(id) => id !== atual && editar(r.id, { lista_id: listaDe(id) })}
            render={<span className="ln-pill max-w-full min-w-0" title={nomeDe(atual)}><span className="truncate">{nomeDe(atual) || t('atas.tarefas.definir')}</span><ChevronDown className="w-3 h-3 shrink-0" /></span>}
          />
        )
      }
      if (k === 'aprovar') {
        return (
          <button type="button" onClick={() => aprovar([r])} disabled={travado} className="ln-pill disabled:opacity-50">
            {aprovando?.includes(r.id) ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />} {t('atas.tarefas.aprovar')}
          </button>
        )
      }
      if (k === 'resp' && !r.responsaveis.length) return <ResponsavelCampo item={r} membros={membros} membrosMap={membrosMap} onChange={(ids) => editar(r.id, { responsaveis: ids })} render={falta(UserCircle2, t('atas.tarefas.definir'))} />
      if (k === 'venc' && !r.data_vencimento) return <DataCampo valor={null} item={r} carga membrosMap={membrosMap} {...limitesVencimento(r)} onChange={(v) => editar(r.id, { data_vencimento: v })} render={falta(CalendarClock, t('atas.tarefas.definir'))} />
      return undefined
    },
    acaoLinha: (r) => (
      <button type="button" onClick={() => remover(r.id)} disabled={ocupado} className="ln-iconbtn !w-6 !h-6 hover:!text-ln-red" aria-label={t('atas.removerAcao')} title={t('atas.removerAcao')}><Trash2 className="w-3.5 h-3.5" /></button>
    ),
  }
  const colunas = [
    { k: 'lado', label: t('atas.deQuem'), w: 84 },
    ...(projetos.length > 1 ? [{ k: 'projeto', label: t('atas.projetos.campo'), w: 148 }] : []),
    { k: 'resp', label: t('tarefaPainel.prop.responsaveis'), w: 112 },
    { k: 'venc', label: t('tarefaPainel.prop.vencimento'), w: 108 },
    { k: 'prio', label: t('tarefaPainel.prop.prioridade'), w: 104 },
    { k: 'aprovar', label: '', w: 104 },
  ]

  return (
    <section className="glass-card p-5 space-y-3" aria-label={t('atas.proximosPassos')}>
      <div className="flex items-center gap-2 flex-wrap">
        <CheckSquare className="w-4 h-4 text-rl-green" />
        <h3 className="text-sm font-bold text-rl-text">{t('atas.proximosPassos')}</h3>
        <span className="text-2xs text-rl-muted">{t('atas.proximosPassosAjuda')}</span>
        <button type="button" onClick={adicionar} disabled={ocupado} className="ml-auto btn-soft btn-sm">
          <Plus className="w-3.5 h-3.5" /> {t('atas.adicionarPasso')}
        </button>
        {aprovaveis.length > 0 && (
          <button type="button" onClick={() => aprovar(aprovaveis)} disabled={travado} title={t('atas.tarefas.ajuda')} className="btn-primary btn-sm">
            {aprovando?.length > 1 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {t(marcadas.length ? 'atas.tarefas.aprovarSelecionadas' : 'atas.tarefas.aprovarTodas', { count: aprovaveis.length })}
          </button>
        )}
      </div>

      {paradas.length > 0 && (
        <div role="alert" className="rounded-xl bg-rl-red/5 border border-rl-red/30 p-4">
          <p className="text-sm font-bold text-rl-text flex items-center gap-1.5"><AlertTriangle className="w-4 h-4 text-rl-red shrink-0" /> {t('atas.tarefas.bloqueio', { count: paradas.length })}</p>
          <ul className="mt-2 space-y-1">
            {paradas.map((r) => (
              <li key={r.id} className="text-13 text-rl-text">
                <button type="button" onClick={() => setAbertoId(r.id)} className="text-left font-semibold hover:text-rl-purple hover:underline">{r.titulo.trim() || t('atas.semTitulo')}</button>
                <span className="text-rl-red"> · {t('atas.tarefas.falta', { campos: faltas(r) })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {projetos.length > 1 && semLista.length > 0 && (
        <p className="text-xs text-rl-red">{t('atas.projetos.semLista', { clientes: semLista.map((p) => p.companyName).join(', ') })}</p>
      )}

      {rascunhos.length > 0 && (
        <div className="ln rounded-xl border border-ln-line overflow-x-auto bg-ln-panel [&_section]:!mb-0 [&>div]:!py-0 [&>div]:!w-auto">
          <ListaView grupos={[{ key: 'ata', label: t('atas.proximosPassos'), itens: rascunhos }]} filhosDe={SEM_FILHOS} ctx={ctx} colunas={colunas} mostrarConcluidas />
        </div>
      )}
      {!passos.length && <p className="text-xs text-rl-muted py-2">{t('atas.nenhumPasso')}</p>}

      {aprovadas.length > 0 && (
        <div>
          <p className="text-2xs font-semibold uppercase tracking-wide text-rl-muted mb-1">{t('atas.tarefas.noVertaTask', { count: aprovadas.length })}</p>
          <ul className="divide-y divide-rl-border/60">
            {aprovadas.map((p) => <PassoAprovado key={p.id} passo={p} concluida={criadas[p.tarefa_id]?.status_tipo === 'closed'} />)}
          </ul>
        </div>
      )}

      {aberta && (
        <Modal tipo="lado" maxWidth="lg" onClose={fechar} aria-label={t('atas.tarefas.rascunho')} className="!overflow-hidden">
          <fieldset disabled={ocupado} className="ln h-full min-w-0 flex flex-col bg-ln-panel text-ln-t2">
            <div className="h-11 shrink-0 flex items-center justify-between gap-2 px-3 border-b border-ln-ink/5">
              <span className="text-xs font-medium text-ln-t2">{t('atas.tarefas.rascunho')}</span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => { remover(aberta.id); setAbertoId(null) }} className="ln-iconbtn hover:!text-ln-red" aria-label={t('atas.removerAcao')} title={t('atas.removerAcao')}><Trash2 className="w-4 h-4" /></button>
                <button type="button" onClick={fechar} className="ln-iconbtn" aria-label={t('comum.fechar')} title={t('comum.fechar')}><X className="w-4 h-4" /></button>
              </span>
            </div>
            <div className="flex-1 min-h-0">
              <NovaTarefaPanel
                key={aberta.id} grupos={grupos} listasMap={vt.listasMap} inicial={aberta} membros={membros} membrosMap={membrosMap}
                faltando={camposFaltando(aberta)} rotuloCriar={t('atas.tarefas.aprovarTarefa')}
                onMudar={(patch) => editar(aberta.id, patch)} onCriar={() => aprovar([aberta])} onCancelar={fechar}
                topo={<LadoDoPasso passo={porId.get(aberta.id)} onMudar={(patch) => mudarPasso(aberta.id, patch)} />}
              />
            </div>
          </fieldset>
        </Modal>
      )}
    </section>
  )
}

// De quem é o passo (o cliente lê isso na ata) e, se for do cliente, quem de lá ficou com ele.
function LadoDoPasso({ passo, onMudar }) {
  const { t } = useI18n()
  const atual = passo.lado === 'cliente' ? 'cliente' : 'agencia'
  return (
    <>
      <Propriedade label={t('atas.deQuem')}>
        <span className="inline-flex rounded-md ring-1 ring-inset ring-ln-line overflow-hidden" role="group" aria-label={t('atas.deQuem')}>
          {LADOS.map((lado) => (
            <button
              key={lado} type="button" aria-pressed={atual === lado}
              onClick={() => atual !== lado && onMudar({ lado, responsaveis: [], owner: '' })}
              className={`h-6 px-2.5 text-xs ${atual === lado ? 'bg-ln-accent/10 text-ln-accent font-medium' : 'text-ln-t3 hover:text-ln-t1'} ${FOCO}`}
            >
              {t(`atas.lados.${lado}`)}
            </button>
          ))}
        </span>
      </Propriedade>
      {atual === 'cliente' && (
        <Propriedade label={t('atas.contato')}>
          <input value={passo.owner || ''} onChange={(e) => onMudar({ owner: e.target.value })} placeholder={t('atas.quemDoCliente')} aria-label={t('atas.quemDoCliente')} className="ln-input !h-7 flex-1" />
        </Propriedade>
      )}
    </>
  )
}

// Passo que já virou tarefa: leitura e o link para o VertaTask.
function PassoAprovado({ passo, concluida }) {
  const { t } = useI18n()
  return (
    <li className="flex items-center gap-2 py-2">
      <CheckCircle2 className="w-4 h-4 text-rl-green shrink-0" aria-hidden="true" />
      <span className={`flex-1 min-w-0 text-13 text-rl-text ${concluida ? 'line-through opacity-60' : ''}`}>
        {passo.title}
        <span className="text-2xs text-rl-muted"> · {[passo.lado && t(`atas.lados.${passo.lado}`), passo.owner, passo.due_date && fmtDate(passo.due_date)].filter(Boolean).join(' · ')}</span>
      </span>
      <a href={`/tarefas?tarefa=${passo.tarefa_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-2xs font-semibold text-rl-purple hover:underline shrink-0">
        {concluida ? t('atas.tarefas.concluida') : t('atas.tarefas.abrir')} <ExternalLink className="w-3 h-3" />
      </a>
    </li>
  )
}
