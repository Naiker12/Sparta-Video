import { useState } from 'react'
import { Film, Sliders } from 'lucide-react'
import { FORMAT_RESOLUTIONS, type ProjectPresetFormat } from '../domain/project-factory'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select'
import { Spinner } from '../../../shared/ui/spinner'

interface NewProjectDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreate: (options: {
    name: string
    format: ProjectPresetFormat
    customResolution?: { width: number; height: number }
    fps: number
  }) => void | Promise<void>
}

export function NewProjectDialog({ open, onOpenChange, onCreate }: NewProjectDialogProps) {
  const [name, setName] = useState('')
  const [format, setFormat] = useState<ProjectPresetFormat>('16:9')
  const [customWidth, setCustomWidth] = useState(1920)
  const [customHeight, setCustomHeight] = useState(1080)
  const [isCustom, setIsCustom] = useState(false)
  const [fps, setFps] = useState(24)
  const [creating, setCreating] = useState(false)

  const currentResolution = isCustom
    ? { width: customWidth, height: customHeight }
    : FORMAT_RESOLUTIONS[format]

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (creating) return
    setCreating(true)
    try {
      await onCreate({
        name: name.trim() || t('Sin título', 'Untitled'),
        format,
        customResolution: isCustom ? { width: customWidth, height: customHeight } : undefined,
        fps,
      })
      setName('')
      onOpenChange(false)
    } finally {
      setCreating(false)
    }
  }

  const presets: {
    id: ProjectPresetFormat
    label: string
    desc: string
    aspectClass: string
  }[] = [
    { id: '16:9', label: '16:9', desc: 'YouTube, Web', aspectClass: 'w-7 h-[16px]' },
    { id: '9:16', label: '9:16', desc: 'TikTok, Shorts, Reels', aspectClass: 'w-[14px] h-[22px]' },
    { id: '1:1', label: '1:1', desc: 'Instagram, Feed', aspectClass: 'w-5 h-5' },
    { id: '4:5', label: '4:5', desc: 'Social Portrait', aspectClass: 'w-[16px] h-5' },
    { id: '21:9', label: '21:9', desc: 'UltraWide Cine', aspectClass: 'w-8 h-[14px]' },
  ]

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!creating) onOpenChange(next) }}>
      <DialogContent className="sm:max-w-[500px] border-border bg-card/98 p-0 overflow-hidden shadow-2xl rounded-2xl">
        <DialogHeader className="flex-row items-center gap-3 space-y-0 border-b border-border/70 bg-secondary/25 px-6 py-4 text-left">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/15 text-primary">
            <Film size={16} />
          </div>
          <div className="min-w-0">
            <DialogTitle className="text-sm font-semibold tracking-tight text-foreground">
              {t('Nuevo proyecto', 'New project')}
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-[11px] text-muted-foreground">
              {t('Configura el formato y resolución de tu video', 'Configure format and resolution for your video')}
            </DialogDescription>
          </div>
        </DialogHeader>

        <form onSubmit={(e) => void handleCreate(e)} className="space-y-5 p-6">
          <div className="space-y-1.5">
            <label htmlFor="new-project-name" className="text-xs font-medium text-foreground/90">
              {t('Nombre del proyecto', 'Project name')}
            </label>
            <Input
              id="new-project-name"
              type="text"
              autoFocus
              disabled={creating}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9 rounded-xl px-3 font-sans text-sm"
              placeholder={t('Sin título', 'Untitled')}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-foreground/90">
                {t('Formato de secuencia', 'Aspect ratio')}
              </span>
              <Badge variant="outline" className="border-primary/30 bg-primary/10 font-mono text-[10.5px] text-primary">
                {currentResolution.width} × {currentResolution.height}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {presets.map((p) => {
                const active = !isCustom && format === p.id
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={creating}
                    onClick={() => {
                      setIsCustom(false)
                      setFormat(p.id)
                    }}
                    className={`group relative flex flex-col items-center justify-center rounded-xl border p-3 text-xs font-medium transition-all duration-150 cursor-pointer ${
                      active
                        ? 'border-primary/80 bg-primary/12 text-foreground shadow-sm ring-1 ring-primary/30'
                        : 'border-border/70 bg-secondary/30 text-muted-foreground hover:border-border hover:bg-secondary/60 hover:text-foreground'
                    }`}
                  >
                    <div className="mb-1.5 flex h-6 items-center justify-center">
                      <div
                        className={`${p.aspectClass} rounded-xs border-2 transition-colors ${
                          active
                            ? 'border-primary bg-primary/30'
                            : 'border-muted-foreground/45 group-hover:border-foreground/70'
                        }`}
                      />
                    </div>
                    <span className="text-xs font-semibold tracking-tight">{p.label}</span>
                    <span className="mt-0.5 line-clamp-1 text-center text-[10px] opacity-75">{p.desc}</span>
                  </button>
                )
              })}
              <button
                type="button"
                disabled={creating}
                onClick={() => setIsCustom(true)}
                className={`group relative flex flex-col items-center justify-center rounded-xl border p-3 text-xs font-medium transition-all duration-150 cursor-pointer ${
                  isCustom
                    ? 'border-primary/80 bg-primary/12 text-foreground shadow-sm ring-1 ring-primary/30'
                    : 'border-border/70 bg-secondary/30 text-muted-foreground hover:border-border hover:bg-secondary/60 hover:text-foreground'
                }`}
              >
                <div className="mb-1.5 flex h-6 items-center justify-center">
                  <Sliders size={16} className={isCustom ? 'text-primary' : 'text-muted-foreground/65 group-hover:text-foreground'} />
                </div>
                <span className="text-xs font-semibold tracking-tight">{t('Personalizado', 'Custom')}</span>
                <span className="mt-0.5 text-[10px] opacity-75">{t('Manual', 'Manual')}</span>
              </button>
            </div>
          </div>

          {isCustom && (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-secondary/25 p-3.5">
              <div className="space-y-1">
                <label htmlFor="custom-width" className="text-[11px] text-muted-foreground">
                  {t('Ancho (px)', 'Width (px)')}
                </label>
                <Input
                  id="custom-width"
                  type="number"
                  min={240}
                  max={7680}
                  disabled={creating}
                  value={customWidth}
                  onChange={(e) => setCustomWidth(Number(e.target.value))}
                  className="h-8 rounded-lg"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="custom-height" className="text-[11px] text-muted-foreground">
                  {t('Alto (px)', 'Height (px)')}
                </label>
                <Input
                  id="custom-height"
                  type="number"
                  min={240}
                  max={7680}
                  disabled={creating}
                  value={customHeight}
                  onChange={(e) => setCustomHeight(Number(e.target.value))}
                  className="h-8 rounded-lg"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground/90">{t('FPS', 'Frame rate')}</span>
              <Select value={String(fps)} onValueChange={(v) => setFps(Number(v))} disabled={creating}>
                <SelectTrigger className="h-9 w-full min-w-0 rounded-xl border-border/80 bg-input text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="24">24 fps ({t('Cinematográfico', 'Cinematic')})</SelectItem>
                  <SelectItem value="25">25 fps ({t('PAL / Europa', 'PAL / Europe')})</SelectItem>
                  <SelectItem value="30">30 fps ({t('Estándar Web', 'Web Standard')})</SelectItem>
                  <SelectItem value="60">60 fps ({t('Fluido / Juegos', 'Smooth / Gaming')})</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-foreground/90">
                {t('Resolución', 'Resolution')}
              </span>
              <div className="flex h-9 w-full items-center justify-between rounded-xl border border-border/70 bg-secondary/30 px-3 font-mono text-xs text-foreground/90">
                <span>{currentResolution.width} × {currentResolution.height}</span>
                <span className="text-[10px] uppercase text-muted-foreground">
                  {isCustom ? t('Manual', 'Custom') : format}
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-border/70 pt-3.5">
            <Button
              type="button"
              variant="ghost"
              size="default"
              disabled={creating}
              onClick={() => onOpenChange(false)}
              className="rounded-xl"
            >
              {t('Cancelar', 'Cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={creating}
              className="gap-2 rounded-xl px-5 shadow-md shadow-primary/20"
            >
              {creating && <Spinner className="size-3.5 text-primary-foreground" />}
              <span className={creating ? 'shimmer' : undefined}>
                {creating ? t('Creando proyecto…', 'Creating project…') : t('Crear proyecto', 'Create project')}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
