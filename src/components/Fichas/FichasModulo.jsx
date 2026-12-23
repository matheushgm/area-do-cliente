// Moldura de Cliente › Estratégia › Produto / Serviço e Personas: lista à esquerda, ficha à direita com o
// documento da IA (briefing ou perfil) e as respostas. Tudo grava sozinho, sempre por cima da versão mais nova
// do projeto (`updateProject` com função): o texto da IA que chega depois não desfaz o que foi digitado no meio.
//
// `cfg` diz o que muda entre as duas telas:
//   ns, chave ('produtos' | 'personas'), nome, doc e usoLp (nomes dos campos), perguntas, grupos, minimo, lista
//   (resposta em lista), criar(nome), gerar(item, onChunk), refinar, exportar(project, itens), video, Leitura.
import { useState } from 'react'
import { AlertTriangle, Link2, Loader2, Plus, Sparkles } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useI18n } from '../../i18n'
import { AutoSaveIndicator } from '../../hooks/useAutoSave.jsx'
import { useConfirmar } from '../Tarefas/Confirmacao'
import TextoEditavelIA from '../Editor/TextoEditavelIA'
import EmptyState from '../UI/EmptyState'
import Tabs from '../UI/Tabs'
import { MenuAcoes } from '../UI/CartaoSoftware'
import VideoGuide from '../VideoGuide'
import Respostas, { temResposta } from './Respostas'

export default function FichasModulo({ project, showToast, cfg, extras }) {
  const { ns, chave, perguntas, minimo, Leitura } = cfg
  const { updateProject } = useApp()
  const { t } = useI18n()
  const [confirmar, dialogo] = useConfirmar()
  const itens = project[chave] || []

  const respondidas = (x) => perguntas.filter((q) => temResposta(x.answers?.[q.id])).length
  const pronto = (x) => !!x[cfg.doc]?.trim()
  const apto = (x) => respondidas(x) >= minimo
  // a aba é escolhida ao abrir e não muda sozinha enquanto a pessoa responde
  const abrir = (x) => ({ id: x?.id, aba: x && (pronto(x) || apto(x)) ? 'doc' : 'respostas' })

  const [sel, setSel] = useState(() => abrir(itens[0]))
  const [geracoes, setGeracoes] = useState({}) // id → { texto, rodando, erro }
  const [versao, setVersao] = useState(0) // remonta a leitura quando a IA troca o texto inteiro
  const [video, setVideo] = useState(false)

  const item = itens.find((x) => x.id === sel.id) || itens[0]
  const nomeDe = (x) => x[cfg.nome]?.trim() || t('fichas.semNome')

  const mudarLista = (fn) => updateProject(project.id, (p) => ({ [chave]: fn(p[chave] || []) }))
  const mudarItem = (id, patch) => mudarLista((l) => l.map((x) => (x.id === id ? { ...x, ...(typeof patch === 'function' ? patch(x) : patch) } : x)))

  function novo() {
    const x = cfg.criar(t(`${ns}.nomePadrao`, { n: itens.length + 1 }))
    mudarLista((l) => [...l, x])
    setSel({ id: x.id, aba: 'respostas' })
  }

  async function excluir() {
    const usos = (project.landingPages || []).filter((lp) => lp[cfg.usoLp] === item.id).length
    const ok = await confirmar({
      titulo: t('fichas.excluirTitulo', { nome: nomeDe(item) }),
      texto: `${usos ? `${t('fichas.excluirUsos', { count: usos })} ` : ''}${t(`${ns}.excluirTexto`)}`,
      acao: t('comum.excluir'), perigo: true,
    })
    if (!ok) return
    mudarLista((l) => l.filter((x) => x.id !== item.id))
    setSel(abrir(itens.find((x) => x.id !== item.id)))
  }

  function pedirAoCliente() {
    let token = project.clientShareToken
    if (!token) {
      token = crypto.randomUUID()
      updateProject(project.id, { clientShareToken: token })
    }
    copiar(`${window.location.origin}/client/${token}`, t('fichas.linkCopiado'))
  }

  function copiar(texto, aviso = t('comum.copiado')) {
    navigator.clipboard.writeText(texto).then(() => showToast(aviso), () => showToast(t('fichas.naoCopiou'), 'error'))
  }

  const marcar = (id, g) => setGeracoes((m) => ({ ...m, [id]: g && { ...m[id], ...g } }))

  async function gerar(x) {
    const refazendo = pronto(x)
    marcar(x.id, { texto: '', rodando: true, erro: null })
    try {
      const texto = await cfg.gerar(x, project, (parcial) => marcar(x.id, { texto: parcial }))
      if (refazendo) return marcar(x.id, { texto, rodando: false })
      mudarItem(x.id, { [cfg.doc]: texto })
      marcar(x.id, null)
    } catch (e) {
      marcar(x.id, { texto: '', rodando: false, erro: e?.message || t('fichas.erroGerar') })
    }
  }

  function situacao(x) {
    const n = respondidas(x)
    if (geracoes[x.id]?.rodando) return [t('fichas.gerando'), 'text-rl-purple']
    if (pronto(x)) return [t(`${ns}.docPronto`), 'text-rl-green']
    if (apto(x)) return [t(`${ns}.faltaGerar`), 'text-rl-gold']
    return [n ? t('fichas.nDeRespostas', { n, total: perguntas.length }) : t('fichas.vazio'), 'text-rl-muted']
  }

  const prontos = itens.filter(pronto).length
  const esperando = itens.filter((x) => !pronto(x) && apto(x)).length

  function documento() {
    const g = geracoes[item.id]
    const erro = g?.erro && (
      <p role="alert" className="flex items-start gap-2 text-13 text-rl-red mb-4"><AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{g.erro}</p>
    )
    if (g?.rodando || g?.texto) return (
      <>
        <div className="flex items-center gap-2 flex-wrap rounded-lg bg-rl-purple/5 border border-rl-purple/20 px-4 py-3 mb-5">
          {g.rodando
            ? <p role="status" className="flex items-center gap-2 text-13 text-rl-text"><Loader2 className="w-4 h-4 animate-spin text-rl-purple" />{t('fichas.escrevendo')}</p>
            : <>
                <p className="text-13 text-rl-text flex-1 min-w-[14rem]"><b>{t('fichas.versaoNova')}</b> {t('fichas.versaoNovaTexto')}</p>
                <button type="button" className="btn-primary btn-sm" onClick={() => { mudarItem(item.id, { [cfg.doc]: g.texto }); marcar(item.id, null) }}>{t('fichas.usarNova')}</button>
                <button type="button" className="btn-secondary btn-sm" onClick={() => marcar(item.id, null)}>{t('fichas.manterAtual')}</button>
              </>}
        </div>
        <Leitura texto={g.texto} />
      </>
    )
    if (!pronto(item)) return (
      <>
        {erro}
        <EmptyState
          title={apto(item) ? t(`${ns}.prontoParaGerar`) : t('fichas.faltamRespostas')}
          subtitle={t(apto(item) ? `${ns}.prontoParaGerarTexto` : `${ns}.faltamRespostasTexto`)}
          action={apto(item)
            ? <button type="button" className="btn-primary" onClick={() => gerar(item)}><Sparkles className="w-4 h-4" />{t(`${ns}.gerar`)}</button>
            : <Caminhos onLink={pedirAoCliente} onPreencher={() => setSel({ id: item.id, aba: 'respostas' })} />}
        />
      </>
    )
    const salvar = (texto) => mudarItem(item.id, { [cfg.doc]: texto })
    return (
      <>
        {erro}
        <TextoEditavelIA
          key={item.id} valor={item[cfg.doc]} project={project} semEditar={cfg.porSecao}
          onSalvar={(texto) => { salvar(texto); setVersao((v) => v + 1) }}
          onRefinar={(texto, trecho, instrucao, onChunk) => cfg.refinar({ texto, trecho, instrucao, project, onChunk })}
          acoes={<>
            <button type="button" className="btn-ghost btn-sm" onClick={() => copiar(item[cfg.doc])}>{t('comum.copiar')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => gerar(item)}>{t('fichas.gerarDeNovo')}</button>
          </>}
          leitura={<Leitura
            key={versao} texto={item[cfg.doc]} onCopiar={copiar}
            onSalvar={(antes, depois) => mudarItem(item.id, (x) => (x[cfg.doc] === antes ? { [cfg.doc]: depois } : {}))}
          />}
        />
      </>
    )
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-x-3 gap-y-2 flex-wrap">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-rl-text">{t(`${ns}.titulo`)}</h2>
          {itens.length > 0 && (
            <p className="text-13 text-rl-muted mt-0.5">
              {[t(`${ns}.nItens`, { count: itens.length }), t(`${ns}.nProntos`, { n: prontos }), esperando > 0 && t('fichas.nEsperando', { n: esperando })].filter(Boolean).join(', ')}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <AutoSaveIndicator />
          <button type="button" className="btn-secondary" onClick={pedirAoCliente}><Link2 className="w-4 h-4" />{t('fichas.pedirAoCliente')}</button>
          <button type="button" className="btn-primary" onClick={novo}><Plus className="w-4 h-4" />{t(`${ns}.novo`)}</button>
          <MenuAcoes itens={[
            item && { id: 'pdf', label: t('fichas.exportarPdf'), onClick: () => cfg.exportar(project, itens) },
            { id: 'video', label: t('fichas.verVideo'), onClick: () => setVideo(true) },
            item && { id: 'excluir', label: t(`${ns}.excluir`), onClick: excluir },
          ].filter(Boolean)} />
        </div>
      </div>

      {video && <VideoGuide videoId={cfg.video} label={t(`${ns}.video`)} defaultOpen />}

      {!item ? (
        <EmptyState caixa title={t(`${ns}.nenhum`)} subtitle={t(`${ns}.nenhumTexto`)} action={<Caminhos onLink={pedirAoCliente} onPreencher={novo} />} />
      ) : (
        <div className="grid gap-5 md:grid-cols-[230px_minmax(0,1fr)] items-start">
          <nav aria-label={t(`${ns}.titulo`)} className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible -mx-1 px-1 py-1">
            {itens.map((x) => {
              const [texto, cor] = situacao(x)
              const ativo = x.id === item.id
              return (
                <button
                  key={x.id} type="button" aria-current={ativo ? 'true' : undefined} onClick={() => setSel(abrir(x))}
                  className={`text-left rounded-lg border px-3 py-2.5 min-w-[11rem] max-w-[16rem] md:max-w-none shrink-0 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple ${ativo ? 'bg-rl-card border-rl-border shadow-card' : 'border-transparent hover:bg-rl-surface'}`}
                >
                  <span className="block text-sm font-semibold text-rl-text truncate md:whitespace-normal md:line-clamp-2">{nomeDe(x)}</span>
                  <span className={`block text-xs mt-0.5 ${cor}`}>{texto}</span>
                </button>
              )
            })}
          </nav>

          <section className="glass-card p-4 sm:p-6 min-w-0" aria-label={nomeDe(item)}>
            <div className="flex items-center gap-3 flex-wrap mb-4">
              <input
                value={item[cfg.nome] || ''} onChange={(e) => mudarItem(item.id, { [cfg.nome]: e.target.value })}
                aria-label={t(`${ns}.nome`)} placeholder={t(`${ns}.nomePlaceholder`)}
                className="flex-1 min-w-[12rem] -mx-2 px-2 py-1 rounded-lg border border-transparent bg-transparent text-xl font-bold text-rl-text placeholder:text-rl-muted hover:border-rl-border focus:border-rl-purple focus:outline-none transition-colors"
              />
              {extras?.(item, (patch) => mudarItem(item.id, patch))}
            </div>
            <div className="mb-5">
              <Tabs
                valor={sel.aba} onChange={(aba) => setSel({ id: item.id, aba })} label={nomeDe(item)}
                opcoes={[{ id: 'doc', label: t(`${ns}.doc`) }, { id: 'respostas', label: t('fichas.respostas'), n: `${respondidas(item)}/${perguntas.length}` }]}
              />
            </div>
            {sel.aba === 'doc' ? documento() : (
              <Respostas
                key={item.id} cfg={cfg} respostas={item.answers || {}}
                onMudar={(id, valor) => mudarItem(item.id, (x) => ({ answers: { ...x.answers, [id]: valor } }))}
              />
            )}
          </section>
        </div>
      )}
      {dialogo}
    </div>
  )
}

// Item vazio: os dois jeitos de preencher.
function Caminhos({ onLink, onPreencher }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center justify-center gap-2 flex-wrap">
      <button type="button" className="btn-primary" onClick={onLink}><Link2 className="w-4 h-4" />{t('fichas.copiarLink')}</button>
      <button type="button" className="btn-secondary" onClick={onPreencher}>{t('fichas.preencherAgora')}</button>
    </div>
  )
}
