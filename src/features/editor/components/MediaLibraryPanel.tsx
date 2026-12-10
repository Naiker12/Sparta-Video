import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import { Check, ChevronDown, Layers, Layers2, LayoutGrid, List, MoreHorizontal, Palette, Pencil, Plus, Search, Shuffle, SlidersHorizontal, Trash2, Type, Upload, Video, X } from 'lucide-react'
import { Spinner } from '../../../shared/ui/spinner'
import { ActionMenu } from './ActionMenu'
import { IconNleCaptions, IconNleFx, IconNleVoiceWave } from './StudioIcons'
import type { MediaItem } from '../model'
import { t } from '../../../shared/i18n/locale'
import { cn } from '../../../shared/lib/utils'
import { ToggleGroup, ToggleGroupItem } from '../../../shared/ui/toggle-group'
import { formatMediaDuration, loadMediaPreview, parseDurationFromDetail } from '../services/media-storage'
import type { SubtitleLanguage } from '../services/subtitle-generator'
import { TEXT_STYLE_PRESETS, type TextPresetCategory } from '../services/text-presets'
import { EFFECT_CATALOG, createEffectInstance, getEffectDef, registerCustomLutFilter } from '../effects/catalog'
import { parseCubeLUT } from '../effects/lut-parser'
import { useEditorStore } from '../editor-store'
import { toast } from '../../../shared/ui/toast-service'
import { EffectPreviewThumb, FilterPreviewThumb, TransitionPreviewThumb } from './LibraryPreviews'

export type LibraryTab = 'media' | 'text' | 'filters' | 'effects' | 'transitions' | 'templates'

function effectPreviewValue(effectId: string) {
  const value = getEffectDef(effectId)?.params[0]
  return value ? `${value.default}${value.unit ?? ''}` : ''
}

const PRESET_COMPACT_PREVIEW: Record<string, string> = {
  'hormozi-karaoke': 'VOZ EN VIVO',
  'capcut-pop-pill': 'POP DINÁMICO',
  'cine-sub-minimal': 'CINE 4K',
  'editorial-hook': 'CAPÍTULO 01',
  'kinetic-neon-glow': 'CYBER NEÓN',
  'lower-third-studio': 'DIRECCIÓN',
  'typewriter-docu': 'DOCU ARCHIVO',
  'bounce-viral': 'REELS VIRAL',
  'impact-stamp-title': 'IDEA CENTRAL',
  'neon-outline-title': 'MODO NOCHE',
  'minimal-name-lower-third': 'SOFÍA · DIRECTORA',
  'punchy-highlight-captions': 'MIRA ESTO',
}

type Props = {
  assets: MediaItem[]
  selectedMedia: string | null
  isExtractingSubtitles?: boolean
  subtitleProgressText?: string
  importStatus?: { isImporting: boolean; current: number; total: number; currentFileName: string } | null
  onSelect: (asset: MediaItem) => void
  onAdd: (asset: MediaItem) => void
  onAddTextClip?: (presetId: string, customText?: string) => void
  onAutoSubtitles?: (presetId: string, customScript?: string, language?: SubtitleLanguage) => void
  onApplySubtitlePreset?: (presetId: string, language?: SubtitleLanguage) => void
  onClearSubtitles?: () => void
  onRename: (assetId: string, name: string) => void
  onDelete: (assetId: string) => void
  onRelink: (assetId: string, file: File) => void
  onImport: () => void
  onImportFiles: (files: FileList | File[]) => void
}

function MediaLibraryPanelImpl({ assets, selectedMedia, isExtractingSubtitles = false, subtitleProgressText, importStatus, onSelect, onAdd, onAddTextClip, onAutoSubtitles, onApplySubtitlePreset, onClearSubtitles, onRename, onDelete, onRelink, onImport, onImportFiles }: Props) {
  const [dockTab, setDockTab] = useState<LibraryTab>('media')
  const [textCategory, setTextCategory] = useState<'all' | TextPresetCategory>('all')
  const [filterCategory, setFilterCategory] = useState<string>('all')
  const [effectCategory, setEffectCategory] = useState<string>('all')
  const [transitionCategory, setTransitionCategory] = useState<string>('all')
  const [templateCategory, setTemplateCategory] = useState<'all' | TextPresetCategory>('all')
  const selectedClipId = useEditorStore((state) => state.selectedClipId)
  const tracks = useEditorStore((state) => state.tracks)
  const selectedClip = useMemo(() => tracks.flatMap((track) => track.clips).find((clip) => clip.id === selectedClipId), [tracks, selectedClipId])

  const applyEffectToSelectedClip = (effectId: string) => {
    const state = useEditorStore.getState()
    const selectedClipId = state.selectedClipId
    const def = getEffectDef(effectId)
    if (!def) return

    if (!selectedClipId) {
      toast.info(t('Selecciona un clip en la línea de tiempo para aplicar este efecto.', 'Select a clip on the timeline to apply this effect.'))
      return
    }

    const clip = state.tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId)
    if (!clip) return

    const owner = state.tracks.find((track) => track.clips.some((item) => item.id === clip.id))
    if (owner && state.lockedTracks.includes(owner.id)) {
      toast.info(t('Desbloquea la pista para modificar este clip.', 'Unlock the track to change this clip.'))
      return
    }
    if ((clip.kind !== 'video' && clip.kind !== 'adjustment') || clip.text !== undefined || clip.thumbnail === 'text-overlay') {
      toast.info(t('Selecciona un clip de video o una capa FX para aplicar este efecto.', 'Select a video clip or FX layer to apply this effect.'))
      return
    }

    const inst = createEffectInstance(effectId)
    if (!inst) return

    const targetClipId = clip.kind === 'video' ? state.addAdjustmentLayer(clip.start, clip.duration) : clip.id
    if (!targetClipId) return
    const effectTarget = useEditorStore.getState().tracks.flatMap((track) => track.clips).find((item) => item.id === targetClipId)
    if (!effectTarget) return
    const existing = effectTarget.effects ?? []
    const nextEffects = def.kind === 'filter'
      ? [...existing.filter((e) => getEffectDef(e.effectId)?.kind !== 'filter'), inst]
      : [...existing, inst]

    useEditorStore.getState().updateClip(targetClipId, { effects: nextEffects, ...(clip.kind === 'video' ? { title: def.name } : {}) })
    if (state.playing) state.setPlaying(false)
    if (state.playhead < clip.start || state.playhead >= clip.start + clip.duration) {
      state.setPlayhead(clip.start + Math.min(clip.duration / 2, 0.35))
    }
    toast.success(t(`"${def.name}" añadido a la pista Efectos`, `"${def.name}" added to the Effects track`), { description: clip.title })
  }

  const applyTransitionToSelectedClip = (transId: string) => {
    const state = useEditorStore.getState()
    const selectedClipId = state.selectedClipId
    const def = getEffectDef(transId)
    if (!def) return

    if (!selectedClipId) {
      toast.info(t('Selecciona un clip para asignarle una transición de entrada.', 'Select a clip to assign an in-transition.'))
      return
    }

    const clip = state.tracks.flatMap((track) => track.clips).find((item) => item.id === selectedClipId)
    const owner = state.tracks.find((track) => track.clips.some((item) => item.id === selectedClipId))
    if (!clip) return
    if (owner && state.lockedTracks.includes(owner.id)) {
      toast.info(t('Desbloquea la pista para modificar este clip.', 'Unlock the track to change this clip.'))
      return
    }
    if (clip.kind !== 'video' || clip.text !== undefined || clip.thumbnail === 'text-overlay') {
      toast.info(t('Selecciona un clip de video para asignarle una transición.', 'Select a video clip to assign a transition.'))
      return
    }

    const duration = def.params.find((param) => param.key === 'duration')?.default ?? 0.6

    state.updateClip(selectedClipId, {
      transitionIn: {
        effectId: transId,
        duration,
      },
    })
    if (state.playing) state.setPlaying(false)
    state.setPlayhead(clip.start + Math.min(duration * 0.25, clip.duration / 2))
    toast.success(t(`Transición "${def.name}" asignada al clip`, `Transition "${def.name}" assigned to clip`))
  }
  const [captionLanguage, setCaptionLanguage] = useState<SubtitleLanguage>('spanish')
  const [captionsCollapsed, setCaptionsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sparta.captionsCardCollapsed') === '1'
    } catch {
      return false
    }
  })
  const toggleCaptionsCollapsed = () => {
    setCaptionsCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('sparta.captionsCardCollapsed', next ? '1' : '0')
      } catch {
        /* almacenamiento no disponible */
      }
      return next
    })
  }
  const [captionPresetId, setCaptionPresetId] = useState('hormozi-karaoke')
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<'all' | 'video' | 'audio' | 'image'>('all')
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'type' | 'duration'>('recent')
  const [listView, setListView] = useState(false)
  const [draggingFiles, setDraggingFiles] = useState(false)
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({})
  const [renameTarget, setRenameTarget] = useState<MediaItem | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null)
  const relinkInputRef = useRef<HTMLInputElement>(null)
  const relinkTargetId = useRef<string | null>(null)
  const selectedPreviewAssetId = selectedClip?.sourceAssetId ?? selectedMedia ?? undefined
  const fallbackPreviewAssetId = assets.find((asset) => asset.status === 'ready' && (asset.type === 'video' || asset.type === 'image'))?.id
  const previewAssetId = selectedPreviewAssetId && imagePreviews[selectedPreviewAssetId] ? selectedPreviewAssetId : fallbackPreviewAssetId
  const scenePreview = previewAssetId ? imagePreviews[previewAssetId] : undefined
  const alternatePreviewAssetId = assets.find((asset) => asset.id !== previewAssetId && imagePreviews[asset.id])?.id
  const nextClip = selectedClip ? tracks
    .find((track) => track.clips.some((clip) => clip.id === selectedClip.id))?.clips
    .filter((clip) => clip.kind === 'video' && clip.id !== selectedClip.id && clip.start >= selectedClip.start + selectedClip.duration)
    .sort((a, b) => a.start - b.start)[0] : undefined
  const nextScenePreview = (nextClip?.sourceAssetId ? imagePreviews[nextClip.sourceAssetId] : undefined) ?? (alternatePreviewAssetId ? imagePreviews[alternatePreviewAssetId] : undefined)
  useEffect(() => {
    let cancelled = false
    const urls: string[] = []
    void Promise.all(assets.filter((asset) => (asset.type === 'image' && asset.status === 'ready') || (asset.type === 'video' && (asset.status === 'ready' || asset.status === 'catalog-only'))).map(async (asset) => {
      try {
        const url = await loadMediaPreview(asset.id)
        if (url) urls.push(url)
        return [asset.id, url] as const
      } catch { return [asset.id, null] as const }
    })).then((entries) => {
      if (cancelled) { urls.forEach(URL.revokeObjectURL); return }
      setImagePreviews(Object.fromEntries(entries.flatMap(([id, url]) => url ? [[id, url]] : [])))
    })
    return () => { cancelled = true; urls.forEach(URL.revokeObjectURL) }
  }, [assets])
  const visible = useMemo(() => {
    const filtered = assets.filter((asset) => asset.title.toLowerCase().includes(search.toLowerCase()) && (kind === 'all' || asset.type === kind))
    const duration = (detail: string) => { const match = detail.match(/(\d{2}:\d{2})$/); if (!match) return Number.POSITIVE_INFINITY; const [minutes, seconds] = match[1].split(':').map(Number); return minutes * 60 + seconds }
    return sortBy === 'name' ? [...filtered].sort((a, b) => a.title.localeCompare(b.title)) : sortBy === 'type' ? [...filtered].sort((a, b) => a.type.localeCompare(b.type) || a.title.localeCompare(b.title)) : sortBy === 'duration' ? [...filtered].sort((a, b) => duration(a.detail) - duration(b.detail)) : filtered
  }, [assets, kind, search, sortBy])

  const libraryMenuItems = [
    { heading: t('FILTRAR MEDIOS', 'FILTER MEDIA') },
    { label: t('Todos los medios', 'All media'), checked: kind === 'all', onSelect: () => setKind('all') },
    { label: t('Vídeos', 'Videos'), checked: kind === 'video', onSelect: () => setKind('video') },
    { label: t('Audio', 'Audio'), checked: kind === 'audio', onSelect: () => setKind('audio') },
    { label: t('Imágenes', 'Images'), checked: kind === 'image', onSelect: () => setKind('image') },
    { separator: true as const },
    { heading: t('ORDENAR POR', 'SORT BY') },
    { label: t('Orden de incorporación', 'Recently added'), checked: sortBy === 'recent', onSelect: () => setSortBy('recent') },
    { label: t('Nombre', 'Name'), checked: sortBy === 'name', onSelect: () => setSortBy('name') },
    { label: t('Tipo', 'Type'), checked: sortBy === 'type', onSelect: () => setSortBy('type') },
    { label: t('Duración conocida', 'Known duration'), checked: sortBy === 'duration', onSelect: () => setSortBy('duration') },
    { separator: true as const },
    { label: listView ? t('Mostrar cuadrícula', 'Show grid') : t('Mostrar lista', 'Show list'), icon: listView ? LayoutGrid : List, onSelect: () => setListView((value) => !value) },
  ]

  return (
    <aside
      className={`media-panel ${draggingFiles ? 'media-panel-dragging' : ''}`}
      onDragEnter={(event) => { if (Array.from(event.dataTransfer.types).includes('Files')) { event.preventDefault(); setDraggingFiles(true) } }}
      onDragOver={(event) => { if (Array.from(event.dataTransfer.types).includes('Files')) event.preventDefault() }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDraggingFiles(false) }}
      onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); setDraggingFiles(false); onImportFiles(event.dataTransfer.files) } }}
    >
      <div className="sr-only">
        <span className="eyebrow">{t('PROYECTO', 'PROJECT')}</span>
        <h2>
          {t('Biblioteca de medios', 'Media library')}
        </h2>
        <div className="flex items-center gap-1">
          <ActionMenu
            label={t('Filtrar medios', 'Filter media')}
            triggerClass="panel-icon-btn text-muted-foreground hover:text-foreground p-1"
            items={[
              { label: t('Todos los medios', 'All media'), checked: kind === 'all', onSelect: () => setKind('all') },
              { label: t('Vídeos', 'Videos'), checked: kind === 'video', onSelect: () => setKind('video') },
              { label: t('Audio', 'Audio'), checked: kind === 'audio', onSelect: () => setKind('audio') },
              { label: t('Imágenes', 'Images'), checked: kind === 'image', onSelect: () => setKind('image') },
            ]}
          >
            <SlidersHorizontal size={15} />
          </ActionMenu>
          <ActionMenu label={t('Opciones de biblioteca', 'Library options')} items={libraryMenuItems}>
            <MoreHorizontal size={17} />
          </ActionMenu>
        </div>
      </div>

      <div className="grid grid-cols-6 gap-1 p-1.5 bg-card border-b border-border select-none" role="tablist" aria-label={t('Modo de biblioteca', 'Library mode')}>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'media'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'media' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('media')}
        >
          <Video size={16} strokeWidth={1.5} className={dockTab === 'media' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Medios', 'Media')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'text'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'text' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('text')}
        >
          <Type size={16} strokeWidth={1.5} className={dockTab === 'text' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Texto', 'Text')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'transitions'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'transitions' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('transitions')}
        >
          <Shuffle size={16} strokeWidth={1.5} className={dockTab === 'transitions' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Transiciones', 'Transitions')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'effects'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'effects' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('effects')}
        >
          <IconNleFx size={16} className={dockTab === 'effects' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Efectos', 'Effects')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'filters'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'filters' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('filters')}
        >
          <Palette size={16} strokeWidth={1.5} className={dockTab === 'filters' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Filtros', 'Filters')}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={dockTab === 'templates'}
          className={cn(
            'flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer select-none min-w-0 overflow-hidden',
            dockTab === 'templates' ? 'bg-primary/18 text-primary font-semibold shadow-xs' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50'
          )}
          onClick={() => setDockTab('templates')}
        >
          <Layers size={16} strokeWidth={1.5} className={dockTab === 'templates' ? 'text-primary' : 'text-muted-foreground'} />
          <span className="truncate max-w-full text-center whitespace-nowrap block text-[11px]">{t('Plantillas', 'Templates')}</span>
        </button>
      </div>

      {dockTab === 'text' && (
        <div className="text-studio-dock px-2.5 pb-2 pt-1.5">
          {(() => {
            const activeSourceMedia =
              assets.find((a) => a.id === selectedMedia && a.type !== 'image') ??
              assets.find((a) => a.type === 'video') ??
              assets.find((a) => a.type === 'audio')
            const sourceDurSec =
              activeSourceMedia?.durationSeconds ??
              parseDurationFromDetail(activeSourceMedia?.detail)
            return (
              <div className={`auto-captions-card ${captionsCollapsed ? 'is-collapsed' : ''}`}>
                <div className="auto-captions-head">
                  <button
                    type="button"
                    className="auto-captions-toggle"
                    aria-expanded={!captionsCollapsed}
                    onClick={toggleCaptionsCollapsed}
                  >
                    <ChevronDown size={12} className="auto-captions-chevron" />
                    <IconNleVoiceWave size={12} />
                    <span className="auto-captions-title">{t('Voz a subtítulos', 'Speech to captions')}</span>
                    {isExtractingSubtitles ? (
                      <span className="auto-captions-status shimmer">
                        <Spinner className="size-2.5" />
                        {subtitleProgressText || t('Extrayendo…', 'Extracting…')}
                      </span>
                    ) : captionsCollapsed && activeSourceMedia ? (
                      <span className="auto-captions-status">
                        {activeSourceMedia.title}
                        {sourceDurSec ? ` · ${formatMediaDuration(sourceDurSec)}` : ''}
                      </span>
                    ) : null}
                  </button>
                  {captionsCollapsed && (
                    <button
                      type="button"
                      className="auto-captions-mini-btn"
                      disabled={isExtractingSubtitles || !activeSourceMedia}
                      aria-label={t('Extraer subtítulos del video', 'Extract subtitles from video')}
                      onClick={() => onAutoSubtitles?.(captionPresetId, undefined, captionLanguage)}
                    >
                      <IconNleCaptions size={12} />
                    </button>
                  )}
                </div>
                {!captionsCollapsed && (
                  <div className="auto-captions-body">
                    {activeSourceMedia ? (
                      <div className="auto-captions-source" title={activeSourceMedia.title}>
                        <span className="auto-captions-source-dot" aria-hidden="true" />
                        <span className="auto-captions-source-name">{activeSourceMedia.title}</span>
                        {sourceDurSec ? <span className="auto-captions-source-dur">{formatMediaDuration(sourceDurSec)}</span> : null}
                      </div>
                    ) : (
                      <p className="auto-captions-desc">
                        {t(
                          'Coloca un video en la secuencia para transcribir lo que se dice.',
                          'Place a video on the sequence to transcribe its speech.',
                        )}
                      </p>
                    )}
                    <div className="auto-captions-controls">
                      <div className="auto-captions-row">
                        <select
                          aria-label={t('Idioma hablado del video', 'Spoken video language')}
                          className="auto-captions-select is-lang"
                          value={captionLanguage}
                          disabled={isExtractingSubtitles}
                          onChange={(e) => setCaptionLanguage(e.target.value as SubtitleLanguage)}
                        >
                          <option value="spanish">{t('Español', 'Spanish')}</option>
                          <option value="english">{t('Inglés', 'English')}</option>
                          <option value="auto">{t('Auto', 'Auto')}</option>
                        </select>
                        <select
                          aria-label={t('Estilo de subtítulo automático', 'Auto-caption style')}
                          className="auto-captions-select"
                          value={captionPresetId}
                          disabled={isExtractingSubtitles}
                          onChange={(e) => {
                            const nextId = e.target.value
                            setCaptionPresetId(nextId)
                            onApplySubtitlePreset?.(nextId, captionLanguage)
                          }}
                        >
                          {TEXT_STYLE_PRESETS.filter((p) => p.category === 'subtitles').map((p) => (
                            <option key={p.id} value={p.id}>
                              {t(p.name, p.nameEn)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="auto-captions-row actions">
                        <button
                          type="button"
                          className="auto-captions-generate-btn"
                          disabled={isExtractingSubtitles || !activeSourceMedia}
                          onClick={() => {
                            onAutoSubtitles?.(captionPresetId, undefined, captionLanguage)
                          }}
                        >
                          {isExtractingSubtitles ? (
                            <Spinner className="size-3 text-primary-foreground" />
                          ) : (
                            <IconNleCaptions size={12} />
                          )}
                          <span>{isExtractingSubtitles ? t('Extrayendo…', 'Extracting…') : t('Generar subtítulos', 'Generate captions')}</span>
                        </button>
                        {onClearSubtitles && (
                          <button
                            type="button"
                            className="auto-captions-clear-btn"
                            disabled={isExtractingSubtitles}
                            title={t('Borrar todos los subtítulos de la secuencia para volver a crearlos (Alt + Supr)', 'Clear all sequence subtitles to recreate them (Alt + Delete)')}
                            onClick={onClearSubtitles}
                          >
                            <Trash2 size={12} />
                            <span>{t('Limpiar', 'Clear')}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )
          })()}

          <div className="text-preset-filters" role="group" aria-label={t('Categorías de plantillas de texto', 'Text preset categories')}>
            {(
              [
                ['all', t('Todos', 'All')],
                ['subtitles', t('Subtítulos', 'Captions')],
                ['titles', t('Titulares', 'Titles')],
                ['lower-thirds', 'Lower 3rd'],
                ['kinetic', 'Cinéticos'],
              ] as const
            ).map(([catId, label]) => (
              <button
                key={catId}
                type="button"
                className={`filter-chip ${textCategory === catId ? 'active' : ''}`}
                onClick={() => setTextCategory(catId)}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="text-presets-grid">
            {TEXT_STYLE_PRESETS.filter((p) => textCategory === 'all' || p.category === textCategory).map((preset) => {
              const isSubPreset = preset.category === 'subtitles'
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`text-preset-card ${isSubPreset && captionPresetId === preset.id ? 'active-preset-card' : ''}`}
                  onClick={() => {
                    if (isSubPreset) {
                      setCaptionPresetId(preset.id)
                      if (onApplySubtitlePreset) {
                        onApplySubtitlePreset(preset.id, captionLanguage)
                      } else {
                        onAutoSubtitles?.(preset.id, undefined, captionLanguage)
                      }
                    } else {
                      onAddTextClip?.(preset.id)
                    }
                  }}
                  data-anim={preset.animation.in}
                  aria-label={`${t(preset.name, preset.nameEn)} · ${preset.animation.in}`}
                  style={{ '--tp-accent': preset.style.accentColor } as CSSProperties}
                >
                  <div className="text-preset-stage">
                    <span className="text-preset-badge">{preset.badge}</span>
                    <span
                      className="text-preset-sample"
                      style={{
                        fontFamily: preset.style.fontFamily,
                        color: preset.style.color,
                        fontWeight: preset.style.fontWeight,
                        fontStyle: preset.style.italic ? 'italic' : 'normal',
                        backgroundColor:
                          preset.style.backgroundOpacity > 0
                            ? preset.style.backgroundColor
                            : 'transparent',
                        padding: preset.style.backgroundOpacity > 0 ? '2px 6px' : '0',
                        borderRadius: `${Math.min(6, preset.style.backgroundRadius)}px`,
                        textShadow:
                          preset.style.strokeWidth > 0
                            ? `-1px -1px 0 ${preset.style.strokeColor}, 1px -1px 0 ${preset.style.strokeColor}, -1px 1px 0 ${preset.style.strokeColor}, 1px 1px 0 ${preset.style.strokeColor}`
                            : preset.style.shadowBlur > 0
                              ? `0 0 8px ${preset.style.shadowColor}`
                              : 'none',
                      }}
                    >
                      {(PRESET_COMPACT_PREVIEW[preset.id] ?? preset.sampleText.split(/\s+/).slice(0, 2).join(' '))
                        .split(/\s+/)
                        .filter(Boolean)
                        .map((word, idx, arr) => (
                          <span
                            key={`${word}-${idx}`}
                            className={`tp-word ${preset.id === 'hormozi-karaoke' && idx === 1 ? 'tp-word-accent' : ''}`}
                            style={{ '--i': idx, '--n': arr.length } as CSSProperties}
                          >
                            {word}
                            {idx < arr.length - 1 ? '\u00a0' : ''}
                          </span>
                        ))}
                    </span>
                  </div>
                  <div className="text-preset-meta">
                    <div>
                      <strong>{t(preset.name, preset.nameEn)}</strong>
                      <span>
                        {isSubPreset
                          ? t('AUTO-SYNC VIDEO', 'AUTO-SYNC VIDEO')
                          : `${preset.animation.in.toUpperCase()} · ${preset.defaultDuration}s`}
                      </span>
                    </div>
                    <span className="text-preset-add">
                      {isSubPreset ? <IconNleCaptions size={12} /> : <Plus size={13} />}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="media-foot">
            <span><IconNleCaptions size={13} /> {TEXT_STYLE_PRESETS.length} {t('plantillas', 'presets')}</span>
            <span>{t('Render en vivo + Export', 'Live + Export render')}</span>
          </div>
        </div>
      )}

      {dockTab === 'filters' && (() => {
        const allFilters = EFFECT_CATALOG.filter((e) => e.kind === 'filter')
        const categories = Array.from(new Set(allFilters.map((f) => f.category)))
        const visibleFilters = filterCategory === 'all' ? allFilters : allFilters.filter((f) => f.category === filterCategory)
        return (
          <div className="text-studio-dock px-2.5 pb-2 pt-1.5">
            <div className="rounded-lg border border-border bg-card/80 px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <strong className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <Palette size={13} className="text-primary shrink-0" />
                  <span className="truncate">{t('Filtros de color', 'Color filters')}</span>
                </strong>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                  {t('Comparativa en vivo · clic para aplicar en pista FX.', 'Live split preview · click to apply on FX track.')}
                </p>
              </div>
              <label className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-border bg-secondary/70 hover:bg-secondary text-foreground text-[10px] font-medium cursor-pointer shrink-0 transition-colors">
                <Upload size={11} />
                <span>.cube</span>
                <input
                  type="file"
                  accept=".cube"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    try {
                      const text = await file.text()
                      const lut = parseCubeLUT(text, file.name.replace(/\.cube$/i, ''))
                      const def = registerCustomLutFilter(lut.title, lut.size)
                      applyEffectToSelectedClip(def.id)
                      toast.success(t(`LUT importada y aplicada: ${lut.title}`, `LUT imported and applied: ${lut.title}`))
                    } catch {
                      toast.error(t('Error al importar archivo LUT .cube', 'Error importing .cube LUT file'))
                    }
                    e.target.value = ''
                  }}
                />
              </label>
            </div>

            <div className="text-preset-filters" role="group" aria-label={t('Categorías de filtros', 'Filter categories')}>
              <button
                type="button"
                className={`filter-chip ${filterCategory === 'all' ? 'active' : ''}`}
                onClick={() => setFilterCategory('all')}
              >
                {t('Todos', 'All')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`filter-chip ${filterCategory === cat ? 'active' : ''}`}
                  onClick={() => setFilterCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              <div className="grid grid-cols-2 gap-2 pb-2">
                {visibleFilters.map((filter) => {
                  const isApplied = selectedClip?.effects?.some((item) => item.effectId === filter.id && item.enabled)
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      className={`studio-fx-card filter-preset-card group ${isApplied ? 'is-applied' : ''}`}
                      aria-label={`${filter.name}. ${filter.category}. ${filter.description}`}
                      onClick={() => applyEffectToSelectedClip(filter.id)}
                    >
                      <FilterPreviewThumb
                        filterId={filter.id}
                        src={scenePreview}
                        description={filter.description}
                      />
                      <div className="w-full min-w-0 flex flex-col gap-1 px-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-medium text-muted-foreground truncate">{filter.category}</span>
                          <span className="text-[9px] font-mono text-muted-foreground shrink-0">{effectPreviewValue(filter.id)}</span>
                        </div>
                        <strong className="text-[11px] font-semibold text-foreground truncate text-left leading-tight">
                          {filter.name}
                        </strong>
                        <div className="flex items-center justify-between pt-0.5">
                          <span className="text-[9px] text-muted-foreground">{t('Antes / Después', 'Before / After')}</span>
                          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold transition-colors ${isApplied ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground'}`}>
                            {isApplied ? <Check size={9} /> : <Plus size={9} />}
                            {isApplied ? t('Activo', 'Active') : t('Aplicar', 'Apply')}
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="media-foot">
              <span><Palette size={12} /> {visibleFilters.length} {t('filtros', 'filters')}</span>
              <span>{t('WebGL2 en tiempo real', 'Real-time WebGL2')}</span>
            </div>
          </div>
        )
      })()}

      {dockTab === 'effects' && (() => {
        const allEffects = EFFECT_CATALOG.filter((e) => e.kind === 'effect')
        const categories = Array.from(new Set(allEffects.map((e) => e.category)))
        const visibleEffects = effectCategory === 'all' ? allEffects : allEffects.filter((e) => e.category === effectCategory)
        return (
          <div className="text-studio-dock px-2.5 pb-2 pt-1.5">
            <div className="rounded-lg border border-border bg-card/80 px-2.5 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <strong className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                  <IconNleFx size={13} className="text-primary shrink-0" />
                  <span className="truncate">{t('Efectos y shaders', 'Visual & shader FX')}</span>
                </strong>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                  {t('Cada efecto se añade como capa no destructiva en Efectos.', 'Each effect is added as a non-destructive FX layer.')}
                </p>
              </div>
              <button
                type="button"
                className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-primary/30 bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-semibold cursor-pointer shrink-0 transition-colors"
                onClick={() => {
                  useEditorStore.getState().addAdjustmentLayer()
                  toast.success(t('Capa de ajuste FX añadida a la línea de tiempo', 'FX Adjustment layer added to timeline'))
                }}
              >
                <Plus size={11} />
                <span>{t('Capa FX', 'FX Layer')}</span>
              </button>
            </div>

            <div className="text-preset-filters" role="group" aria-label={t('Categorías de efectos', 'Effect categories')}>
              <button
                type="button"
                className={`filter-chip ${effectCategory === 'all' ? 'active' : ''}`}
                onClick={() => setEffectCategory('all')}
              >
                {t('Todos', 'All')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`filter-chip ${effectCategory === cat ? 'active' : ''}`}
                  onClick={() => setEffectCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              <div className="grid grid-cols-2 gap-2 pb-2">
                {visibleEffects.map((effect) => {
                  const isApplied = selectedClip?.effects?.some((item) => item.effectId === effect.id && item.enabled)
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      className={`studio-fx-card effect-preset-card group ${isApplied ? 'is-applied' : ''}`}
                      aria-label={`${effect.name}. ${effect.category}. ${effect.description}`}
                      onClick={() => applyEffectToSelectedClip(effect.id)}
                    >
                      <EffectPreviewThumb
                        effectId={effect.id}
                        src={scenePreview}
                        description={effect.description}
                      />
                      <div className="w-full min-w-0 flex flex-col gap-1 px-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-medium text-muted-foreground truncate">{effect.category}</span>
                          <span className="text-[9px] font-mono text-muted-foreground shrink-0">{effectPreviewValue(effect.id)}</span>
                        </div>
                        <strong className="text-[11px] font-semibold text-foreground truncate text-left leading-tight">
                          {effect.name}
                        </strong>
                        <div className="flex items-center justify-end pt-0.5">
                          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold transition-colors ${isApplied ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground'}`}>
                            {isApplied ? <Check size={9} /> : <Plus size={9} />}
                            {isApplied ? t('Añadido', 'Added') : t('Añadir', 'Add')}
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="media-foot">
              <span><IconNleFx size={12} /> {visibleEffects.length} {t('efectos', 'effects')}</span>
              <span>{t('Shader FBO Ping-pong', 'FBO Ping-pong Shader')}</span>
            </div>
          </div>
        )
      })()}

      {dockTab === 'transitions' && (() => {
        const allTransitions = EFFECT_CATALOG.filter((e) => e.kind === 'transition')
        const categories = Array.from(new Set(allTransitions.map((tr) => tr.category)))
        const visibleTransitions = transitionCategory === 'all' ? allTransitions : allTransitions.filter((tr) => tr.category === transitionCategory)
        return (
          <div className="text-studio-dock px-2.5 pb-2 pt-1.5">
            <div className="rounded-lg border border-border bg-card/80 px-2.5 py-2">
              <strong className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <Shuffle size={13} className="text-primary shrink-0" />
                <span>{t('Transiciones de escena', 'Scene transitions')}</span>
              </strong>
              <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                {t('Pasa el cursor para animar A → B · clic para asignar al clip.', 'Hover to animate A → B · click to assign to clip.')}
              </p>
            </div>

            <div className="text-preset-filters" role="group" aria-label={t('Categorías de transiciones', 'Transition categories')}>
              <button
                type="button"
                className={`filter-chip ${transitionCategory === 'all' ? 'active' : ''}`}
                onClick={() => setTransitionCategory('all')}
              >
                {t('Todas', 'All')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={`filter-chip ${transitionCategory === cat ? 'active' : ''}`}
                  onClick={() => setTransitionCategory(cat)}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              <div className="grid grid-cols-2 gap-2 pb-2">
                {visibleTransitions.map((trans) => {
                  const isApplied = selectedClip?.transitionIn?.effectId === trans.id
                  return (
                    <button
                      key={trans.id}
                      type="button"
                      className={`studio-fx-card transition-preset-card ${trans.id} group ${isApplied ? 'is-applied' : ''}`}
                      data-transition={trans.id}
                      aria-label={`${trans.name}. ${trans.category}. ${trans.description}`}
                      onClick={() => applyTransitionToSelectedClip(trans.id)}
                    >
                      <TransitionPreviewThumb
                        transId={trans.id}
                        srcA={scenePreview}
                        srcB={nextScenePreview}
                        description={trans.description}
                      />
                      <div className="w-full min-w-0 flex flex-col gap-1 px-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[9px] font-medium text-muted-foreground truncate">{trans.category}</span>
                          <span className="text-[9px] font-mono text-muted-foreground shrink-0">{effectPreviewValue(trans.id)}</span>
                        </div>
                        <strong className="text-[11px] font-semibold text-foreground truncate text-left leading-tight">
                          {trans.name}
                        </strong>
                        <div className="flex items-center justify-end pt-0.5">
                          <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-semibold transition-colors ${isApplied ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground'}`}>
                            {isApplied ? <Check size={9} /> : <Plus size={9} />}
                            {isApplied ? t('Aplicada', 'Applied') : t('Asignar', 'Apply')}
                          </span>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="media-foot">
              <span><Shuffle size={12} /> {visibleTransitions.length} {t('transiciones', 'transitions')}</span>
              <span>{t('Escena A → Escena B', 'Scene A → Scene B')}</span>
            </div>
          </div>
        )
      })()}

      {dockTab === 'templates' && (() => {
        const visibleTemplates = templateCategory === 'all'
          ? TEXT_STYLE_PRESETS
          : TEXT_STYLE_PRESETS.filter((p) => p.category === templateCategory)
        return (
          <div className="text-studio-dock px-2.5 pb-2 pt-1.5">
            <div className="rounded-lg border border-border bg-card/80 px-2.5 py-2">
              <strong className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                <Layers size={13} className="text-primary shrink-0" />
                <span>{t('Plantillas de estilo integradas', 'Integrated style templates')}</span>
              </strong>
              <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                {t('Inserta títulos, subtítulos virales y tercios inferiores listos para editar.', 'Insert titles, viral captions, and ready-to-edit lower thirds.')}
              </p>
            </div>

            <div className="text-preset-filters" role="group" aria-label={t('Categorías de plantillas', 'Template categories')}>
              {(
                [
                  ['all', t('Todas', 'All')],
                  ['subtitles', t('Subtítulos', 'Captions')],
                  ['titles', t('Titulares', 'Titles')],
                  ['lower-thirds', 'Lower 3rd'],
                  ['kinetic', t('Cinéticos', 'Kinetic')],
                ] as const
              ).map(([catId, label]) => (
                <button
                  key={catId}
                  type="button"
                  className={`filter-chip ${templateCategory === catId ? 'active' : ''}`}
                  onClick={() => setTemplateCategory(catId)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
              <div className="grid grid-cols-2 gap-2 pb-2">
                {visibleTemplates.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="studio-fx-card text-preset-card group"
                    data-anim={preset.animation.in}
                    style={{ '--tp-accent': preset.style.accentColor } as CSSProperties}
                    onClick={() => onAddTextClip?.(preset.id)}
                  >
                    <div className="text-preset-stage w-full">
                      <span className="text-preset-badge">{preset.badge}</span>
                      <span
                        className="text-preset-sample"
                        style={{
                          fontFamily: preset.style.fontFamily,
                          color: preset.style.color,
                          fontWeight: preset.style.fontWeight,
                          fontStyle: preset.style.italic ? 'italic' : 'normal',
                          backgroundColor:
                            preset.style.backgroundOpacity > 0
                              ? preset.style.backgroundColor
                              : 'transparent',
                          padding: preset.style.backgroundOpacity > 0 ? '2px 6px' : '0',
                          borderRadius: `${Math.min(6, preset.style.backgroundRadius)}px`,
                          textShadow:
                            preset.style.strokeWidth > 0
                              ? `-1px -1px 0 ${preset.style.strokeColor}, 1px -1px 0 ${preset.style.strokeColor}, -1px 1px 0 ${preset.style.strokeColor}, 1px 1px 0 ${preset.style.strokeColor}`
                              : preset.style.shadowBlur > 0
                                ? `0 0 8px ${preset.style.shadowColor}`
                                : 'none',
                        }}
                      >
                        {(PRESET_COMPACT_PREVIEW[preset.id] ?? preset.sampleText.split(/\s+/).slice(0, 2).join(' '))
                          .split(/\s+/)
                          .filter(Boolean)
                          .map((word, idx, arr) => (
                            <span
                              key={`${word}-${idx}`}
                              className={`tp-word ${preset.id === 'hormozi-karaoke' && idx === 1 ? 'tp-word-accent' : ''}`}
                              style={{ '--i': idx, '--n': arr.length } as CSSProperties}
                            >
                              {word}
                              {idx < arr.length - 1 ? '\u00a0' : ''}
                            </span>
                          ))}
                      </span>
                    </div>
                    <div className="w-full min-w-0 flex flex-col gap-1 px-0.5">
                      <strong className="text-[11px] font-semibold text-foreground truncate text-left leading-tight">
                        {t(preset.name, preset.nameEn)}
                      </strong>
                      <div className="flex items-center justify-between gap-1 pt-0.5">
                        <span className="text-[9px] font-mono text-muted-foreground truncate">
                          {preset.animation.in} · {preset.defaultDuration}s
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-secondary text-foreground group-hover:bg-primary group-hover:text-primary-foreground text-[9px] font-semibold shrink-0 transition-colors">
                          <Plus size={9} />
                          {t('Insertar', 'Insert')}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="media-foot">
              <span><Layers size={12} /> {visibleTemplates.length} {t('plantillas', 'templates')}</span>
              <span>{t('Listo para usar', 'Ready to use')}</span>
            </div>
          </div>
        )
      })()}

      {dockTab === 'media' && (
        <>
          {importStatus?.isImporting && (
            <div className="media-importing-card" role="status" aria-live="polite">
              <div className="media-importing-head">
                <span className="media-importing-title shimmer">
                  <Spinner className="size-3.5" aria-hidden="true" />
                  {t('Importando e indexando medios…', 'Importing and indexing media…')}
                </span>
                <span className="media-importing-count">
                  {importStatus.current} / {importStatus.total}
                </span>
              </div>
              <div className="media-importing-bar-track">
                <div
                  className="media-importing-bar-fill"
                  style={{
                    width: `${Math.max(10, Math.round((importStatus.current / Math.max(1, importStatus.total)) * 100))}%`,
                  }}
                />
              </div>
              {importStatus.currentFileName && (
                <div className="media-importing-filename" title={importStatus.currentFileName}>
                  {importStatus.currentFileName}
                </div>
              )}
            </div>
          )}

          <div className="px-2.5 py-2">
            <div className="relative flex items-center w-full h-8 px-2.5 rounded-[6px] bg-input border-0 text-xs focus-within:ring-2 focus-within:ring-primary hover:bg-input-hover transition-colors">
              <Search size={14} className="text-muted-foreground mr-2 shrink-0" />
              <input
                placeholder={t('Buscar medios', 'Search media')}
                aria-label={t('Buscar medios', 'Search media')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="flex-1 min-w-0 bg-transparent text-foreground placeholder:text-muted-foreground outline-none text-xs"
              />
              <kbd className="text-[10px] text-muted-foreground bg-secondary px-1.5 py-0.5 rounded font-mono shrink-0 whitespace-nowrap ml-1.5">
                Ctrl K
              </kbd>
              {search && <button className="clear-search ml-1 text-muted-foreground hover:text-foreground cursor-pointer" onClick={() => setSearch('')} aria-label={t('Limpiar búsqueda', 'Clear search')}>×</button>}
            </div>
          </div>

          <ToggleGroup
            value={kind}
            onValueChange={(val) => setKind((val || 'all') as typeof kind)}
            size="sm"
            className="flex items-center gap-1.5 px-2.5 pb-2 bg-transparent"
            aria-label={t('Filtrar medios por tipo', 'Filter media by type')}
          >
            {(['all', 'video', 'audio', 'image'] as const).map((value) => (
              <ToggleGroupItem
                key={value}
                value={value}
                aria-pressed={kind === value}
                className={cn(
                  'h-7 px-3 text-xs rounded-full font-medium transition-colors select-none cursor-pointer border-0',
                  kind === value
                    ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                    : 'bg-input text-muted-foreground hover:text-foreground hover:bg-input-hover'
                )}
              >
                {value === 'all' ? t('Todo', 'All') : value === 'video' ? t('Video', 'Video') : value === 'audio' ? t('Audio', 'Audio') : t('Imagen', 'Image')}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          <div className={`media-grid ${listView ? 'media-list' : ''} ${!visible.length ? 'media-grid-empty' : ''} px-2.5`}>
            {visible.map((item) => {
              const knownTime =
                (item.durationSeconds ? formatMediaDuration(item.durationSeconds) : null) ??
                item.detail.match(/(\d{1,2}:\d{2}:\d{2}|\d{2}:\d{2})/)?.[1]
              const status = item.status ?? 'ready'
              const isSelected = selectedMedia === item.id
              const subLabel = item.type === 'video' ? t('Video', 'Video') : item.type === 'audio' ? t('Audio', 'Audio') : t('Imagen', 'Image')

              return (
                <div className={`media-entry status-${status}`} key={item.id}>
                  <button
                    className={`media-card ${isSelected ? 'media-selected' : ''}`}
                    draggable
                    onPointerDown={() => onSelect(item)}
                    onDragStart={(event) => {
                      onSelect(item)
                      event.dataTransfer.effectAllowed = 'copyMove'
                      event.dataTransfer.setData('application/sparta-media', item.id)
                      event.dataTransfer.setData('text/plain', item.id)
                    }}
                    onDoubleClick={() => onAdd(item)}
                    onClick={() => onSelect(item)}
                    title={t('Arrastra o haz doble clic para añadir', 'Drag or double-click to add')}
                    aria-label={item.title}
                  >
                    <div className={`media-thumb ${item.thumb} ${imagePreviews[item.id] ? 'has-preview' : ''} ${status === 'processing' ? 'is-processing' : ''}`}>
                      {imagePreviews[item.id] && <img className="media-preview-image" src={imagePreviews[item.id]} alt="" draggable={false} />}
                      {item.type === 'audio' && !imagePreviews[item.id] && (
                        <div className="audio-card-wave-preview">
                          {Array.from({ length: 24 }, (_, i) => (
                            <span key={i} style={{ height: `${20 + Math.abs(Math.sin(i * 0.8)) * 60}%` }} />
                          ))}
                        </div>
                      )}
                      {isSelected && (
                        <span className="media-select-check" aria-hidden="true">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                      {status === 'processing' && (
                        <div className="media-processing-overlay" aria-live="polite">
                          <Spinner className="size-4 text-primary" />
                          <span className="media-processing-text">{t('Procesando…', 'Processing…')}</span>
                        </div>
                      )}
                      {status === 'missing' && (
                        <div
                          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-black/70 p-1.5 text-center backdrop-blur-[2px]"
                          title={t('El archivo fue eliminado o movido de su carpeta en el PC', 'File was deleted or moved from its PC folder')}
                        >
                          <span className="rounded bg-destructive/90 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                            {t('Eliminado del PC', 'Deleted from PC')}
                          </span>
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(event) => {
                              event.stopPropagation()
                              relinkTargetId.current = item.id
                              relinkInputRef.current?.click()
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' || event.key === ' ') {
                                event.stopPropagation()
                                event.preventDefault()
                                relinkTargetId.current = item.id
                                relinkInputRef.current?.click()
                              }
                            }}
                            className="rounded border border-white/30 bg-white/15 px-1.5 py-0.5 text-[9px] font-medium text-white hover:bg-white/25 cursor-pointer"
                          >
                            {t('Revincular', 'Relink')}
                          </span>
                        </div>
                      )}
                      <span className="duration" aria-label={knownTime ?? t('Duración no disponible', 'Duration unavailable')}>{knownTime ?? '—'}</span>
                      <span
                        className="media-add"
                        role="button"
                        tabIndex={0}
                        title={t('Añadir a la línea de tiempo', 'Add to timeline')}
                        onClick={(event) => {
                          event.stopPropagation()
                          onAdd(item)
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.stopPropagation()
                            event.preventDefault()
                            onAdd(item)
                          }
                        }}
                      >
                        <Plus size={15} />
                      </span>
                    </div>
                    <div className="media-title" title={item.title}>{item.title}</div>
                    <div className="media-detail">{subLabel}</div>
                  </button>
                  <div className="media-entry-footer">
                    <div className="media-entry-actions">
                      <button type="button" className="media-entry-action" aria-label={t('Cambiar nombre', 'Rename')} title={t('Cambiar nombre', 'Rename')} onClick={(e) => { e.stopPropagation(); setRenameTarget(item); setRenameDraft(item.title) }}><Pencil size={12} /></button>
                      <button type="button" className="media-entry-action destructive" aria-label={t('Quitar del proyecto', 'Remove from project')} title={t('Quitar del proyecto', 'Remove from project')} onClick={(e) => { e.stopPropagation(); setDeleteTarget(item) }}><Trash2 size={12} /></button>
                    </div>
                  </div>
                </div>
              )
            })}
            {!visible.length && (
              <div className="library-empty-card">
                <div className="library-empty-icon" aria-hidden="true">
                  <Upload size={22} className="text-muted-foreground/50" />
                </div>
                <div className="library-empty">
                  {assets.length
                    ? t('No hay medios que coincidan con la búsqueda o el filtro.', 'No media matches the search or filter.')
                    : t('Arrastra archivos aquí', 'Drag files here')}
                </div>
                {!assets.length && (
                  <span className="library-empty-sub" aria-hidden="true">
                    MP4 · MOV · WEBM · WAV · MP3 · PNG · JPG
                  </span>
                )}
              </div>
            )}
          </div>

          {draggingFiles && <div className="import-drop-overlay"><Upload size={22} /><strong>{t('Suelta para importar', 'Drop to import')}</strong><span>{t('Se añadirá una ficha de catálogo', 'A catalog entry will be added')}</span></div>}
          <input ref={relinkInputRef} className="visually-hidden" style={{ display: 'none' }} type="file" accept="video/*,audio/*,image/*" onChange={(event) => { const file = event.target.files?.[0]; const id = relinkTargetId.current; if (file && id) onRelink(id, file); relinkTargetId.current = null; event.target.value = '' }} />

          <button
            type="button"
            className="w-[calc(100%-20px)] mx-auto my-2.5 h-9 rounded-[8px] bg-primary text-primary-foreground font-semibold text-xs hover:brightness-110 flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs border-0"
            onClick={onImport}
          >
            <Upload size={14} strokeWidth={2} />
            <span>{t('Importar medios', 'Import media')}</span>
          </button>

          <div className="sr-only" aria-live="polite">
            <span className="flex items-center gap-1.5">
              <Layers2 size={13} />
              <span>{assets.length} {assets.length === 1 ? t('elemento', 'item') : t('elementos', 'items')}</span>
            </span>
            <span>{assets.some((a) => a.status === 'ready') ? `${assets.filter((a) => a.status === 'ready').length} ${assets.filter((a) => a.status === 'ready').length === 1 ? t('disponible', 'ready') : t('disponibles', 'ready')}` : t('Solo catálogo', 'Catalog only')}</span>
          </div>
        </>
      )}
      <Dialog.Root open={!!renameTarget} onOpenChange={(open) => { if (!open) setRenameTarget(null) }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="modal-backdrop" />
          <Dialog.Popup className="rename-dialog" aria-labelledby="rename-media-title" aria-describedby="rename-media-description">
            <header className="dialog-heading"><div><span className="dialog-eyebrow">{t('BIBLIOTECA DE MEDIOS', 'MEDIA LIBRARY')}</span><Dialog.Title id="rename-media-title" className="dialog-title">{t('Cambiar nombre del medio', 'Rename media')}</Dialog.Title><Dialog.Description id="rename-media-description" className="dialog-description">{t('El nombre se actualizará en la biblioteca y en sus clips de la secuencia.', 'The name will update in the library and its timeline clips.')}</Dialog.Description></div><Dialog.Close className="dialog-close" aria-label={t('Cerrar diálogo', 'Close dialog')}><X size={16} /></Dialog.Close></header>
            <form onSubmit={(event) => { event.preventDefault(); const name = renameDraft.trim(); if (renameTarget && name) { onRename(renameTarget.id, name); setRenameTarget(null) } }}>
              <label htmlFor="media-name-input">{t('Nombre del medio', 'Media name')}</label><input id="media-name-input" autoFocus maxLength={180} value={renameDraft} onChange={(event) => setRenameDraft(event.target.value)} />
              <footer className="dialog-actions"><Dialog.Close className="secondary-button">{t('Cancelar', 'Cancel')}</Dialog.Close><button className="primary-button" type="submit" disabled={!renameDraft.trim()}>{t('Guardar nombre', 'Save name')}</button></footer>
            </form>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
      <Dialog.Root open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}>
        <Dialog.Portal>
          <Dialog.Backdrop className="modal-backdrop" />
          <Dialog.Popup className="confirm-dialog" aria-labelledby="delete-media-title" aria-describedby="delete-media-description">
            <Dialog.Title id="delete-media-title" className="dialog-title">{t('Quitar medio del proyecto', 'Remove media from project')}</Dialog.Title>
            <Dialog.Description id="delete-media-description" className="dialog-description">{t('Se quitará ', '“')}<span className="confirm-media-name">{deleteTarget?.title ?? ''}</span>{t(' y los clips que se crearon desde este medio. El archivo original no se borra de tu equipo.', '” and clips created from this media will be removed. The original file will stay on your computer.')}</Dialog.Description>
            <footer className="dialog-actions"><Dialog.Close className="secondary-button">{t('Cancelar', 'Cancel')}</Dialog.Close><button className="danger-button" type="button" onClick={() => { if (deleteTarget) onDelete(deleteTarget.id); setDeleteTarget(null) }}>{t('Quitar medio', 'Remove media')}</button></footer>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </aside>
  )
}

export const MediaLibraryPanel = memo(MediaLibraryPanelImpl)
