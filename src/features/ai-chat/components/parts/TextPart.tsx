import { memo } from 'react'
import type { TextPartData } from '../../types'
import { getVisibleAssistantText, renderAssistantMarkdown } from './markdown'

export interface TextPartProps {
  part: TextPartData
  hasStructuredPayload?: boolean
  isStreaming?: boolean
}

export const TextPart = memo(function TextPart({
  part,
  hasStructuredPayload = false,
  isStreaming = false,
}: TextPartProps) {
  const visible = getVisibleAssistantText(part.text, hasStructuredPayload)
  if (!visible) return null
  return (
    <div className="assistant-markdown">
      {renderAssistantMarkdown(part.text, hasStructuredPayload)}
      {isStreaming && <span className="streaming-cursor" aria-hidden="true" />}
    </div>
  )
})
