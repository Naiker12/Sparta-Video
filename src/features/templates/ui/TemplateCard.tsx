import { useRef, useState, type MouseEvent } from 'react'
import { ArrowRight, Clock, Layers, Play } from 'lucide-react'
import type { SpartaTemplate } from '../domain/template.types'
import { TemplatePreview } from './TemplatePreview'
import { formatTime } from '../../../shared/lib/format-time'
import { t } from '../../../shared/i18n/locale'

interface TemplateCardProps {
  template: SpartaTemplate
  onSelect: (template: SpartaTemplate) => void
}

export function TemplateCard({ template, onSelect }: TemplateCardProps) {
  const [isHovered, setIsHovered] = useState(false)
  const [scrubProgress, setScrubProgress] = useState(0)
  const scrubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - rect.left
    const progress = Math.min(Math.max(x / rect.width, 0), 1)
    setScrubProgress(progress)

    // When mouse stops moving for 1200ms, seamlessly resume live 60fps auto-play
    if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current)
    scrubTimerRef.current = setTimeout(() => {
      setScrubProgress(0)
    }, 1200)
  }

  const handleMouseLeave = () => {
    setIsHovered(false)
    setScrubProgress(0)
    if (scrubTimerRef.current) clearTimeout(scrubTimerRef.current)
  }

  const categoryLabels: Record<string, string> = {
    stickman: 'Stickman',
    'social-media': t('Redes Sociales', 'Social Media'),
    youtube: 'YouTube',
    business: t('Negocios', 'Business'),
    education: t('Educación', 'Education'),
    general: t('General', 'General'),
  }

  return (
    <div
      onClick={() => onSelect(template)}
      onMouseEnter={() => {
        setIsHovered(true)
        setScrubProgress(0)
      }}
      onMouseLeave={handleMouseLeave}
      className="group relative flex flex-col justify-between rounded-2xl border border-border/80 bg-card p-3.5 transition-all duration-300 hover:-translate-y-1 hover:border-primary/70 hover:bg-secondary/35 hover:shadow-lg cursor-pointer select-none"
    >
      <div>
        {/* Dynamic Aspect Ratio Interactive Preview Box with 60fps Live Playback & Hover Scrub */}
        <div
          onMouseMove={handleMouseMove}
          className="relative mb-3 flex items-center justify-center rounded-xl bg-[#0a0b10] overflow-hidden aspect-video border border-white/8 group-hover:border-primary/60 transition-colors shadow-inner"
        >
          {/* 60fps dynamic scene preview & kinetic animation */}
          <TemplatePreview
            template={template}
            isHovered={isHovered}
            scrubProgress={scrubProgress}
          />

          {/* Hover Play Button Overlay */}
          <div
            className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 transition-all duration-200 ${
              isHovered ? 'opacity-0 scale-90' : 'opacity-100 scale-100'
            }`}
          >
            <div className="flex size-10 items-center justify-center rounded-full border border-white/20 bg-black/65 text-white shadow-lg backdrop-blur-xs">
              <Play size={14} fill="currentColor" className="ml-0.5" />
            </div>
          </div>

          {/* Single clean duration pill */}
          {template.durationSeconds > 0 && (
            <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white/95 backdrop-blur-xs">
              <Clock size={10} />
              <span>{formatTime(template.durationSeconds)}</span>
            </div>
          )}
        </div>

        {/* Category & Format metadata */}
        <div className="mb-1.5 flex items-center gap-2">
          <span className="rounded-md border border-border/70 bg-secondary px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {categoryLabels[template.category] || template.category}
          </span>
          <span className="text-[11px] text-muted-foreground/50">•</span>
          <span className="font-mono text-[11px] font-semibold text-muted-foreground">{template.format}</span>
        </div>

        {/* Title */}
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
          {template.name}
        </h3>

        {/* Description */}
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
          {template.description}
        </p>
      </div>

      {/* Footer Info & Action */}
      <div className="mt-4 flex items-center justify-between border-t border-border/70 pt-3">
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Layers size={12} />
          <span>
            {template.slots.length > 0
              ? `${template.slots.length} ${t('slots editables', 'editable slots')}`
              : t('Listo para usar', 'Ready to use')}
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onSelect(template)
          }}
          className="flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/12 px-3 py-1.5 text-xs font-semibold text-primary shadow-xs transition-all group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground cursor-pointer"
        >
          <span>{t('Usar plantilla', 'Use template')}</span>
          <ArrowRight size={12} className="transition-transform group-hover:translate-x-1" />
        </button>
      </div>
    </div>
  )
}
