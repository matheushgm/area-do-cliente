// Leitura do documento da IA: texto contínuo com o índice das seções ao lado (some onde não cabe).
// LeituraBriefing = markdown do Produto / Serviço. LeituraPerfil = perfil da persona, com cada seção
// editável no lugar (o formato do texto é o que o Criativos com IA lê; ver src/lib/perfilPersona.js).
import { useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import { corpoEditado, corpoParaEditar, doresDoCorpo, paraLeitura, paresDoCorpo, secoesDoPerfil, tipoDoCorpo, trocarSecao } from '../../lib/perfilPersona'
import MarkdownView from '../Editor/MarkdownView'
import { Rodape } from './Respostas'

// `--leitura-topo`: altura do que fica preso acima do texto (o portal tem cabeçalho fixo; o backoffice, não).
export function ComIndice({ titulos, seletor, children }) {
  const { t } = useI18n()
  const ref = useRef(null)
  const ir = (i) => ref.current?.querySelectorAll(seletor)[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  return (
    <div className="grid gap-8 lg:max-xl:grid-cols-[minmax(0,1fr)_170px] min-[1400px]:grid-cols-[minmax(0,1fr)_170px] items-start">
      <div ref={ref} className="min-w-0 max-w-[72ch] [&_h1]:scroll-mt-[var(--leitura-topo,1.5rem)] [&_h2]:scroll-mt-[var(--leitura-topo,1.5rem)] [&_h3]:scroll-mt-[var(--leitura-topo,1.5rem)]">{children}</div>
      {titulos.length > 1 && (
        <nav aria-label={t('fichas.secoes')} className="hidden lg:max-xl:block min-[1400px]:block sticky top-[var(--leitura-topo,1.5rem)] border-l border-rl-border">
          {titulos.map((x, i) => (
            <button key={i} type="button" onClick={() => ir(i)} className="block w-full text-left text-xs text-rl-muted hover:text-rl-text pl-3 py-1.5 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rl-purple">{x}</button>
          ))}
        </nav>
      )}
    </div>
  )
}

export function LeituraBriefing({ texto }) {
  // o emoji do título fica no texto gravado (PDF e portal); na tela os títulos vão limpos
  const limpo = texto.replace(/^(#{1,6}\s+)[^\p{L}\d\n]+/gmu, '$1')
  // o briefing é escrito com "##"; texto só com "#" (as ofertas, lidas no portal) usa esse nível no índice
  const nivel = /^##\s/m.test(limpo) ? 2 : 1
  const titulos = [...limpo.matchAll(nivel === 2 ? /^##\s+(.+)$/gm : /^#\s+(.+)$/gm)].map((m) => m[1].replaceAll('*', ''))
  return <ComIndice titulos={titulos} seletor={`h${nivel}`}><MarkdownView content={limpo} codigo={false} /></ComIndice>
}

/** Sem `onSalvar` é só leitura (texto chegando da IA). `onSalvar(antes, depois)`: perfil inteiro. */
export function LeituraPerfil({ texto, onSalvar, onCopiar }) {
  const { t } = useI18n()
  const [edicao, setEdicao] = useState(null)
  const secoes = paraLeitura(secoesDoPerfil(texto))
  return (
    <ComIndice titulos={secoes.map((s) => s.titulo || t('fichas.inicio'))} seletor="[data-secao]">
      <div className="space-y-7">
        {/* a seção aberta fica com o que foi lido ao abrir: digitar um título nela não pode trocar as outras de lugar */}
        {(edicao ? edicao.secoes : secoes).map((s) => {
          const aberta = edicao?.i === s.i
          const titulo = s.titulo || t('fichas.inicio')
          return (
            <section key={s.i} data-secao className="scroll-mt-[var(--leitura-topo,1.5rem)]">
              <div className="flex items-center gap-1 mb-2">
                <h3 className="text-base font-semibold text-rl-text mr-1">{titulo}</h3>
                {onSalvar && !aberta && (
                  <>
                    <button type="button" className="btn-ghost btn-sm" aria-label={t('fichas.editarSecao', { titulo })} onClick={() => setEdicao({ i: s.i, secoes, base: texto })}>{t('comum.editar')}</button>
                    <button type="button" className="btn-ghost btn-sm" aria-label={t('fichas.copiarSecao', { titulo })} onClick={() => onCopiar(corpoParaEditar(s.corpo))}>{t('comum.copiar')}</button>
                  </>
                )}
              </div>
              {aberta
                ? <EdicaoSecao titulo={titulo} secao={s} base={edicao.base} onSalvar={onSalvar} onFechar={() => setEdicao(null)} />
                : <Corpo corpo={s.corpo} />}
            </section>
          )
        })}
      </div>
    </ComIndice>
  )
}

function Corpo({ corpo }) {
  const tipo = tipoDoCorpo(corpo)
  if (tipo === 'pares') return (
    <dl className="text-sm leading-relaxed">
      {paresDoCorpo(corpo).map(([nome, valor], i) => (
        <div key={i} className="grid sm:grid-cols-[170px_minmax(0,1fr)] gap-x-5 py-1.5">
          <dt className="text-rl-muted">{nome}</dt><dd className="text-rl-text">{valor}</dd>
        </div>
      ))}
    </dl>
  )
  if (tipo === 'dores') return (
    <ul className="space-y-2 text-sm leading-relaxed">
      {doresDoCorpo(corpo).dores.map((d, i) => (
        <li key={i}><b className="font-semibold text-rl-text">{d.dor}</b>{d.trava && <span className="block text-rl-muted">{d.trava}</span>}</li>
      ))}
    </ul>
  )
  return <MarkdownView content={corpo} codigo={false} />
}

function EdicaoSecao({ titulo, secao, base, onSalvar, onFechar }) {
  const { t } = useI18n()
  const [digitado, setDigitado] = useState(() => corpoParaEditar(secao.corpo))
  const gravado = useRef(base)
  function mudar(v) {
    setDigitado(v)
    const corpo = corpoEditado(v, secao.corpo)
    if (!corpo) return // seção vazia não é gravada: sumiria da tela sem dar para voltar
    const depois = trocarSecao(base, secao)(corpo)
    onSalvar(gravado.current, depois)
    gravado.current = depois
  }
  return (
    <div className="rounded-lg border border-rl-purple/30 bg-rl-surface p-4 space-y-2">
      <p className="text-13 text-rl-muted leading-relaxed">{t(`fichas.dicaSecao.${tipoDoCorpo(secao.corpo)}`)}</p>
      <textarea
        autoFocus aria-label={titulo} value={digitado} onChange={(e) => mudar(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onFechar() }}
        className="input-field min-h-[8rem] leading-relaxed [field-sizing:content]"
      />
      <Rodape onFechar={onFechar} />
    </div>
  )
}
