import { useMemo, useState, useEffect } from 'react'
import { Filter, LayoutTemplate, Search, X } from 'lucide-react'
import type { SpartaTemplate, TemplateCategory } from '../domain/template.types'
import type { ProjectPresetFormat } from '../../projects/domain/project-factory'
import { defaultTemplateService } from '../application/template-service'
import { TemplateCard } from './TemplateCard'
import { t } from '../../../shared/i18n/locale'
import { toast } from '../../../shared/ui/toast-service'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../shared/ui/dialog'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Spinner } from '../../../shared/ui/spinner'

interface TemplateGalleryProps {
  onOpenProject: (id: string) => void
  onClose?: () => void
}

export function TemplateGallery({ onOpenProject, onClose }: TemplateGalleryProps) {
  const [templates, setTemplates] = useState<SpartaTemplate[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory | 'all'>('all')
  const [selectedFormat, setSelectedFormat] = useState<ProjectPresetFormat | 'all'>('all')

  // Selected template for instant creation / slot customization dialog
  const [activeTemplate, setActiveTemplate] = useState<SpartaTemplate | null>(null)
  const [customProjectName, setCustomProjectName] = useState('')
  const [slotValues, setSlotValues] = useState<Record<string, string>>({})
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const list = await defaultTemplateService.listTemplates()
        if (!cancelled) {
          setTemplates(list)
        }
      } catch {
        if (!cancelled) {
          toast.error(t('Error al cargar plantillas', 'Error loading templates'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  const categories: Array<{ id: TemplateCategory | 'all'; label: string }> = [
    { id: 'all', label: t('Todas', 'All') },
    { id: 'stickman', label: 'Stickman' },
    { id: 'social-media', label: t('Redes Sociales', 'Social Media') },
    { id: 'youtube', label: 'YouTube' },
    { id: 'business', label: t('Negocios', 'Business') },
    { id: 'education', label: t('Educación', 'Education') },
    { id: 'cinematic', label: t('Cinemática', 'Cinematic') },
  ]

  const formats: Array<{ id: ProjectPresetFormat | 'all'; label: string }> = [
    { id: 'all', label: t('Cualquier formato', 'Any format') },
    { id: '9:16', label: '9:16 (Vertical)' },
    { id: '16:9', label: '16:9 (Horizontal)' },
    { id: '1:1', label: '1:1 (Cuadrado)' },
    { id: '21:9', label: '21:9 (Cine)' },
  ]

  const filteredTemplates = useMemo(() => {
    let list = templates

    if (selectedCategory !== 'all') {
      list = list.filter((t) => t.category === selectedCategory)
    }

    if (selectedFormat !== 'all') {
      list = list.filter((t) => t.format === selectedFormat)
    }

    if (search.trim()) {
      const q = search.toLowerCase().trim()
      list = list.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q),
      )
    }

    return list
  }, [templates, selectedCategory, selectedFormat, search])

  const handleSelectTemplate = (tmpl: SpartaTemplate) => {
    setActiveTemplate(tmpl)
    setCustomProjectName(`${tmpl.name}`)
    const initialSlots: Record<string, string> = {}
    tmpl.slots.forEach((s) => {
      if (s.defaultText) {
        initialSlots[s.id] = s.defaultText
      }
    })
    setSlotValues(initialSlots)
  }

  const handleCreateFromActiveTemplate = async () => {
    if (!activeTemplate) return
    try {
      setCreating(true)
      const slotFills: Record<string, { type: 'text'; text: string }> = {}
      for (const [slotId, val] of Object.entries(slotValues)) {
        if (val.trim()) {
          slotFills[slotId] = { type: 'text', text: val.trim() }
        }
      }

      const project = await defaultTemplateService.createProjectFromTemplate(activeTemplate.id, {
        projectName: customProjectName.trim() || activeTemplate.name,
        slotFills,
      })

      toast.success(t('Proyecto creado desde plantilla', 'Project created from template'), {
        description: project.state.projectName,
      })

      setActiveTemplate(null)
      onOpenProject(project.id)
    } catch {
      toast.error(t('Error al crear proyecto desde plantilla', 'Error creating project from template'))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-background p-6 text-foreground">
      {/* Top Bar */}
      <div className="flex flex-col justify-between gap-4 border-b border-border pb-6 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <LayoutTemplate className="size-5 text-primary" />
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              {t('Galería de Plantillas', 'Template Gallery')}
            </h1>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {t(
              'Inicia tus proyectos en segundos con estructuras narrativas y formatos probados.',
              'Kickstart your projects in seconds with proven narrative structures and formats.',
            )}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Search Bar */}
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Buscar plantilla…', 'Search template…')}
              className="h-9 w-full rounded-full border border-border bg-input pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60 focus:ring-1 focus:ring-ring"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="rounded-full"
              title={t('Cerrar galería', 'Close gallery')}
            >
              <X size={18} />
            </Button>
          )}
        </div>
      </div>

      {/* Filter Chips Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        {/* Categories */}
        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((c) => {
            const active = selectedCategory === c.id
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(c.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'border-primary bg-primary font-semibold text-primary-foreground shadow-xs'
                    : 'border-border/80 bg-card text-muted-foreground hover:border-border hover:bg-secondary hover:text-foreground'
                }`}
              >
                {c.label}
              </button>
            )
          })}
        </div>

        {/* Format Select */}
        <div className="flex items-center gap-1.5">
          <Filter size={13} className="text-muted-foreground" />
          <div className="flex items-center rounded-lg border border-border bg-secondary/50 p-0.5">
            {formats.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFormat(f.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  selectedFormat === f.id
                    ? 'bg-card font-semibold text-primary shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Grid of Templates */}
      <div className="flex-1 overflow-y-auto pr-1">
        {loading ? (
          <div className="grid grid-cols-1 gap-4 py-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
            ))}
          </div>
        ) : filteredTemplates.length === 0 ? (
          <div className="flex h-64 flex-col items-center justify-center text-center">
            <LayoutTemplate size={32} className="mb-2 text-muted-foreground/40" />
            <p className="text-sm font-medium text-foreground">
              {t('No se encontraron plantillas', 'No templates found')}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('Prueba ajustando los filtros de categoría o búsqueda.', 'Try adjusting the search or category filters.')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 py-2 pb-12 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredTemplates.map((template) => (
              <TemplateCard
                key={template.id}
                template={template}
                onSelect={handleSelectTemplate}
              />
            ))}
          </div>
        )}
      </div>

      {/* Template Quick Customization & Creation Dialog */}
      {activeTemplate && (
        <Dialog open={!!activeTemplate} onOpenChange={(open) => !open && setActiveTemplate(null)}>
          <DialogContent className="max-w-md rounded-2xl border-border bg-card p-6 text-foreground">
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <LayoutTemplate size={16} className="text-primary" />
              <span>{activeTemplate.name}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {activeTemplate.description}
            </DialogDescription>

            <div className="my-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-foreground/90">
                  {t('Nombre del proyecto', 'Project Name')}
                </label>
                <Input
                  type="text"
                  value={customProjectName}
                  onChange={(e) => setCustomProjectName(e.target.value)}
                  className="h-9 rounded-xl px-3 font-sans text-xs"
                />
              </div>

              {activeTemplate.slots.length > 0 && (
                <div className="space-y-3 border-t border-border/70 pt-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {t('Personalizar textos iniciales (opcional)', 'Customize Initial Texts (Optional)')}
                  </span>
                  <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                    {activeTemplate.slots
                      .filter((s) => s.type === 'text')
                      .map((slot) => (
                        <div key={slot.id}>
                          <span className="mb-1 block text-[11px] text-muted-foreground">
                            {slot.label}
                          </span>
                          <Input
                            type="text"
                            value={slotValues[slot.id] ?? ''}
                            onChange={(e) =>
                              setSlotValues((prev) => ({ ...prev, [slot.id]: e.target.value }))
                            }
                            placeholder={slot.defaultText}
                            className="h-8 rounded-lg px-2.5 font-sans text-xs"
                          />
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
              <Button
                type="button"
                variant="ghost"
                size="default"
                onClick={() => setActiveTemplate(null)}
                className="rounded-xl"
              >
                {t('Cancelar', 'Cancel')}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="default"
                disabled={creating}
                onClick={() => void handleCreateFromActiveTemplate()}
                className="gap-1.5 rounded-xl"
              >
                {creating && <Spinner className="size-3 text-primary-foreground" />}
                <span className={creating ? 'shimmer' : undefined}>
                  {creating ? t('Creando…', 'Creating…') : t('Crear proyecto', 'Create Project')}
                </span>
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

