// Páginas públicas do VertaTask para Google Workspace (add-on do Chat e do Docs, ver api/gworkspace.js):
// /vertatask/privacidade, /vertatask/termos e /vertatask/suporte. O Google Workspace Marketplace exige os
// três links na ficha do app, mesmo na publicação particular. NÃO renomeie os paths: estão gravados lá.
// Texto em src/i18n/locales/<idioma>/vertataskLegal.js (markdown); dados da empresa em src/lib/empresa.js.
import { Link } from 'react-router-dom'
import MarkdownView from '../components/Editor/MarkdownView'
import { useI18n } from '../i18n'
import { EMPRESA } from '../lib/empresa'
import { useFavicon, FAVICON_VERTATASK } from '../hooks/useFavicon'

const DOCS = ['privacidade', 'termos', 'suporte']

export default function VertaTaskLegal({ doc }) {
  const { t, locale } = useI18n()
  useFavicon(FAVICON_VERTATASK)
  const atual = DOCS.includes(doc) ? doc : 'privacidade'
  const data = new Date(`${EMPRESA.atualizado}T12:00:00`).toLocaleDateString(locale, { day: '2-digit', month: 'long', year: 'numeric' })

  return (
    <div className="min-h-screen bg-rl-bg text-rl-text">
      <header className="border-b border-rl-border">
        <div className="max-w-3xl mx-auto px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2.5 mr-auto">
            <img src="/vertatask-icone.svg" alt="" className="w-7 h-7" />
            <span className="font-semibold">{t('vertataskLegal.marca')}</span>
          </div>
          <nav className="flex gap-1 text-sm">
            {DOCS.map((d) => (
              <Link
                key={d}
                to={`/vertatask/${d}`}
                aria-current={d === atual ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-lg transition-colors ${d === atual ? 'bg-rl-surface font-medium text-rl-text' : 'text-rl-muted hover:text-rl-text'}`}
              >
                {t(`vertataskLegal.nav.${d}`)}
              </Link>
            ))}
          </nav>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-5 py-10 pb-24">
        <h1 className="text-3xl font-bold mb-2">{t(`vertataskLegal.${atual}.titulo`)}</h1>
        <p className="text-sm text-rl-muted mb-8">{t('vertataskLegal.atualizado', { data })}</p>
        <MarkdownView content={t(`vertataskLegal.${atual}.corpo`, EMPRESA)} codigo={false} className="vt-legal" />
      </main>

      <footer className="border-t border-rl-border">
        <p className="max-w-3xl mx-auto px-5 py-6 text-xs text-rl-muted">{t('vertataskLegal.rodape', EMPRESA)}</p>
      </footer>
    </div>
  )
}
