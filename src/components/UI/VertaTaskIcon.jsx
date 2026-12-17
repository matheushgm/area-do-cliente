// Check isométrico do VertaTask (public/vertatask-icone.svg) em traço, no formato dos ícones
// do lucide-react (24×24, traço 2, cor do texto), para ficar com o mesmo peso no menu.
export default function VertaTaskIcon({ className, ...props }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true" className={className} {...props}>
      <path d="M2 8.15L8.67 12L22 4.3V12L8.67 19.7L2 15.85Z" />
    </svg>
  )
}
