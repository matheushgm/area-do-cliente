// Rascunho de tarefa nova no painel lateral: a pessoa escolhe a lista, preenche título e
// propriedades e só então confirma em "Criar tarefa" (Ctrl+Enter). Nada vai para o banco antes.
// Usado pelo "+ Tarefa" e pelo atalho C da AreaTarefas (em Minhas/Todas a lista é escolhida aqui).
// Subtarefas, relações e checklists também ficam no rascunho e são criados junto (AreaTarefas).
// Com `onMudar` o rascunho é de quem chama (próximos passos da ata, TarefasDaAta): cada mudança sai na hora,
// `inicial` traz o valor atual, e aparecem também cycle, etiquetas e dificuldade.
import { useMemo, useRef, useState, useEffect } from 'react'
import { Loader2, ChevronDown, X } from 'lucide-react'
import MarkdownEditor from '../Editor/MarkdownEditor'
import { StatusCampo, ResponsavelCampo, PrioridadeCampo, DataCampo, limitesInicio, limitesVencimento, EstimativaCampo, TipoTarefaCampo, Popover, ListasBusca, DificuldadeCampo, FOCO } from './Campos'
import { Propriedade, DepartamentoCampo, Checklists } from './TarefaPanel'
import { Secao, ListaSubtarefas, ListaRelacoes } from './SecoesTarefa'
import { TIPOS_RELACAO, ROTULO_DIRETO, EtiquetasCampo } from './TarefaExtras'
import RelacaoCampo from './RelacaoCampo'
import { useBuscaRelacao } from '../../hooks/useBuscaRelacao'
import { useCapacidadeResponsaveis } from '../../hooks/useCapacidadeResponsaveis'
import { fmtCurto, fmtHoras, COR_PONTO } from './Calendario'
import { statusDaLista, statusInicial, novoId, paraInputDate, deInputDate } from '../../lib/tarefas'
import { useI18n } from '../../i18n'

/** Lista da tarefa com busca pelo nome do cliente (pasta) ou da lista. */
function ListaCampo({ grupos, valor, onChange }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const grupoAtual = grupos.find((g) => g.listas.some((x) => x.id === valor))
  const atual = grupoAtual ? { pasta: grupoAtual.pasta, lista: grupoAtual.listas.find((x) => x.id === valor) } : null
  return (
    <>
      <button ref={ref} type="button" onClick={() => setOpen((v) => !v)} className={`inline-flex items-center gap-1 min-w-0 max-w-full h-7 px-1.5 -mx-1.5 rounded-md text-xs hover:bg-ln-ink/[0.04] ${atual ? 'text-ln-t2' : 'text-ln-t4'} ${FOCO}`} aria-label={t('tarefaPainel.nova.listaTarefa')} aria-haspopup="listbox" aria-expanded={open}>
        {atual ? (<>
          {atual.pasta && <span className="truncate text-ln-t3">{atual.pasta.nome}</span>}
          {atual.pasta && <span className="text-ln-t4">/</span>}
          <span className="truncate">{atual.lista.nome}</span>
        </>) : t('tarefaPainel.nova.escolherLista')}
        <ChevronDown className="w-3 h-3 shrink-0 text-ln-t4" />
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={300} alturaMax={380}>
        <ListasBusca grupos={grupos} valor={valor} onEscolher={(id) => { onChange(id); setOpen(false) }} />
      </Popover>
    </>
  )
}

/** Ao lado do vencimento: a data mais factível pela carga dos responsáveis, com um clique para usar. */
function SugestaoVencimento({ capacidade, valor, min, onUsar }) {
  const { t } = useI18n()
  if (!capacidade) return null
  if (capacidade.carregando) return <span className="text-2xs text-ln-t4 ln-shimmer">{t('tarefaPainel.nova.lendoCarga')}</span>
  const sug = capacidade.sugerida
  // já escolhida, ou antes do início (o calendário bloquearia)
  if (!sug || paraInputDate(valor) === sug || (min && sug < paraInputDate(min))) return null
  return (
    <button
      type="button" onClick={() => onUsar(sug)}
      title={t('tarefaPainel.nova.maisFactivelTitulo', { nomes: capacidade.nomes.join(', '), horas: fmtHoras(capacidade.horas) })}
      className={`inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-2xs font-medium text-ln-t3 border border-ln-ink/[0.08] hover:text-ln-accent hover:border-ln-accent/40 hover:bg-ln-accent/[0.05] ${FOCO}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${COR_PONTO[capacidade.nivelSugerida] || 'bg-ln-green'}`} aria-hidden="true" />
      {t('tarefaPainel.nova.maisFactivel', { data: fmtCurto(sug) })}
    </button>
  )
}

/**
 * grupos = [{ pasta, listas }] com as listas que podem receber a tarefa; inicial = valores
 * pré-preenchidos (lista_id, responsaveis). onCriar(payload) devolve { data } ou { error }.
 * Só com onMudar: topo = linhas antes das propriedades; faltando = campos marcados como obrigatórios.
 */
export default function NovaTarefaPanel({
  grupos, listasMap, inicial, membros, membrosMap, onCriar, onCancelar,
  onMudar = null, topo = null, faltando = [], ciclos = [], etiquetas = [], onCriarEtiqueta, rotuloCriar = null,
}) {
  const { t } = useI18n()
  const [proprio, setProprio] = useState(() => ({
    titulo: '', descricao: '', prioridade: null, data_inicio: null, data_vencimento: null, estimativa_min: null,
    tipo_tarefa: null, departamento: [], responsaveis: [], status: null, subtarefas: [], relacoes: [], checklists: [], recorrencia: null, ...inicial,
  }))
  const f = onMudar ? inicial : proprio
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const tituloRef = useRef(null)
  useEffect(() => { tituloRef.current?.focus() }, [])
  const mudar = (patch) => {
    if (onMudar) onMudar(patch)
    else setProprio((p) => ({ ...p, ...patch }))
    setErro('')
  }
  const obrigatorio = (campo) => faltando.includes(campo) && <span className="text-2xs font-medium text-ln-red whitespace-nowrap">{t('tarefaPainel.nova.obrigatorio')}</span>

  const lista = f.lista_id ? listasMap.get(f.lista_id) : null
  // relações: a busca conhece o cliente pela lista escolhida (a tarefa ainda não existe)
  const busca = useBuscaRelacao({ listaId: f.lista_id || null })
  const statuses = useMemo(() => (lista ? statusDaLista(lista) : []), [lista])
  // status escolhido que não existe na lista nova volta ao inicial dela
  const status = statuses.find((s) => s.key === f.status) || statusInicial(statuses)
  // carga dos responsáveis (mesma agenda do Atividades): pinta o calendário do vencimento e sugere a data
  const capacidade = useCapacidadeResponsaveis(f.responsaveis, membrosMap, f)

  async function criar() {
    if (salvando) return
    if (!f.lista_id) { setErro(t('tarefaPainel.nova.erroLista')); return }
    if (!f.titulo.trim()) { setErro(t('tarefaPainel.nova.erroNome')); tituloRef.current?.focus(); return }
    setSalvando(true)
    const r = await onCriar({ ...f, titulo: f.titulo.trim(), descricao: f.descricao?.trim() || null, status: status?.key })
    setSalvando(false)
    if (r?.error) setErro(r.error)
  }

  return (
    <div
      className="flex flex-col h-full"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); criar() }
      }}
    >
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-5 p-4">
        <header>
          <textarea
            ref={tituloRef}
            value={f.titulo}
            onChange={(e) => mudar({ titulo: e.target.value })}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) e.preventDefault() }}
            rows={1}
            placeholder={t('tarefaPainel.nova.nomeTarefa')}
            aria-label={t('tarefaPainel.tituloTarefa')}
            className="w-full bg-transparent text-xl font-semibold tracking-[-0.01em] leading-tight outline-none resize-none [field-sizing:content] rounded-md -mx-1 px-1 pb-1 text-ln-t1 placeholder:text-ln-t4 hover:bg-ln-ink/[0.03] focus:bg-ln-ink/[0.04]"
          />
        </header>

        <section>
          <p className="ln-label">{t('tarefaPainel.propriedades')}</p>
          <dl className="flex flex-col">
            {topo}
            <Propriedade label={t('tarefaPainel.prop.lista')}>
              <ListaCampo grupos={grupos} valor={f.lista_id} onChange={(id) => mudar({ lista_id: id })} />
            </Propriedade>
            <Propriedade label={t('tarefaPainel.prop.status')}>
              {lista ? <StatusCampo item={{ status: status?.key }} statuses={statuses} onChange={(s) => mudar({ status: s.key })} /> : <span className="text-ln-t4">{t('tarefaPainel.nova.escolhaLista')}</span>}
            </Propriedade>
            <Propriedade label={t('tarefaPainel.prop.responsaveis')}>
              <ResponsavelCampo item={{ responsaveis: f.responsaveis, responsaveis_extra: [] }} membros={membros} membrosMap={membrosMap} size={16} max={4} comNome onChange={(ids) => mudar({ responsaveis: ids })} />
              {obrigatorio('responsaveis')}
            </Propriedade>
            <Propriedade label={t('tarefaPainel.prop.prioridade')}><PrioridadeCampo valor={f.prioridade} onChange={(v) => mudar({ prioridade: v })} /></Propriedade>
            <Propriedade label={t('tarefaPainel.prop.inicio')}><DataCampo valor={f.data_inicio} placeholder={t('tarefaPainel.definir')} {...limitesInicio(f)} onChange={(v) => mudar({ data_inicio: v })} /></Propriedade>
            <Propriedade label={t('tarefaPainel.prop.vencimento')}>
              <DataCampo
                valor={f.data_vencimento} placeholder={t('tarefaPainel.definir')} {...limitesVencimento(f)} capacidade={capacidade} onChange={(v) => mudar({ data_vencimento: v })}
                recorrencia={f.recorrencia} statuses={statuses}
                onRecorrencia={(regra, venc) => mudar(regra && venc ? { recorrencia: regra, data_vencimento: deInputDate(venc) } : { recorrencia: regra })}
              />
              <SugestaoVencimento capacidade={capacidade} valor={f.data_vencimento} min={f.data_inicio} onUsar={(d) => mudar({ data_vencimento: deInputDate(d) })} />
              {obrigatorio('data_vencimento')}
            </Propriedade>
            {onMudar && (<>
              <Propriedade label={t('tarefaPainel.prop.cycle')}>
                <RelacaoCampo valor={f.ciclo_id} vazio={t('tarefaPainel.nenhumCycle')} opcoes={ciclos.map((c) => ({ id: c.id, rotulo: c.nome }))} onChange={(v) => mudar({ ciclo_id: v })} />
              </Propriedade>
              <Propriedade label={t('tarefaPainel.prop.etiquetas')}>
                <EtiquetasCampo valor={f.etiquetas} etiquetas={etiquetas} onChange={(v) => mudar({ etiquetas: v })} onCriar={onCriarEtiqueta} />
              </Propriedade>
            </>)}
            <Propriedade label={t('tarefaPainel.prop.estimativa')}><EstimativaCampo valor={f.estimativa_min} onChange={(v) => mudar({ estimativa_min: v })} /></Propriedade>
            <Propriedade label={t('tarefaPainel.prop.tipo')}><TipoTarefaCampo valor={f.tipo_tarefa} onChange={(v) => mudar({ tipo_tarefa: v })} /></Propriedade>
            {onMudar && <Propriedade label={t('tarefaPainel.prop.dificuldade')}><DificuldadeCampo valor={f.dificuldade} onChange={(v) => mudar({ dificuldade: v })} /></Propriedade>}
            <Propriedade label={t('tarefaPainel.prop.departamento')}><DepartamentoCampo valor={f.departamento} onChange={(v) => mudar({ departamento: v })} /></Propriedade>
          </dl>
        </section>

        <section>
          <p className="ln-label">{t('tarefaPainel.secao.descricao')}</p>
          <MarkdownEditor value={f.descricao} onChange={(v) => mudar({ descricao: v })} minHeight={120} placeholder={t('tarefaPainel.descricaoPlaceholder')} className="md-editor--13 text-ln-t2" />
        </section>

        <Secao titulo={t('tarefaPainel.secao.subtarefas')}>
          <ListaSubtarefas
            itens={f.subtarefas}
            onAbrir={() => {}}
            onAdicionar={async (titulo) => mudar({ subtarefas: [...f.subtarefas, { id: novoId(), titulo }] })}
            fim={(s) => <button type="button" onClick={() => mudar({ subtarefas: f.subtarefas.filter((x) => x.id !== s.id) })} className="ln-iconbtn !w-5 !h-5" aria-label={t('tarefaPainel.nova.tirarSubtarefa', { titulo: s.titulo })}><X className="w-3 h-3" /></button>}
          />
        </Secao>

        <Secao titulo={t('tarefaPainel.secao.relacoes')}>
          <ListaRelacoes
            linhas={f.relacoes.map((r) => ({
              key: r.key, rotulo: ROTULO_DIRETO[r.tipo], titulo: r.alvo.titulo, concluida: r.alvo.status_tipo === 'closed',
              onRemover: () => mudar({ relacoes: f.relacoes.filter((x) => x.key !== r.key) }),
            }))}
            tipos={TIPOS_RELACAO}
            buscar={busca.buscar} escopo={busca.escopo} placeholder={busca.placeholder} membrosMap={membrosMap}
            onAdicionar={async (tipo, alvo) => {
              if (f.relacoes.some((r) => r.tipo === tipo && r.alvo.id === alvo.id)) { setErro(t('tarefaPainel.nova.relacaoNaLista')); return false }
              mudar({ relacoes: [...f.relacoes, { key: novoId(), tipo, alvo }] })
              return true
            }}
          />
        </Secao>

        <Secao titulo={t('tarefaPainel.secao.checklists')}>
          <Checklists checklists={f.checklists} onChange={(v) => mudar({ checklists: v })} />
        </Secao>
      </div>

      <div className="shrink-0 flex items-center gap-2 px-4 py-3 border-t border-ln-ink/[0.06]">
        {erro && <span className="text-xs text-ln-red truncate" role="alert">{erro}</span>}
        <span className="ml-auto text-2xs text-ln-t4 hidden sm:inline-flex items-center gap-1"><kbd className="ln-kbd">Ctrl</kbd>+<kbd className="ln-kbd">Enter</kbd></span>
        <button type="button" onClick={onCancelar} className="ln-pill">{t(onMudar ? 'comum.fechar' : 'comum.cancelar')}</button>
        <button type="button" onClick={criar} disabled={salvando} className="ln-primary inline-flex items-center gap-1.5 disabled:opacity-60">
          {salvando && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {rotuloCriar || t('tarefaPainel.nova.criarTarefa')}
        </button>
      </div>
    </div>
  )
}
