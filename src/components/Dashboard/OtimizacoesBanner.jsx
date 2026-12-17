// Atalho da home pra central /otimizacoes: quantas sugestões do playbook
// esperam uma pessoa (a aba Fazer), em quantos clientes, e os 3 clientes mais urgentes.
import { Sparkles, ChevronRight, Loader2 } from 'lucide-react'
import { useSugestoesGlobais } from '../../hooks/useSugestoesGlobais'
import { agruparPorCliente, separarItens } from '../../lib/otimizacoesTela'
import { useI18n } from '../../i18n'

export default function OtimizacoesBanner({ dash, onAbrir }) {
  const { t } = useI18n()
  const sg = useSugestoesGlobais(dash)
  const { fazer } = separarItens({ pendentes: sg.pendentes, historico: sg.historico })
  const nomes = new Map(sg.grupos.map((g) => [g.projectId, g.nome]))
  const grupos = agruparPorCliente(fazer, (i) => i.d?.nomeCliente || nomes.get(i.projectId) || '')
  const n = fazer.length
  const urgentes = fazer.filter((i) => i.s.prioridade === 'urgente').length
  if (!sg.loading && n === 0) return null
  const top = grupos.slice(0, 3)
  return (
    <button
      onClick={onAbrir}
      className="w-full text-left glass-card border border-rl-purple/30 bg-rl-purple/5 hover:bg-rl-purple/10 transition-colors px-4 py-3 flex items-center gap-3"
    >
      <span className="w-9 h-9 rounded-full bg-rl-purple/15 flex items-center justify-center shrink-0">
        {sg.loading && n === 0 ? <Loader2 className="w-4 h-4 text-rl-purple animate-spin" /> : <Sparkles className="w-4 h-4 text-rl-purple" />}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-rl-text">
          {sg.loading && n === 0
            ? t('home.otimizacoes.calculando')
            : <>{t('home.otimizacoes.resumo', { otimizacoes: t('home.otimizacoes.otimizacoes', { count: n }), clientes: t('home.otimizacoes.clientes', { count: grupos.length }) })}{urgentes > 0 && <span className="text-rl-red"> · {t('home.otimizacoes.urgentes', { count: urgentes })}</span>}</>}
        </p>
        {top.length > 0 && (
          <p className="text-xs text-rl-muted truncate mt-0.5">
            {top.map((g) => `${g.titulo} (${g.itens.length})`).join(' · ')}{grupos.length > 3 ? ` · +${grupos.length - 3}` : ''}
          </p>
        )}
      </div>
      <span className="text-xs font-semibold text-rl-purple flex items-center gap-1 shrink-0">{t('comum.abrir')} <ChevronRight className="w-4 h-4" /></span>
    </button>
  )
}
