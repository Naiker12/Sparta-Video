import { memo } from 'react'
import { partRegistry, type PartRenderContext } from '../registry'
import type { ChatMessageModel, MessagePart } from '../types'

function renderPart(part: MessagePart, context?: PartRenderContext) {
  switch (part.type) {
    case 'text':
      return <partRegistry.text key={part.id} part={part} context={context} />
    case 'reasoning':
      return <partRegistry.reasoning key={part.id} part={part} context={context} />
    case 'production':
      return <partRegistry.production key={part.id} part={part} />
    case 'tool':
      return <partRegistry.tool key={part.id} part={part} context={context} />
    case 'script':
      return <partRegistry.script key={part.id} part={part} context={context} />
    case 'scene_plan':
      return <partRegistry.scene_plan key={part.id} part={part} context={context} />
    case 'image_batch':
      return <partRegistry.image_batch key={part.id} part={part} context={context} />
    case 'audio':
      return <partRegistry.audio key={part.id} part={part} context={context} />
    case 'timeline_diff':
      return <partRegistry.timeline_diff key={part.id} part={part} context={context} />
    case 'confirmation':
      return <partRegistry.confirmation key={part.id} part={part} context={context} />
    case 'task_queue':
      return <partRegistry.task_queue key={part.id} part={part} context={context} />
    case 'export':
      return <partRegistry.export key={part.id} part={part} context={context} />
    case 'error':
      return <partRegistry.error key={part.id} part={part} context={context} />
  }
}

export interface MessageViewProps {
  message: ChatMessageModel
  context?: PartRenderContext
}

export const MessageView = memo(function MessageView({ message, context }: MessageViewProps) {
  const mergedContext: PartRenderContext | undefined =
    context?.isStreaming !== undefined
      ? context
      : { ...context, isStreaming: Boolean(message.streaming) }
  return <>{message.parts.map((part) => renderPart(part, mergedContext))}</>
})
