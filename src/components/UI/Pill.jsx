// Classes literais (o Tailwind não enxerga classe montada por template).
const COR = {
  muted: 'text-rl-muted bg-rl-surface border-rl-border',
  purple: 'text-rl-purple bg-rl-purple/10 border-rl-purple/30',
  green: 'text-rl-green bg-rl-green/10 border-rl-green/30',
  gold: 'text-rl-gold bg-rl-gold/10 border-rl-gold/30',
  red: 'text-rl-red bg-rl-red/10 border-rl-red/30',
  cyan: 'text-rl-cyan bg-rl-cyan/10 border-rl-cyan/30',
}

/** Selo de status. `cor` = uma das chaves acima; `color`/`bg` só para cor que vem do dado (status da Central). */
export default function Pill({ cor = 'muted', color, bg, title, className = '', children }) {
  const style = color || bg ? { color, backgroundColor: bg, borderColor: bg } : undefined
  return (
    <span title={title} style={style} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-2xs font-semibold whitespace-nowrap ${style ? '' : COR[cor] || COR.muted} ${className}`}>
      {children}
    </span>
  )
}
