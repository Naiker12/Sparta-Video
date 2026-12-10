import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { convertFileSrc, isTauri } from '@tauri-apps/api/core'
import { Pause, Play, Volume2 } from 'lucide-react'
import { Badge } from '../../../../shared/ui/badge'
import { Button } from '../../../../shared/ui/button'
import { Card, CardContent } from '../../../../shared/ui/card'
import { t } from '../../../../shared/i18n/locale'
import { playChatAudio, seekChatAudio, stopChatAudio } from '../../services/audio-player'
import type { AudioPartData } from '../../types'

export interface AudioCardProps {
  part: AudioPartData
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${min}:${sec.toString().padStart(2, '0')}`
}

function resolveAudioSrc(path?: string): string {
  if (!path) return ''
  if (/^(?:https?:|blob:|asset:|data:)/i.test(path)) return path
  return isTauri() ? convertFileSrc(path) : path
}

export const AudioCard = memo(function AudioCard({ part }: AudioCardProps) {
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const peaks = useMemo(() => {
    if (part.peaks && part.peaks.length > 0) return part.peaks
    // Deterministic lightweight bar profile when precomputed peaks are not provided inline
    return Array.from({ length: 48 }, (_, i) => 0.25 + ((Math.sin(i * 0.7) + 1) * 0.35))
  }, [part.peaks])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const width = canvas.width
    const height = canvas.height
    ctx.clearRect(0, 0, width, height)

    const barCount = peaks.length
    const gap = 2
    const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount)
    const activeBars = Math.floor(progress * barCount)

    for (let i = 0; i < barCount; i += 1) {
      const norm = Math.min(1, Math.max(0.12, peaks[i]))
      const barH = Math.max(4, Math.round(norm * (height - 6)))
      const x = i * (barW + gap)
      const y = (height - barH) / 2
      const isActive = progress > 0 && i <= activeBars
      ctx.fillStyle = isActive ? '#3b82f6' : 'rgba(100, 116, 139, 0.38)'
      if (typeof ctx.roundRect === 'function') {
        ctx.beginPath()
        ctx.roundRect(x, y, barW, barH, barW / 2)
        ctx.fill()
      } else {
        ctx.fillRect(x, y, barW, barH)
      }
    }
  }, [peaks, progress, playing])

  useEffect(() => {
    return () => {
      stopChatAudio(part.id)
    }
  }, [part.id])

  const audioSrc = resolveAudioSrc(part.audioPath || part.waveformPath)

  const togglePlay = () => {
    if (playing) {
      stopChatAudio(part.id)
      setPlaying(false)
      return
    }
    if (!audioSrc) return
    setPlaying(true)
    playChatAudio(part.id, audioSrc, {
      onProgress: (ratio) => setProgress(ratio),
      onEnded: () => {
        setPlaying(false)
        setProgress(0)
      },
      onPause: () => setPlaying(false),
    })
  }

  const currentMs = Math.round(part.durationMs * progress)

  return (
    <Card className="mt-2 border-border/70 bg-card/95 shadow-xs">
      <CardContent className="flex items-center gap-2.5 px-3 py-2.5">
        <Button
          type="button"
          variant={playing ? 'primary' : 'secondary'}
          size="xs"
          onClick={togglePlay}
          aria-label={playing ? t('Pausar audio', 'Pause audio') : t('Reproducir audio', 'Play audio')}
          className="size-8 shrink-0 rounded-full p-0 shadow-xs"
        >
          {playing ? <Pause size={12} /> : <Play size={12} className="translate-x-[0.5px]" />}
        </Button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-[11px] font-semibold text-foreground">
              <Volume2 size={12} className="shrink-0 text-primary" />
              <span className="truncate">{part.label || t('Narración generada', 'Generated voiceover')}</span>
            </span>
            <Badge variant="outline" className="shrink-0 px-1.5 py-0 font-mono text-[9px] text-muted-foreground">
              {progress > 0 ? `${formatDuration(currentMs)} / ${formatDuration(part.durationMs)}` : formatDuration(part.durationMs)}
            </Badge>
          </div>
          <canvas
            ref={canvasRef}
            width={260}
            height={28}
            aria-label={t('Forma de onda de audio', 'Audio waveform')}
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect()
              if (rect.width <= 0) return
              const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
              setProgress(ratio)
              seekChatAudio(part.id, ratio)
            }}
            className="h-7 w-full cursor-pointer rounded-md bg-secondary/40 px-1 transition-colors hover:bg-secondary/60"
          />
        </div>
      </CardContent>
    </Card>
  )
})
