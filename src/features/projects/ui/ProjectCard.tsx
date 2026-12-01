import { useEffect, useState } from 'react'
import { AlertTriangle, Film, Play } from 'lucide-react'
import type { ProjectSummary } from '../domain/project.types'
import { ProjectContextMenu } from './ProjectContextMenu'
import { formatDurationCompact, formatRelativeTime } from '../../../shared/lib/format-time'
import { loadMediaPreview } from '../../editor/services/media-storage'
import { defaultProjectService } from '../application/project-service'
import { generateProjectCover } from '../application/cover-capture'
import { t } from '../../../shared/i18n/locale'

interface ProjectCardProps {
  project: ProjectSummary
  viewMode?: 'grid' | 'list'
  onOpen: (id: string) => void
  onRename: (id: string) => void
  onDuplicate: (id: string) => void
  onExport: (id: string) => void
  onExportBundle?: (id: string) => void
  onDelete: (id: string) => void
  onRestore?: (id: string) => void
  onHistory?: (id: string) => void
}

export function ProjectCard({
  project,
  viewMode = 'grid',
  onOpen,
  onRename,
  onDuplicate,
  onExport,
  onExportBundle,
  onDelete,
  onRestore,
  onHistory,
}: ProjectCardProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const isDeleted = Boolean(project.deletedAt)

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
        : project.sequence.width === project.sequence.height
          ? '1:1'
          : `${project.sequence.width}×${project.sequence.height}`

  if (viewMode === 'list') {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => (isDeleted ? onRestore?.(project.id) : onOpen(project.id))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            if (isDeleted) {
              onRestore?.(project.id)
            } else {
              onOpen(project.id)
            }
          }
          if (e.key === 'Delete') onDelete(project.id)
        }}
        className={`group flex items-center justify-between rounded-xl border bg-card p-3 transition-all hover:bg-secondary/50 cursor-pointer select-none ${
          isDeleted ? 'border-destructive/30 hover:border-destructive/60' : 'border-border/80 hover:border-primary/40'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
            {previewUrl ? (
              <img src={previewUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <Film size={16} className="text-muted-foreground/60" />
            )}
            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 font-mono text-[9px] text-white/90">
              {formatDurationCompact(project.durationSeconds)}
            </span>
          </div>
          <div className="min-w-0">
            <h4 className="flex items-center gap-2 truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
              <span>{project.name}</span>
              {isDeleted && (
                <span className="rounded border border-destructive/40 bg-destructive/15 px-1.5 py-0.5 font-mono text-[9px] text-destructive">
                  {t('Papelera', 'Trash')}
                </span>
              )}
            </h4>
            <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5">
              <span>{aspectLabel}</span>
              <span>·</span>
              <span>{formatRelativeTime(project.updatedAt)}</span>
              {project.hasMissingMedia && (
                <span className="flex items-center gap-1 text-amber-400">
                  <AlertTriangle size={11} /> {t('Medios faltantes', 'Missing media')}
                </span>
              )}
            </div>
          </div>
        </div>

        <div onClick={(e) => e.stopPropagation()}>
          <ProjectContextMenu
            project={project}
            onOpen={() => onOpen(project.id)}
            onRename={() => onRename(project.id)}
            onDuplicate={() => onDuplicate(project.id)}
            onExport={() => onExport(project.id)}
            onExportBundle={onExportBundle ? () => onExportBundle(project.id) : undefined}
            onDelete={() => onDelete(project.id)}
            onRestore={() => onRestore?.(project.id)}
            onHistory={() => onHistory?.(project.id)}
          />
        </div>
      </div>
    )
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => (isDeleted ? onRestore?.(project.id) : onOpen(project.id))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (isDeleted) {
            onRestore?.(project.id)
          } else {
            onOpen(project.id)
          }
        }
        if (e.key === 'Delete') onDelete(project.id)
      }}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs transition-all duration-200 hover:bg-secondary/40 hover:shadow-md cursor-pointer select-none ${
        isDeleted ? 'border-destructive/35 hover:border-destructive/65' : 'border-border/80 hover:border-primary/45'
      }`}
    >
      <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden border-b border-border/70 bg-muted">
        {previewUrl ? (
          <img
            src={previewUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <Film size={26} className="text-muted-foreground/40 transition-colors group-hover:text-primary/65" />
        )}

        <div className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100">
          <div className="flex size-9 transform items-center justify-center rounded-full bg-primary/90 text-primary-foreground shadow-lg transition-transform group-hover:scale-105">
            <Play size={16} fill="currentColor" className="ml-0.5" />
          </div>
        </div>

        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/85 px-1.5 py-0.5 font-mono text-[10px] text-white/95 backdrop-blur-xs">
          {formatDurationCompact(project.durationSeconds)}
        </span>

        <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/85">
          {aspectLabel}
        </span>

        {project.hasMissingMedia && (
          <span
            className="absolute right-1.5 top-1.5 rounded border border-amber-500/35 bg-amber-500/20 p-1 text-amber-400"
            title={t('Faltan algunos archivos de medios', 'Some media files are missing')}
          >
            <AlertTriangle size={12} />
          </span>
        )}
      </div>

      <div className="flex items-start justify-between gap-2 p-3">
        <div className="min-w-0">
          <h4 className="flex items-center gap-1.5 truncate text-xs font-semibold text-foreground transition-colors group-hover:text-primary">
            <span>{project.name}</span>
            {isDeleted && (
              <span className="rounded border border-destructive/40 bg-destructive/15 px-1.5 py-0.5 font-mono text-[9px] text-destructive">
                {t('Papelera', 'Trash')}
              </span>
            )}
          </h4>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {formatRelativeTime(project.updatedAt)}
          </p>
        </div>

        <div onClick={(e) => e.stopPropagation()} className="shrink-0">
          <ProjectContextMenu
            project={project}
            onOpen={() => onOpen(project.id)}
            onRename={() => onRename(project.id)}
            onDuplicate={() => onDuplicate(project.id)}
            onExport={() => onExport(project.id)}
            onExportBundle={onExportBundle ? () => onExportBundle(project.id) : undefined}
            onDelete={() => onDelete(project.id)}
            onRestore={() => onRestore?.(project.id)}
            onHistory={() => onHistory?.(project.id)}
          />
        </div>
      </div>
    </div>
  )
}

