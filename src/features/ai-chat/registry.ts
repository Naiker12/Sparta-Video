import { createElement, type ComponentType } from 'react'
import type { SceneSummary } from './events'
import type { MessagePart, PartType, ProductionOptions } from './types'
import { ProductionPart } from './components/parts/ProductionPart'
import { TextPart } from './components/parts/TextPart'
import { ReasoningPart } from './components/parts/ReasoningPart'
import { ToolPart } from './components/parts/ToolPart'
import { ErrorPart } from './components/parts/ErrorPart'
import { ScriptCard } from './components/parts/ScriptCard'
import { ImageGrid } from './components/parts/ImageGrid'
import { AudioCard } from './components/parts/AudioCard'
import { TimelineDiffCard } from './components/parts/TimelineDiffCard'
import { ConfirmationPart } from './components/parts/ConfirmationPart'
import { ExportCard, QueuePart } from './components/parts/QueuePart'
import { ScenePlanCard } from './components/parts/ArtifactFallbackParts'

export interface PartRenderContext {
  isStreaming?: boolean
  hasStructuredPayload?: boolean
  handledToolNames?: ReadonlySet<string>
  activeModelLabel?: string
  onStop?: () => void
  onRetry?: () => void
  onUpdateScriptScene?: (scriptId: string, sceneId: string, patch: Partial<SceneSummary>) => void
  onApproveScript?: (scriptId: string, scenes: SceneSummary[], options?: ProductionOptions) => void
  onRegenerateScene?: (sceneId: string) => void
  onRegenerateFailedScenes?: (sceneIds: string[]) => void
  onAnimateScene?: (sceneId: string) => void
  onAnimateAllScenes?: () => void
  onApproveImages?: () => void
  onOpenProviderSettings?: () => void
  onUndoCheckpoint?: (checkpointId: string) => void
  onPlayTimeline?: () => void
  onOpenExport?: () => void
  onApproveCall?: (callId: string) => void
  onRejectCall?: (callId: string) => void
  onCancelTask?: (jobId?: string) => void
}

type PartRendererMap = {
  [K in PartType]: ComponentType<{
    part: Extract<MessagePart, { type: K }>
    context?: PartRenderContext
  }>
}

function TextPartAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'text' }>
  context?: PartRenderContext
}) {
  return createElement(TextPart, {
    part,
    hasStructuredPayload: context?.hasStructuredPayload,
    isStreaming: context?.isStreaming,
  })
}

function ReasoningPartAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'reasoning' }>
  context?: PartRenderContext
}) {
  return createElement(ReasoningPart, {
    part,
    activeModelLabel: context?.activeModelLabel,
  })
}

function ToolPartAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'tool' }>
  context?: PartRenderContext
}) {
  const handledExternally = Boolean(context?.handledToolNames?.has(part.name))
  return createElement(ToolPart, { part, handledExternally })
}

function ScriptCardAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'script' }>
  context?: PartRenderContext
}) {
  return createElement(ScriptCard, {
    part,
    onUpdateScene: context?.onUpdateScriptScene,
    onApproveScript: context?.onApproveScript,
    onRegenerateScene: context?.onRegenerateScene
      ? (_scriptId: string, sceneId: string) => context.onRegenerateScene?.(sceneId)
      : undefined,
  })
}

function ImageGridAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'image_batch' }>
  context?: PartRenderContext
}) {
  return createElement(ImageGrid, {
    part,
    isStreaming: context?.isStreaming,
    onRegenerateScene: context?.onRegenerateScene,
    onRegenerateFailedScenes: context?.onRegenerateFailedScenes,
    onAnimateScene: context?.onAnimateScene,
    onAnimateAllScenes: context?.onAnimateAllScenes,
    onApproveImages: context?.onApproveImages,
    onOpenProviderSettings: context?.onOpenProviderSettings,
  })
}

function TimelineDiffAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'timeline_diff' }>
  context?: PartRenderContext
}) {
  return createElement(TimelineDiffCard, {
    part,
    onUndo: context?.onUndoCheckpoint,
    onPlay: context?.onPlayTimeline,
    onExport: context?.onOpenExport,
  })
}

function ConfirmationAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'confirmation' }>
  context?: PartRenderContext
}) {
  return createElement(ConfirmationPart, {
    part,
    onApprove: context?.onApproveCall,
    onReject: context?.onRejectCall,
  })
}

function QueueAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'task_queue' }>
  context?: PartRenderContext
}) {
  return createElement(QueuePart, {
    part,
    onCancel: context?.onCancelTask ? () => context.onCancelTask?.() : undefined,
  })
}

function ExportAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'export' }>
  context?: PartRenderContext
}) {
  return createElement(ExportCard, {
    part,
    onCancel: context?.onCancelTask ? (jobId: string) => context.onCancelTask?.(jobId) : undefined,
  })
}

function ErrorPartAdapter({
  part,
  context,
}: {
  part: Extract<MessagePart, { type: 'error' }>
  context?: PartRenderContext
}) {
  return createElement(ErrorPart, { part, onRetry: context?.onRetry })
}

/**
 * Registry mapping every typed `MessagePart['type']` to its dedicated UI component.
 * Adding a new card only requires creating the component and registering it here.
 */
export const partRegistry: PartRendererMap = {
  text: TextPartAdapter,
  reasoning: ReasoningPartAdapter,
  production: ProductionPart,
  tool: ToolPartAdapter,
  script: ScriptCardAdapter,
  scene_plan: ScenePlanCard,
  image_batch: ImageGridAdapter,
  audio: AudioCard,
  timeline_diff: TimelineDiffAdapter,
  confirmation: ConfirmationAdapter,
  task_queue: QueueAdapter,
  export: ExportAdapter,
  error: ErrorPartAdapter,
}
