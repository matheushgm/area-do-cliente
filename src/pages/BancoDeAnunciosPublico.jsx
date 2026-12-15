import { downloadUrl } from '../lib/utils'
import { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { BANCO_FUNIS as FUNILS, rotuloFunil } from '../lib/constants'
import { useI18n } from '../i18n'
import { Library, Loader2, Film, Image, ChevronDown, Zap, Download, Maximize2 } from 'lucide-react'

function AdCard({ ad }) {
  const { t } = useI18n()
  function handleDownload() {
    const ext  = ad.url.split('.').pop().split('?')[0] || (ad.type === 'video' ? 'mp4' : 'jpg')
    const name = (ad.title || `anuncio-${ad.id.slice(0, 8)}`).replace(/\s+/g, '-') + '.' + ext
    downloadUrl(ad.url, name)
  }

  return (
    <div className="bg-rl-card rounded-2xl shadow-sm border border-rl-border overflow-hidden flex flex-col group relative">
      <div className="relative bg-rl-surface aspect-video flex items-center justify-center overflow-hidden">
        {ad.type === 'video' ? (
          <video
            src={ad.url}
            controls
            className="w-full h-full object-contain"
            preload="metadata"
          />
        ) : (
          <img
            src={ad.url}
            alt={ad.title || t('bancosPublicos.anuncios.anuncio')}
            className="w-full h-full object-cover"
          />
        )}

        {/* Action buttons */}
        <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <a
            href={ad.url}
            target="_blank"
            rel="noopener noreferrer"
            title={t('bancosPublicos.anuncios.visualizar')}
            className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-rl-fill transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </a>
          <button
            onClick={handleDownload}
            title={t('bancosPublicos.anuncios.baixar')}
            className="p-1.5 rounded-lg bg-black/60 text-white hover:bg-rl-fill transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="p-3 flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          <span className={`text-2xs font-bold px-2 py-0.5 rounded-full ${
            ad.type === 'video'
              ? 'bg-rl-purple/10 text-rl-purple'
              : 'bg-rl-blue/10 text-rl-blue'
          }`}>
            {ad.type === 'video' ? t('bancosPublicos.anuncios.video') : t('bancosPublicos.anuncios.estatico')}
          </span>
          <span className="text-2xs px-2 py-0.5 rounded-full bg-rl-gold/10 text-rl-gold border border-rl-gold/30 truncate max-w-[200px]">
            {rotuloFunil(ad.funil)}
          </span>
        </div>
        {ad.title && (
          <p className="text-xs font-semibold text-rl-text line-clamp-1">{ad.title}</p>
        )}
        {ad.notes && (
          <p className="text-2xs text-rl-muted line-clamp-2">{ad.notes}</p>
        )}
      </div>
    </div>
  )
}

export default function BancoDeAnunciosPublico() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { t } = useI18n()

  const [ads,         setAds]         = useState([])
  const [loading,     setLoading]     = useState(true)
  const [filterType,  setFilterType]  = useState(searchParams.get('type')  || 'todos')
  const [filterFunil, setFilterFunil] = useState(searchParams.get('funil') || 'todos')

  useEffect(() => {
    async function load() {
      setLoading(true)
      const { data } = await supabase
        .from('ad_bank')
        .select('*')
        .order('created_at', { ascending: false })
      setAds(data || [])
      setLoading(false)
    }
    load()
  }, [])

  // Sync filters to URL
  useEffect(() => {
    const params = {}
    if (filterType  !== 'todos') params.type  = filterType
    if (filterFunil !== 'todos') params.funil = filterFunil
    setSearchParams(params, { replace: true })
  }, [filterType, filterFunil, setSearchParams])

  const filtered = ads.filter((ad) => {
    if (filterType  !== 'todos' && ad.type  !== filterType)  return false
    if (filterFunil !== 'todos' && ad.funil !== filterFunil) return false
    return true
  })

  const activeLabel = [
    filterType  !== 'todos' ? (filterType === 'video' ? t('bancosPublicos.anuncios.video') : t('bancosPublicos.anuncios.estatico')) : null,
    filterFunil !== 'todos' ? rotuloFunil(filterFunil) : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="min-h-screen bg-rl-surface">

      {/* Header */}
      <div className="bg-rl-card border-b border-rl-border sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rl-fill flex items-center justify-center">
              <Zap className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-bold text-rl-text text-sm leading-none">{t('bancosPublicos.marca')}</p>
              <p className="text-2xs text-rl-muted mt-0.5">{t('bancosPublicos.anuncios.titulo')}</p>
            </div>
          </div>
          {activeLabel && (
            <span className="text-xs px-3 py-1 rounded-full bg-rl-purple/10 text-rl-purple border border-rl-purple/30 font-medium">
              {activeLabel}
            </span>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-6">

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center">
          {/* Type pills */}
          <div className="flex gap-1 p-1 bg-rl-card rounded-xl border border-rl-border shadow-sm">
            {[
              { id: 'todos',    label: t('bancosPublicos.anuncios.todos'),    Icon: Library },
              { id: 'video',    label: t('bancosPublicos.anuncios.video'),    Icon: Film },
              { id: 'estatico', label: t('bancosPublicos.anuncios.estatico'), Icon: Image },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                onClick={() => setFilterType(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  filterType === id
                    ? 'bg-rl-fill text-white shadow-sm'
                    : 'text-rl-muted hover:text-rl-text'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* Funil select */}
          <div className="relative">
            <select
              value={filterFunil}
              onChange={(e) => setFilterFunil(e.target.value)}
              className="text-xs border border-rl-border rounded-xl bg-rl-card px-3 py-2 pr-7 text-rl-subtle appearance-none cursor-pointer shadow-sm focus:outline-none focus:ring-2 focus:ring-rl-purple/30 min-w-[180px]"
            >
              <option value="todos">{t('bancosPublicos.todosFunis')}</option>
              {FUNILS.map((f) => <option key={f} value={f}>{rotuloFunil(f)}</option>)}
            </select>
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-rl-muted pointer-events-none" />
          </div>

          <span className="text-xs text-rl-muted ml-auto">
            {loading ? '...' : t('bancosPublicos.anuncios.contagem', { count: filtered.length })}
          </span>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="flex items-center justify-center py-20 gap-2 text-rl-muted">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-sm">{t('bancosPublicos.carregando')}</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-rl-muted">
            <Library className="w-10 h-10 opacity-30" />
            <p className="text-sm">{t('bancosPublicos.anuncios.vazio')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((ad) => (
              <AdCard key={ad.id} ad={ad} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
