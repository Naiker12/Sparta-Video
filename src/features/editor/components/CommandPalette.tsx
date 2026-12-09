import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  Clapperboard,
  CopyPlus,
  Download,
  FileText,
  FolderUp,
  Monitor,
  Play,
  Redo2,
  Scissors,
  Search,
  Settings2,
  Smartphone,
  Sparkles,
  Square,
  Undo2,
} from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../shared/ui/dialog'
import { Kbd } from '../../../shared/ui/kbd'
import { t } from '../../../shared/i18n/locale'

export interface CommandPaletteAction {
  id: string
  group: string
  label: string
  keywords?: string
  shortcut?: string[]
  icon: React.ReactNode
  disabled?: boolean
  run: () => void
}

interface CommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  canUndo: boolean
  canRedo: boolean
  hasSelectedClip: boolean
  canExport: boolean
  onTogglePlay: () => void
  onSplitClip: () => void
  onDuplicateClip: () => void
  onUndo: () => void
  onRedo: () => void
  onAddMarker: () => void
  onSetSequence: (width: number, height: number, frameRate: number) => void
  onImportMedia: () => void
  onToggleAssistant: () => void
  onOpenScriptToVideo: () => void
  onGenerateProxies?: () => void
  onOpenExport: () => void
  onOpenSettings: () => void
}

export function CommandPalette({
  open,
  onOpenChange,
  canUndo,
  canRedo,
  hasSelectedClip,
  canExport,
  onTogglePlay,
  onSplitClip,
  onDuplicateClip,
  onUndo,
  onRedo,
  onAddMarker,
  onSetSequence,
  onImportMedia,
  onToggleAssistant,
  onOpenScriptToVideo,
  onGenerateProxies,
  onOpenExport,
  onOpenSettings,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const actions = useMemo<CommandPaletteAction[]>(
    () => [
      {
        id: 'play',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Reproducir / Pausar', 'Play / Pause'),
        keywords: 'play pause space k l',
        shortcut: ['Space'],
        icon: <Play size={13} />,
        run: onTogglePlay,
      },
      {
        id: 'split',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Cortar clip en el cabezal', 'Split clip at playhead'),
        keywords: 'split cut razor cortar dividir',
        shortcut: ['S'],
        icon: <Scissors size={13} />,
        disabled: !hasSelectedClip,
        run: onSplitClip,
      },
      {
        id: 'duplicate',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Duplicar clip seleccionado', 'Duplicate selected clip'),
        keywords: 'duplicate copy duplicar',
        shortcut: ['Ctrl', 'D'],
        icon: <CopyPlus size={13} />,
        disabled: !hasSelectedClip,
        run: onDuplicateClip,
      },
      {
        id: 'marker',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Añadir marcador en el cabezal', 'Add marker at playhead'),
        keywords: 'marker bookmark marcador',
        shortcut: ['M'],
        icon: <Bookmark size={13} />,
        run: onAddMarker,
      },
      {
        id: 'undo',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Deshacer último cambio', 'Undo last change'),
        keywords: 'undo deshacer',
        shortcut: ['Ctrl', 'Z'],
        icon: <Undo2 size={13} />,
        disabled: !canUndo,
        run: onUndo,
      },
      {
        id: 'redo',
        group: t('Reproducción y edición', 'Playback & editing'),
        label: t('Rehacer cambio', 'Redo change'),
        keywords: 'redo rehacer',
        shortcut: ['Ctrl', 'Shift', 'Z'],
        icon: <Redo2 size={13} />,
        disabled: !canRedo,
        run: onRedo,
      },
      {
        id: 'format-9-16',
        group: t('Formato de secuencia', 'Sequence format'),
        label: t('Cambiar a Vertical 9:16 (Shorts / Reels · 1080×1920)', 'Switch to Vertical 9:16 (Shorts / Reels · 1080×1920)'),
        keywords: 'vertical 9:16 shorts reels tiktok stickman 1080x1920',
        icon: <Smartphone size={13} />,
        run: () => onSetSequence(1080, 1920, 30),
      },
      {
        id: 'format-16-9',
        group: t('Formato de secuencia', 'Sequence format'),
        label: t('Cambiar a Horizontal 16:9 (YouTube · 1920×1080)', 'Switch to Horizontal 16:9 (YouTube · 1920×1080)'),
        keywords: 'horizontal 16:9 youtube landscape 1920x1080',
        icon: <Monitor size={13} />,
        run: () => onSetSequence(1920, 1080, 30),
      },
      {
        id: 'format-1-1',
        group: t('Formato de secuencia', 'Sequence format'),
        label: t('Cambiar a Cuadrado 1:1 (1080×1080)', 'Switch to Square 1:1 (1080×1080)'),
        keywords: 'square cuadrado 1:1 1080x1080',
        icon: <Square size={13} />,
        run: () => onSetSequence(1080, 1080, 30),
      },
      {
        id: 'assistant',
        group: t('IA y producción', 'AI & production'),
        label: t('Abrir / Cerrar Sparta AI', 'Toggle Sparta AI Assistant'),
        keywords: 'ai chat assistant stickman asistente ia',
        icon: <Sparkles size={13} />,
        run: onToggleAssistant,
      },
      {
        id: 'script-to-video',
        group: t('IA y producción', 'AI & production'),
        label: t('Guion a Video (Storyboard automático)', 'Script to Video (Auto storyboard)'),
        keywords: 'script storyboard guion stickman escenas',
        icon: <FileText size={13} />,
        run: onOpenScriptToVideo,
      },
      {
        id: 'import',
        group: t('Proyecto', 'Project'),
        label: t('Importar medios (video, audio, imagen)', 'Import media (video, audio, image)'),
        keywords: 'import upload media file importar archivo',
        icon: <FolderUp size={13} />,
        run: onImportMedia,
      },
      ...(onGenerateProxies
        ? [
            {
              id: 'generate-proxies',
              group: t('Proyecto', 'Project'),
              label: t('Generar proxies de edición (540p en caché)', 'Generate editing proxies (cached 540p)'),
              keywords: 'proxy proxies rendimiento performance 540p fluent',
              icon: <Clapperboard size={13} />,
              run: onGenerateProxies,
            },
          ]
        : []),
      {
        id: 'export',
        group: t('Proyecto', 'Project'),
        label: t('Exportar video', 'Export video'),
        keywords: 'export render mp4 webm exportar',
        icon: <Download size={13} />,
        disabled: !canExport,
        run: onOpenExport,
      },
      {
        id: 'settings',
        group: t('Proyecto', 'Project'),
        label: t('Preferencias y Proveedores de IA', 'Preferences & AI Providers'),
        keywords: 'settings preferences api key providers configuracion preferencias',
        icon: <Settings2 size={13} />,
        run: onOpenSettings,
      },
    ],
    [
      canExport,
      canRedo,
      canUndo,
      hasSelectedClip,
      onAddMarker,
      onDuplicateClip,
      onImportMedia,
      onOpenExport,
      onGenerateProxies,
      onOpenScriptToVideo,
      onOpenSettings,
      onRedo,
      onSetSequence,
      onSplitClip,
      onToggleAssistant,
      onTogglePlay,
      onUndo,
    ],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions
    return actions.filter((item) => {
      const haystack = `${item.label} ${item.group} ${item.keywords ?? ''}`.toLowerCase()
      return haystack.includes(q)
    })
  }, [actions, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActiveIndex(0)
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [open])

  const clampedIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0

  const runAction = (action: CommandPaletteAction) => {
    if (action.disabled) return
    onOpenChange(false)
    action.run()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px] gap-0 overflow-hidden p-0">
        <DialogTitle className="sr-only">{t('Paleta de comandos', 'Command palette')}</DialogTitle>
        <DialogDescription className="sr-only">
          {t('Busca y ejecuta acciones rápidas del editor.', 'Search and run quick editor actions.')}
        </DialogDescription>
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search size={15} className="shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActiveIndex((prev) => (filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0))
              } else if (e.key === 'Enter' && filtered[clampedIndex]) {
                e.preventDefault()
                runAction(filtered[clampedIndex])
              }
            }}
            placeholder={t('Escribe un comando o busca una acción…', 'Type a command or search an action…')}
            aria-label={t('Buscar comando', 'Search command')}
            className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground outline-none"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-8 text-center text-xs text-muted-foreground">
              <Clapperboard size={18} className="opacity-50" />
              <span>{t('Sin comandos coincidentes', 'No matching commands')}</span>
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isActive = idx === clampedIndex
              const showGroupHeader = idx === 0 || filtered[idx - 1].group !== item.group
              return (
                <div key={item.id}>
                  {showGroupHeader && (
                    <div className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80 first:pt-1">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={item.disabled}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => runAction(item)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors ${
                      item.disabled
                        ? 'cursor-not-allowed opacity-45'
                        : isActive
                          ? 'bg-primary/15 text-foreground cursor-pointer'
                          : 'text-foreground/90 hover:bg-secondary/60 cursor-pointer'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 text-muted-foreground">{item.icon}</span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.shortcut && (
                      <span className="flex shrink-0 items-center gap-1">
                        {item.shortcut.map((key) => (
                          <Kbd key={key}>{key}</Kbd>
                        ))}
                      </span>
                    )}
                  </button>
                </div>
              )
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
