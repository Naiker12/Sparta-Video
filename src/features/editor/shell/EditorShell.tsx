import { useCallback, useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import type { AssistantMode } from '../components/AssistantPanel'
import { CommandPalette } from '../components/CommandPalette'
import { ExportDialog } from '../components/ExportDialog'
import { PreferencesSheet } from '../components/PreferencesSheet'
import { RenameProjectDialog } from '../components/RenameProjectDialog'
import { ScriptToVideoDialog } from '../components/ScriptToVideoDialog'
import { SaveAsTemplateDialog } from '../../templates/ui/SaveAsTemplateDialog'
import { VersionHistoryDialog } from '../../projects/ui/VersionHistoryDialog'
import { useAppShellStore } from '../../../app/app-shell-store'
import {
  downloadSrtFile,
  downloadVttFile,
  parseSrtContent,
  parseVttContent,
} from '../services/srt-converter'
import {
  getProjectSaveStatus,
  subscribeProjectSaveStatus,
  useEditorStore,
} from '../editor-store'
import { useEditorShortcuts } from '../hooks/use-editor-shortcuts'
import { useMediaImport } from '../hooks/use-media-import'
import { usePlaybackClock } from '../hooks/use-playback-clock'
import { useWorkspaceLayout } from '../hooks/use-workspace-layout'
import { formatMediaDuration } from '../services/media-storage'
import {
  generateSubtitlesFromTimelineVideo,
  repairTimelineAndAssetDurations,
  type SubtitleLanguage,
} from '../services/subtitle-generator'
import { EditorWorkspace } from './EditorWorkspace'
import { TitleBar } from './TitleBar'
import { t } from '../../../shared/i18n/locale'
import { native } from '../../../platform/native'
import { Toaster } from '../../../shared/ui/toast'
import { TooltipProvider } from '../../../shared/ui/tooltip'
import { toast } from '../../../shared/ui/toast-service'

export interface EditorShellProps {
  onGoHome?: () => void
  onNewProjectRequest?: () => void
}

export function EditorShell({ onGoHome, onNewProjectRequest }: EditorShellProps = {}) {
  const tracks = useEditorStore((state) => state.tracks)
  const assets = useEditorStore((state) => state.assets)
  const markers = useEditorStore((state) => state.markers)
  const snapToFrames = useEditorStore((state) => state.snapToFrames)
  const activeTool = useEditorStore((state) => state.activeTool)
  const projectName = useEditorStore((state) => state.projectName)
  const sequence = useEditorStore((state) => state.sequence)
  const selectedClipId = useEditorStore((state) => state.selectedClipId)
  const selectedClipIds = useEditorStore((state) => state.selectedClipIds)
  const selectedMediaId = useEditorStore((state) => state.selectedMediaId)
  const playing = useEditorStore((state) => state.playing)
  const zoom = useEditorStore((state) => state.zoom)
  const past = useEditorStore((state) => state.past)
  const future = useEditorStore((state) => state.future)
  const mutedTracks = useEditorStore((state) => state.mutedTracks)
  const lockedTracks = useEditorStore((state) => state.lockedTracks)

  const selectClip = useEditorStore((state) => state.selectClip)
  const selectMedia = useEditorStore((state) => state.selectMedia)
  const setPlayhead = useEditorStore((state) => state.setPlayhead)
  const setPlaying = useEditorStore((state) => state.setPlaying)
  const setZoom = useEditorStore((state) => state.setZoom)
  const addMedia = useEditorStore((state) => state.addMedia)
  const addTextClip = useEditorStore((state) => state.addTextClip)
  const applyPresetToAllSubtitles = useEditorStore((state) => state.applyPresetToAllSubtitles)
  const autoGenerateSubtitles = useEditorStore((state) => state.autoGenerateSubtitles)
  const clearAllSubtitles = useEditorStore((state) => state.clearAllSubtitles)
  const moveClip = useEditorStore((state) => state.moveClip)
  const moveClipToNewTrack = useEditorStore((state) => state.moveClipToNewTrack)
  const addAssets = useEditorStore((state) => state.addAssets)
  const updateAsset = useEditorStore((state) => state.updateAsset)
  const removeAsset = useEditorStore((state) => state.removeAsset)
  const addTrack = useEditorStore((state) => state.addTrack)
  const setProjectName = useEditorStore((state) => state.setProjectName)
  const setSequence = useEditorStore((state) => state.setSequence)
  const updateClip = useEditorStore((state) => state.updateClip)
  const splitClip = useEditorStore((state) => state.splitClip)
  const deleteClip = useEditorStore((state) => state.deleteClip)
  const duplicateClip = useEditorStore((state) => state.duplicateClip)
  const calibrateAllSubtitles = useEditorStore((state) => state.calibrateAllSubtitles)
  const nudgeAllSubtitlesTime = useEditorStore((state) => state.nudgeAllSubtitlesTime)
  const ripplePackTrack = useEditorStore((state) => state.ripplePackTrack)
  const autoAudioBalance = useEditorStore((state) => state.autoAudioBalance)
  const autoSceneMarkers = useEditorStore((state) => state.autoSceneMarkers)
  const addMarker = useEditorStore((state) => state.addMarker)
  const removeMarker = useEditorStore((state) => state.removeMarker)
  const toggleSnap = useEditorStore((state) => state.toggleSnap)
  const setActiveTool = useEditorStore((state) => state.setActiveTool)
  const undo = useEditorStore((state) => state.undo)
  const redo = useEditorStore((state) => state.redo)
  const toggleMute = useEditorStore((state) => state.toggleMute)
  const toggleLock = useEditorStore((state) => state.toggleLock)
  const addAdjustmentLayer = useEditorStore((state) => state.addAdjustmentLayer)
  const freezeFrame = useEditorStore((state) => state.freezeFrame)
  const clearClipSelection = useEditorStore((state) => state.clearClipSelection)
  const deleteSelectedClips = useEditorStore((state) => state.deleteSelectedClips)
  const selectAllClips = useEditorStore((state) => state.selectAllClips)
  const selectMultipleClips = useEditorStore((state) => state.selectMultipleClips)

  const selectedClip = tracks.flatMap((t) => t.clips).find((c) => c.id === selectedClipId)
  const selectedClipTrack = tracks.find((t) => t.clips.some((c) => c.id === selectedClipId))
  const selectedClipReadOnly = !!selectedClipTrack && lockedTracks.includes(selectedClipTrack.id)
  const sequenceDuration = Math.max(0, ...tracks.flatMap((t) => t.clips.map((c) => c.start + c.duration)))
  const selectedMedia = assets.find((item) => item.id === selectedMediaId)
  const effectiveDuration = sequenceDuration > 0 ? sequenceDuration : (selectedMedia?.durationSeconds ?? 0)
  const frameRate = sequence.frameRate

  const hasReadyAssets = assets.some((asset) => asset.status === 'ready')
  const hasTextClips = tracks.some((track) => track.clips.some((clip) => clip.text !== undefined || clip.thumbnail === 'text-overlay'))
  const hasTimelineClips = tracks.some((track) => track.clips.length > 0)
  const canExport = (hasReadyAssets || hasTextClips) && hasTimelineClips && sequenceDuration > 0

  const [assistantMode, setAssistantMode] = useState<AssistantMode>('edit')
  const [saveStatus, setSaveStatus] = useState(getProjectSaveStatus)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [saveAsTemplateOpen, setSaveAsTemplateOpen] = useState(false)
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const [scriptToVideoOpen, setScriptToVideoOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [extractingSubtitles, setExtractingSubtitles] = useState(false)
  const [subtitleProgressText, setSubtitleProgressText] = useState('')
  const currentProjectId = useAppShellStore((state) => state.currentProjectId)

  const fileInput = useRef<HTMLInputElement>(null)
  const projectFileInput = useRef<HTMLInputElement>(null)
  const srtFileInput = useRef<HTMLInputElement>(null)

  const {
    setChatOpen,
    timelineExpanded,
    toggleAssistant,
    resetWorkspace,
    toggleTimelineExpanded,
    assistantPanelRef,
    appWorkspaceGroupRef,
    mainVerticalGroupRef,
    upperGroupRef,
    appWorkspaceLayout,
    verticalLayout,
    upperLayout,
  } = useWorkspaceLayout()

  const { togglePlayback } = usePlaybackClock({
    playing,
    effectiveDuration,
    frameRate,
    tracks,
    assets,
    mutedTracks,
    setPlayhead,
    setPlaying,
  })

  const {
    importStatus,
    importFiles,
    deleteMedia,
    relinkMedia,
    addMediaToTimeline,
    copyClipName,
  } = useMediaImport({
    tracks,
    sequence,
    addAssets,
    selectMedia,
    updateAsset,
    removeAsset,
    addMedia,
    setSequence,
    undo,
  })

  useEffect(() => subscribeProjectSaveStatus(setSaveStatus), [])

  // Detect local PC files that were moved or deleted on disk (on project open & window focus)
  useEffect(() => {
    if (!isTauri()) return
    let cancelled = false
    const verifyLocalAssets = async () => {
      const currentAssets = useEditorStore.getState().assets
      const localAssets = currentAssets.filter(
        (asset) =>
          Boolean(asset.sourcePath) &&
          !/^(?:https?:|blob:|asset:|data:)/i.test(asset.sourcePath!),
      )
      if (localAssets.length === 0) return
      try {
        const existsList = await invoke<boolean[]>('check_media_paths_exist', {
          paths: localAssets.map((a) => a.sourcePath!),
        })
        if (cancelled) return
        const newlyMissing: string[] = []
        localAssets.forEach((asset, idx) => {
          const exists = existsList[idx]
          if (exists === false && asset.status !== 'missing') {
            updateAsset(asset.id, { status: 'missing' })
            newlyMissing.push(asset.title)
          } else if (exists === true && asset.status === 'missing') {
            updateAsset(asset.id, { status: 'ready' })
          }
        })
        if (newlyMissing.length > 0) {
          toast.warning(
            newlyMissing.length === 1
              ? t('Archivo eliminado del PC', 'File deleted from PC')
              : t(`${newlyMissing.length} archivos eliminados del PC`, `${newlyMissing.length} files deleted from PC`),
            {
              description: `${newlyMissing.slice(0, 2).join(', ')}${newlyMissing.length > 2 ? ` +${newlyMissing.length - 2}` : ''} · ${t('Revincúlalos en Medios', 'Relink in Media')}`,
            },
          )
        }
      } catch {
        /* ignore transient IPC failures */
      }
    }
    void verifyLocalAssets()
    const onFocus = () => {
      void verifyLocalAssets()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      cancelled = true
      window.removeEventListener('focus', onFocus)
    }
  }, [currentProjectId, updateAsset])

  useEffect(() => {
    const hasUnprobedReadyMedia = assets.some(
      (a) => a.status === 'ready' && a.type !== 'image' && !a.durationSeconds,
    )
    if (hasUnprobedReadyMedia) {
      void repairTimelineAndAssetDurations()
    }
  }, [assets])

  const handleClearSubtitles = useCallback(() => {
    const count = clearAllSubtitles()
    if (count > 0) {
      toast.success(
        t(`Se eliminaron ${count} subtítulos de la secuencia`, `${count} subtitles removed from sequence`),
        {
          action: {
            label: t('Deshacer', 'Undo'),
            onClick: () => undo(),
          },
        },
      )
    } else {
      toast.info(t('No hay subtítulos en la línea de tiempo para borrar', 'No subtitles on the timeline to delete'))
    }
  }, [clearAllSubtitles, undo])

  useEditorShortcuts({
    settingsOpen,
    renameOpen,
    effectiveDuration,
    handleClearSubtitles,
    undo,
    redo,
    moveClip,
    setPlayhead,
    setPlaying,
    onOpenCommandPalette: () => setCommandPaletteOpen((prev) => !prev),
    duplicateClip,
    deleteClip,
    splitClip,
    freezeFrame,
    toggleSnap,
    setActiveTool,
    addMarker,
  })

  const handleGenerateVideoSubtitles = async (
    presetId = 'hormozi-karaoke',
    customScript?: string,
    language: SubtitleLanguage = 'spanish',
  ) => {
    if (extractingSubtitles) return
    setExtractingSubtitles(true)
    setSubtitleProgressText(t('Extrayendo audio del video…', 'Extracting video audio…'))
    const subToast = toast.loading(t('Extrayendo subtítulos hablados del video…', 'Extracting spoken subtitles from video…'))
    try {
      const result = await generateSubtitlesFromTimelineVideo({
        presetId,
        customScript,
        language,
        onProgress: (status) => setSubtitleProgressText(status),
      })
      if (result.count > 0) {
        const modeDesc =
          result.mode === 'whisper-local'
            ? t('Transcripción de voz Whisper IA (Audio real del video)', 'Whisper AI voice transcription (Real video audio)')
            : result.mode === 'whisper'
              ? t('Transcripción de voz IA en la nube', 'Cloud AI voice transcription')
              : result.mode === 'ai-llm'
                ? t('Sincronizado con IA y segmentos vocales', 'Synced with AI and voice segments')
                : result.mode === 'waveform-vad'
                  ? t('Sincronizado con detección de voz del video', 'Synced with video voice detection')
                  : t('Sincronizado con la duración de la secuencia', 'Synced with sequence duration')
        toast.success(
          t(
            `${result.count} subtítulos extraídos (${formatMediaDuration(result.durationSeconds)})`,
            `${result.count} subtitles extracted (${formatMediaDuration(result.durationSeconds)})`,
          ),
          { id: subToast, description: modeDesc },
        )
        const currentTracks = useEditorStore.getState().tracks
        const subTrack = currentTracks.find((tr) => tr.name.toLowerCase().includes('sub'))
        const firstClip = subTrack?.clips.find((c) => c.text !== undefined || c.thumbnail === 'text-overlay')
        if (firstClip) {
          selectClip(firstClip.id)
          setPlayhead(firstClip.start)
        }
      } else {
        toast.warning(t('No se detectó voz en el video', 'No voice detected in video'), { id: subToast })
      }
    } catch {
      const fallbackCount = autoGenerateSubtitles(presetId, customScript)
      if (fallbackCount > 0) {
        toast.success(t(`${fallbackCount} subtítulos generados en pista`, `${fallbackCount} subtitles generated on track`), {
          id: subToast,
        })
      } else {
        toast.error(t('Error al analizar el audio del video', 'Error analyzing video audio'), { id: subToast })
      }
    } finally {
      setExtractingSubtitles(false)
      setSubtitleProgressText('')
    }
  }

  const handleApplyOrExtractSubtitlePreset = (presetId: string, language: SubtitleLanguage = 'spanish') => {
    const currentTracks = useEditorStore.getState().tracks
    const existingSubClips = currentTracks.flatMap((tr) =>
      tr.clips.filter((c) => c.text !== undefined || c.thumbnail === 'text-overlay'),
    )
    if (existingSubClips.length > 1) {
      const count = applyPresetToAllSubtitles(presetId)
      if (count > 0) {
        toast.success(t(`Estilo aplicado a ${count} subtítulos de la secuencia`, `Style applied to ${count} sequence subtitles`))
      }
      return
    }
    void handleGenerateVideoSubtitles(presetId, undefined, language)
  }

  const handleNewProject = () => {
    if (onNewProjectRequest) {
      onNewProjectRequest()
    } else {
      useEditorStore.getState().resetProject()
      toast.info(t('Nuevo proyecto creado', 'New project created'))
    }
  }

  const handleExportSrt = () => {
    const success = downloadSrtFile(projectName, tracks)
    if (success) {
      toast.success(t('Subtítulos exportados (.srt)', 'Subtitles exported (.srt)'), {
        description: `${projectName}.srt`,
      })
    } else {
      toast.info(t('No hay subtítulos en la línea de tiempo', 'No subtitles on the timeline'))
    }
  }

  const handleExportVtt = () => {
    const success = downloadVttFile(projectName, tracks)
    if (success) {
      toast.success(t('Subtítulos exportados (.vtt)', 'Subtitles exported (.vtt)'), {
        description: `${projectName}.vtt`,
      })
    } else {
      toast.info(t('No hay subtítulos en la línea de tiempo', 'No subtitles on the timeline'))
    }
  }

  const handleImportSrtFile = async (file: File) => {
    try {
      const text = await file.text()
      const isVtt = file.name.toLowerCase().endsWith('.vtt') || text.trim().startsWith('WEBVTT')
      const entries = isVtt ? parseVttContent(text) : parseSrtContent(text)
      if (entries.length === 0) {
        toast.info(t('El archivo no contiene subtítulos legibles', 'The file contains no readable subtitles'))
        return
      }
      const added = useEditorStore.getState().addSubtitleSequence(entries, { replaceExisting: false })
      toast.success(t(`${added} subtítulos importados (${isVtt ? 'WebVTT' : 'SRT'})`, `${added} subtitles imported (${isVtt ? 'WebVTT' : 'SRT'})`))
    } catch {
      toast.error(t('Error al leer el archivo de subtítulos', 'Error reading subtitles file'))
    }
  }

  return (
    <TooltipProvider>
    <main className="app-shell">
      <TitleBar
        projectName={projectName}
        saveStatus={saveStatus}
        pastLength={past.length}
        futureLength={future.length}
        canExport={canExport}
        selectedClipId={selectedClipId}
        undo={undo}
        redo={redo}
        splitClip={splitClip}
        duplicateClip={duplicateClip}
        deleteClip={deleteClip}
        toggleAssistant={toggleAssistant}
        onGoHome={onGoHome}
        onNewProject={handleNewProject}
        onOpenProjectFile={() => projectFileInput.current?.click()}
        onOpenHistory={currentProjectId ? () => setHistoryOpen(true) : undefined}
        onSaveAsTemplate={() => setSaveAsTemplateOpen(true)}
        onOpenScriptToVideo={() => setScriptToVideoOpen(true)}
        onExportSrt={handleExportSrt}
        onImportSrt={() => srtFileInput.current?.click()}
        onExportVtt={handleExportVtt}
        onImportVtt={() => srtFileInput.current?.click()}
        onImportMedia={() => fileInput.current?.click()}
        onExportVideo={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenRename={() => setRenameOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onToggleTimelineExpanded={toggleTimelineExpanded}
      />
      <input
        ref={fileInput}
        className="visually-hidden hidden"
        style={{ display: 'none' }}
        type="file"
        multiple
        accept="video/*,audio/*,image/*"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          void importFiles(event.target.files)
          event.target.value = ''
        }}
      />
      <input
        ref={projectFileInput}
        className="visually-hidden hidden"
        style={{ display: 'none' }}
        type="file"
        accept=".sparta,.spartapack,.zip,.json"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) {
            void import('../services/project-file').then(({ openProjectFromFile }) =>
              openProjectFromFile(file),
            )
          }
          event.target.value = ''
        }}
      />
      <input
        ref={srtFileInput}
        className="visually-hidden hidden"
        style={{ display: 'none' }}
        type="file"
        accept=".srt,.vtt,text/vtt"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) {
            void handleImportSrtFile(file)
          }
          event.target.value = ''
        }}
      />
      <EditorWorkspace
        tracks={tracks}
        assets={assets}
        markers={markers}
        selectedClipId={selectedClipId}
        selectedClipIds={selectedClipIds}
        selectedMediaId={selectedMediaId}
        playing={playing}
        zoom={zoom}
        frameRate={frameRate}
        snapToFrames={snapToFrames}
        activeTool={activeTool}
        sequence={sequence}
        effectiveDuration={effectiveDuration}
        mutedTracks={mutedTracks}
        lockedTracks={lockedTracks}
        selectedClip={selectedClip}
        selectedMedia={selectedMedia}
        selectedClipReadOnly={selectedClipReadOnly}
        timelineExpanded={timelineExpanded}
        extractingSubtitles={extractingSubtitles}
        subtitleProgressText={subtitleProgressText}
        importStatus={importStatus}
        assistantMode={assistantMode}
        setAssistantMode={setAssistantMode}
        toggleAssistant={toggleAssistant}
        selectClip={selectClip}
        selectMultipleClips={selectMultipleClips}
        clearClipSelection={clearClipSelection}
        deleteSelectedClips={deleteSelectedClips}
        selectAllClips={selectAllClips}
        selectMedia={selectMedia}
        setPlayhead={setPlayhead}
        setPlaying={setPlaying}
        setZoom={setZoom}
        setSequence={setSequence}
        updateClip={updateClip}
        splitClip={splitClip}
        deleteClip={deleteClip}
        duplicateClip={duplicateClip}
        freezeFrame={freezeFrame}
        addTrack={addTrack}
        addMediaToTimeline={addMediaToTimeline}
        moveClip={moveClip}
        moveClipToNewTrack={moveClipToNewTrack}
        ripplePackTrack={ripplePackTrack}
        autoSceneMarkers={autoSceneMarkers}
        autoAudioBalance={autoAudioBalance}
        addMarker={addMarker}
        removeMarker={removeMarker}
        toggleSnap={toggleSnap}
        toggleTimelineExpanded={toggleTimelineExpanded}
        setActiveTool={setActiveTool}
        toggleMute={toggleMute}
        toggleLock={toggleLock}
        addAdjustmentLayer={addAdjustmentLayer}
        addTextClip={addTextClip}
        calibrateAllSubtitles={calibrateAllSubtitles}
        nudgeAllSubtitlesTime={nudgeAllSubtitlesTime}
        handleClearSubtitles={handleClearSubtitles}
        handleGenerateVideoSubtitles={handleGenerateVideoSubtitles}
        handleApplyOrExtractSubtitlePreset={handleApplyOrExtractSubtitlePreset}
        updateAsset={updateAsset}
        deleteMedia={deleteMedia}
        relinkMedia={relinkMedia}
        copyClipName={copyClipName}
        togglePlayback={togglePlayback}
        onImportClick={() => fileInput.current?.click()}
        onImportFiles={(files) => void importFiles(files)}
        projectName={projectName}
        projectId={currentProjectId ?? undefined}
        assistantPanelRef={assistantPanelRef}
        appWorkspaceGroupRef={appWorkspaceGroupRef}
        mainVerticalGroupRef={mainVerticalGroupRef}
        upperGroupRef={upperGroupRef}
        appWorkspaceLayout={appWorkspaceLayout}
        verticalLayout={verticalLayout}
        upperLayout={upperLayout}
        setChatOpen={setChatOpen}
        onOpenExport={() => setExportOpen(true)}
        onOpenPreferences={() => setSettingsOpen(true)}
      />
      {settingsOpen && (
        <PreferencesSheet
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          onResetLayout={resetWorkspace}
          snapToFrames={snapToFrames}
          onToggleSnap={toggleSnap}
          saveStatus={saveStatus}
        />
      )}
      <RenameProjectDialog
        open={renameOpen}
        name={projectName}
        onOpenChange={setRenameOpen}
        onSave={(name) => {
          setProjectName(name)
          toast.success(t('Proyecto renombrado', 'Project renamed'), { description: name })
        }}
      />
      {exportOpen && (
        <ExportDialog
          open={exportOpen}
          projectName={projectName}
          sequenceDuration={sequenceDuration}
          sequenceSize={sequence}
          tracks={tracks}
          assets={assets}
          mutedTracks={mutedTracks}
          onOpenChange={setExportOpen}
        />
      )}
      <SaveAsTemplateDialog
        open={saveAsTemplateOpen}
        onOpenChange={setSaveAsTemplateOpen}
      />
      <ScriptToVideoDialog
        open={scriptToVideoOpen}
        onOpenChange={setScriptToVideoOpen}
      />
      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        hasSelectedClip={Boolean(selectedClipId)}
        canExport={canExport}
        onTogglePlay={togglePlayback}
        onSplitClip={() => {
          if (selectedClipId) splitClip(selectedClipId, useEditorStore.getState().playhead)
        }}
        onDuplicateClip={() => {
          if (selectedClipId) duplicateClip(selectedClipId)
        }}
        onUndo={undo}
        onRedo={redo}
        onAddMarker={() => addMarker(useEditorStore.getState().playhead)}
        onSetSequence={(width, height, fps) => {
          setSequence({ width, height, frameRate: fps })
          toast.success(t(`Secuencia cambiada a ${width}×${height}`, `Sequence set to ${width}×${height}`))
        }}
        onImportMedia={() => fileInput.current?.click()}
        onToggleAssistant={toggleAssistant}
        onOpenScriptToVideo={() => setScriptToVideoOpen(true)}
        onGenerateProxies={
          native.isDesktop
            ? () => {
                const videoAssets = assets.filter((a) => a.type === 'video' && a.sourcePath && !a.proxyPath)
                if (!videoAssets.length) {
                  toast.info(t('Todos los videos locales ya tienen proxy o no hay videos con ruta local', 'All local videos already have proxies or no local video paths found'))
                  return
                }
                const toastId = toast.loading(t(`Generando proxies 540p para ${videoAssets.length} video(s)…`, `Generating 540p proxies for ${videoAssets.length} video(s)…`))
                void Promise.all(
                  videoAssets.map(async (asset) => {
                    try {
                      const proxyPath = await native.makeProxy(asset.sourcePath!, 540)
                      if (proxyPath) {
                        updateAsset(asset.id, { proxyPath })
                        return true
                      }
                    } catch {
                      return false
                    }
                    return false
                  }),
                ).then((results) => {
                  const okCount = results.filter(Boolean).length
                  if (okCount > 0) {
                    toast.success(t(`${okCount} proxy(s) listos para edición fluida`, `${okCount} proxy(s) ready for smooth editing`), { id: toastId })
                  } else {
                    toast.error(t('No se pudieron generar proxies (verifica que FFmpeg esté instalado)', 'Could not generate proxies (ensure FFmpeg is installed)'), { id: toastId })
                  }
                })
              }
            : undefined
        }
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      {currentProjectId && (
        <VersionHistoryDialog
          open={historyOpen}
          projectId={currentProjectId}
          projectName={projectName}
          onOpenChange={setHistoryOpen}
          onRestore={(snapshot) => {
            useEditorStore.getState().loadProject(snapshot.state)
          }}
        />
      )}
      <Toaster />
    </main>
    </TooltipProvider>
  )
}
