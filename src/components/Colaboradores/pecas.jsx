import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react'
import PessoaAvatar from '../UI/PessoaAvatar'
import { rotuloNivel, fmtCurta, nomeDiaCurto, weekday } from '../../lib/atividadesCarga'
import { SEM_SQUAD } from '../../lib/colaboradores'

// Peças visuais do painel de Colaboradores. Mesmo bento da Inicial: cartões brancos (vidro
// grafite no tema escuro) e cartões coloridos sobre o navy da Verta.

export const CARTAO = 'rounded-[28px] bg-white text-neutral-900 border border-neutral-200 shadow-[0_1px_2px_rgba(16,24,40,0.04),0_16px_40px_-24px_rgba(16,24,40,0.18)] dark:bg-transparent dark:bg-gradient-to-br dark:from-white/[.09] dark:to-white/[.03] dark:text-neutral-100 dark:border-white/10 dark:shadow-none dark:backdrop-blur'
export const FRACO = 'text-neutral-500 dark:text-neutral-400'
export const LINHA = 'bg-neutral-50 hover:bg-neutral-100 border-neutral-200/80 dark:bg-white/[.04] dark:hover:bg-white/[.08] dark:border-white/[.06]'
export const DIVISOR = 'border-neutral-200/80 dark:border-white/10'

// Cartões coloridos do topo (texto claro sobre a cor).
export const COR = {
  azul: 'bg-[#2A25F0] text-white shadow-[0_20px_60px_-25px_rgba(42,37,240,0.8)]',
  vermelho: 'bg-[#DC3F45] text-white shadow-[0_20px_60px_-25px_rgba(220,63,69,0.75)]',
  verde: 'bg-[#1F8A5B] text-white shadow-[0_20px_60px_-25px_rgba(31,138,91,0.7)]',
}

// Saúde da pessoa (os níveis são os do módulo Atividades; as cores, do bento).
export const SAUDE = {
  sobrecarregado: { ponto: 'bg-rose-500', pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-400/25' },
  no_limite: { ponto: 'bg-amber-500', pill: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-400/25' },
  ok: { ponto: 'bg-emerald-500', pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-400/25' },
  livre: { ponto: 'bg-sky-500', pill: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-400/25' },
  sem_leitura: { ponto: 'bg-neutral-400', pill: 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-white/[.06] dark:text-neutral-300 dark:border-white/10' },
}

/** Cor de uma ocupação (0 a 100+): azul até 70, verde até 90, âmbar até 100, vermelho acima. */
export function corOcupacao(pct) {
  if (pct >= 100) return 'bg-rose-500'
  if (pct >= 90) return 'bg-amber-500'
  if (pct >= 70) return 'bg-emerald-500'
  return 'bg-[#2A25F0] dark:bg-indigo-400'
}

export const pct = (r) => `${Math.round((Number(r) || 0) * 100)}%`

export function Avatar({ pessoa, size = 40, className = '' }) {
  return <PessoaAvatar pessoa={{ id: pessoa.id, name: pessoa.nome, foto_url: pessoa.foto_url }} size={size} className={className} />
}

export function PillSaude({ nivel, className = '' }) {
  const s = SAUDE[nivel] || SAUDE.sem_leitura
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${s.pill} ${className}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.ponto}`} />
      {rotuloNivel(nivel)}
    </span>
  )
}

/** Seletor em pílulas. `sobre`: 'claro' (cartão branco) | 'cor' (cartão colorido) | 'navy' (fundo da página). */
export function Segmento({ opcoes, valor, onChange, sobre = 'claro', rotulo }) {
  const c = {
    claro: { caixa: 'bg-neutral-100 border-neutral-200 dark:bg-black/30 dark:border-white/10', on: 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900', off: 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100' },
    cor: { caixa: 'bg-black/15 border-white/20', on: 'bg-white text-neutral-900', off: 'text-white/80 hover:text-white' },
    navy: { caixa: 'bg-white/10 border-white/15', on: 'bg-white text-[#020027]', off: 'text-indigo-100/75 hover:text-white' },
  }[sobre]
  return (
    <div role="radiogroup" aria-label={rotulo} className={`inline-flex flex-wrap items-center rounded-[18px] border p-0.5 text-[11px] font-medium ${c.caixa}`}>
      {opcoes.map((o) => (
        <button
          key={o.v} type="button" role="radio" aria-checked={valor === o.v} onClick={() => onChange(o.v)}
          className={`px-2.5 py-1 rounded-full transition whitespace-nowrap ${valor === o.v ? c.on : c.off}`}
        >
          {o.l}
        </button>
      ))}
    </div>
  )
}

/** Filtro por squad, sobre o navy da página: Todos, um botão por squad e "Sem squad" quando há o que mostrar. */
export function FiltroSquad({ squads = [], temSemSquad = false, valor, onChange, t }) {
  if (!squads.length) return null
  const opcoes = [
    { v: '', l: t('colaboradores.squad.todos') },
    ...squads.map((s) => ({ v: s.id, l: `${s.emoji ? `${s.emoji} ` : ''}${s.name}` })),
    ...(temSemSquad ? [{ v: SEM_SQUAD, l: t('colaboradores.squad.sem') }] : []),
  ]
  return <Segmento sobre="navy" rotulo={t('colaboradores.squad.rotulo')} opcoes={opcoes} valor={valor} onChange={onChange} />
}

/** Barra de ocupação: até 100% na cor da faixa; o que passa disso fica marcado em vermelho. */
export function BarraOcupacao({ valor, className = '' }) {
  const v = Math.max(0, Number(valor) || 0)
  return (
    <div className={`h-1.5 rounded-full bg-neutral-200/80 dark:bg-white/10 overflow-hidden ${className}`}>
      <div className={`h-full rounded-full ${corOcupacao(v)}`} style={{ width: `${Math.min(100, v)}%` }} />
    </div>
  )
}

/** Dez dias úteis de carga: uma barra por dia, com a altura da ocupação daquele dia. */
export function CargaDias({ resumo = [], altura = 28, rotulos = false, sobre = 'claro' }) {
  if (!resumo.length) return null
  const trilho = sobre === 'cor' ? 'bg-white/15' : 'bg-neutral-100 dark:bg-white/[.06]'
  return (
    <div className="flex items-end gap-1">
      {resumo.map((d) => {
        const r = d.capacidade ? d.carga / d.capacidade : 0
        const p = Math.round(r * 100)
        const cor = sobre === 'cor' ? (p >= 100 ? 'bg-[#FFB4B4]' : 'bg-white') : corOcupacao(p)
        return (
          <div key={d.data} className="flex-1 min-w-0 flex flex-col items-center gap-1" title={`${nomeDiaCurto(weekday(d.data))} ${fmtCurta(d.data)}: ${p}%`}>
            <div className={`w-full rounded-[5px] flex items-end overflow-hidden ${trilho}`} style={{ height: altura }}>
              <div className={`w-full rounded-[5px] ${cor}`} style={{ height: `${Math.max(p > 0 ? 8 : 0, Math.min(100, p))}%` }} />
            </div>
            {rotulos && <span className={`text-[9px] leading-none uppercase ${sobre === 'cor' ? 'text-white/70' : FRACO}`}>{nomeDiaCurto(weekday(d.data)).slice(0, 1)}</span>}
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
          : (ultima ? 'bg-[#2A25F0] dark:bg-indigo-400' : 'bg-indigo-200 dark:bg-indigo-400/35')
        return <span key={i} className={`flex-1 min-w-[4px] rounded-[3px] ${cor}`} style={{ height: `${Math.max(v > 0 ? 12 : 4, (v / max) * 100)}%` }} />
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
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'
      : 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'
  return (
    <span className={`inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${cor} ${className}`}>
      <Icone className="w-3 h-3" />
      {sobe ? '+' : ''}{Math.round(valor * 100)}%
    </span>
  )
}

// Ícone "i": abre a explicação da regra. Fecha no clique fora e no Esc; a caixa anda para a
// esquerda o necessário para caber na tela.
export function InfoRegra({ titulo, itens, rotuloBotao, sobre = 'claro' }) {
  const [aberto, setAberto] = useState(false)
  const [desloca, setDesloca] = useState(0)
  const ref = useRef(null)
  const caixa = useRef(null)
  useLayoutEffect(() => {
    if (!aberto || !caixa.current || !ref.current) return
    const x = ref.current.getBoundingClientRect().left
    const tela = Math.min(window.innerWidth, window.visualViewport?.width || Infinity, document.documentElement.clientWidth)
    const alvo = Math.max(8, Math.min(x, tela - 8 - caixa.current.offsetWidth))
    setDesloca(alvo - x)
  }, [aberto])
  useEffect(() => {
    if (!aberto) return undefined
    const fora = (e) => { if (ref.current && !ref.current.contains(e.target)) setAberto(false) }
    const esc = (e) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', esc) }
  }, [aberto])
  const chip = sobre === 'cor'
    ? 'bg-white/15 border-white/25 text-white'
    : 'bg-neutral-50 border-neutral-200 text-neutral-500 dark:bg-white/[.06] dark:border-white/10 dark:text-neutral-300'
  return (
    <span ref={ref} className="relative inline-flex">
      <button
        type="button" onClick={() => setAberto((v) => !v)} aria-label={rotuloBotao} aria-expanded={aberto} title={rotuloBotao}
        className={`grid place-items-center w-5 h-5 rounded-full border transition hover:scale-105 ${chip}`}
      >
        <Info className="w-3 h-3" />
      </button>
      {aberto && (
        <span ref={caixa} role="dialog" style={{ left: desloca }} className="absolute top-7 z-30 w-[min(360px,80vw)] rounded-2xl border border-white/10 bg-[#141416]/95 p-4 text-left normal-case tracking-normal text-neutral-200 shadow-2xl backdrop-blur">
          <span className="block text-xs font-semibold text-white">{titulo}</span>
          <span className="mt-2.5 block space-y-2.5">
            {itens.map((it) => (
              <span key={it.nome} className="block">
                <span className="block text-[12px] font-medium text-white">{it.nome}</span>
                <span className="block text-[11px] font-normal leading-relaxed text-neutral-400">{it.regra}</span>
              </span>
            ))}
          </span>
        </span>
      )}
    </span>
  )
}

/** Marcador pulsante para um número ou bloco que ainda está chegando. `sobre='cor'` em cartão colorido. */
export function Pulso({ className = '', sobre = 'claro' }) {
  return <span aria-hidden="true" className={`inline-block rounded-lg animate-pulse ${sobre === 'cor' ? 'bg-white/25' : 'bg-neutral-200 dark:bg-white/10'} ${className}`} />
}

export function Esqueleto({ className = '' }) {
  return <div className={`rounded-[28px] bg-white/[.07] border border-white/10 animate-pulse ${className}`} />
}
