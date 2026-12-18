// Painel lateral de um anúncio da Central. É onde o anúncio se lê e se edita: cada bloco
// (nome e tipo, peça, roteiro, detalhes, resultado) grava sozinho, sem "Salvar" no fim.
// Peça nova depois de o cliente reprovar vira a versão seguinte e a anterior fica no histórico.
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { X, Pencil, Trash2, ExternalLink, Play, FileText, Check, Upload, Loader2, ArrowUp, ArrowDown, History, Undo2 } from 'lucide-react'
import Modal from '../UI/Modal'
import Tabs from '../UI/Tabs'
import AnexoPreview from '../UI/AnexoPreview'
import MarkdownView from '../Editor/MarkdownView'
import { useI18n } from '../../i18n'
import { FASES_CENTRAL, secoesDoRoteiro, andamentoDoAnuncio, funilDoRoteiro, voltaDaEtapa } from '../../lib/etapasCentral'
import { copyEmLeva } from '../../lib/copyLevas'
import { uploadFile, deleteFile } from '../../lib/supabase'
import {
  ATTACHMENT_BUCKET, FORMATOS, arquivosDoAd, espelhoLegado, caminhoArquivo, lerMedidas, formatoDoArquivo, useUrlsAssinadas,
} from './arquivosCriativo'
import { TIPOS_ANUNCIO, suggestNome } from './anuncioDados'
import { RESULTADO_OPTIONS, APROVACAO_BY_ID, normalizarPasta, todayISO } from './debriefingData'
import { FUNNELS, FUNNELS_BY_ID } from '../Kickoff/KickoffFunnelRecommendations'

const MarkdownEditor = lazy(() => import('../Editor/MarkdownEditor'))

// A peça atual vai para o histórico e o anúncio passa para a versão seguinte, sem aprovação.
export function novaVersao(x, { arquivos = [], url = '' }) {
  return {
    version: (x.version || 1) + 1,
    versionHistory: [...(x.versionHistory || []), {
      version: x.version || 1,
      url: x.url || null,
      attachmentPath: x.attachmentPath || null,
      attachmentName: x.attachmentName || null,
      arquivos: arquivosDoAd(x),
      aprovacao: x.aprovacao || null,
      archivedAt: new Date().toISOString(),
    }],
    aprovacao: null,
    url,
    arquivos,
    ...espelhoLegado(arquivos),
  }
}

export default function PainelAnuncio({
  ad, etapa, acao, campanhas = [], pastas = [], projectId, numSugestao = 1,
  editarRoteiro = false, onClose, onAtualizar, onVoltar, onExcluir,
}) {
  const { t, locale } = useI18n()
  const [verArquivo, setVerArquivo] = useState(null) // { anexos, indice }
  const [inteiro, setInteiro] = useState(false)
  const [rascunho, setRascunho] = useState(editarRoteiro ? (ad.copy || '') : null) // null = lendo
  const [subindo, setSubindo] = useState(false)
  const [erroUpload, setErroUpload] = useState('')
  const [arrastando, setArrastando] = useState(false)
  const inputArquivos = useRef(null)

  const fase = FASES_CENTRAL.find((f) => f.etapas.some((e) => e.id === etapa))
  const arquivos = arquivosDoAd(ad)
  const urls = useUrlsAssinadas(arquivos.map((a) => a.path))
  const secoes = secoesDoRoteiro(ad.copy)
  const c = ad.copyAprovacao || {}
  const reprovada = ad.aprovacao?.status === 'reprovado'
  const motivo = etapa === 'peca_ajustar' ? ad.aprovacao?.motivo : etapa === 'roteiro_ajustar' ? c.motivo : null
  const etapaFunil = funilDoRoteiro(ad.copy)
  const funil = etapaFunil ? t(`central.fluxo.funil.${etapaFunil}`) : FUNNELS_BY_ID[ad.funilId]?.label
  const situacaoCopy = c.status === 'aprovado' && c.editado ? t('centralAnuncio.copyEditada') : c.status ? t(`centralAnuncio.copyTitulo.${c.status}`) : null
  const quando = (iso) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(locale, { day: '2-digit', month: '2-digit' }) : '')
  const hora = ad.updatedAt ? new Date(ad.updatedAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }) : null
  const set = (campo, valor) => onAtualizar({ [campo]: valor })
  const volta = voltaDaEtapa(ad, etapa)
  const nomeEtapa = (id) => `${t(`central.fluxo.fase.${FASES_CENTRAL.find((f) => f.etapas.some((e) => e.id === id))?.id}`)} · ${t(`central.fluxo.etapa.${id}`)}`

  // Desfazer com consequência fora do anúncio (link do cliente, leva, aprovação) pergunta antes.
  function voltar() {
    const chave = volta.levaId ? etapa : ['subir', 'peca_cliente'].includes(etapa) ? etapa : null
    if (chave && !window.confirm(t(`central.painel.voltarAviso.${chave}`, { leva: c.levaNome || '' }))) return
    onVoltar()
  }

  // Arquivo guardado numa versão antiga continua no Storage: o cliente compara.
  const noHistorico = (path) => (ad.versionHistory || []).some((v) => v.attachmentPath === path || (v.arquivos || []).some((a) => a.path === path))

  async function subirArquivos(lista) {
    const files = [...(lista || [])]
    if (!files.length) return
    setErroUpload('')
    setSubindo(true)
    const novos = []
    try {
      for (const file of files) {
        const med = await lerMedidas(file)
        const formato = ad.tipo === 'carrossel' ? 'card' : formatoDoArquivo({ name: file.name, ...med })
        const path = caminhoArquivo(projectId, ad.id, formato, file.name)
        if (!(await uploadFile(ATTACHMENT_BUCKET, path, file))) {
          setErroUpload(t('centralAnuncio.falhaUpload', { nome: file.name }))
          continue
        }
        novos.push({ path, name: file.name, formato, midia: med.midia, largura: med.largura, altura: med.altura })
      }
    } catch (err) {
      console.error('[Central upload]', err)
      setErroUpload(err?.message || t('centralAnuncio.erroUpload'))
    } finally {
      setSubindo(false)
      if (inputArquivos.current) inputArquivos.current.value = ''
    }
    if (!novos.length) return
    // Lido na hora de gravar (o upload demora): o anúncio pode ter mudado no meio.
    onAtualizar((x) => {
      if (x.aprovacao?.status === 'reprovado') return novaVersao(x, { arquivos: novos })
      const lista2 = [...arquivosDoAd(x).filter((a) => !novos.some((n) => n.path === a.path)), ...novos]
      return { arquivos: lista2, ...espelhoLegado(lista2) }
    })
  }

  function mudarArquivos(fn) {
    onAtualizar((x) => {
      const lista2 = fn(arquivosDoAd(x))
      return { arquivos: lista2, ...espelhoLegado(lista2) }
    })
  }

  function removerArquivo(path) {
    if (!noHistorico(path)) deleteFile(ATTACHMENT_BUCKET, path).catch(() => {})
    mudarArquivos((l) => l.filter((a) => a.path !== path))
  }

  function mover(i, delta) {
    mudarArquivos((l) => {
      const j = i + delta
      if (j < 0 || j >= l.length) return l
      const n = [...l]
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })
  }

  function salvarLink(url) {
    const limpo = url.trim()
    if (limpo === (ad.url || '')) return
    onAtualizar((x) => (x.aprovacao?.status === 'reprovado' && limpo ? novaVersao(x, { url: limpo }) : { url: limpo }))
  }

  function salvarRoteiro() {
    onAtualizar({ copy: rascunho })
    setRascunho(null)
  }

  const escolherArquivos = () => inputArquivos.current?.click()
  const sugestao = () => suggestNome({ tipo: ad.tipo, campanha: campanhas.find((x) => x.id === ad.campanhaId), dateStr: ad.createdAt, num: numSugestao })

  return (
    <Modal onClose={onClose} tipo="lado" maxWidth="xl" aria-label={ad.nome || t('central.anuncio')} className="flex flex-col">
      <header className="px-6 pt-5 pb-4 border-b border-rl-border space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rl-purple/10 text-rl-purple">
            {fase && t(`central.fluxo.fase.${fase.id}`)} · {t(`central.fluxo.etapa.${etapa}`)}
          </span>
          {funil && <span className="text-xs text-rl-muted">{funil}</span>}
          {(ad.version || 1) > 1 && <span className="text-xs font-semibold text-rl-muted">v{ad.version}</span>}
          <button type="button" onClick={onClose} className="btn-ghost btn-sm ml-auto" aria-label={t('comum.fechar')}>
            <X className="w-4 h-4" />
          </button>
        </div>
        <div>
          <label htmlFor="painel-nome" className="text-xs text-rl-muted">{t('central.painel.nome')}</label>
          <div className="flex gap-2 mt-1">
            <Texto
              id="painel-nome"
              valor={ad.nome || ''}
              onSalvar={(v) => v.trim() && set('nome', v.trim())}
              className="input-field flex-1 font-mono text-sm"
              maxLength={80}
            />
            <button type="button" onClick={() => set('nome', sugestao())} className="btn-secondary btn-sm" title={t('centralAnuncio.sugerirDica')}>
              {t('centralAnuncio.sugerir')}
            </button>
          </div>
        </div>
        <Tabs
          label={t('centralAnuncio.tipoAnuncio')}
          opcoes={TIPOS_ANUNCIO.map(({ id, label, Icon }) => ({ id, label, icon: Icon }))}
          valor={ad.tipo}
          onChange={(id) => id !== ad.tipo && set('tipo', id)}
        />
      </header>

      <div className="flex-1 px-6 py-5 space-y-6">
        {motivo && (
          <div className="rounded-xl border border-rl-gold/40 bg-rl-gold/10 px-4 py-3">
            <p className="text-2xs font-bold uppercase tracking-wider text-rl-gold">{t('central.painel.motivo')}</p>
            <p className="text-13 text-rl-text mt-1 whitespace-pre-wrap">{motivo}</p>
            {etapa === 'roteiro_ajustar' && c.sugestao && <p className="text-13 text-rl-subtle mt-2 whitespace-pre-wrap">{c.sugestao}</p>}
            {etapa === 'peca_ajustar' && ad.aprovacao?.sugestao && <p className="text-13 text-rl-subtle mt-2 whitespace-pre-wrap">{ad.aprovacao.sugestao}</p>}
            {etapa === 'peca_ajustar' && <p className="text-xs text-rl-muted mt-2">{t('central.painel.novaVersaoDica', { n: (ad.version || 1) + 1 })}</p>}
          </div>
        )}

        <Secao titulo={t('central.painel.peca')}>
          {arquivos.length > 0 && (
            <ul className="space-y-1.5">
              {arquivos.map((arq, i) => (
                <li key={arq.path} className="flex items-center gap-2.5 rounded-lg border border-rl-border px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setVerArquivo({ anexos: arquivos, indice: i })}
                    className={`relative ${arq.formato === 'story' ? 'w-7' : 'w-9'} h-12 shrink-0 rounded overflow-hidden bg-rl-navy`}
                    aria-label={t('centralAnuncio.verArquivo')}
                  >
                    {arq.midia === 'image' && urls[arq.path]
                      ? <img src={urls[arq.path]} alt="" className="w-full h-full object-cover" />
                      : <span className="absolute inset-0 flex items-center justify-center text-white/80">{arq.midia === 'video' ? <Play className="w-4 h-4" /> : <FileText className="w-4 h-4" />}</span>}
                  </button>
                  <span className="flex-1 min-w-0 text-13 text-rl-text truncate" title={arq.name}>
                    {arq.name}
                    {arq.largura ? <span className="ml-1.5 text-xs text-rl-muted">{arq.largura}×{arq.altura}</span> : null}
                  </span>
                  <select
                    value={arq.formato}
                    onChange={(e) => mudarArquivos((l) => l.map((a) => (a.path === arq.path ? { ...a, formato: e.target.value } : a)))}
                    className="input-field text-xs py-1 pl-2 pr-7 w-auto"
                    aria-label={t('centralAnuncio.formatoArquivo')}
                  >
                    {Object.values(FORMATOS).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                  {ad.tipo === 'carrossel' && (
                    <>
                      <button type="button" onClick={() => mover(i, -1)} disabled={i === 0} className="btn-ghost btn-sm" aria-label={t('centralAnuncio.subirOrdem')}><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button type="button" onClick={() => mover(i, 1)} disabled={i === arquivos.length - 1} className="btn-ghost btn-sm" aria-label={t('centralAnuncio.descerOrdem')}><ArrowDown className="w-3.5 h-3.5" /></button>
                    </>
                  )}
                  <button type="button" onClick={() => removerArquivo(arq.path)} className="btn-ghost btn-sm hover:text-rl-red" aria-label={t('centralAnuncio.removerArquivo')}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div
            onDragOver={(e) => { e.preventDefault(); setArrastando(true) }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(e) => { e.preventDefault(); setArrastando(false); subirArquivos(e.dataTransfer.files) }}
            className={`rounded-xl border-2 border-dashed px-4 py-3.5 space-y-2.5 transition-colors ${arrastando ? 'border-rl-purple bg-rl-purple/5' : 'border-rl-border bg-rl-surface/40'}`}
          >
            <p className="text-13 text-rl-subtle">
              {subindo
                ? <span className="inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('centralAnuncio.subindo')}</span>
                : <><strong className="text-rl-text">{t('central.painel.soltar')}</strong> {t('central.painel.ouLink')}</>}
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Texto
                  valor={ad.url || ''}
                  onSalvar={salvarLink}
                  placeholder="https://drive.google.com/…"
                  aria-label={t('central.painel.linkPeca')}
                  className="input-field w-full pr-9"
                />
                {/^https?:\/\//i.test(ad.url || '') && (
                  <a href={ad.url} target="_blank" rel="noreferrer" className="absolute right-2 top-1/2 -translate-y-1/2 text-rl-muted hover:text-rl-purple" aria-label={t('central.painel.abrirLink')}>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
              <button type="button" onClick={escolherArquivos} disabled={subindo} className="btn-secondary btn-sm">
                <Upload className="w-3.5 h-3.5" /> {t('central.painel.escolher')}
              </button>
            </div>
            {ad.url && !/^https?:\/\//i.test(ad.url) && <p className="text-xs text-rl-gold">{t('centralAnuncio.urlInvalida')}</p>}
            {erroUpload && <p className="text-xs text-rl-red">{erroUpload}</p>}
            <p className="text-xs text-rl-muted">{ad.tipo === 'carrossel' ? t('centralAnuncio.arquivosDicaCarrossel') : t('centralAnuncio.arquivosDica')}</p>
          </div>
          <input ref={inputArquivos} type="file" multiple accept="image/*,video/*,application/pdf" onChange={(e) => subirArquivos(e.target.files)} className="hidden" />
          {(ad.versionHistory || []).length > 0 && <Versoes versoes={ad.versionHistory} onVer={(anexos) => setVerArquivo({ anexos, indice: 0 })} />}
        </Secao>

        <Secao titulo={t('central.painel.roteiro')} extra={situacaoCopy && <span className="text-xs font-semibold text-rl-subtle">{situacaoCopy}</span>}>
          {rascunho != null ? (
            <div className="space-y-2">
              <Suspense fallback={<div className="h-40 rounded-lg bg-rl-surface animate-pulse" />}>
                <MarkdownEditor value={rascunho} onChange={setRascunho} minHeight={240} autoFocus />
              </Suspense>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setRascunho(null)} className="btn-ghost btn-sm">{t('comum.cancelar')}</button>
                <button type="button" onClick={salvarRoteiro} disabled={!rascunho.trim()} className="btn-primary btn-sm">
                  <Check className="w-3.5 h-3.5" /> {t('comum.salvar')}
                </button>
              </div>
            </div>
          ) : !String(ad.copy || '').trim() ? (
            <div className="flex items-center gap-3">
              <p className="text-13 text-rl-muted">{t('central.painel.semRoteiro')}</p>
              <button type="button" onClick={() => setRascunho('')} className="text-13 font-semibold text-rl-purple hover:underline">{t('central.painel.escreverRoteiro')}</button>
            </div>
          ) : (
            <div className="rounded-xl border border-rl-border px-4 py-3.5 space-y-3">
              {secoes.length > 0 && !inteiro
                ? secoes.map((s, i) => (
                  <div key={i}>
                    <p className="text-2xs font-bold uppercase tracking-wider text-rl-purple">{t(`central.painel.rotulo.${s.rotulo}`)}</p>
                    <p className="text-sm text-rl-text leading-relaxed whitespace-pre-wrap">{s.texto}</p>
                  </div>
                ))
                : <MarkdownView content={ad.copy} className="md-prose--13" codigo={false} />}
              {inteiro && c.editado && c.copyOriginal && (
                <details>
                  <summary className="text-xs font-semibold text-rl-muted cursor-pointer">{t('centralAnuncio.verOriginal')}</summary>
                  <div className="mt-2 rounded-lg bg-rl-surface/60 px-3 py-2"><MarkdownView content={c.copyOriginal} className="md-prose--xs" codigo={false} /></div>
                </details>
              )}
              <div className="flex items-center gap-3 flex-wrap pt-1">
                {secoes.length > 0 && (
                  <button type="button" onClick={() => setInteiro((v) => !v)} className="text-13 font-semibold text-rl-purple hover:underline">
                    {inteiro ? t('central.painel.verResumo') : t('central.painel.verInteiro')}
                  </button>
                )}
                {!copyEmLeva(ad) && (
                  <button type="button" onClick={() => setRascunho(ad.copy || '')} className="text-13 font-semibold text-rl-subtle hover:text-rl-text inline-flex items-center gap-1">
                    <Pencil className="w-3.5 h-3.5" /> {t('central.painel.editarRoteiro')}
                  </button>
                )}
              </div>
              {copyEmLeva(ad) && <p className="text-xs text-rl-muted">{t(`central.painel.emLeva.${c.status}`)}</p>}
            </div>
          )}
        </Secao>

        {ad.status === 'finalizado' && (
          <Secao titulo={t('central.painel.resultado')} extra={<span className="text-xs text-rl-muted">{t('central.painel.opcional')}</span>}>
            <Tabs
              label={t('central.painel.resultado')}
              opcoes={RESULTADO_OPTIONS.map((r) => ({ id: r.id, label: r.label }))}
              valor={ad.resultado}
              onChange={(id) => set('resultado', ad.resultado === id ? null : id)}
            />
            <Texto
              multilinha
              valor={ad.justificativa || ''}
              onSalvar={(v) => set('justificativa', v)}
              placeholder={t('centralAnuncio.justificativaPlaceholder')}
              aria-label={t('centralAnuncio.justificativa')}
              className="input-field w-full resize-none"
            />
          </Secao>
        )}

        <Secao titulo={t('central.painel.andamento')}>
          <ol className="space-y-2">
            {andamentoDoAnuncio(ad).map((ev, i, lista) => (
              <li key={ev.id} className="flex gap-2.5 text-13">
                <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${i === lista.length - 1 ? 'bg-rl-purple' : 'bg-rl-green'}`} />
                <span>
                  <strong className="font-semibold text-rl-text">{t(`central.painel.evento.${ev.id}`)}</strong>
                  <span className="text-rl-muted">{ev.nome ? ` ${t('central.painel.por', { nome: ev.nome })}` : ''} · {quando(ev.quando)}</span>
                </span>
              </li>
            ))}
          </ol>
          {volta && (
            <button type="button" onClick={voltar} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-rl-muted hover:text-rl-text">
              <Undo2 className="w-3.5 h-3.5" />
              {t('central.painel.voltar', { etapa: nomeEtapa(volta.para) })}
            </button>
          )}
        </Secao>

        <Secao titulo={t('central.painel.detalhes')}>
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo={t('central.fluxo.pasta')} id="painel-pasta">
              <Texto id="painel-pasta" list="painel-pastas" valor={ad.pasta || ''} onSalvar={(v) => set('pasta', normalizarPasta(v) || null)} placeholder={t('centralAnuncio.pastaPlaceholder')} className="input-field w-full" maxLength={60} />
              <datalist id="painel-pastas">{pastas.map((p) => <option key={p} value={p} />)}</datalist>
            </Campo>
            <Campo rotulo={t('central.painel.data')} id="painel-data">
              <input id="painel-data" type="date" value={ad.createdAt || ''} onChange={(e) => e.target.value && set('createdAt', e.target.value)} className="input-field w-full" />
            </Campo>
            <Campo rotulo={t('central.painel.campanha')} id="painel-campanha">
              <select id="painel-campanha" value={ad.campanhaId || ''} onChange={(e) => set('campanhaId', e.target.value)} disabled={!campanhas.length} className="input-field w-full">
                <option value="">{campanhas.length ? t('central.painel.naoVinculada') : t('central.painel.semPlanejamento')}</option>
                {campanhas.map((x) => <option key={x.id} value={x.id}>[{x.stageLabel}] {x.name}{x.channel ? ` · ${x.channel}` : ''}</option>)}
              </select>
            </Campo>
            <Campo rotulo={t('central.painel.tipoFunil')} id="painel-funil">
              <select id="painel-funil" value={ad.funilId || ''} onChange={(e) => set('funilId', e.target.value)} className="input-field w-full">
                <option value="">—</option>
                {FUNNELS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </Campo>
            {(ad.status === 'em_andamento' || ad.status === 'finalizado') && (
              <Campo rotulo={t('centralAnuncio.inicioTeste')} id="painel-inicio">
                <input id="painel-inicio" type="date" value={ad.startedAt || ''} onChange={(e) => set('startedAt', e.target.value || todayISO())} className="input-field w-full" />
              </Campo>
            )}
            {ad.status === 'finalizado' && (
              <Campo rotulo={t('centralAnuncio.finalizadoEm')} id="painel-fim">
                <input id="painel-fim" type="date" value={ad.finishedAt || ''} onChange={(e) => set('finishedAt', e.target.value || todayISO())} className="input-field w-full" />
              </Campo>
            )}
            <div className="col-span-2">
              <Campo rotulo={t('central.painel.destino')} id="painel-obs">
                <Texto id="painel-obs" multilinha valor={ad.observacao || ''} onSalvar={(v) => set('observacao', v)} placeholder={t('central.painel.destinoPlaceholder')} className="input-field w-full resize-none" />
              </Campo>
            </div>
          </div>
        </Secao>
      </div>

      <footer className="sticky bottom-0 px-6 py-3.5 border-t border-rl-border bg-rl-card flex items-center gap-2">
        <button type="button" onClick={onExcluir} className="btn-ghost btn-sm hover:text-rl-red" aria-label={t('comum.excluir')} title={t('comum.excluir')}>
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        {hora && <span className="text-xs text-rl-muted">{t('central.painel.salvoAs', { hora })}</span>}
        {acao.peca ? (
          <button type="button" onClick={escolherArquivos} disabled={subindo} className="btn-primary btn-sm ml-auto">
            <Upload className="w-3.5 h-3.5" /> {reprovada ? t('central.painel.novaPeca') : acao.rotulo}
          </button>
        ) : !acao.abrir && (
          <button type="button" onClick={acao.fazer} className="btn-primary btn-sm ml-auto">{acao.rotulo}</button>
        )}
      </footer>

      {verArquivo && (
        <AnexoPreview anexos={verArquivo.anexos} indice={verArquivo.indice} bucket={ATTACHMENT_BUCKET} onFechar={() => setVerArquivo(null)} />
      )}
    </Modal>
  )
}

// Campo de texto que grava ao sair dele (ou Enter, se for uma linha só).
function Texto({ valor, onSalvar, multilinha = false, ...props }) {
  const [v, setV] = useState(valor)
  useEffect(() => { setV(valor) }, [valor])
  const salvar = () => { if (v !== valor) onSalvar(v) }
  if (multilinha) {
    return <textarea rows={3} value={v} onChange={(e) => setV(e.target.value)} onBlur={salvar} {...props} />
  }
  return (
    <input
      type="text"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      {...props}
    />
  )
}

function Campo({ rotulo, id, children }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-xs text-rl-muted block mb-1">{rotulo}</label>
      {children}
    </div>
  )
}

function Secao({ titulo, extra, children }) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-2xs font-bold uppercase tracking-wider text-rl-muted">{titulo}</h3>
        {extra}
      </div>
      {children}
    </section>
  )
}

// Versões anteriores da peça, com a decisão do cliente na época.
function Versoes({ versoes, onVer }) {
  const { t } = useI18n()
  const lista = [...versoes].sort((a, b) => (b.version || 0) - (a.version || 0))
  return (
    <details className="rounded-lg border border-rl-border px-3 py-2">
      <summary className="text-xs font-semibold text-rl-subtle cursor-pointer inline-flex items-center gap-1.5">
        <History className="w-3.5 h-3.5" /> {t('centralAnuncio.historico', { count: lista.length })}
      </summary>
      <ul className="mt-2 space-y-2">
        {lista.map((v) => {
          const info = v.aprovacao ? APROVACAO_BY_ID[v.aprovacao.status] : null
          const anexos = arquivosDoAd(v)
          return (
            <li key={v.version} className="text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-rl-text">v{v.version}</span>
                {info && <span className="text-rl-subtle">{info.label}</span>}
                {anexos.length > 0 && <button type="button" onClick={() => onVer(anexos)} className="font-semibold text-rl-purple hover:underline">{t('centralAnuncio.verMidia')}</button>}
                {!anexos.length && /^https?:\/\//i.test(v.url || '') && <a href={v.url} target="_blank" rel="noreferrer" className="font-semibold text-rl-purple hover:underline">{t('centralAnuncio.verMidia')}</a>}
              </div>
              {v.aprovacao?.motivo && <p className="text-rl-muted mt-0.5 whitespace-pre-wrap">{v.aprovacao.motivo}</p>}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
