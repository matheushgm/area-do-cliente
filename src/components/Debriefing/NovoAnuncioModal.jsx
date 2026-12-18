// Novo anúncio da Central: só tipo, nome e por onde começa. O resto (arquivos, roteiro,
// pasta, destino) se preenche no painel, que abre em seguida.
import { useState } from 'react'
import Modal from '../UI/Modal'
import Tabs from '../UI/Tabs'
import Field from '../UI/Field'
import { useI18n } from '../../i18n'
import { TIPOS_ANUNCIO, suggestNome } from './anuncioDados'
import { todayISO } from './debriefingData'

// Roteiro = rascunho (etapa Revisão, abre com o editor); peça pronta = espera os arquivos.
export function novoAnuncio({ tipo, nome, comeco }) {
  const agora = new Date().toISOString()
  return {
    id: crypto.randomUUID(),
    createdAt: todayISO(),
    tipo,
    nome: nome.trim(),
    status: comeco === 'roteiro' ? 'rascunho' : 'para_subir',
    arquivos: [],
    version: 1,
    versionHistory: [],
    addedAt: agora,
    updatedAt: agora,
  }
}

export default function NovoAnuncioModal({ numSugestao, onCriar, onClose }) {
  const { t } = useI18n()
  const [tipo, setTipo] = useState('video')
  const [nome, setNome] = useState(() => suggestNome({ tipo: 'video', dateStr: todayISO(), num: numSugestao }))
  const [mexeuNoNome, setMexeuNoNome] = useState(false)
  const [comeco, setComeco] = useState('roteiro')

  function trocarTipo(id) {
    setTipo(id)
    if (!mexeuNoNome) setNome(suggestNome({ tipo: id, dateStr: todayISO(), num: numSugestao }))
  }

  function criar(e) {
    e.preventDefault()
    if (nome.trim()) onCriar(novoAnuncio({ tipo, nome, comeco }), comeco)
  }

  return (
    <Modal onClose={onClose} maxWidth="sm" aria-label={t('central.novo.titulo')}>
      <form onSubmit={criar} className="space-y-4">
        <h2 className="text-xl font-bold text-rl-text">{t('central.novo.titulo')}</h2>
        <Field label={t('centralAnuncio.tipoAnuncio')}>
          <Tabs
            label={t('centralAnuncio.tipoAnuncio')}
            opcoes={TIPOS_ANUNCIO.map(({ id, label, Icon }) => ({ id, label, icon: Icon }))}
            valor={tipo}
            onChange={trocarTipo}
          />
        </Field>
        <Field id="novo-nome" label={t('central.painel.nome')} hint={t('central.novo.nomeDica')}>
          <input
            id="novo-nome"
            value={nome}
            onChange={(e) => { setNome(e.target.value); setMexeuNoNome(true) }}
            className="input-field w-full font-mono text-sm"
            maxLength={80}
            required
          />
        </Field>
        <fieldset>
          <legend className="text-xs font-semibold text-rl-subtle mb-1.5">{t('central.novo.comeca')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {['roteiro', 'peca'].map((id) => (
              <label
                key={id}
                className={`cursor-pointer rounded-lg border px-3 py-2.5 ${comeco === id ? 'border-rl-purple bg-rl-purple/10' : 'border-rl-border hover:border-rl-purple/40'}`}
              >
                <input type="radio" name="comeco" value={id} checked={comeco === id} onChange={() => setComeco(id)} className="sr-only" />
                <span className={`block text-13 font-bold ${comeco === id ? 'text-rl-purple' : 'text-rl-text'}`}>{t(`central.novo.${id}`)}</span>
                <span className="text-xs text-rl-muted">{t(`central.novo.${id}Texto`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="btn-ghost btn-sm">{t('comum.cancelar')}</button>
          <button type="submit" disabled={!nome.trim()} className="btn-primary btn-sm">{t('central.novo.criar')}</button>
        </div>
      </form>
    </Modal>
  )
}
