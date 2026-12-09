import { useState } from 'react'
import { BookmarkPlus, LayoutTemplate } from 'lucide-react'
import type { TemplateCategory, TemplateSlot } from '../domain/template.types'
import { defaultTemplateService } from '../application/template-service'
import { useEditorStore } from '../../editor/editor-store'
import { t } from '../../../shared/i18n/locale'
import { toast } from '../../../shared/ui/toast-service'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../../shared/ui/dialog'
import { Input } from '../../../shared/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../shared/ui/select'

interface SaveAsTemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId?: string
}

export function SaveAsTemplateDialog({
  open,
  onOpenChange,
  projectId = crypto.randomUUID(),
}: SaveAsTemplateDialogProps) {
  const currentProjectName = useEditorStore((state) => state.projectName)
  const tracks = useEditorStore((state) => state.tracks)
  const assets = useEditorStore((state) => state.assets)
  const sequence = useEditorStore((state) => state.sequence)
  const markers = useEditorStore((state) => state.markers)
  const snapToFrames = useEditorStore((state) => state.snapToFrames)
  const mutedTracks = useEditorStore((state) => state.mutedTracks)
  const lockedTracks = useEditorStore((state) => state.lockedTracks)

  const [name, setName] = useState(`${currentProjectName} - Plantilla`)
  const [description, setDescription] = useState('')
  const [previewVideoUrl, setPreviewVideoUrl] = useState('')
  const [category, setCategory] = useState<TemplateCategory>('social-media')
  const [saving, setSaving] = useState(false)

  // Find all text clips in the project to optionally mark as customizable slots
  const textClips = tracks
    .flatMap((t) => t.clips)
    .filter((c) => c.text !== undefined || c.thumbnail === 'text-overlay')

  const [selectedSlotClipIds, setSelectedSlotClipIds] = useState<Set<string>>(
    () => new Set(textClips.map((c) => c.id)),
  )

  const toggleSlotClip = (clipId: string) => {
    setSelectedSlotClipIds((prev) => {
      const next = new Set(prev)
      if (next.has(clipId)) next.delete(clipId)
      else next.add(clipId)
      return next
    })
  }

  const handleSave = async () => {
    if (!name.trim()) return
    try {
      setSaving(true)

      const slots: TemplateSlot[] = textClips
        .filter((c) => selectedSlotClipIds.has(c.id))
        .map((c) => ({
          id: `slot-${c.id}`,
          label: c.title || c.text?.slice(0, 20) || 'Texto editable',
          type: 'text',
          targetClipId: c.id,
          defaultText: c.text,
        }))

      // Clone project record
      const projectRecord = {
        id: projectId,
        schemaVersion: 2 as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        state: {
          projectName: name.trim(),
          sequence,
          tracks,
          assets,
          markers,
          snapToFrames,
          mutedTracks,
          lockedTracks,
        },
      }

      await defaultTemplateService.saveProjectAsTemplate(projectRecord, {
        name: name.trim(),
        description: description.trim(),
        category,
        previewVideoUrl: previewVideoUrl.trim() || undefined,
        slots,
      })

      toast.success(t('Plantilla guardada con éxito', 'Template saved successfully'), {
        description: name.trim(),
      })

      onOpenChange(false)
    } catch {
      toast.error(t('Error al guardar plantilla', 'Error saving template'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md border-border bg-card p-6 text-foreground rounded-2xl">
        <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
          <BookmarkPlus size={18} className="text-primary" />
          <span>{t('Guardar como plantilla', 'Save as Template')}</span>
        </DialogTitle>
        <DialogDescription className="text-xs text-muted-foreground">
          {t(
            'Convierte la estructura y estilo de este proyecto en una plantilla reutilizable.',
            'Turn this project’s structure and style into a reusable template.',
          )}
        </DialogDescription>

        <div className="my-4 space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground/90">
              {t('Nombre de la plantilla', 'Template Name')}
            </label>
            <Input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-9 rounded-xl px-3 font-sans text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground/90">
              {t('Descripción', 'Description')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('Explica brevemente para qué sirve…', 'Briefly explain what this template is for…')}
              className="w-full resize-none rounded-xl border border-border bg-input p-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:border-primary/60"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground/90">
              {t('Video de muestra (URL de YouTube o MP4, opcional)', 'Preview video (YouTube or MP4 URL, optional)')}
            </label>
            <Input
              type="url"
              value={previewVideoUrl}
              onChange={(e) => setPreviewVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=… / https://…/demo.mp4"
              className="h-9 rounded-xl px-3 font-mono text-[11px]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-foreground/90">
              {t('Categoría', 'Category')}
            </label>
            <Select value={category} onValueChange={(v) => setCategory(v as TemplateCategory)}>
              <SelectTrigger className="h-9 w-full rounded-xl text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="social-media">{t('Redes Sociales (TikTok, Reels)', 'Social Media (TikTok, Reels)')}</SelectItem>
                <SelectItem value="youtube">YouTube</SelectItem>
                <SelectItem value="business">{t('Negocios y Anuncios', 'Business & Ads')}</SelectItem>
                <SelectItem value="education">{t('Educativo y Tutoriales', 'Education & Tutorials')}</SelectItem>
                <SelectItem value="cinematic">{t('Cinemática', 'Cinematic')}</SelectItem>
                <SelectItem value="general">{t('General', 'General')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {textClips.length > 0 && (
            <div className="pt-2 border-t border-white/5">
              <span className="text-[11px] font-semibold text-primary uppercase tracking-wider block mb-2">
                {t('Slots de texto editables al instanciar', 'Editable Text Slots on Instantiate')}
              </span>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {textClips.map((clip) => {
                  const checked = selectedSlotClipIds.has(clip.id)
                  return (
                    <label
                      key={clip.id}
                      className="flex items-center gap-2 p-1.5 rounded-lg bg-secondary/40 hover:bg-secondary/75 text-xs cursor-pointer select-none"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSlotClip(clip.id)}
                        className="rounded border-border accent-primary size-3.5"
                      />
                      <span className="truncate text-foreground">
                        {clip.title || clip.text?.slice(0, 30)}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="px-3.5 py-1.5 rounded-xl border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            {t('Cancelar', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={saving || !name.trim()}
            onClick={() => void handleSave()}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary/90 transition-colors cursor-pointer shadow-md shadow-primary/20 disabled:opacity-50"
          >
            <LayoutTemplate size={13} />
            <span>{saving ? t('Guardando…', 'Saving…') : t('Guardar plantilla', 'Save Template')}</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
