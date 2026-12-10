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
import { ProviderLogo } from '../../../shared/ui/provider-logos'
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
 * Compact floating Subagent Orchestrator mini-window (300px wide) that stays
 * out of the way while showing active subagents, models, live scene thumbs,
 * and Stop / Play controls.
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
  const diffPart = parts.find((p) => p.type === 'timeline_diff')

  const completedAgents = agents.filter((a) => a.status === 'complete').length
  const hasErrors = agents.some((a) => a.status === 'error')
  const activeAgent = agents.find((a) => a.status === 'running')
  const progressPct = agents.length > 0 ? Math.round((completedAgents / agents.length) * 100) : 0

  const content = minimized ? (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[9990] flex items-center gap-1.5 rounded-full border border-border/80 bg-popover/95 px-2.5 py-1 text-popover-foreground shadow-lg backdrop-blur-xl transition-all"
    >
      {isRunning ? (
        <LoaderCircle size={12} className="animate-spin text-primary" />
      ) : hasErrors ? (
        <AlertCircle size={12} className="text-amber-500" />
      ) : (
        <CheckCircle2 size={12} className="text-emerald-500" />
      )}
      <span className="text-[10.5px] font-semibold text-foreground">
        {isRunning && activeAgent
          ? `${activeAgent.role} · ${activeAgent.modelName}`
          : t('Subagentes', 'Subagents')}
      </span>
      {isRunning && (
        <span className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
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
        <Maximize2 size={10} />
      </button>
      {!isRunning && (
        <button
          type="button"
          onClick={onClose}
          title={t('Cerrar', 'Close')}
          aria-label={t('Cerrar', 'Close')}
          className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
        >
          <X size={10} />
        </button>
      )}
    </div>
  ) : (
    <div
      role="dialog"
      aria-label={t('Monitor de Subagentes IA', 'AI Subagents Monitor')}
      aria-modal="false"
      className="trace-enter fixed bottom-4 left-4 z-[9990] flex w-[min(308px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-border/80 bg-popover/96 text-popover-foreground shadow-[0_14px_36px_-10px_rgba(0,0,0,0.38)] backdrop-blur-xl"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-secondary/25 px-2.5 py-2">
        <div className="flex min-w-0 items-center gap-1.5">
          {isRunning ? (
            <LoaderCircle size={13} className="shrink-0 animate-spin text-primary" />
          ) : hasErrors ? (
            <AlertCircle size={13} className="shrink-0 text-amber-500" />
          ) : (
            <CheckCircle2 size={13} className="shrink-0 text-emerald-500" />
          )}
          <span className="truncate text-[11px] font-semibold text-foreground">
            {t('Subagentes IA', 'AI Subagents')}
          </span>
          {isRunning && (
            <span className="shrink-0 rounded bg-primary/12 px-1 py-0.5 font-mono text-[9px] font-medium text-primary tabular-nums">
              {elapsedSec.toFixed(1)}s
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            title={t('Minimizar', 'Minimize')}
            aria-label={t('Minimizar', 'Minimize')}
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <Minimize2 size={11} />
          </button>
          <button
            type="button"
            onClick={onClose}
            title={t('Cerrar ventana', 'Close window')}
            aria-label={t('Cerrar ventana', 'Close window')}
            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground cursor-pointer"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {/* Slim progress hairline */}
      <div className="h-[2px] w-full overflow-hidden bg-secondary">
        {isRunning ? (
          <div className="h-full w-1/3 rounded-full bg-primary toast-indeterminate" />
        ) : (
          <div
            className={`h-full transition-all duration-300 ${hasErrors ? 'bg-amber-500' : 'bg-emerald-500'}`}
            style={{ width: `${Math.max(10, progressPct)}%` }}
          />
        )}
      </div>

      {/* Compact Body */}
      <div className="max-h-[48vh] space-y-2 overflow-y-auto p-2.5">
        <div className="space-y-1">
          {agents.map((agent) => (
            <div
              key={agent.id}
              data-status={agent.status}
              className={`flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5 transition-colors ${
                agent.status === 'running'
                  ? 'border-primary/40 bg-primary/[0.06]'
                  : agent.status === 'error'
                    ? 'border-destructive/30 bg-destructive/[0.04]'
                    : agent.status === 'complete'
                      ? 'border-border/50 bg-secondary/20'
                      : 'border-transparent bg-transparent opacity-60'
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                {agent.providerKind ? (
                  <ProviderLogo kind={agent.providerKind} size={12} />
                ) : (
                  <Bot size={12} className="shrink-0 text-primary" />
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-[10.5px] leading-tight">
                    <span className="font-semibold text-foreground">{agent.role}</span>
                    <span className="truncate font-mono text-[9px] text-muted-foreground">
                      {agent.modelName}
                    </span>
                  </div>
                  <div
                    className={`truncate text-[9.5px] leading-tight ${
                      agent.status === 'running'
                        ? 'shimmer font-medium text-foreground'
                        : agent.status === 'error'
                          ? 'text-destructive'
                          : 'text-muted-foreground'
                    }`}
                  >
                    {agent.action}
                    {agent.detail ? ` · ${agent.detail}` : ''}
                  </div>
                </div>
              </div>
              {agent.status === 'running' ? (
                <LoaderCircle size={11} className="shrink-0 animate-spin text-primary" />
              ) : agent.status === 'complete' ? (
                <CheckCircle2 size={11} className="shrink-0 text-emerald-500" />
              ) : agent.status === 'error' ? (
                <XCircle size={11} className="shrink-0 text-destructive" />
              ) : (
                <CircleDot size={10} className="shrink-0 text-muted-foreground/50" />
              )}
            </div>
          ))}
        </div>

        {/* Mini Live Scene Strip */}
        {imageItems.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pt-0.5">
            {imageItems.map((item, idx) => {
              const src = resolveThumbSrc(item.thumbPath)
              const label = item.label || `${t('Escena', 'Scene')} ${idx + 1}`
              const effectiveStatus = item.status === 'pending' && !isRunning ? 'error' : item.status
              return (
                <div
                  key={item.sceneId}
                  className="relative h-14 w-9 shrink-0 overflow-hidden rounded-md border border-border/70 bg-secondary/40"
                  title={label}
                >
                  {effectiveStatus === 'ready' && src ? (
                    <img
                      src={src}
                      alt={label}
                      className="img-materialize h-full w-full object-cover"
                    />
                  ) : effectiveStatus === 'error' ? (
                    <div className="flex h-full w-full items-center justify-center bg-destructive/[0.06]">
                      <AlertCircle size={10} className="text-destructive" />
                    </div>
                  ) : (
                    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-primary/15 via-secondary/60 to-sky-500/15">
                      <Sparkles size={10} className="animate-pulse text-primary" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Compact Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-border/60 bg-secondary/20 px-2.5 py-1.5">
        <span className="truncate text-[9.5px] text-muted-foreground">
          {isRunning
            ? t('En progreso…', 'In progress…')
            : `${completedAgents}/${agents.length} ${t('listos', 'ready')}`}
        </span>
        <div className="flex items-center gap-1">
          {isRunning && onStop && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onStop}
              className="h-5 gap-1 border-destructive/40 px-1.5 text-[9.5px] text-destructive hover:bg-destructive/10"
            >
              <Square size={8} />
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
              className="h-5 gap-1 px-2 text-[9.5px]"
            >
              <Play size={9} />
              {t('Reproducir', 'Play')}
            </Button>
          )}
          {!isRunning && (
            <Button type="button" variant="ghost" size="xs" onClick={onClose} className="h-5 px-1.5 text-[9.5px]">
              {t('Cerrar', 'Close')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )

  return createPortal(content, document.body)
})
