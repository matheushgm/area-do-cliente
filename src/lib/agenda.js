// Regras puras das reuniões do Google Agenda na tela (Minhas tarefas e Colaboradores). Self-check:
// node scripts/agenda.check.mjs. Os dados vêm de agenda_reunioes (migration 186, gravada por api/agenda.js).

const TZ = 'America/Sao_Paulo'

/** "09:00" no fuso de São Paulo. */
export function horario(iso, locale = 'pt-BR') {
  return new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso))
}

/** 'passou' | 'agora' | 'depois' em relação a `agora`. */
export function estadoDaReuniao(r, agora = new Date()) {
  const t = agora.getTime()
  if (new Date(r.fim).getTime() <= t) return 'passou'
  if (new Date(r.inicio).getTime() <= t) return 'agora'
  return 'depois'
}

/** Próxima reunião que ainda não começou (a lista vem ordenada por início), ou null. */
export function proximaReuniao(lista, agora = new Date()) {
  return lista.find((r) => estadoDaReuniao(r, agora) === 'depois') || null
}

/** Horas ocupadas por reuniões, contando uma vez o trecho em que duas se sobrepõem (duas casas decimais). */
export function horasDeReuniao(lista) {
  const trechos = lista.map((r) => [new Date(r.inicio).getTime(), new Date(r.fim).getTime()]).filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])
  let total = 0
  let fimAtual = -Infinity
  for (const [a, b] of trechos) {
    if (b <= fimAtual) continue
    total += b - Math.max(a, fimAtual)
    fimAtual = b
  }
  return Math.round((total / 3600e3) * 100) / 100
}

/** Minutos de duração. */
export const duracaoMin = (r) => Math.max(0, Math.round((new Date(r.fim) - new Date(r.inicio)) / 60e3))

/** 45 → "45 min", 60 → "1h", 135 → "2h15". */
export function fmtDuracao(min) {
  const m = Math.round(Number(min) || 0)
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const resto = m % 60
  return resto ? `${h}h${String(resto).padStart(2, '0')}` : `${h}h`
}

/** { profileId: [reuniões do dia, por início] } */
export function porPessoa(lista) {
  const mapa = {}
  for (const r of lista) (mapa[r.profile_id] ||= []).push(r)
  for (const k of Object.keys(mapa)) mapa[k].sort((a, b) => new Date(a.inicio) - new Date(b.inicio))
  return mapa
}
