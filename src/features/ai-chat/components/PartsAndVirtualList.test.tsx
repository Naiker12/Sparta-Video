import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ScriptCard } from './parts/ScriptCard'
import { ImageGrid } from './parts/ImageGrid'
import { TimelineDiffCard } from './parts/TimelineDiffCard'
import { SubagentStudioWindow } from './SubagentStudioWindow'
import { VirtualizedMessageList } from './MessageList'
import { computeSyncedSceneDurations } from '../services/chat-production'
import type { ImageBatchPartData, ScriptPartData } from '../types'

describe('ScriptCard', () => {
  it('renders scene stats, supports inline editing, regeneration, and approval', () => {
    const onApproveScript = vi.fn()
    const onRegenerateScene = vi.fn()
    const part: ScriptPartData = {
      id: 'script-part-1',
      type: 'script',
      scriptId: 'sc-1',
      scenes: [
        {
          scene_id: 's1',
          index: 0,
          title: 'Gancho inicial',
          duration_ms: 3500,
          visual_prompt: 'Plano cerrado de ciudad nocturna',
          narration: 'Esto cambia tu forma de editar.',
        },
        {
          scene_id: 's2',
          index: 1,
          title: 'Desarrollo',
          duration_ms: 4500,
          visual_prompt: 'Timeline animado en pantalla',
          narration: 'En tres pasos simples.',
        },
      ],
    }

    render(
      <ScriptCard
        part={part}
        onApproveScript={onApproveScript}
        onRegenerateScene={onRegenerateScene}
      />,
    )

    expect(screen.getByText('8.0s')).toBeInTheDocument()
    expect(screen.getByText(/10 (pal\.|words)/)).toBeInTheDocument()

    // Edit scene 1 narration inline
    fireEvent.click(screen.getByRole('button', { name: /Editar|Edit/i }))
    const titleInput = screen.getByLabelText(/Título de la escena|Scene title/i)
    fireEvent.change(titleInput, { target: { value: 'Gancho viral' } })
    fireEvent.click(screen.getByRole('button', { name: /Listo|Done/i }))
    expect(screen.getByText('Gancho viral')).toBeInTheDocument()

    // Regenerate scene 1
    fireEvent.click(screen.getByRole('button', { name: /Regenerar|Regenerate/i }))
    expect(onRegenerateScene).toHaveBeenCalledWith('sc-1', 's1')

    // Toggle music on & select voice before approving
    fireEvent.click(screen.getByRole('button', { name: /Música|Music/i }))
    fireEvent.change(screen.getByLabelText(/Voz de narración|Narration voice/i), { target: { value: 'Puck' } })

    // Approve script
    fireEvent.click(screen.getByRole('button', { name: /Aprobar guion|Approve script/i }))
    expect(onApproveScript).toHaveBeenCalledTimes(1)
    expect(onApproveScript.mock.calls[0][1][0].title).toBe('Gancho viral')
    expect(onApproveScript.mock.calls[0][2]).toMatchObject({
      generateImages: true,
      generateVoice: true,
      voiceName: 'Puck',
      generateSubtitles: true,
      generateMusic: true,
    })
  })
})

describe('ImageGrid', () => {
  it('renders skeletons for pending scenes, thumbnails for ready scenes, and on-demand full Dialog', () => {
    const onRegenerateScene = vi.fn()
    const part: ImageBatchPartData = {
      id: 'img-batch-1',
      type: 'image_batch',
      items: [
        {
          sceneId: 's1',
          label: 'Escena 1',
          status: 'ready',
          assetId: 'a1',
          thumbPath: 'https://example.com/thumb1.jpg',
          fullPath: 'https://example.com/full1.jpg',
          w: 1080,
          h: 1920,
        },
        {
          sceneId: 's2',
          label: 'Escena 2',
          status: 'pending',
        },
      ],
    }

    render(<ImageGrid part={part} onRegenerateScene={onRegenerateScene} />)

    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByRole('status', { name: /Escena 2/i })).toBeInTheDocument()

    // Thumbnail is lazy + async decoded, full image is not mounted yet
    const thumbImg = screen.getByAltText('Escena 1') as HTMLImageElement
    expect(thumbImg.getAttribute('loading')).toBe('lazy')
    expect(thumbImg.getAttribute('decoding')).toBe('async')
    expect(screen.queryByText('1080×1920')).not.toBeInTheDocument()

    // Click thumbnail opens Dialog and mounts full-res image on demand
    fireEvent.click(screen.getByRole('button', { name: /Ver imagen Escena 1|View image Escena 1/i }))
    expect(screen.getByText('1080×1920')).toBeInTheDocument()

    // Regenerate from dialog
    fireEvent.click(screen.getByRole('button', { name: /Regenerar esta escena|Regenerate this scene/i }))
    expect(onRegenerateScene).toHaveBeenCalledWith('s1')
  })

  it('triggers Animate Scene and Provider Settings callbacks when provided', () => {
    const onAnimateScene = vi.fn()
    const onOpenProviderSettings = vi.fn()
    const part: ImageBatchPartData = {
      id: 'img-batch-actions',
      type: 'image_batch',
      items: [
        {
          sceneId: 's1',
          label: 'Escena 1',
          status: 'ready',
          thumbPath: 'https://example.com/t1.jpg',
          w: 1080,
          h: 1920,
        },
        {
          sceneId: 's2',
          label: 'Escena 2',
          status: 'error',
          error: 'Cuota agotada',
          w: 1080,
          h: 1920,
        },
      ],
    }

    render(
      <ImageGrid
        part={part}
        isStreaming={false}
        onAnimateScene={onAnimateScene}
        onOpenProviderSettings={onOpenProviderSettings}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /Animar escena con Video IA|Animate scene with AI Video/i }))
    expect(onAnimateScene).toHaveBeenCalledWith('s1')

    fireEvent.click(screen.getByRole('button', { name: /Modelos|Models/i }))
    expect(onOpenProviderSettings).toHaveBeenCalledTimes(1)
  })

  it('renders error state with failure reason and per-scene Retry button, and converts stale pending items when not streaming', () => {
    const onRegenerateScene = vi.fn()
    const part: ImageBatchPartData = {
      id: 'img-batch-err',
      type: 'image_batch',
      items: [
        {
          sceneId: 's1',
          label: 'Escena 1',
          status: 'error',
          error: 'Cuota agotada o facturación requerida',
          w: 1080,
          h: 1920,
        },
        {
          sceneId: 's2',
          label: 'Escena 2',
          status: 'pending',
          w: 1080,
          h: 1920,
        },
      ],
    }

    render(<ImageGrid part={part} isStreaming={false} onRegenerateScene={onRegenerateScene} />)

    expect(screen.getByText('0/2')).toBeInTheDocument()
    expect(screen.getByText('Cuota agotada o facturación requerida')).toBeInTheDocument()
    expect(screen.getByText(/No se generó la imagen|Image was not generated/i)).toBeInTheDocument()
    const retryButtons = screen.getAllByRole('button', { name: /Reintentar|Retry/i })
    // Click per-scene retry button for scene 1
    fireEvent.click(retryButtons[1])
    expect(onRegenerateScene).toHaveBeenCalledWith('s1')
  })
})

describe('VirtualizedMessageList', () => {
  function Harness({ count }: { count: number }) {
    const scrollRef = useRef<HTMLDivElement>(null)
    const items = Array.from({ length: count }, (_, i) => ({
      id: `msg-${i}`,
      text: `Mensaje ${i}`,
    }))
    return (
      <div ref={scrollRef} style={{ height: 640, overflow: 'auto' }}>
        <VirtualizedMessageList
          items={items}
          scrollElementRef={scrollRef}
          renderItem={(item) => <div data-testid="virtual-msg">{item.text}</div>}
        />
      </div>
    )
  }

  it('mounts only a small bounded window of DOM nodes for 500 messages', () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 380,
      height: 640,
      top: 0,
      left: 0,
      bottom: 640,
      right: 380,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect)
    try {
      render(<Harness count={500} />)
      const mounted = screen.getAllByTestId('virtual-msg')
      expect(mounted.length).toBeGreaterThan(0)
      expect(mounted.length).toBeLessThanOrEqual(20)
    } finally {
      rectSpy.mockRestore()
    }
  })
})

describe('Production sync & TimelineDiffCard actions', () => {
  it('proportionally scales scene durations to match real voiceover duration', () => {
    const scenes = [
      { scene_id: 's1', index: 0, title: 'S1', duration_ms: 5000, visual_prompt: '', narration: '' },
      { scene_id: 's2', index: 1, title: 'S2', duration_ms: 5000, visual_prompt: '', narration: '' },
      { scene_id: 's3', index: 2, title: 'S3', duration_ms: 5000, visual_prompt: '', narration: '' },
      { scene_id: 's4', index: 3, title: 'S4', duration_ms: 5000, visual_prompt: '', narration: '' },
    ]
    const synced = computeSyncedSceneDurations(scenes, 23.2)
    const total = synced.reduce((acc, v) => acc + v, 0)
    expect(total).toBeCloseTo(23.2, 1)
    expect(synced[0]).toBeCloseTo(5.8, 1)
  })

  it('renders Play and Export buttons on TimelineDiffCard alongside Undo', () => {
    const onPlay = vi.fn()
    const onExport = vi.fn()
    const onUndo = vi.fn()
    render(
      <TimelineDiffCard
        part={{ id: 'diff-1', type: 'timeline_diff', checkpointId: 'cp-1', added: 5, removed: 0, changed: 0 }}
        onPlay={onPlay}
        onExport={onExport}
        onUndo={onUndo}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Reproducir|Play/i }))
    expect(onPlay).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Exportar|Export/i }))
    expect(onExport).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Deshacer|Undo/i }))
    expect(onUndo).toHaveBeenCalledWith('cp-1')
  })

  it('renders SubagentStudioWindow with live agents, minimize/expand, and Stop action', () => {
    const onClose = vi.fn()
    const onStop = vi.fn()
    render(
      <SubagentStudioWindow
        open
        isRunning
        agents={[
          { id: 'director', role: 'Director', action: 'Escaleta aprobada', modelName: 'Gemini 2.5 Flash', providerKind: 'gemini', status: 'complete' },
          { id: 'visual', role: 'Visual', action: 'El Gancho', modelName: 'FLUX (Gratis)', providerKind: 'pollinations', status: 'running' },
        ]}
        parts={[]}
        onClose={onClose}
        onStop={onStop}
      />,
    )

    expect(screen.getByRole('dialog', { name: /Monitor de Subagentes IA|AI Subagents Monitor/i })).toBeInTheDocument()
    expect(screen.getByText('FLUX (Gratis)')).toBeInTheDocument()

    // Stop button triggers cancel
    fireEvent.click(screen.getByRole('button', { name: /Detener|Stop/i }))
    expect(onStop).toHaveBeenCalledTimes(1)

    // Minimize collapses into floating status pill and expands back
    fireEvent.click(screen.getByRole('button', { name: /Minimizar|Minimize/i }))
    expect(screen.getByRole('status')).toHaveTextContent(/Visual · FLUX/)
    fireEvent.click(screen.getByRole('button', { name: /Expandir ventana|Expand window/i }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
