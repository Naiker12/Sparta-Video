import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MessageView } from './MessageView'
import type { ChatMessageModel } from '../types'

describe('MessageView', () => {
  it('renders live reasoning, running tool with progress, and text parts without duplicate stop button', () => {
    const message: ChatMessageModel = {
      id: 'm1',
      role: 'assistant',
      streaming: true,
      parts: [
        {
          id: 'm1:reasoning',
          type: 'reasoning',
          text: 'Revisando la pista V1',
          phases: [{ phase: 'readingContext', detail: '~200 tokens' }, { phase: 'generating' }],
          isStreaming: true,
        },
        {
          id: 'm1:text',
          type: 'text',
          text: 'Aplicaré un corte en el segundo 3.',
        },
        {
          id: 'm1:tool:1',
          type: 'tool',
          callId: 'call-1',
          name: 'propose_timeline_edits',
          status: 'running',
          progress: 60,
        },
      ],
    }

    render(<MessageView message={message} context={{ activeModelLabel: 'Gemini 2.5 Flash' }} />)

    expect(screen.getByText('Revisando la pista V1')).toBeInTheDocument()
    expect(screen.getByText('Aplicaré un corte en el segundo 3.')).toBeInTheDocument()
    expect(screen.getByText('60%')).toBeInTheDocument()
    expect(screen.getByText('Gemini 2.5 Flash')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Detener|Stop/i })).not.toBeInTheDocument()
  })

  it('renders ErrorPart with retry action and expandable code details', () => {
    const onRetry = vi.fn()
    const message: ChatMessageModel = {
      id: 'm2',
      role: 'assistant',
      parts: [
        {
          id: 'm2:error',
          type: 'error',
          code: 'TIMEOUT',
          message: 'El proveedor tardó demasiado.',
        },
      ],
    }

    render(<MessageView message={message} context={{ onRetry }} />)

    expect(screen.getByRole('alert')).toHaveTextContent('El proveedor tardó demasiado.')
    fireEvent.click(screen.getByRole('button', { name: /Detalles técnicos|Technical details/i }))
    expect(screen.getByText(/code: TIMEOUT/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Reintentar|Retry/i }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
