import { ArrowUpDown, Grid, List, Search } from 'lucide-react'
import type { ProjectSummary } from '../domain/project.types'
import type { ProjectSortOption, ProjectViewMode } from '../hooks/use-projects'
import { ProjectCard } from './ProjectCard'
import { EmptyHome } from './EmptyHome'
import { t } from '../../../shared/i18n/locale'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../shared/ui/select'

interface ProjectGridProps {
  projects: ProjectSummary[]
  rawCount: number
  viewMode: ProjectViewMode
  sortBy: ProjectSortOption
  searchQuery: string
  onViewModeChange: (mode: ProjectViewMode) => void
  onSortChange: (sort: ProjectSortOption) => void
  onSearchChange: (query: string) => void
  onOpenProject: (id: string) => void
  onRenameProject: (id: string) => void
  onDuplicateProject: (id: string) => void
  onExportProject: (id: string) => void
  onExportProjectBundle?: (id: string) => void
  onDeleteProject: (id: string) => void
  onRestoreProject?: (id: string) => void
  onHistoryProject?: (id: string) => void
  onNewProject: () => void
  onOpenProjectFile: () => void
}

export function ProjectGrid({
  projects,
  rawCount,
  viewMode,
  sortBy,
  searchQuery,
  onViewModeChange,
  onSortChange,
  onSearchChange,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onExportProject,
  onExportProjectBundle,
  onDeleteProject,
  onRestoreProject,
  onHistoryProject,
  onNewProject,
  onOpenProjectFile,
}: ProjectGridProps) {
  if (rawCount === 0 && !searchQuery.trim()) {
    return <EmptyHome onNewProject={onNewProject} onOpenProjectFile={onOpenProjectFile} />
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 border-b border-border/70 pb-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <h3 className="text-sm font-semibold text-foreground">
            {t('Proyectos recientes', 'Recent projects')}
          </h3>
          <Badge variant="outline" className="border-border/80 bg-secondary/40 font-mono text-[10px] text-muted-foreground">
            {projects.length}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          {/* Search bar */}
          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('Buscar proyecto…', 'Search projects…')}
              className="h-8 w-36 rounded-lg pl-7 pr-2.5 font-sans text-xs sm:w-48"
            />
          </div>

          {/* Sort dropdown */}
          <Select value={sortBy} onValueChange={(v) => onSortChange(v as ProjectSortOption)}>
            <SelectTrigger
              aria-label={t('Ordenar proyectos', 'Sort projects')}
              className="h-8 min-w-[120px] rounded-lg border-border/80 bg-input px-2.5 text-xs text-foreground"
            >
              <span className="inline-flex items-center gap-1.5">
                <ArrowUpDown size={12} className="shrink-0 text-muted-foreground" />
                <SelectValue />
              </span>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">{t('Recientes', 'Recent')}</SelectItem>
              <SelectItem value="name">{t('Nombre', 'Name')}</SelectItem>
              <SelectItem value="duration">{t('Duración', 'Duration')}</SelectItem>
            </SelectContent>
          </Select>

          {/* View toggle */}
          <div className="flex items-center rounded-lg border border-border/80 bg-secondary/40 p-0.5">
            <Button
              type="button"
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon-sm"
              onClick={() => onViewModeChange('grid')}
              className={viewMode === 'grid' ? 'bg-primary/20 text-primary hover:bg-primary/25' : ''}
              title={t('Vista en cuadrícula', 'Grid view')}
            >
              <Grid size={13} />
            </Button>
            <Button
              type="button"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon-sm"
              onClick={() => onViewModeChange('list')}
              className={viewMode === 'list' ? 'bg-primary/20 text-primary hover:bg-primary/25' : ''}
              title={t('Vista en lista', 'List view')}
            >
              <List size={13} />
            </Button>
          </div>
        </div>
      </div>

      {projects.length === 0 ? (
        <div className="py-12 text-center text-xs text-muted-foreground">
          {t('No se encontraron proyectos con ese criterio.', 'No projects found matching that query.')}
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              viewMode="grid"
              onOpen={onOpenProject}
              onRename={onRenameProject}
              onDuplicate={onDuplicateProject}
              onExport={onExportProject}
              onExportBundle={onExportProjectBundle ? () => onExportProjectBundle(project.id) : undefined}
              onDelete={onDeleteProject}
              onRestore={onRestoreProject}
              onHistory={onHistoryProject}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              viewMode="list"
              onOpen={onOpenProject}
              onRename={onRenameProject}
              onDuplicate={onDuplicateProject}
              onExport={onExportProject}
              onExportBundle={onExportProjectBundle ? () => onExportProjectBundle(project.id) : undefined}
              onDelete={onDeleteProject}
              onRestore={onRestoreProject}
              onHistory={onHistoryProject}
            />
          ))}
        </div>
      )}
    </div>
  )
}

