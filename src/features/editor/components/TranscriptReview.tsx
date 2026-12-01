import { useMemo, useState } from 'react'
import { AudioLines, Clock3, Scissors, Search, X } from 'lucide-react'
import type { SilenceSuggestion, TranscriptCue } from '../model'
import { formatTimecode } from '../timecode'
import { t } from '../../../shared/i18n/locale'
import { Button } from '../../../shared/ui/button'
import { Input } from '../../../shared/ui/input'
import { Spinner } from '../../../shared/ui/spinner'

type Props = {
  cues: TranscriptCue[]
  pauses: SilenceSuggestion[]
  frameRate: number
  onClose: () => void
  onSeek: (time: number) => void
  onCut: (suggestion: SilenceSuggestion) => void
  onTranscribe: () => void
  busy: boolean
}

export function TranscriptReview({ cues, pauses, frameRate, onClose, onSeek, onCut, onTranscribe, busy }: Props) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(
    () => cues.filter((cue) => cue.text.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())),
    [cues, query],
  )
  const suggestions = pauses.filter((pause) => pause.duration >= 0.8)
  const totalRemovableSeconds = suggestions.reduce((sum, item) => sum + item.duration, 0)

  return (
    <section
      className="absolute inset-0 z-20 flex flex-col bg-card text-foreground"
      aria-label={t('Transcripción del proyecto', 'Project transcript')}
    >
      <header className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex size-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/12 text-primary">
            <AudioLines size={14} />
          </span>
          <div>
            <strong className="block text-xs font-semibold text-foreground">{t('Transcripción', 'Transcript')}</strong>
            <span className="text-[10px] text-muted-foreground">
              {t('Procesada localmente en este dispositivo', 'Processed locally on this device')}
            </span>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onClose} aria-label={t('Cerrar', 'Close')}>
          <X size={15} />
        </Button>
      </header>

      <div className="border-b border-border p-3">
        <div className="relative">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Buscar en la transcripción', 'Search transcript')}
            className="h-8 rounded-lg pl-8 font-sans text-xs"
          />
        </div>

        {suggestions.length > 0 && (
          <div className="mt-3 space-y-1.5">
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-amber-500">
              <span>{t('Pausas largas', 'Long pauses')} · {suggestions.length}</span>
              <span>{t('Ahorro potencial', 'Potential trim')} {totalRemovableSeconds.toFixed(1)}s</span>
            </div>
            {suggestions.map((pause) => (
              <div
                key={pause.id}
                className="flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
                  onClick={() => onSeek(pause.start)}
                >
                  <Clock3 size={12} className="shrink-0 text-amber-500" />
                  <span className="truncate font-mono text-[10.5px] text-foreground">
                    {formatTimecode(pause.start, frameRate)}–{formatTimecode(pause.end, frameRate)}
                  </span>
                  <span className="ml-auto text-[10px] text-muted-foreground">{pause.duration.toFixed(1)}s</span>
                </button>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => onCut(pause)}
                  className="gap-1 border-amber-500/35 text-amber-600 hover:bg-amber-500/15 dark:text-amber-300"
                >
                  <Scissors size={11} />
                  {t('Quitar', 'Cut')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {!cues.length ? (
          <div className="flex h-full flex-col items-center justify-center px-5 text-center">
            <span className="mb-3 inline-flex size-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/12 text-primary">
              <AudioLines size={22} />
            </span>
            <strong className="text-sm font-semibold text-foreground">
              {t('Genera la transcripción del video', 'Generate a video transcript')}
            </strong>
            <p className="mb-4 mt-1 text-xs leading-relaxed text-muted-foreground">
              {t(
                'Whisper analiza el audio localmente. Luego podrás buscar frases, saltar a cada momento y revisar cortes sugeridos.',
                'Whisper analyzes audio locally. Then search phrases, jump to each moment, and review suggested cuts.',
              )}
            </p>
            <Button type="button" variant="primary" size="default" onClick={onTranscribe} disabled={busy} className="gap-1.5 rounded-xl">
              {busy && <Spinner className="size-3.5 text-primary-foreground" />}
              <span className={busy ? 'shimmer' : undefined}>
                {busy ? t('Analizando…', 'Analyzing…') : t('Transcribir gratis', 'Transcribe for free')}
              </span>
            </Button>
          </div>
        ) : filtered.length ? (
          <div className="space-y-1">
            {filtered.map((cue) => (
              <button
                key={cue.id}
                type="button"
                onClick={() => onSeek(cue.start)}
                className="group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-secondary/60 cursor-pointer"
              >
                <span className="mt-0.5 shrink-0 font-mono text-[10px] text-primary">
                  {formatTimecode(cue.start, frameRate)}
                </span>
                <span className="text-xs leading-relaxed text-foreground">{cue.text}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="p-4 text-center text-xs text-muted-foreground">
            {t('No hay frases que coincidan con la búsqueda.', 'No transcript lines match your search.')}
          </p>
        )}
      </div>
    </section>
  )
}
