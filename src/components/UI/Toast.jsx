import { CheckCircle2, AlertTriangle } from 'lucide-react'

// topo: para telas com botões no rodapé, que o aviso cobriria
export default function Toast({ toast, topo = false }) {
  if (!toast) return null
  const isError = toast.type === 'error'
  return (
    <div className={`fixed ${topo ? 'top-4 inset-x-4 mx-auto w-fit' : 'bottom-6 right-6'} z-[100] flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-2xl text-sm font-medium animate-slide-up ${
      isError
        ? 'bg-rl-red/10 border-rl-red/30 text-rl-red'
        : 'bg-rl-card border-rl-green/30 text-rl-text'
    }`}>
      {isError
        ? <AlertTriangle className="w-4 h-4 shrink-0 text-rl-red" />
        : <CheckCircle2 className="w-4 h-4 shrink-0 text-rl-green" />
      }
      {toast.message}
    </div>
  )
}
