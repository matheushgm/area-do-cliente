import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import PessoaAvatar from '../UI/PessoaAvatar'
import { FRACO } from '../Inicial/bento'
import { rotuloNivel, fmtCurta, nomeDiaCurto, weekday } from '../../lib/atividadesCarga'

// Peças visuais do painel de Colaboradores. As do bento (cartões, seletor, ícone "i") são de ../Inicial/bento.

// Saúde da pessoa (os níveis são os do módulo Atividades; as cores, do bento).
export const SAUDE = {
  sobrecarregado: { ponto: 'bg-rl-red', pill: 'bg-rl-red/10 text-rl-red border-rl-red/30' },
  no_limite: { ponto: 'bg-rl-yellow', pill: 'bg-rl-gold/10 text-rl-gold border-rl-gold/30' },
  ok: { ponto: 'bg-rl-green', pill: 'bg-rl-green/10 text-rl-green border-rl-green/30' },
  livre: { ponto: 'bg-rl-cyan', pill: 'bg-rl-cyan/10 text-rl-cyan border-rl-cyan/30' },
  sem_leitura: { ponto: 'bg-rl-muted', pill: 'bg-rl-surface text-rl-subtle border-rl-border' },
}

/** Cor de uma ocupação (0 a 100+): azul até 70, verde até 90, âmbar até 100, vermelho acima. */
export function corOcupacao(pct) {
  if (pct >= 100) return 'bg-rl-red'
  if (pct >= 90) return 'bg-rl-yellow'
  if (pct >= 70) return 'bg-rl-green'
  return 'bg-rl-fill'
}

export const pct = (r) => `${Math.round((Number(r) || 0) * 100)}%`

export function Avatar({ pessoa, size = 40, className = '' }) {
  return <PessoaAvatar pessoa={{ id: pessoa.id, name: pessoa.nome, foto_url: pessoa.foto_url }} size={size} className={className} />
}

export function PillSaude({ nivel, className = '' }) {
  const s = SAUDE[nivel] || SAUDE.sem_leitura
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium whitespace-nowrap ${s.pill} ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.ponto}`} />
      {rotuloNivel(nivel)}
    </span>
  )
}

/** Barra de ocupação: até 100% na cor da faixa; o que passa disso fica marcado em vermelho. */
export function BarraOcupacao({ valor, className = '' }) {
  const v = Math.max(0, Number(valor) || 0)
  return (
    <div className={`h-1.5 rounded-full bg-rl-border/80 overflow-hidden ${className}`}>
      <div className={`h-full rounded-full ${corOcupacao(v)}`} style={{ width: `${Math.min(100, v)}%` }} />
    </div>
  )
}

/** Dez dias úteis de carga: uma barra por dia, com a altura da ocupação daquele dia. */
export function CargaDias({ resumo = [], altura = 28, rotulos = false, sobre = 'claro' }) {
  if (!resumo.length) return null
  const trilho = sobre === 'cor' ? 'bg-white/15' : 'bg-rl-surface'
  return (
    <div className="flex items-end gap-1">
      {resumo.map((d) => {
        const r = d.capacidade ? d.carga / d.capacidade : 0
        const p = Math.round(r * 100)
        const cor = sobre === 'cor' ? (p >= 100 ? 'bg-rl-yellow' : 'bg-white') : corOcupacao(p)
        return (
          <div key={d.data} className="flex-1 min-w-0 flex flex-col items-center gap-1" title={`${nomeDiaCurto(weekday(d.data))} ${fmtCurta(d.data)}: ${p}%`}>
            <div className={`w-full rounded flex items-end overflow-hidden ${trilho}`} style={{ height: altura }}>
              <div className={`w-full rounded ${cor}`} style={{ height: `${Math.max(p > 0 ? 8 : 0, Math.min(100, p))}%` }} />
            </div>
            {rotulos && <span className={`text-2xs leading-none uppercase ${sobre === 'cor' ? 'text-white/70' : FRACO}`}>{nomeDiaCurto(weekday(d.data)).slice(0, 1)}</span>}
          </div>
        )
      })}
    </div>
  )
}

/** Entregas por semana (a última barra é a semana que termina hoje). */
export function Semanas({ valores = [], altura = 24, sobre = 'claro', titulo }) {
  const max = Math.max(1, ...valores)
  return (
    <div className="flex items-end gap-[3px]" style={{ height: altura }} title={titulo}>
      {valores.map((v, i) => {
        const ultima = i === valores.length - 1
        const cor = sobre === 'cor'
          ? (ultima ? 'bg-white' : 'bg-white/45')
          : (ultima ? 'bg-rl-fill' : 'bg-rl-purple/30')
        return <span key={i} className={`flex-1 min-w-[4px] rounded-sm ${cor}`} style={{ height: `${Math.max(v > 0 ? 12 : 4, (v / max) * 100)}%` }} />
      })}
    </div>
  )
}

/** Variação contra o período anterior. `sobre='cor'` para cartão colorido. */
export function Variacao({ valor, sobre = 'claro', className = '' }) {
  if (valor == null) return null
  const sobe = valor >= 0
  const Icone = sobe ? ArrowUpRight : ArrowDownRight
  const cor = sobre === 'cor'
    ? 'bg-white/15 text-white'
    : sobe
      ? 'bg-rl-green/10 text-rl-green'
      : 'bg-rl-red/10 text-rl-red'
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-2xs font-medium tabular-nums ${cor} ${className}`}>
      <Icone className="w-3 h-3" />
      {sobe ? '+' : ''}{Math.round(valor * 100)}%
    </span>
  )
}

/** Marcador pulsante para um número ou bloco que ainda está chegando. `sobre='cor'` em cartão colorido. */
export function Pulso({ className = '', sobre = 'claro' }) {
  return <span aria-hidden="true" className={`inline-block rounded-lg animate-pulse ${sobre === 'cor' ? 'bg-white/25' : 'bg-rl-border'} ${className}`} />
}
