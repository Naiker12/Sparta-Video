import { ChevronDown, Columns2, CopyPlus, FolderOpen, Home, Pencil, Redo2, RefreshCw, Search, Settings2, Undo2, Upload, Zap } from 'lucide-react'
import { ActionMenu } from '../components/ActionMenu'
import { FileMenu } from './FileMenu'
import { retryProjectSave } from '../editor-store'
import { t } from '../../../shared/i18n/locale'
import { Kbd } from '../../../shared/ui/kbd'
import { Tooltip } from '../../../shared/ui/tooltip'
import { toast } from '../../../shared/ui/toast-service'

interface TitleBarProps {
  projectName: string
  saveStatus: 'saved' | 'saving' | 'unsaved' | 'error'
  pastLength: number
  futureLength: number
  canExport: boolean
  selectedClipId: string | null
  undo: () => void
  redo: () => void
  splitClip: (id: string, at: number) => void
  duplicateClip: (id: string) => void
  deleteClip: (id: string) => void
  toggleAssistant: () => void
  onGoHome?: () => void
  onNewProject: () => void
  onOpenProjectFile: () => void
  onOpenHistory?: () => void
  onSaveAsTemplate?: () => void
  onOpenScriptToVideo?: () => void
  onExportSrt?: () => void
  onImportSrt?: () => void
  onExportVtt?: () => void
  onImportVtt?: () => void
  onImportMedia: () => void
  onExportVideo: () => void
  onOpenSettings: () => void
  onOpenRename: () => void
  onOpenCommandPalette?: () => void
  onToggleTimelineExpanded: () => void
}

export function TitleBar({
  projectName,
  saveStatus,
  pastLength,
  futureLength,
  canExport,
  selectedClipId,
  undo,
  redo,
  splitClip,
  duplicateClip,
  deleteClip,
  toggleAssistant,
  onGoHome,
  onNewProject,
  onOpenProjectFile,
  onOpenHistory,
  onSaveAsTemplate,
  onOpenScriptToVideo,
  onExportSrt,
  onImportSrt,
  onExportVtt,
  onImportVtt,
  onImportMedia,
  onExportVideo,
  onOpenSettings,
  onOpenRename,
  onOpenCommandPalette,
  onToggleTimelineExpanded,
}: TitleBarProps) {
  const renderSaveStatusIndicator = () => {
    switch (saveStatus) {
      case 'saving':
        return (
          <span className="flex items-center gap-1.5 text-amber-400">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping" />
            <span>{t('Guardando…', 'Saving…')}</span>
          </span>
        )
      case 'unsaved':
        return (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500/80" />
            <span>{t('Sin guardar', 'Unsaved')}</span>
          </span>
        )
      case 'error':
        return (
          <span className="flex items-center gap-1.5 text-red-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.6)]" />
            <span>{t('Error al guardar', 'Save error')}</span>
            <button
              type="button"
              onClick={() => retryProjectSave()}
              className="ml-1 p-0.5 hover:text-destructive hover:bg-destructive/15 rounded cursor-pointer transition-colors"
              title={t('Reintentar guardado', 'Retry save')}
            >
              <RefreshCw size={11} className="inline" />
            </button>
          </span>
        )
      case 'saved':
      default:
        return (
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)]" />
            <span>{t('Guardado', 'Saved')}</span>
          </span>
        )
    }
  }

  return (
    <header className="titlebar">
      <div className="titlebar-left flex items-center gap-6 shrink-0 whitespace-nowrap">
        {onGoHome && (
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-secondary/60 rounded-[4px] transition-colors cursor-pointer"
            title={t('Volver a Inicio (Ctrl+H)', 'Return to Home (Ctrl+H)')}
            aria-label={t('Volver a Inicio', 'Return to Home')}
          >
            <Home size={14} />
            <span>{t('Inicio', 'Home')}</span>
          </button>
        )}
        <div className="sparta-logo-wrap flex items-center gap-2 select-none shrink-0 whitespace-nowrap">
          <Zap size={16} fill="var(--primary)" stroke="var(--primary)" className="zap-icon shrink-0" />
          <span className="font-semibold text-[14px] text-foreground tracking-wide whitespace-nowrap">
            SPARTA VIDEO
          </span>
        </div>

        <FileMenu
          pastLength={pastLength}
          futureLength={futureLength}
          selectedClipId={selectedClipId}
          undo={undo}
          redo={redo}
          splitClip={splitClip}
          duplicateClip={duplicateClip}
          deleteClip={deleteClip}
          onNewProject={onNewProject}
          onOpenProjectFile={onOpenProjectFile}
          onOpenHistory={onOpenHistory}
          onSaveAsTemplate={onSaveAsTemplate}
          onOpenScriptToVideo={onOpenScriptToVideo}
          onExportSrt={onExportSrt}
          onImportSrt={onImportSrt}
          onExportVtt={onExportVtt}
          onImportVtt={onImportVtt}
          onImportMedia={onImportMedia}
          onExportVideo={onExportVideo}
          onOpenSettings={onOpenSettings}
          onToggleTimelineExpanded={onToggleTimelineExpanded}
        />
      </div>

      <div className="titlebar-center text-xs text-muted-foreground tabular-nums flex items-center gap-1.5">
        <ActionMenu
          label="Project actions"
          triggerClass="project-menu-trigger font-medium text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer bg-transparent border-none"
          items={[
            { heading: 'PROJECT' },
            {
              label: t('Cambiar nombre del proyecto', 'Rename project'),
              icon: Pencil,
              onSelect: onOpenRename,
            },
            {
              label: t('Duplicar proyecto (.sparta)…', 'Duplicate project (.sparta)…'),
              icon: CopyPlus,
              onSelect: () => {
                void import('../services/project-file').then(({ exportProjectData, downloadProjectFile }) => {
                  const fileData = exportProjectData()
                  fileData.project.name = fileData.project.name + ' - copia'
                  downloadProjectFile(fileData)
                  toast.success(t('Copia del proyecto guardada', 'Project copy saved'), {
                    description: t(
                      'Los medios vinculados conservan sus ubicaciones actuales.',
                      'Linked media keeps its current locations.',
                    ),
                  })
                })
              },
            },
            { separator: true },
            {
              label: t('Preferencias del proyecto', 'Project preferences'),
              icon: FolderOpen,
              onSelect: onOpenSettings,
            },
          ]}
        >
          <span>{!projectName || projectName === 'Sin título' ? t('Proyecto sin título', 'Untitled project') : projectName}</span>
          <ChevronDown size={11} className="text-muted-foreground" />
        </ActionMenu>
        <span>·</span>
        {renderSaveStatusIndicator()}
      </div>

      <div className="titlebar-right flex items-center gap-1.5">
        {onOpenCommandPalette && (
          <Tooltip content={t('Paleta de comandos', 'Command palette')} shortcut={['Ctrl', 'K']}>
            <button
              type="button"
              className="hidden sm:flex h-7 items-center gap-1.5 rounded-[6px] border border-border/70 bg-secondary/40 px-2 text-[11px] text-muted-foreground hover:bg-secondary/80 hover:text-foreground transition-colors cursor-pointer"
              aria-label={t('Paleta de comandos', 'Command palette')}
              onClick={onOpenCommandPalette}
            >
              <Search size={12} />
              <span className="hidden md:inline">{t('Comandos', 'Commands')}</span>
              <Kbd className="h-4 min-w-4 px-1 text-[9px]">Ctrl+K</Kbd>
            </button>
          </Tooltip>
        )}
        <Tooltip content={t('Deshacer', 'Undo')} shortcut={['Ctrl', 'Z']}>
          <button
            type="button"
            className="titlebar-icon-btn w-7 h-7 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 flex items-center justify-center transition-colors cursor-pointer"
            aria-label={t('Deshacer', 'Undo')}
            onClick={undo}
            disabled={!pastLength}
          >
            <Undo2 size={15} />
          </button>
        </Tooltip>
        <Tooltip content={t('Rehacer', 'Redo')} shortcut={['Ctrl', 'Shift', 'Z']}>
          <button
            type="button"
            className="titlebar-icon-btn w-7 h-7 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 flex items-center justify-center transition-colors cursor-pointer"
            aria-label={t('Rehacer', 'Redo')}
            onClick={redo}
            disabled={!futureLength}
          >
            <Redo2 size={15} />
          </button>
        </Tooltip>
        <Tooltip content={t('Paneles / Asistente IA', 'Panels / AI Assistant')}>
          <button
            type="button"
            className="titlebar-icon-btn w-7 h-7 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 flex items-center justify-center transition-colors cursor-pointer"
            aria-label={t('Paneles / Asistente', 'Panels / Assistant')}
            onClick={toggleAssistant}
          >
            <Columns2 size={15} />
          </button>
        </Tooltip>
        <Tooltip content={t('Preferencias e IA', 'Preferences & AI')}>
          <button
            type="button"
            className="titlebar-icon-btn w-7 h-7 rounded-[6px] text-muted-foreground hover:text-foreground hover:bg-secondary/60 flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Open preferences"
            onClick={onOpenSettings}
          >
            <Settings2 size={15} />
          </button>
        </Tooltip>
        <button
          type="button"
          className="btn-export-primary h-8 px-3 rounded-[6px] bg-primary text-primary-foreground font-semibold text-xs hover:brightness-110 flex items-center gap-1.5 transition-all cursor-pointer shadow-xs disabled:opacity-50 disabled:pointer-events-none"
          disabled={!canExport}
          aria-label={canExport ? t('Exportar vídeo', 'Export video') : t('Exportación no disponible', 'Export unavailable')}
          title={
            canExport
              ? t('Exportar vídeo', 'Export video')
              : t('El motor de exportación aún no está conectado', 'The export engine is not connected yet')
          }
          onClick={() => {
            if (canExport) onExportVideo()
          }}
        >
          <Upload size={13} strokeWidth={2.4} /> {t('Exportar', 'Export')}
        </button>
      </div>
    </header>
  )
}

