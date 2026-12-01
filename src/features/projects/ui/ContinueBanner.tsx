import { useEffect, useState } from 'react'
import { ArrowRight, Film, Play } from 'lucide-react'
import type { ProjectSummary } from '../domain/project.types'
import { formatDurationCompact, formatRelativeTime } from '../../../shared/lib/format-time'
import { loadMediaPreview } from '../../editor/services/media-storage'
import { defaultProjectService } from '../application/project-service'
import { generateProjectCover } from '../application/cover-capture'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card } from '../../../shared/ui/card'

interface ContinueBannerProps {
  project: ProjectSummary
  onContinue: (id: string) => void
}

export function ContinueBanner({ project, onContinue }: ContinueBannerProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    async function resolvePreview() {
      // 1. Try project's rendered cover (cover-${project.id})
      if (project.coverBlobKey) {
        try {
          const url = await loadMediaPreview(project.coverBlobKey)
          if (active && url) {
            setPreviewUrl(url)
            return
          }
        } catch {
          /* fallback */
        }
      }

      // 2. Try first visual asset's preview thumbnail
      if (project.coverAssetId) {
        try {
          const url = await loadMediaPreview(project.coverAssetId)
          if (active && url) {
            setPreviewUrl(url)
            return
          }
        } catch {
          /* fallback */
        }
      }

      // 3. Fallback: generate project cover directly and display it!
      try {
        const record = await defaultProjectService.getProject(project.id)
        if (record && active) {
          const url = await generateProjectCover(project.id, record.state)
          if (active && url) {
            setPreviewUrl(url)
          }
        }
      } catch {
        /* fallback */
      }
    }

    void resolvePreview()

    return () => {
      active = false
    }
  }, [project.id, project.coverBlobKey, project.coverAssetId])

  const aspectLabel =
    project.sequence.width === 1080 && project.sequence.height === 1920
      ? '9:16'
      : project.sequence.width === 1920 && project.sequence.height === 1080
        ? '16:9'
        : `${project.sequence.width}×${project.sequence.height}`

  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t('Continuar donde lo dejaste', 'Continue where you left off')}
      </h3>
      <Card
        role="button"
        tabIndex={0}
        onClick={() => onContinue(project.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onContinue(project.id)
        }}
        className="group relative flex-row items-center justify-between gap-4 border-border/80 bg-gradient-to-r from-card to-secondary/35 p-4 transition-all duration-200 hover:border-primary/50 hover:shadow-md cursor-pointer select-none"
      >
        <div className="flex min-w-0 items-center gap-4">
          <div className="relative flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-background transition-colors group-hover:border-primary/40 sm:h-20 sm:w-32">
            {previewUrl ? (
              <img src={previewUrl} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
            ) : (
              <Film size={22} className="text-muted-foreground/40" />
            )}
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-80 transition-opacity group-hover:opacity-100">
              <div className="flex size-7 items-center justify-center rounded-full bg-primary/90 text-primary-foreground shadow-md">
                <Play size={12} fill="currentColor" className="ml-0.5" />
              </div>
            </div>
            <span className="absolute bottom-1 right-1 rounded bg-black/85 px-1 font-mono text-[9px] text-white/95">
              {formatDurationCompact(project.durationSeconds)}
            </span>
          </div>

          <div className="min-w-0 space-y-1">
            <Badge variant="outline" className="border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-primary">
              {t('Último editado', 'Last edited')}
            </Badge>
            <h4 className="truncate text-sm font-semibold text-foreground transition-colors group-hover:text-primary sm:text-base">
              {project.name}
            </h4>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{aspectLabel}</span>
              <span>·</span>
              <span>{formatRelativeTime(project.updatedAt)}</span>
              <span>·</span>
              <span>{project.clipCount} {t('clips', 'clips')}</span>
            </div>
          </div>
        </div>

        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={(e) => {
            e.stopPropagation()
            onContinue(project.id)
          }}
          className="shrink-0 gap-1.5 rounded-xl"
        >
          <span>{t('Continuar', 'Continue')}</span>
          <ArrowRight size={13} />
        </Button>
      </Card>
    </div>
  )
}

