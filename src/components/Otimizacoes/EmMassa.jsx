// Barra de decisão de várias otimizações de uma vez: uma justificativa para todas e um botão por tipo de
// decisão. `acoes` vem de acoesEmMassa; `progresso` = { n, total } enquanto grava; `falhas` = [{ id, texto, erro }].
import { useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useI18n } from '../../i18n'

export default function EmMassa({ total, clientes, acoes, progresso, falhas, onDecidir, onLimpar }) {
  const { t } = useI18n()
  const [motivo, setMotivo] = useState('')
  const [faltou, setFaltou] = useState(false)
  const campo = useRef(null)
  function clicar(acao) {
    const texto = motivo.trim()
    if (acao.pedeMotivo && !texto) { setFaltou(true); campo.current?.focus(); return }
    onDecidir(acao, texto || null)
  }
  if (progresso) {
    return <p role="status" className="flex items-center gap-2 py-2 text-sm font-semibold text-rl-text"><Loader2 className="w-4 h-4 animate-spin" /> {t('otimizacoes.massa.gravando', progresso)}</p>
  }
  return (
    <section aria-label={t('otimizacoes.massa.titulo')} className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="text-sm font-semibold text-rl-text">
          {t('otimizacoes.massa.selecionadas', { count: total })}
          {clientes > 1 && <span className="font-normal text-rl-muted"> · {t('otimizacoes.massa.clientes', { count: clientes })}</span>}
        </p>
        <button type="button" onClick={onLimpar} className="btn-ghost btn-sm">{t('otimizacoes.massa.limpar')}</button>
      </div>
      {falhas.length > 0 && (
        <div role="alert" className="rounded-xl bg-rl-red/10 px-4 py-3 text-13 text-rl-text max-h-32 overflow-y-auto">
          <p className="font-semibold text-rl-red">{t('otimizacoes.massa.falharam', { count: falhas.length })}</p>
          <ul className="mt-1 space-y-0.5">{falhas.map((f) => <li key={f.id} className="[overflow-wrap:anywhere]">{f.texto}: {f.erro}</li>)}</ul>
        </div>
      )}
      <label className="block text-13 font-semibold text-rl-text">
        {t('otimizacoes.massa.justificativa')}
        <textarea ref={campo} value={motivo} onChange={(e) => { setMotivo(e.target.value); setFaltou(false) }} rows={2}
          aria-invalid={faltou} aria-describedby="massa-dica" placeholder={t('otimizacoes.motivo.placeholder')} className="input-field !py-2 !px-3 mt-1.5 resize-y font-normal" />
      </label>
      <p id="massa-dica" className={`text-xs ${faltou ? 'font-semibold text-rl-red' : 'text-rl-muted'}`}>{t(faltou ? 'otimizacoes.massa.faltou' : 'otimizacoes.massa.dica')}</p>
      <div className="flex items-center gap-2 flex-wrap">
        {acoes.map((a, i) => (
          <button key={a.chave} type="button" onClick={() => clicar(a)} className={`${i === 0 && a.sim ? 'btn-primary' : 'btn-secondary'} flex-1 sm:flex-none`}>
            {t(`otimizacoes.botoes.${a.chave}`)} ({a.itens.length})
          </button>
        ))}
      </div>
    </section>
  )
}
