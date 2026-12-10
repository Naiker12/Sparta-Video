import { memo, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { convertFileSrc, isTauri } from '@tauri-apps/api/core'
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  CircleDot,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Play,
  Sparkles,
  Square,
  X,
  XCircle,
} from 'lucide-react'
import { Button } from '../../../shared/ui/button'
import { Badge } from '../../../shared/ui/badge'
import { ProviderLogo } from '../../../shared/ui/provider-logos'
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from '../../../shared/ui/trace'
import { t } from '../../../shared/i18n/locale'
import type { ProviderKind } from '../../editor/services/ai-provider-registry'
import type { ImageItemRef, MessagePart } from '../types'

export interface SubagentCardModel {
  id: string
  role: string
  action: string
  modelName: string
  providerKind?: ProviderKind
  detail?: string
  status: 'pending' | 'running' | 'complete' | 'error'
}

export interface SubagentStudioWindowProps {
  open: boolean
  isRunning: boolean
  agents: SubagentCardModel[]
  parts: MessagePart[]
  onClose: () => void
  onStop?: () => void
  onPlayTimeline?: () => void
}

function resolveThumbSrc(path?: string): string {
  if (!path) return ''
  if (/^(?:https?:|blob:|asset:|data:)/i.test(path)) return path
  return isTauri() ? convertFileSrc(path) : path
}

/**
 * Dedicated floating Subagent Orchestrator window that opens while AI subagents
 * work on the editor timeline (Director -> Visual -> Voice -> Editor), showing
 * live models, real progress, scene previews, and stop/play controls without
 * blocking the workspace.
 */
export const SubagentStudioWindow = memo(function SubagentStudioWindow({
  open,
  isRunning,
  agents,
  parts,
  onClose,
  onStop,
  onPlayTimeline,
}: SubagentStudioWindowProps) {
  const [minimized, setMinimized] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)

  useEffect(() => {
    if (!open || !isRunning) return
    const startedAt = Date.now()
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000)
    }, 200)
    return () => window.clearInterval(timer)
  }, [open, isRunning])

  if (!open || typeof document === 'undefined') return null

  const imageBatch = parts.find((p) => p.type === 'image_batch')
  const imageItems: ImageItemRef[] = imageBatch?.type === 'image_batch' ? imageBatch.items : []
  const audioPart = parts.find((p) => p.type === 'audio')
  const diffPart = parts.find((p) => p.type === 'timeline_diff')

  const completedAgents = agents.filter((a) => a.status === 'complete').length
  const hasErrors = agents.some((a) => a.status === 'error')
  const activeAgent = agents.find((a) => a.status === 'running')
  const progressPct = agents.length > 0 ? Math.round((completedAgents / agents.length) * 100) : 0

  const content = minimized ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[9990] flex items-center gap-2 rounded-full border border-border/80 bg-popover/95 px-3 py-1.5 text-popover-foreground shadow-xl backdrop-blur-xl transition-all"
    >
      {isRunning ? (
        <LoaderCircle size={13} className="animate-spin text-primary" />
      ) : hasErrors ? (
        <AlertCircle size={13} className="text-amber-500" />
      ) : (
        <CheckCircle2 size={13} className="text-emerald-500" />
      )}
      <span className="text-[11px] font-semibold text-foreground">
        {isRunning && activeAgent
          ? `${activeAgent.role} · ${activeAgent.modelName}`
          : t('Orquestador de subagentes', 'Subagent orchestrator')}
      </span>
      {isRunning && (
        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
          {elapsedSec.toFixed(1)}s
        </span>
      )}
      <button
        type="button"
        onClick={() => setMinimized(false)}
        title={t('Expandir ventana', 'Expand window')}
        aria-label={t('Expandir ventana', 'Expand window')}
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
      >
        <Maximize2 size={11} />
      </button>
      {!isRunning && (
        <button
          type="button"
          onClick={onClose}
          title={t('Cerrar', 'Close')}
          aria-label={t('Cerrar', 'Close')}
          className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          <X size={11} />
        </button>
      )}
    </div>
  ) : (
    <div
      role="dialog"
      aria-label={t('Monitor de Subagentes IA', 'AI Subagents Monitor')}
      aria-modal="false"
      className="trace-enter fixed bottom-5 left-5 z-[9990] flex w-[min(460px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-border/80 bg-popover/96 text-popover-foreground shadow-[0_20px_50px_-12px_rgba(0,0,0,0.45)] backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/65 bg-secondary/30 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-flex size-6 shrink-0 items-center justify-center rounded-lg border ${
              isRunning
                ? 'border-primary/35 bg-primary/15 text-primary'
                : hasErrors
                  ? 'border-amber-500/35 bg-amber-500/15 text-amber-500'
                  : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-500'
            }`}
          >
            {isRunning ? <LoaderCircle size={13} className="animate-spin" /> : <Bot size={13} />}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold text-foreground">
                {t('Orquestador de Subagentes', 'Subagent Orchestrator')}
              </span>
              {isRunning && (
                <Badge variant="outline" className="border-primary/35 bg-primary/10 px-1.5 py-0 font-mono text-[9px] text-primary tabular-nums">
                  {elapsedSec.toFixed(1)}s
                </Badge>
              )}
            </div>
            <p className="m-0 truncate text-[10px] text-muted-foreground">
              {isRunning && activeAgent
                ? `${activeAgent.role}: ${activeAgent.action}`
                : t('Pipeline completado en el editor', 'Pipeline finished in editor')}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title={t('Minimizar', 'Minimize')}
            aria-label={t('Minimizar', 'Minimize')}
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <Minimize2 size={12} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t('Cerrar ventana', 'Close window')}
            aria-label={t('Cerrar ventana', 'Close window')}
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Live progress bar */}
      <div className="h-[2.5px] w-full overflow-hidden bg-secondary">
        {isRunning ? (
          <div className="h-full w-1/3 rounded-full bg-primary toast-indeterminate" />
        ) : (
          <div
            className={`h-full transition-all duration-300 ${hasErrors ? 'bg-amber-500' : 'bg-emerald-500'}`}
            style={{ width: `${Math.max(10, progressPct)}%` }}
          />
        )}
      </div>

      {/* Body */}
      <div className="max-h-[62vh] space-y-3 overflow-y-auto p-3.5">
        {/* 2x2 Subagent Cards showing active models & roles */}
        <div className="grid grid-cols-2 gap-2">
          {agents.map((agent) => (
            <div
              key={agent.id}
              data-status={agent.status}
              className={`relative overflow-hidden rounded-xl border p-2.5 transition-all ${
                agent.status === 'running'
                  ? 'border-primary/45 bg-primary/[0.06] shadow-xs'
                  : agent.status === 'error'
                    ? 'border-destructive/35 bg-destructive/[0.04]'
                    : agent.status === 'complete'
                      ? 'border-emerald-500/25 bg-emerald-500/[0.03]'
                      : 'border-border/65 bg-secondary/20 opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] font-semibold text-foreground">
                  {agent.providerKind ? (
                    <ProviderLogo kind={agent.providerKind} size={13} />
                  ) : (
                    <Bot size={12} className="shrink-0 text-primary" />
                  )}
                  <span className="truncate">{agent.role}</span>
                </span>
                {agent.status === 'running' ? (
                  <LoaderCircle size={12} className="shrink-0 animate-spin text-primary" />
                ) : agent.status === 'complete' ? (
                  <CheckCircle2 size={12} className="shrink-0 text-emerald-500" />
                ) : agent.status === 'error' ? (
                  <XCircle size={12} className="shrink-0 text-destructive" />
                ) : (
                  <CircleDot size={11} className="shrink-0 text-muted-foreground/50" />
                )}
              </div>
              <div className="mt-1 truncate font-mono text-[9.5px] text-muted-foreground">
                {agent.modelName}
              </div>
              <div
                className={`mt-1 truncate text-[10px] ${
                  agent.status === 'running'
                    ? 'shimmer font-medium text-foreground'
                    : agent.status === 'error'
                      ? 'text-destructive'
                      : 'text-muted-foreground'
                }`}
              >
                {agent.detail || agent.action}
              </div>
            </div>
          ))}
        </div>

        {/* Live Scene Preview Strip */}
        {imageItems.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] font-medium text-muted-foreground">
              <span>{t('Escenas en tiempo real', 'Live scenes')}</span>
              <span className="font-mono tabular-nums">
                {imageItems.filter((i) => i.status === 'ready').length}/{imageItems.length}
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {imageItems.map((item, idx) => {
                const src = resolveThumbSrc(item.thumbPath)
                const label = item.label || `${t('Escena', 'Scene')} ${idx + 1}`
                const effectiveStatus = item.status === 'pending' && !isRunning ? 'error' : item.status
                return (
                  <div
                    key={item.sceneId}
                    className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-border/70 bg-secondary/40"
                    title={label}
                  >
                    {effectiveStatus === 'ready' && src ? (
                      <img
                        src={src}
                        alt={label}
                        className="img-materialize h-full w-full object-cover"
                      />
                    ) : effectiveStatus === 'error' ? (
                      <div className="flex h-full w-full flex-col items-center justify-center bg-destructive/[0.06] p-1 text-center">
                        <AlertCircle size={12} className="text-destructive" />
                        <span className="mt-0.5 truncate w-full text-[8px] text-destructive">
                          {idx + 1}
                        </span>
                      </div>
                    ) : (
                      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-secondary/60 to-sky-500/15">
                        <div className="img-orb-a pointer-events-none absolute -left-3 -top-3 size-10 rounded-full bg-primary/30 blur-md" />
                        <Sparkles size={12} className="relative animate-pulse text-primary" />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Real-time Trace feed */}
        <div className="rounded-xl border border-border/60 bg-secondary/20 px-3 py-2">
          <Trace>
            {agents.map((agent) => (
              <TraceLine key={agent.id} status={agent.status}>
                <TraceIcon>
                  {agent.status === 'running' ? (
                    <LoaderCircle size={11} className="animate-spin text-primary" />
                  ) : agent.status === 'complete' ? (
                    <CheckCircle2 size={11} className="text-emerald-500" />
                  ) : agent.status === 'error' ? (
                    <XCircle size={11} className="text-destructive" />
                  ) : (
                    <CircleDot size={10} className="text-muted-foreground/50" />
                  )}
                </TraceIcon>
                <TraceTitle running={agent.status === 'running'} className="text-[11px]">
                  {agent.role} · {agent.action}
                </TraceTitle>
                {agent.detail && <TraceDescription className="truncate">{agent.detail}</TraceDescription>}
              </TraceLine>
            ))}
            {audioPart?.type === 'audio' && (
              <TraceLine status="complete">
                <TraceIcon>
                  <CheckCircle2 size={11} className="text-emerald-500" />
                </TraceIcon>
                <TraceTitle className="text-[11px]">
                  {audioPart.label || t('Audio WAV listo con waveform real', 'WAV audio ready with real waveform')}
                </TraceTitle>
              </TraceLine>
            )}
            {diffPart?.type === 'timeline_diff' && (
              <TraceLine status="complete">
                <TraceIcon>
                  <CheckCircle2 size={11} className="text-emerald-500" />
                </TraceIcon>
                <TraceTitle className="text-[11px]">
                  {t(`Timeline actualizado (+${diffPart.added} clips)`, `Timeline updated (+${diffPart.added} clips)`)}
                </TraceTitle>
              </TraceLine>
            )}
          </Trace>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-border/65 bg-secondary/20 px-3.5 py-2">
        <span className="text-[10px] text-muted-foreground">
          {isRunning
            ? t('Trabajando en vivo sobre el proyecto…', 'Working live on the project…')
            : `${completedAgents}/${agents.length} ${t('subagentes listos', 'subagents ready')}`}
        </span>
        <div className="flex items-center gap-1.5">
          {isRunning && onStop && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onStop}
              className="h-6 gap-1 border-destructive/40 px-2 text-[10px] text-destructive hover:bg-destructive/10"
            >
              <Square size={9} />
              {t('Detener', 'Stop')}
            </Button>
          )}
          {!isRunning && onPlayTimeline && diffPart && (
            <Button
              type="button"
              variant="primary"
              size="xs"
              onClick={() => {
                onPlayTimeline()
                onClose()
              }}
              className="h-6 gap-1 px-2.5 text-[10px]"
            >
              <Play size={10} />
              {t('Reproducir', 'Play')}
            </Button>
          )}
          {!isRunning && (
            <Button type="button" variant="secondary" size="xs" onClick={onClose} className="h-6 px-2.5 text-[10px]">
              {t('Cerrar', 'Close')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )

  return createPortal(content, document.body)
})
