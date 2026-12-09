import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AudioCard } from './parts/AudioCard'
import { TimelineDiffCard } from './parts/TimelineDiffCard'
import { ConfirmationPart } from './parts/ConfirmationPart'
import { ExportCard, QueuePart } from './parts/QueuePart'
import { getActiveChatAudioId, playChatAudio, stopChatAudio } from '../services/audio-player'
import { formatCacheBytes } from '../services/media-cache'

describe('Phase 3 AI Chat cards & services', () => {
  afterEach(() => {
    stopChatAudio()
  })

  it('enforces a single active audio element across chat cards', () => {
    const pauseFirst = vi.fn()
    const pauseSecond = vi.fn()

    const playMock = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const pauseMock = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const loadMock = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})

    try {
      playChatAudio('audio-1', 'https://example.com/1.mp3', { onPause: pauseFirst })
      expect(getActiveChatAudioId()).toBe('audio-1')

      playChatAudio('audio-2', 'https://example.com/2.mp3', { onPause: pauseSecond })
      expect(getActiveChatAudioId()).toBe('audio-2')
      expect(pauseFirst).toHaveBeenCalledTimes(1)
      expect(pauseSecond).not.toHaveBeenCalled()

      stopChatAudio('audio-2')
      expect(getActiveChatAudioId()).toBeNull()
    } finally {
      playMock.mockRestore()
      pauseMock.mockRestore()
      loadMock.mockRestore()
    }
  })

  it('renders AudioCard with waveform canvas and duration badge', () => {
    render(
      <AudioCard
        part={{
          id: 'aud-1',
          type: 'audio',
          assetId: 'asset-aud-1',
          durationMs: 12500,
          waveformPath: 'https://example.com/voice.mp3',
          label: 'Voz Escena 1',
          peaks: [0.2, 0.8, 0.5, 0.9],
        }}
      />,
    )

    expect(screen.getByText('Voz Escena 1')).toBeInTheDocument()
    expect(screen.getByText('0:13')).toBeInTheDocument()
    expect(screen.getByLabelText(/Forma de onda|Audio waveform/i)).toBeInTheDocument()
  })

  it('renders TimelineDiffCard with diff counts and triggers real undo', () => {
    const onUndo = vi.fn()
    render(
      <TimelineDiffCard
        part={{
          id: 'diff-1',
          type: 'timeline_diff',
          checkpointId: 'cp-42',
          added: 4,
          removed: 1,
          changed: 2,
        }}
        onUndo={onUndo}
      />,
    )

    expect(screen.getByText(/\+4/)).toBeInTheDocument()
    expect(screen.getByText(/-1/)).toBeInTheDocument()
    expect(screen.getByText(/~2/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Deshacer|Undo/i }))
    expect(onUndo).toHaveBeenCalledWith('cp-42')
    expect(screen.queryByRole('button', { name: /Deshacer|Undo/i })).not.toBeInTheDocument()
  })

  it('renders ConfirmationPart and locks decision after approve or reject', () => {
    const onApprove = vi.fn()
    const onReject = vi.fn()
    render(
      <ConfirmationPart
        part={{
          id: 'conf-1',
          type: 'confirmation',
          callId: 'call-9',
          summary: 'Generar 8 imágenes HD con proveedor externo.',
        }}
        onApprove={onApprove}
        onReject={onReject}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /Aprobar|Approve/i }))
    expect(onApprove).toHaveBeenCalledWith('call-9')
    expect(screen.getByText(/Aprobado|Approved/i)).toBeInTheDocument()
  })

  it('renders QueuePart and ExportCard with progress and cancel callbacks', () => {
    const onCancelQueue = vi.fn()
    const onCancelExport = vi.fn()

    render(
      <>
        <QueuePart
          part={{
            id: 'q-1',
            type: 'task_queue',
            title: 'Generando escenas',
            tasks: [
              { id: 't1', label: 'Escena 1', status: 'done', pct: 100 },
              { id: 't2', label: 'Escena 2', status: 'running', pct: 45 },
            ],
          }}
          onCancel={onCancelQueue}
        />
        <ExportCard
          part={{
            id: 'exp-1',
            type: 'export',
            jobId: 'job-7',
            status: 'running',
            pct: 72,
          }}
          onCancel={onCancelExport}
        />
      </>,
    )

    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('45%')).toBeInTheDocument()
    expect(screen.getByText('72%')).toBeInTheDocument()

    const cancelButtons = screen.getAllByRole('button', { name: /Cancelar|Cancel/i })
    fireEvent.click(cancelButtons[0])
    fireEvent.click(cancelButtons[1])
    expect(onCancelQueue).toHaveBeenCalledTimes(1)
    expect(onCancelExport).toHaveBeenCalledWith('job-7')
  })

  it('formats disk cache sizes cleanly', () => {
    expect(formatCacheBytes(0)).toBe('0 B')
    expect(formatCacheBytes(1536)).toBe('1.5 KB')
    expect(formatCacheBytes(5 * 1024 * 1024)).toBe('5.0 MB')
  })
})
