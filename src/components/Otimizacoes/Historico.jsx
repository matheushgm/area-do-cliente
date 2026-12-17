// Histórico de decisões em tabela. Clicar na linha abre os detalhes numa janela lateral.
import { useMemo, useState } from 'react'
import { sugestaoDaDecisao } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'
import EmptyState from '../UI/EmptyState'
import Tabs from '../UI/Tabs'
import { diasAtras, fmtDataHora, tituloAcao } from './comum'

const PERIODOS = { todos: Infinity, hoje: 0, d7: 6, d30: 29 }
const EXEC_CLS = { executada: 'text-rl-green', erro: 'text-rl-red', bloqueada: 'text-rl-gold', pendente: 'text-rl-purple' }
const PAGINA = 100

export default function Historico({ itens, onAbrir, semCliente = false }) {
  const { t, locale } = useI18n()
  const [status, setStatus] = useState('todos')
  const [periodo, setPeriodo] = useState('todos')
  const [limite, setLimite] = useState(PAGINA)
  const noPeriodo = useMemo(() => itens.filter((d) => periodo === 'todos' || diasAtras(d.decidida_em || d.created_at) <= PERIODOS[periodo]), [itens, periodo])
  const doStatus = (st) => noPeriodo.filter((d) => st === 'todos' || d.status === st)
  const visiveis = doStatus(status)
  const mudar = (fn) => (v) => { fn(v); setLimite(PAGINA) }
  return (
    <div className="flex flex-col gap-3 lg:min-h-0 lg:flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs valor={status} onChange={mudar(setStatus)} label={t('otimizacoes.historico.resultado')}
          opcoes={['todos', 'aceita', 'recusada', 'descartada'].map((id) => ({ id, label: t(`otimizacoes.historico.filtro.${id}`), n: doStatus(id).length }))} />
        <select value={periodo} onChange={(e) => mudar(setPeriodo)(e.target.value)} aria-label={t('otimizacoes.historico.periodo')} className="input-field !w-auto !py-2 !px-3 !pr-8 text-13">
          {Object.keys(PERIODOS).map((p) => <option key={p} value={p}>{t(`otimizacoes.periodos.${p}`)}</option>)}
        </select>
      </div>
      {!visiveis.length ? <EmptyState caixa title={t(itens.length ? 'otimizacoes.historico.vazioFiltros' : 'otimizacoes.historico.vazio')} /> : (
        <div className="glass-card overflow-auto lg:min-h-0 lg:flex-1">
          <table className={`w-full ${semCliente ? 'min-w-[640px]' : 'min-w-[820px]'} text-13`}>
            <thead>
              <tr className="text-left text-xs text-rl-muted">
                {['quando', !semCliente && 'cliente', 'otimizacao', 'resultado', 'quem'].filter(Boolean).map((c) => <th key={c} className="sticky top-0 bg-rl-surface font-semibold px-4 py-2 whitespace-nowrap">{t(`otimizacoes.historico.colunas.${c}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {visiveis.slice(0, limite).map((d) => {
                const s = sugestaoDaDecisao(d)
                const alvo = s.caminho.anuncio || s.caminho.conjunto || s.caminho.campanha || s.conta
                const exec = d.status === 'aceita' ? d.execucao_status : null
                const cls = exec ? EXEC_CLS[exec] || 'text-rl-subtle' : d.status === 'recusada' ? 'text-rl-red' : 'text-rl-subtle'
                return (
                  <tr key={d.id} onClick={() => onAbrir(d)} className="border-t border-rl-border align-top cursor-pointer hover:bg-rl-surface">
                    <td className="px-4 py-2.5 whitespace-nowrap text-rl-muted">{fmtDataHora(d.decidida_em || d.created_at, locale)}</td>
                    {!semCliente && <td className="px-4 py-2.5 font-semibold text-rl-text">{d.nomeCliente}</td>}
                    <td className="px-4 py-2.5 max-w-sm">
                      <button type="button" className="font-medium text-rl-text text-left hover:text-rl-purple" onClick={(e) => { e.stopPropagation(); onAbrir(d) }}>{tituloAcao(s, t)}</button>
                      <span className="block text-xs text-rl-muted truncate" title={alvo}>{alvo}</span>
                    </td>
                    <td className="px-4 py-2.5 max-w-xs">
                      <span className={`font-semibold ${cls}`}>{exec ? t(`otimizacoes.execucaoCurta.${exec}`) : t(`otimizacoes.status.${d.status}`)}</span>
                      {d.motivo && <span className="block text-xs text-rl-muted truncate" title={d.motivo}>{d.motivo}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-rl-subtle">{d.aprovada_por || d.decidida_por || '-'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {visiveis.length > limite && <button type="button" onClick={() => setLimite((n) => n + PAGINA)} className="btn-ghost w-full rounded-none border-t-rl-border">{t('otimizacoes.historico.mostrarMais', { count: visiveis.length - limite })}</button>}
        </div>
      )}
    </div>
  )
}
