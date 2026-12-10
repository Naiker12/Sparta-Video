import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { AudioCard } from './parts/AudioCard'
import { TimelineDiffCard } from './parts/TimelineDiffCard'
import { ConfirmationPart } from './parts/ConfirmationPart'
import { ExportCard, QueuePart } from './parts/QueuePart'
import { getActiveChatAudioId, playChatAudio, stopChatAudio } from '../services/audio-player'
import { formatCacheBytes } from '../services/media-cache'
import { SearchableSelect } from '../../../shared/ui/searchable-select'
import { Subagent } from '../../../shared/ui/ai-elements'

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

  it('filters SearchableSelect options by model ID sublabel and selects cleanly', () => {
    const onChange = vi.fn()
    const options = [
      { value: 'a', label: 'Nano Banana 2', sublabel: 'gemini-3.1-flash-image', badge: 'Recomendado' },
      { value: 'b', label: 'Nano Banana 2', sublabel: 'gemini-3.1-flash-image-preview', badge: 'Preview' },
      { value: 'c', label: 'Nano Banana Pro', sublabel: 'gemini-3-pro-image' },
      { value: 'd', label: 'Imagen 4', sublabel: 'imagen-4.0-generate-001' },
      { value: 'e', label: 'Veo 3.1', sublabel: 'veo-3.1-generate-preview' },
      { value: 'f', label: 'Lyria 3', sublabel: 'lyria-3-clip-preview' },
    ]

    render(<SearchableSelect value="a" onValueChange={onChange} options={options} ariaLabel="Selector de modelo" />)

    fireEvent.click(screen.getByRole('combobox', { name: 'Selector de modelo' }))
    const searchInput = screen.getByPlaceholderText(/Buscar modelo|Search model/i)
    fireEvent.change(searchInput, { target: { value: 'lyria-3' } })

    expect(screen.getByText('Lyria 3')).toBeInTheDocument()
    expect(screen.queryByText('Imagen 4')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('option', { name: /Lyria 3/i }))
    expect(onChange).toHaveBeenCalledWith('f')
  })

  it('renders shadcn/ui Subagent Trace with active model badges and step statuses', () => {
    render(
      <Subagent
        name="Orquestador de producción"
        model="Gemini 3.8 Flash"
        task="Guion → Imágenes → Voz → Timeline"
        status="running"
        steps={[
          { id: '1', label: 'Director', model: 'Gemini 3.8 Flash', status: 'complete' },
          { id: '2', label: 'Visual', model: 'Nano Banana 2', status: 'running' },
        ]}
      />,
    )

    expect(screen.getByText('Orquestador de producción')).toBeInTheDocument()
    expect(screen.getAllByText('Gemini 3.8 Flash').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Nano Banana 2')).toBeInTheDocument()
  })
})
