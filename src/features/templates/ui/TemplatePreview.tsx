import { useEffect, useRef, useState } from 'react'
import type { SpartaTemplate } from '../domain/template.types'

interface TemplatePreviewProps {
  template: SpartaTemplate
  isHovered: boolean
  scrubProgress?: number
}

function extractYouTubeId(url?: string): string | null {
  if (!url) return null
  const clean = url.trim()
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
  ]
  for (const regex of patterns) {
    const match = clean.match(regex)
    if (match?.[1]) return match[1]
  }
  return null
}

const CATEGORY_GRADIENTS: Record<string, string> = {
  cinematic: 'from-slate-950 via-zinc-900 to-amber-950/60',
  'social-media': 'from-slate-950 via-indigo-950/80 to-sky-950/70',
  youtube: 'from-slate-950 via-neutral-900 to-rose-950/60',
  business: 'from-slate-950 via-slate-900 to-blue-950/70',
  education: 'from-slate-950 via-slate-900 to-emerald-950/60',
  stickman: 'from-slate-950 via-zinc-900 to-violet-950/60',
  general: 'from-slate-950 via-slate-900 to-slate-800',
}

/**
 * Clean studio preview for templates:
 * 1. If previewVideoUrl is a YouTube URL -> crisp YouTube thumbnail always mounted underneath +
 *    muted autoplay embed smoothly fading in on hover (zero black flash).
 * 2. If previewVideoUrl is a direct video URL (MP4/WebM) -> real <video> element playing on hover.
 * 3. Otherwise -> clean minimal typographic frame matching the template's real aspect ratio.
 */
export function TemplatePreview({ template, isHovered }: TemplatePreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [loadedYouTubeId, setLoadedYouTubeId] = useState<string | null>(null)
  const youtubeId = extractYouTubeId(template.previewVideoUrl)
  const directVideoUrl = !youtubeId && template.previewVideoUrl ? template.previewVideoUrl : null

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (isHovered) {
      void video.play().catch(() => {
        /* autoplay might be blocked */
      })
    } else {
      video.pause()
      video.currentTime = 0
    }
  }, [isHovered])

  // 1. YouTube Preview (handles youtube.com/shorts/..., watch?v=..., youtu.be/...)
  if (youtubeId) {
    const thumbUrl = template.thumbnail || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
    const isIframeVisible = isHovered && loadedYouTubeId === youtubeId

    return (
      <div className="relative h-full w-full overflow-hidden bg-slate-950">
        {/* Thumbnail stays mounted underneath so there is NEVER a black screen while buffering */}
        <img
          src={thumbUrl}
          alt={template.name}
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />

        {isHovered && (
          <>
            <iframe
              key={youtubeId}
              src={`https://www.youtube.com/embed/${youtubeId}?autoplay=1&mute=1&controls=0&loop=1&playlist=${youtubeId}&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3`}
              title={template.name}
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              onLoad={() => setLoadedYouTubeId(youtubeId)}
              className={`pointer-events-none absolute inset-0 h-full w-full scale-[1.18] border-0 object-cover transition-opacity duration-300 ${
                isIframeVisible ? 'opacity-100' : 'opacity-0'
              }`}
            />
            <span className="pointer-events-none absolute left-2 top-2 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/75 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/95 backdrop-blur-xs">
              <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {isIframeVisible ? 'Vista previa' : 'Cargando...'}
            </span>
          </>
        )}
      </div>
    )
  }

  // 2. Direct MP4 / WebM Video URL Preview
  if (directVideoUrl) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-black">
        <video
          ref={videoRef}
          src={directVideoUrl}
          poster={template.thumbnail}
          muted
          loop
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
        />
      </div>
    )
  }

  // 3. Static Thumbnail Image if present
  if (template.thumbnail) {
    return (
      <div className="relative h-full w-full overflow-hidden bg-black">
        <img
          src={template.thumbnail}
          alt={template.name}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    )
  }

  // 4. Minimal, clean studio typographic frame fallback
  const firstTextClip = template.state.tracks
    .flatMap((track) => track.clips)
    .find((clip) => Boolean(clip.text?.trim()))
  const headline = (firstTextClip?.text || template.name).trim()
  const gradient = CATEGORY_GRADIENTS[template.category] || CATEGORY_GRADIENTS.general
  const isVertical = template.format === '9:16' || template.format === '4:5'
  const isSquare = template.format === '1:1'
  const frameClass = isVertical
    ? 'aspect-[9/16] h-[88%]'
    : isSquare
      ? 'aspect-square h-[84%]'
      : 'aspect-video w-[90%]'

  const trackCount = template.state.tracks.length
  const clipCount = template.state.tracks.reduce((sum, track) => sum + track.clips.length, 0)

  return (
    <div className={`relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br ${gradient} p-2.5`}>
      <div
        className={`${frameClass} relative flex flex-col justify-between overflow-hidden rounded-lg border border-white/15 bg-black/55 p-3 shadow-lg transition-transform duration-300 ${
          isHovered ? 'scale-[1.03]' : 'scale-100'
        }`}
      >
        <div className="flex items-center justify-between text-[8px] font-mono uppercase tracking-wider text-white/45">
          <span>{template.format}</span>
          <span>{clipCount} clips</span>
        </div>

        <div className="my-auto px-1 text-center">
          <p className="m-0 line-clamp-2 text-[11px] font-bold leading-snug tracking-tight text-white/95">
            {headline}
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex gap-1">
            {Array.from({ length: Math.min(4, Math.max(2, trackCount)) }).map((_, i) => (
              <span
                key={i}
                className={`h-1 rounded-full ${
                  i === 0 ? 'flex-[2] bg-sky-400/80' : i === 1 ? 'flex-1 bg-emerald-400/75' : 'flex-1 bg-violet-400/75'
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
