import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Home,
  LayoutGrid,
  LayoutTemplate,
  Moon,
  Plus,
  Settings,
  Sun,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react'
import { useProjects } from '../hooks/use-projects'
import { ContinueBanner } from './ContinueBanner'
import { ProjectGrid } from './ProjectGrid'
import { NewProjectDialog } from './NewProjectDialog'
import { RenameProjectDialog } from '../../editor/components/RenameProjectDialog'
import { VersionHistoryDialog } from './VersionHistoryDialog'
import { TemplateGallery } from '../../templates/ui/TemplateGallery'
import type { ProjectPresetFormat } from '../domain/project-factory'
import type { ProjectRecord } from '../domain/project.types'
import { defaultProjectService } from '../application/project-service'
import { loadMediaPreview } from '../../editor/services/media-storage'
import { generateProjectCover } from '../application/cover-capture'
import { setLanguage, t, useLanguage } from '../../../shared/i18n/locale'
import { setAppearanceTheme, useAppearancePreferences } from '../../editor/services/appearance-preferences'
import { toast } from '../../../shared/ui/toast-service'
import { Toaster } from '../../../shared/ui/toast'
import { Badge } from '../../../shared/ui/badge'
import { Button } from '../../../shared/ui/button'
import { Card } from '../../../shared/ui/card'

interface HomeScreenProps {
  onOpenProject: (id: string) => void
  onOpenProjectRecord?: (record: ProjectRecord) => void
  onOpenTemplates?: () => void
  onOpenPreferences?: () => void
}

type HomeTab = 'home' | 'projects' | 'templates' | 'trash'

export function HomeScreen({
  onOpenProject,
  onOpenProjectRecord,
  onOpenTemplates,
  onOpenPreferences,
}: HomeScreenProps) {
  const currentLang = useLanguage()
  const appearance = useAppearancePreferences()
  const isLightMode = appearance.theme === 'light' || (appearance.theme === 'system' && typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light')
  const {
    projects,
    rawProjectsCount,
    latestProject,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    viewMode,
    setViewMode,
    showTrash,
    setShowTrash,
    deleteProject,
    duplicateProject,
    renameProject,
    restoreProject,
    emptyTrash,
    refresh,
  } = useProjects()

  const [activeTab, setActiveTab] = useState<HomeTab>('home')
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null)
  const [renameTargetName, setRenameTargetName] = useState('')
  const [historyTargetId, setHistoryTargetId] = useState<string | null>(null)
  const [historyTargetName, setHistoryTargetName] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  const openCreatedRecord = useCallback(
    (record: ProjectRecord) => {
      if (onOpenProjectRecord) {
        onOpenProjectRecord(record)
      } else {
        onOpenProject(record.id)
      }
    },
    [onOpenProject, onOpenProjectRecord],
  )

  const handleCreateProject = async (options: {
    name: string
    format: ProjectPresetFormat
    customResolution?: { width: number; height: number }
    fps: number
  }) => {
    try {
      const record = await defaultProjectService.createProject(options)
      openCreatedRecord(record)
    } catch {
      toast.error(t('Error al crear el proyecto', 'Error creating project'))
    }
  }

  const handleQuickCreate = async (format: ProjectPresetFormat) => {
    try {
      const record = await defaultProjectService.createProject({
        name: t('Sin título', 'Untitled'),
        format,
      })
      openCreatedRecord(record)
    } catch {
      toast.error(t('Error al crear proyecto rápido', 'Error creating quick project'))
    }
  }

  const handleExportSparta = async (id: string) => {
    try {
      const project = await defaultProjectService.getProject(id)
      if (!project) return
      const fileData = defaultProjectService.exportProjectToData(project)
      const { downloadProjectFile } = await import('../../editor/services/project-file')
      downloadProjectFile(fileData)
      toast.success(t('Archivo de proyecto exportado', 'Project file exported'), {
        description: `${project.state.projectName}.sparta`,
      })
    } catch {
      toast.error(t('Error al exportar archivo .sparta', 'Error exporting .sparta file'))
    }
  }

  const handleExportBundle = async (id: string) => {
    try {
      const project = await defaultProjectService.getProject(id)
      if (!project) return
      const { exportProjectBundle, downloadBlobFile } = await import('../../editor/services/project-bundle')
      const result = await exportProjectBundle(project.state)
      downloadBlobFile(result.blob, result.filename)
      toast.success(t('Paquete de proyecto exportado', 'Project bundle exported'), {
        description: result.filename,
      })
    } catch {
      toast.error(t('Error al exportar paquete .spartapack', 'Error exporting .spartapack bundle'))
    }
  }

  const handleImportSparta = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0]
      if (!file) return
      try {
        const isBundle =
          file.name.endsWith('.spartapack') ||
          file.name.endsWith('.zip') ||
          (await import('../../editor/services/project-bundle').then((m) => m.isZipArchive(file)))

        if (isBundle) {
          const { importProjectBundle } = await import('../../editor/services/project-bundle')
          const result = await importProjectBundle(file)
          const record = await defaultProjectService.importProjectFromData(result.project)
          await refresh()
          const name = record.state.projectName
          toast.success(t('Paquete importado con éxito', 'Package imported successfully'), {
            description: `${name} (${result.mediaCount} ${t('medios restaurados', 'media files restored')})`,
          })
          openCreatedRecord(record)
          return
        }

        const text = await file.text()
        const json = JSON.parse(text)
        const record = await defaultProjectService.importProjectFromData(json)
        await refresh()
        toast.success(t('Proyecto importado con éxito', 'Project imported successfully'), {
          description: record.state.projectName,
        })
        openCreatedRecord(record)
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        toast.error(t('No se pudo importar el archivo .sparta', 'Could not import .sparta file'), {
          description: msg,
        })
      }
    },
    [openCreatedRecord, refresh],
  )

  // Global drag-and-drop listener to import .sparta by dropping anywhere on home
  useEffect(() => {
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const handleDrop = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0]
        if (file.name.endsWith('.sparta') || file.name.endsWith('.spartapack') || file.name.endsWith('.zip') || file.name.endsWith('.json')) {
          void handleImportSparta(e.dataTransfer.files)
        }
      }
    }
    window.addEventListener('dragover', handleDragOver)
    window.addEventListener('drop', handleDrop)
    return () => {
      window.removeEventListener('dragover', handleDragOver)
      window.removeEventListener('drop', handleDrop)
    }
  }, [handleImportSparta])

  // Warm covers in the background for any project missing one
  useEffect(() => {
    let cancelled = false
    const warmCovers = async () => {
      for (const p of projects) {
        if (cancelled) break
        try {
          const cached = await loadMediaPreview(`cover-${p.id}`)
          if (!cached) {
            const full = await defaultProjectService.getProject(p.id)
            if (full && !cancelled) {
              await generateProjectCover(p.id, full.state)
            }
          }
        } catch {
          /* continue */
        }
      }
    }
    void warmCovers()
    return () => {
      cancelled = true
    }
  }, [projects])

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background font-sans text-foreground select-none">
      {/* Sidebar */}
      <aside className="flex w-56 shrink-0 flex-col justify-between border-r border-border bg-card p-3">
        <div className="space-y-6">
          {/* Logo */}
          <div className="flex items-center gap-2.5 px-3 py-2">
            <div className="flex size-8 items-center justify-center rounded-lg border border-primary/30 bg-primary/15 text-primary shadow-xs">
              <Zap size={18} fill="currentColor" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-wider text-foreground">SPARTA</h1>
              <span className="-mt-1 block text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                VIDEO
              </span>
            </div>
          </div>

          {/* Navigation */}
          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home')
                setShowTrash(false)
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'home' && !showTrash
                  ? 'bg-primary/15 font-semibold text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <Home size={16} />
              <span>{t('Inicio', 'Home')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('projects')
                setShowTrash(false)
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'projects' && !showTrash
                  ? 'bg-primary/15 font-semibold text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <LayoutGrid size={16} />
              <span>{t('Proyectos', 'Projects')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('templates')
                onOpenTemplates?.()
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === 'templates'
                  ? 'bg-primary/15 font-semibold text-primary'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <LayoutTemplate size={16} />
              <span>{t('Plantillas', 'Templates')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('trash')
                setShowTrash(true)
              }}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                showTrash
                  ? 'bg-destructive/15 font-semibold text-destructive'
                  : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
              }`}
            >
              <Trash2 size={16} />
              <span>{t('Papelera', 'Trash')}</span>
            </button>
          </nav>
        </div>

        {/* Footer controls */}
        <div className="flex items-center justify-between border-t border-border px-1.5 pt-3">
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setLanguage(currentLang === 'es' ? 'en' : 'es')}
            className="font-semibold"
            title={t('Cambiar idioma', 'Switch language')}
          >
            {currentLang.toUpperCase()}
          </Button>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setAppearanceTheme(isLightMode ? 'dark' : 'light')}
              title={isLightMode ? t('Cambiar a modo oscuro', 'Switch to dark mode') : t('Cambiar a modo claro', 'Switch to light mode')}
              aria-label={isLightMode ? t('Cambiar a modo oscuro', 'Switch to dark mode') : t('Cambiar a modo claro', 'Switch to light mode')}
            >
              {isLightMode ? <Moon size={15} /> : <Sun size={15} />}
            </Button>

            {onOpenPreferences && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onOpenPreferences}
                title={t('Preferencias', 'Preferences')}
                aria-label={t('Preferencias', 'Preferences')}
              >
                <Settings size={15} />
              </Button>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      {activeTab === 'templates' ? (
        <main className="flex h-full flex-1 flex-col overflow-hidden">
          <TemplateGallery
            onOpenProject={onOpenProject}
            onClose={() => setActiveTab('home')}
          />
        </main>
      ) : (
        <main className="flex h-full flex-1 flex-col space-y-8 overflow-y-auto bg-background p-6 lg:p-8">
          {showTrash ? (
            /* Trash Dedicated Banner */
            <Card className="flex-col justify-between gap-4 border-destructive/30 bg-destructive/[0.06] p-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-3.5">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/15 text-destructive">
                  <Trash2 size={22} />
                </div>
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
                    <span>{t('Papelera de reciclaje', 'Recycle Bin')}</span>
                    <Badge variant="destructive" className="font-mono text-[10px]">
                      {projects.length}
                    </Badge>
                  </h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {t(
                      'Los proyectos eliminados se conservan aquí. Puedes restaurarlos o eliminarlos permanentemente.',
                      'Deleted projects are kept here. You can restore them or delete them permanently.',
                    )}
                  </p>
                </div>
              </div>

              {projects.length > 0 && (
                <Button
                  type="button"
                  variant="destructive"
                  size="default"
                  onClick={() => void emptyTrash()}
                  className="shrink-0 gap-2 self-start rounded-xl sm:self-auto"
                >
                  <Trash2 size={14} />
                  <span>{t('Vaciar papelera', 'Empty trash')}</span>
                </Button>
              )}
            </Card>
          ) : (
            <>
              {/* Quick action buttons row */}
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {/* New Project CTA */}
                <Card
                  role="button"
                  tabIndex={0}
                  onClick={() => setNewProjectOpen(true)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setNewProjectOpen(true) } }}
                  className="group flex-row items-center gap-4 border-primary/35 bg-gradient-to-br from-primary/18 via-card to-card p-5 transition-all hover:border-primary/65 hover:shadow-md cursor-pointer text-left"
                >
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-md transition-transform group-hover:scale-105">
                    <Plus size={24} strokeWidth={2.5} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                      {t('Nuevo proyecto', 'New project')}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t('Comienza desde cero', 'Start from scratch')}
                    </p>
                  </div>
                </Card>

                {/* Open .sparta CTA */}
                <Card
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInputRef.current?.click() } }}
                  className="group flex-row items-center gap-4 border-border/80 bg-card p-5 transition-all hover:border-primary/40 hover:bg-secondary/35 cursor-pointer text-left"
                >
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground transition-transform group-hover:scale-105 group-hover:text-foreground">
                    <Upload size={22} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                      {t('Abrir .sparta', 'Open .sparta')}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t('Importa un archivo local', 'Import a local file')}
                    </p>
                  </div>
                </Card>

                {/* Templates CTA */}
                <Card
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setActiveTab('templates')
                    onOpenTemplates?.()
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveTab('templates'); onOpenTemplates?.() } }}
                  className="group flex-row items-center gap-4 border-border/80 bg-card p-5 transition-all hover:border-primary/40 hover:bg-secondary/35 cursor-pointer text-left"
                >
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-muted-foreground transition-transform group-hover:scale-105 group-hover:text-primary">
                    <LayoutTemplate size={22} />
                  </div>
                  <div>
                    <h2 className="text-sm font-bold text-foreground transition-colors group-hover:text-primary">
                      {t('Desde plantilla', 'From template')}
                    </h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {t('Stickman, Shorts, YouTube…', 'Stickman, Shorts, YouTube…')}
                    </p>
                  </div>
                </Card>
              </section>

              {/* Quick Format Shortcuts */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-xs font-medium text-muted-foreground">
                  {t('Formato rápido:', 'Quick format:')}
                </span>
                {(['16:9', '9:16', '1:1', '4:5', '21:9'] as ProjectPresetFormat[]).map((fmt) => (
                  <Button
                    key={fmt}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleQuickCreate(fmt)}
                    className="rounded-lg border-border/80 bg-card/80 font-mono text-xs hover:border-primary/50 hover:text-primary"
                  >
                    {fmt}
                  </Button>
                ))}
              </div>

              {/* Continue where you left off (Banner) */}
              {latestProject && (
                <ContinueBanner project={latestProject} onContinue={onOpenProject} />
              )}
            </>
          )}

          {/* Project List / Grid */}
          <section>
            <ProjectGrid
              projects={projects}
              rawCount={rawProjectsCount}
              viewMode={viewMode}
              sortBy={sortBy}
              searchQuery={searchQuery}
              onViewModeChange={setViewMode}
              onSortChange={setSortBy}
              onSearchChange={setSearchQuery}
              onOpenProject={onOpenProject}
              onRenameProject={(id) => {
                const p = projects.find((item) => item.id === id)
                if (p) {
                  setRenameTargetId(id)
                  setRenameTargetName(p.name)
                }
              }}
              onDuplicateProject={duplicateProject}
              onExportProject={handleExportSparta}
              onExportProjectBundle={handleExportBundle}
              onDeleteProject={(id) => void deleteProject(id, showTrash)}
              onRestoreProject={restoreProject}
              onHistoryProject={(id) => {
                const p = projects.find((item) => item.id === id)
                if (p) {
                  setHistoryTargetId(id)
                  setHistoryTargetName(p.name)
                }
              }}
              onNewProject={() => setNewProjectOpen(true)}
              onOpenProjectFile={() => fileInputRef.current?.click()}
            />
          </section>
        </main>
      )}

      {/* Hidden file input for .sparta import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".sparta,.spartapack,.zip,.json"
        className="hidden"
        onChange={(e) => {
          void handleImportSparta(e.target.files)
          e.target.value = ''
        }}
      />

      {/* New Project Dialog */}
      <NewProjectDialog
        open={newProjectOpen}
        onOpenChange={setNewProjectOpen}
        onCreate={handleCreateProject}
      />

      {/* Rename Dialog */}
      {renameTargetId && (
        <RenameProjectDialog
          open={!!renameTargetId}
          name={renameTargetName}
          onOpenChange={(open) => {
            if (!open) setRenameTargetId(null)
          }}
          onSave={(newName) => {
            if (renameTargetId) {
              void renameProject(renameTargetId, newName)
              setRenameTargetId(null)
            }
          }}
        />
      )}

      {/* Version History Dialog */}
      {historyTargetId && (
        <VersionHistoryDialog
          open={!!historyTargetId}
          projectId={historyTargetId}
          projectName={historyTargetName}
          onOpenChange={(open) => {
            if (!open) setHistoryTargetId(null)
          }}
          onRestore={() => {
            void refresh()
          }}
        />
      )}

      <Toaster />
    </div>
  )
}
