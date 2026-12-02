import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { bootstrapApp } from './bootstrap'
import { useAppShellStore } from './app-shell-store'
import { HomeScreen } from '../features/projects/ui/HomeScreen'
import { NewProjectDialog } from '../features/projects/ui/NewProjectDialog'
const App = lazy(() => import('../App').then((m) => ({ default: m.App })))
import { defaultProjectRepository } from '../features/projects/infrastructure/idb-project-repository'
import { defaultProjectService } from '../features/projects/application/project-service'
import type { ProjectPresetFormat } from '../features/projects/domain/project-factory'
import type { ProjectRecord } from '../features/projects/domain/project.types'
import { ProjectAutosave } from '../features/projects/application/autosave'
import { getPersistable, setProjectSaveStatus, useEditorStore } from '../features/editor/editor-store'
import { usePlayheadStore } from '../features/editor/playback/playhead-store'
import { generateProjectCover } from '../features/projects/application/cover-capture'
import { PreferencesSheet } from '../features/editor/components/PreferencesSheet'
import { t, useLanguage } from '../shared/i18n/locale'
import { useAppearancePreferences } from '../features/editor/services/appearance-preferences'
import { toast } from '../shared/ui/toast-service'
import { EditorBootSkeleton } from '../shared/ui/loading-state'

export function AppRoot() {
  useLanguage()
  useAppearancePreferences()
  const view = useAppShellStore((state) => state.view)
  const currentProjectId = useAppShellStore((state) => state.currentProjectId)
  const openProjectAction = useAppShellStore((state) => state.openProject)
  const goHomeAction = useAppShellStore((state) => state.goHome)

  const [newProjectDialogOpen, setNewProjectDialogOpen] = useState(false)
  const [preferencesOpen, setPreferencesOpen] = useState(false)
  const autosaveRef = useRef<ProjectAutosave | null>(null)

  useEffect(() => {
    void bootstrapApp()
  }, [])

  // Manage autosave instance for current project
  useEffect(() => {
    if (view === 'editor' && currentProjectId) {
      // 1. Create autosave for this project
      const autosave = new ProjectAutosave({
        projectId: currentProjectId,
        getState: () => getPersistable(),
        getWorkspace: () => {
          const st = useEditorStore.getState()
          return {
            playhead: usePlayheadStore.getState().time,
            zoom: st.zoom,
            selectedClipId: st.selectedClipId || null,
          }
        },
        debounceMs: 600,
        onStatusChange: (status) => setProjectSaveStatus(status),
      })

      autosaveRef.current = autosave

      // 2. Subscribe to store changes to schedule autosave only when persistable content changes
      const unsubscribeStore = useEditorStore.subscribe((state, prevState) => {
        const persistableChanged =
          state.projectName !== prevState.projectName ||
          state.sequence !== prevState.sequence ||
          state.tracks !== prevState.tracks ||
          state.assets !== prevState.assets ||
          state.markers !== prevState.markers ||
          state.snapToFrames !== prevState.snapToFrames ||
          state.mutedTracks !== prevState.mutedTracks ||
          state.lockedTracks !== prevState.lockedTracks

        if (persistableChanged) {
          autosave.scheduleSave()
        }
      })

      // 3. Flush on beforeunload
      // 4. Listen for retry save event
      const handleRetry = () => {
        void autosave.performSave()
      }
      window.addEventListener('sparta-project-save-retry', handleRetry)

      return () => {
        window.removeEventListener('sparta-project-save-retry', handleRetry)
        unsubscribeStore()
        void autosave.stop()
        autosaveRef.current = null
      }
    }
  }, [view, currentProjectId])

  const openProjectRecord = (record: ProjectRecord) => {
    useEditorStore.getState().loadProject(record.state)

    if (record.workspace) {
      useEditorStore.setState({
        playhead: record.workspace.playhead ?? 0,
        zoom: record.workspace.zoom ?? 1,
        selectedClipId: record.workspace.selectedClipId ?? '',
      })
    }

    openProjectAction(record.id)
  }

  const handleOpenProject = async (id: string) => {
    try {
      const record = await defaultProjectRepository.getProject(id)
      if (!record) {
        toast.error(t('No se encontró el proyecto', 'Project not found'))
        return
      }

      openProjectRecord(record)
    } catch {
      toast.error(t('Error al cargar proyecto', 'Error loading project'))
    }
  }

  const handleGoHome = async () => {
    if (autosaveRef.current) {
      try {
        await autosaveRef.current.flush()
      } catch {
        toast.error(t('No se pudieron guardar los últimos cambios', 'Could not save the latest changes'))
        return
      }
    }
    if (currentProjectId) {
      const state = getPersistable()
      try {
        await generateProjectCover(currentProjectId, state)
      } catch {
        /* continue home */
      }
    }
    goHomeAction()
  }

  const handleCreateNewProject = async (options: {
    name: string
    format: ProjectPresetFormat
    customResolution?: { width: number; height: number }
    fps: number
  }) => {
    const createToast = toast.loading(t('Creando proyecto…', 'Creating project…'))
    try {
      if (autosaveRef.current) {
        try {
          await autosaveRef.current.flush()
        } catch {
          /* do not block creating a new project if previous autosave failed */
        }
      }

      const project = await defaultProjectService.createProject(options)
      toast.success(t('Proyecto creado y guardado', 'Project created and saved'), {
        id: createToast,
        description: project.state.projectName,
      })
      openProjectRecord(project)
    } catch {
      toast.error(t('No se pudo guardar el proyecto', 'Could not save the project'), { id: createToast })
    }
  }

  if (view === 'editor') {
    return (
      <Suspense fallback={<EditorBootSkeleton />}>
        <App
          onGoHome={() => void handleGoHome()}
          onNewProjectRequest={() => setNewProjectDialogOpen(true)}
        />
        <NewProjectDialog
          open={newProjectDialogOpen}
          onOpenChange={setNewProjectDialogOpen}
          onCreate={(opts) => handleCreateNewProject(opts)}
        />
      </Suspense>
    )
  }

  return (
    <>
      <HomeScreen
        onOpenProject={(id) => void handleOpenProject(id)}
        onOpenProjectRecord={openProjectRecord}
        onOpenPreferences={() => setPreferencesOpen(true)}
      />
      {preferencesOpen && (
        <PreferencesSheet
          open={preferencesOpen}
          onOpenChange={setPreferencesOpen}
          onResetLayout={() => { }}
          snapToFrames={true}
          onToggleSnap={() => { }}
          saveStatus="saved"
        />
      )}
    </>
  )
}
export default AppRoot
