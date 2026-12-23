// Respostas do questionário (Produto / Serviço e Personas): leitura em linhas agrupadas por assunto; clicar
// abre a edição no lugar, com a pergunta inteira e a orientação. Em Personas cada linha digitada é uma resposta.
import { useState } from 'react'
import { useI18n } from '../../i18n'
import Tabs from '../UI/Tabs'

export const temResposta = (v) => (Array.isArray(v) ? v.some((x) => x?.trim()) : !!v?.trim?.())
const cheias = (v) => v.filter((x) => x?.trim())

export default function Respostas({ cfg, respostas, onMudar }) {
  const { ns, perguntas, grupos, lista } = cfg
  const { t } = useI18n()
  const [filtro, setFiltro] = useState('todas')
  const [aberta, setAberta] = useState(null)
  const tem = (id) => temResposta(respostas[id])
  const sem = perguntas.filter((q) => !tem(q.id)).length
  // a aberta continua na lista enquanto é respondida, mesmo no filtro "Sem resposta"
  const visivel = (id) => filtro === 'todas' || !tem(id) || id === aberta

  function fechar(id) {
    setAberta(null)
    requestAnimationFrame(() => document.getElementById(`resposta-${id}`)?.focus())
  }

  const blocos = grupos.map((g) => ({ ...g, ids: g.perguntas.filter(visivel) })).filter((g) => g.ids.length)
  return (
    <>
      <Tabs
        pequeno valor={filtro} onChange={(f) => { setFiltro(f); setAberta(null) }} label={t('fichas.respostas')} className="mb-4"
        opcoes={[{ id: 'todas', label: t('fichas.todas') }, { id: 'sem', label: t('fichas.semResposta'), n: sem }]}
      />
      {!blocos.length && <p className="text-sm text-rl-muted">{t('fichas.tudoRespondido')}</p>}
      <div className="space-y-6">
        {blocos.map((g) => (
          <div key={g.id}>
            <h3 className="flex items-baseline justify-between gap-3 text-13 font-semibold text-rl-text pb-2 border-b border-rl-border">
              {t(`${ns}.grupos.${g.id}`)}
              <span className="text-xs font-normal text-rl-muted tabular-nums">{t('fichas.nDe', { n: g.perguntas.filter(tem).length, total: g.perguntas.length })}</span>
            </h3>
            {g.ids.map((id) => (id === aberta
              ? <Edicao key={id} ns={ns} id={id} lista={lista} valor={respostas[id]} onMudar={(v) => onMudar(id, v)} onFechar={() => fechar(id)} />
              : (
                <button
                  key={id} id={`resposta-${id}`} type="button" onClick={() => setAberta(id)}
                  className="w-[calc(100%+1rem)] text-left grid gap-x-5 gap-y-1 sm:grid-cols-[170px_minmax(0,1fr)] px-2 -mx-2 py-3 border-b border-rl-border/60 hover:bg-rl-surface transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-rl-purple"
                >
                  <span className="text-13 text-rl-muted">{t(`${ns}.curtas.${id}`)}</span>
                  {!tem(id) ? <span className="text-sm text-rl-purple font-medium">{t('fichas.responder')}</span>
                    : <span className="text-sm text-rl-text leading-relaxed whitespace-pre-line break-words">
                        {lista ? cheias(respostas[id]).map((r, i) => <span key={i} className="block pl-3.5 relative before:content-['•'] before:absolute before:left-0 before:text-rl-muted">{r}</span>) : respostas[id]}
                      </span>}
                </button>
              )))}
          </div>
        ))}
      </div>
    </>
  )
}

function Edicao({ ns, id, lista, valor, onMudar, onFechar }) {
  const { t } = useI18n()
  // rascunho à parte: a linha em branco que a pessoa acabou de abrir não vai para as respostas
  const [texto, setTexto] = useState(() => (lista ? cheias(valor || []).join('\n') : valor || ''))
  const base = `${ns}.perguntas.${id}`
  const pergunta = t(`${base}.label`)
  function mudar(v) {
    setTexto(v)
    onMudar(lista ? v.split('\n').map((x) => x.trim()).filter(Boolean) : v)
  }
  const ajuda = lista ? (id !== 'objecoes' && t(`${base}.hint`)) : t(`${base}.ajuda`)
  return (
    <div className="my-3 rounded-lg border border-rl-purple/30 bg-rl-surface p-4 space-y-2">
      <label htmlFor={`campo-${id}`} className="block text-sm font-semibold text-rl-text">{pergunta}</label>
      {ajuda && <p className="text-13 text-rl-muted leading-relaxed">{ajuda}</p>}
      <p className="text-13 text-rl-muted leading-relaxed">{lista ? t('fichas.umaPorLinha') : <><b>{t('fichas.exemplo')}</b> {t(`${base}.exemplo`)}</>}</p>
      <textarea
        id={`campo-${id}`} autoFocus value={texto} onChange={(e) => mudar(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onFechar() }}
        className="input-field min-h-[7rem] leading-relaxed [field-sizing:content]"
      />
      <Rodape onFechar={onFechar} />
    </div>
  )
}

export function Rodape({ onFechar }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-3">
      <button type="button" className="btn-primary btn-sm" onClick={onFechar}>{t('fichas.concluir')}</button>
      <span className="text-xs text-rl-muted">{t('fichas.gravaSozinho')}</span>
    </div>
  )
}
