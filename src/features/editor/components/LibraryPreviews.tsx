import type { CSSProperties } from 'react'
import { getEffectDef } from '../effects/catalog'

/**
 * Rich, high-contrast studio reference scenes (SVG data-free inline graphics)
 * so every color filter, visual shader effect, and A→B transition is immediately
 * distinguishable even before the user drops media on the timeline.
 */
function StudioReferenceScene({
  variant = 'warm',
  style,
  className = '',
}: {
  variant?: 'warm' | 'cool'
  style?: CSSProperties
  className?: string
}) {
  if (variant === 'cool') {
    return (
      <svg
        viewBox="0 0 160 90"
        preserveAspectRatio="xMidYMid slice"
        className={`w-full h-full block ${className}`}
        style={style}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sp-cool-sky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="48%" stopColor="#1e3a8a" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
          <radialGradient id="sp-cool-glow" cx="72%" cy="28%" r="42%">
            <stop offset="0%" stopColor="#a5f3fc" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#38bdf8" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="160" height="90" fill="url(#sp-cool-sky)" />
        <rect width="160" height="90" fill="url(#sp-cool-glow)" />
        {/* Crisp architectural skyline silhouette */}
        <path
          d="M0 90 L0 64 L22 64 L22 48 L42 48 L42 60 L64 60 L64 36 L88 36 L88 58 L112 58 L112 44 L138 44 L138 62 L160 62 L160 90 Z"
          fill="#091224"
          opacity="0.88"
        />
        {/* Illuminated windows / specular accents */}
        <rect x="70" y="42" width="4" height="3" rx="0.5" fill="#7dd3fc" opacity="0.9" />
        <rect x="78" y="42" width="4" height="3" rx="0.5" fill="#fde68a" opacity="0.85" />
        <rect x="70" y="50" width="4" height="3" rx="0.5" fill="#38bdf8" opacity="0.7" />
        <rect x="118" y="50" width="5" height="3" rx="0.5" fill="#e0f2fe" opacity="0.85" />
        <rect x="28" y="54" width="4" height="3" rx="0.5" fill="#f472b6" opacity="0.8" />
        {/* Horizon reflection bar */}
        <rect x="0" y="74" width="160" height="16" fill="#020617" opacity="0.55" />
        <ellipse cx="114" cy="79" rx="28" ry="3.5" fill="#38bdf8" opacity="0.35" />
      </svg>
    )
  }

  return (
    <svg
      viewBox="0 0 160 90"
      preserveAspectRatio="xMidYMid slice"
      className={`w-full h-full block ${className}`}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sp-warm-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1d4ed8" />
          <stop offset="42%" stopColor="#ec4899" />
          <stop offset="76%" stopColor="#f97316" />
          <stop offset="100%" stopColor="#fde047" />
        </linearGradient>
        <radialGradient id="sp-warm-sun" cx="68%" cy="38%" r="36%">
          <stop offset="0%" stopColor="#fffbeb" stopOpacity="1" />
          <stop offset="35%" stopColor="#fde047" stopOpacity="0.85" />
          <stop offset="75%" stopColor="#fb923c" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#fb923c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sp-warm-ground" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#14532d" />
          <stop offset="100%" stopColor="#052e16" />
        </linearGradient>
      </defs>
      {/* Rich multi-hue sky so saturation, hue, warmth, cool, B&W & teal-orange pop clearly */}
      <rect width="160" height="90" fill="url(#sp-warm-sky)" />
      <rect width="160" height="90" fill="url(#sp-warm-sun)" />
      <circle cx="109" cy="34" r="11" fill="#fef9c3" opacity="0.95" />
      {/* Distant teal-slate ridge */}
      <path d="M0 62 Q42 42 84 57 T160 52 L160 90 L0 90 Z" fill="#0f766e" opacity="0.72" />
      {/* Foreground foliage hills */}
      <path d="M0 70 Q52 54 108 69 T160 64 L160 90 L0 90 Z" fill="url(#sp-warm-ground)" />
      {/* Warm skin-tone / portrait reference silhouette in foreground */}
      <circle cx="48" cy="48" r="9.5" fill="#f5c6a5" />
      <path d="M32 82 C32 66 64 66 64 82 Z" fill="#1e293b" />
      <path d="M36 82 C36 70 60 70 60 82 Z" fill="#dc2626" opacity="0.88" />
      {/* Subtle studio color chips in bottom-right corner for grading accuracy */}
      <rect x="128" y="79" width="6" height="4" rx="1" fill="#ef4444" opacity="0.9" />
      <rect x="136" y="79" width="6" height="4" rx="1" fill="#22c55e" opacity="0.9" />
      <rect x="144" y="79" width="6" height="4" rx="1" fill="#3b82f6" opacity="0.9" />
    </svg>
  )
}

/**
 * Computes strong, unmistakable CSS color-grading previews for every filter in EFFECT_CATALOG.
 */
function getFilterGradingStyle(effectId: string): CSSProperties {
  const exact: Record<string, CSSProperties> = {
    'filter-vivid': { filter: 'saturate(1.75) contrast(1.22) brightness(1.06)' },
    'filter-natural': { filter: 'saturate(1.12) contrast(1.06) brightness(1.02)' },
    'filter-warm': { filter: 'sepia(0.45) saturate(1.55) hue-rotate(-10deg) brightness(1.06)' },
    'filter-cool': { filter: 'hue-rotate(155deg) saturate(0.85) contrast(1.14) brightness(0.95)' },
    'filter-fair': { filter: 'brightness(1.18) contrast(0.9) saturate(0.92)' },
    'filter-fresh': { filter: 'saturate(1.48) hue-rotate(18deg) brightness(1.08) contrast(1.08)' },
    'filter-film-35mm': { filter: 'sepia(0.28) contrast(0.88) brightness(1.08) saturate(0.82)' },
    'filter-vintage': { filter: 'sepia(0.52) contrast(0.82) brightness(1.08) saturate(0.72)' },
    'filter-retro-70s': { filter: 'sepia(0.65) saturate(1.35) hue-rotate(-14deg) contrast(1.08)' },
    'filter-noir': { filter: 'grayscale(1) contrast(1.35) brightness(0.94)' },
    'filter-high-mono': { filter: 'grayscale(1) contrast(1.85) brightness(1.04)' },
    'filter-teal-orange': { filter: 'contrast(1.28) saturate(1.42) hue-rotate(-14deg)' },
    'filter-cyberpunk': { filter: 'hue-rotate(255deg) saturate(1.95) contrast(1.32)' },
    'filter-neon-glow': { filter: 'contrast(1.45) saturate(1.75) brightness(0.92) hue-rotate(18deg)' },
    'filter-vaporwave': { filter: 'hue-rotate(285deg) saturate(1.35) brightness(1.12) contrast(0.95)' },
    'filter-golden-hour': { filter: 'sepia(0.58) saturate(1.65) contrast(1.14) brightness(1.05)' },
    'filter-moody': { filter: 'saturate(0.58) contrast(1.25) brightness(0.88) hue-rotate(24deg)' },
    'filter-midnight': { filter: 'hue-rotate(185deg) saturate(0.95) brightness(0.76) contrast(1.26)' },
    'filter-dreamy': { filter: 'contrast(0.78) brightness(1.2) saturate(1.18) hue-rotate(310deg)' },
    'filter-polaroid': { filter: 'sepia(0.35) hue-rotate(14deg) contrast(0.92) brightness(1.08) saturate(0.86)' },
    'filter-super-8': { filter: 'sepia(0.48) contrast(1.22) saturate(1.25) brightness(0.96)' },
    'filter-vhs': { filter: 'saturate(1.55) contrast(1.24) hue-rotate(-18deg) brightness(0.96)' },
    'filter-sci-fi': { filter: 'hue-rotate(82deg) saturate(1.35) contrast(1.32) brightness(0.92)' },
    'filter-bleach': { filter: 'saturate(0.32) contrast(1.65) brightness(1.04)' },
  }
  if (exact[effectId]) return exact[effectId]

  const def = getEffectDef(effectId)
  const values = def?.presetValues ?? {}
  const saturation = Math.max(0, 1 + (values.saturation ?? 0) / 100)
  const contrast = Math.max(0.2, 1 + (values.contrast ?? 0) / 100)
  const brightness = Math.max(0.2, 1 + (values.brightness ?? 0) / 100)
  const temperature = values.temperature ?? 0
  const sepia = Math.max(0, temperature) * 0.6
  const hue = temperature < 0 ? temperature * 0.6 : 0
  return {
    filter: `saturate(${saturation.toFixed(2)}) contrast(${contrast.toFixed(2)}) brightness(${brightness.toFixed(2)}) ${sepia ? `sepia(${sepia.toFixed(0)}%)` : ''} ${hue ? `hue-rotate(${hue.toFixed(0)}deg)` : ''}`.trim(),
  }
}

/**
 * Computes unmistakable per-effect visual styling.
 */
function getShaderEffectStyle(effectId: string): CSSProperties {
  const styles: Record<string, CSSProperties> = {
    'fx-gaussian-blur': { filter: 'blur(3.6px)', transform: 'scale(1.08)' },
    'fx-zoom-blur': { filter: 'blur(1.4px) saturate(1.35) contrast(1.1)', transform: 'scale(1.18)' },
    'fx-motion-blur': { filter: 'blur(1.8px) contrast(1.08)', transform: 'scaleX(1.26) skewX(-6deg)' },
    'fx-glow': { filter: 'brightness(1.28) saturate(1.45) contrast(1.06)' },
    'fx-film-grain': { filter: 'contrast(1.18) saturate(0.84) sepia(0.14)' },
    'fx-chromatic-aberration': { filter: 'saturate(1.45) contrast(1.14)' },
    'fx-pixelate': { filter: 'contrast(1.22) saturate(1.25)', imageRendering: 'pixelated' },
    'fx-posterize': { filter: 'contrast(2.15) saturate(1.55) brightness(1.04)' },
    'fx-vignette': { filter: 'brightness(0.92) contrast(1.18)' },
    'fx-sharpen': { filter: 'contrast(1.42) saturate(1.14) brightness(1.03)' },
    'fx-fisheye': { transform: 'scale(1.22)', filter: 'contrast(1.1)' },
    'fx-halftone': { filter: 'contrast(1.45) saturate(0.82)' },
    'fx-chroma-key': { filter: 'saturate(1.15)' },
    'fx-luma-key': { filter: 'grayscale(1) contrast(2.2) brightness(1.1)' },
    'fx-vhs-glitch': { filter: 'hue-rotate(-18deg) saturate(1.45) contrast(1.2)' },
    'fx-swirl': { filter: 'hue-rotate(24deg) saturate(1.35)', transform: 'rotate(9deg) scale(1.16)' },
  }
  return styles[effectId] ?? { filter: 'saturate(1.2) contrast(1.1)' }
}

function SceneMedia({
  src,
  variant = 'warm',
  style,
  className = '',
}: {
  src?: string
  variant?: 'warm' | 'cool'
  style?: CSSProperties
  className?: string
}) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        style={style}
        className={`w-full h-full object-cover block ${className}`}
      />
    )
  }
  return <StudioReferenceScene variant={variant} style={style} className={className} />
}

/**
 * Split-screen Before/After preview for Color Filters.
 */
export function FilterPreviewThumb({
  filterId,
  src,
  description,
}: {
  filterId: string
  src?: string
  description: string
}) {
  const gradingStyle = getFilterGradingStyle(filterId)
  return (
    <span className="effect-preview-thumb filter-preview-thumb" aria-hidden="true">
      {/* Left side (full canvas underneath): graded result */}
      <span className={`effect-preview-scene filter-preview-scene ${filterId}`}>
        <SceneMedia src={src} variant="warm" style={gradingStyle} />
      </span>
      {/* Right side (clipped): untouched original for clear A/B comparison */}
      <span className="filter-preview-before">
        <span className="effect-preview-scene">
          <SceneMedia src={src} variant="warm" />
        </span>
      </span>
      <span className={`effect-preview-overlay ${filterId}`} />
      <span className="effect-preview-description">{description}</span>
    </span>
  )
}

/**
 * Distinct per-effect preview thumbnail (works with real clip or StudioReferenceScene).
 */
export function EffectPreviewThumb({
  effectId,
  src,
  description,
}: {
  effectId: string
  src?: string
  description: string
}) {
  const effectStyle = getShaderEffectStyle(effectId)
  const isKeying = effectId === 'fx-chroma-key' || effectId === 'fx-luma-key'

  return (
    <span className="effect-preview-thumb effect-preview-thumb-image" aria-hidden="true">
      {isKeying ? (
        <span
          className="absolute inset-0 block"
          style={{
            backgroundImage:
              'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
            backgroundSize: '10px 10px',
            backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0px',
            backgroundColor: '#f8fafc',
          }}
        >
          {/* Keyed foreground subject over transparency checkerboard */}
          <svg viewBox="0 0 160 90" className="w-full h-full block">
            {effectId === 'fx-chroma-key' && (
              <rect x="0" y="0" width="52" height="90" fill="#16a34a" opacity="0.88" />
            )}
            <circle cx="88" cy="36" r="14" fill={effectId === 'fx-luma-key' ? '#0f172a' : '#f5c6a5'} />
            <path
              d="M62 84 C62 58 114 58 114 84 Z"
              fill={effectId === 'fx-luma-key' ? '#1e293b' : '#2563eb'}
            />
            {effectId === 'fx-chroma-key' && (
              <line x1="52" y1="0" x2="52" y2="90" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="3 2" />
            )}
          </svg>
        </span>
      ) : (
        <span className={`effect-preview-scene ${effectId}`}>
          <SceneMedia src={src} variant="warm" style={effectStyle} />
        </span>
      )}

      {/* Specific visual overlays so each shader effect is unmistakable */}
      {effectId === 'fx-zoom-blur' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'repeating-conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.22) 0deg 4deg, transparent 4deg 18deg)',
            maskImage: 'radial-gradient(circle, transparent 18%, black 76%)',
            WebkitMaskImage: 'radial-gradient(circle, transparent 18%, black 76%)',
          }}
        />
      )}

      {effectId === 'fx-motion-blur' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'repeating-linear-gradient(90deg, rgba(255,255,255,0.18) 0 14px, transparent 14px 28px)',
            mixBlendMode: 'overlay',
          }}
        />
      )}

      {effectId === 'fx-glow' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 68% 38%, rgba(255,250,210,0.82) 0%, rgba(251,191,36,0.34) 36%, transparent 72%)',
            mixBlendMode: 'screen',
          }}
        />
      )}

      {effectId === 'fx-chromatic-aberration' && (
        <>
          <span
            className="absolute inset-0 pointer-events-none"
            style={{
              boxShadow: 'inset 6px 0 0 rgba(255, 0, 80, 0.45), inset -6px 0 0 rgba(0, 220, 255, 0.48)',
              mixBlendMode: 'screen',
            }}
          />
          <span
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, rgba(255,0,70,0.28) 0%, transparent 22%, transparent 78%, rgba(0,210,255,0.3) 100%)',
              mixBlendMode: 'screen',
            }}
          />
        </>
      )}

      {effectId === 'fx-pixelate' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(15,23,42,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.28) 1px, transparent 1px)',
            backgroundSize: '9px 9px',
            backdropFilter: 'blur(0.6px)',
          }}
        />
      )}

      {effectId === 'fx-fisheye' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, transparent 50%, rgba(2,6,23,0.45) 78%, rgba(2,6,23,0.92) 100%)',
            boxShadow: 'inset 0 0 0 1.5px rgba(255,255,255,0.22)',
            borderRadius: '6px',
          }}
        />
      )}

      {effectId === 'fx-sharpen' && (
        <span
          className="absolute inset-0 pointer-events-none flex items-center justify-center"
        >
          <span className="w-6 h-6 rounded-full border border-white/65 shadow-[0_0_6px_rgba(0,0,0,0.6)]" />
        </span>
      )}

      {effectId === 'fx-swirl' && (
        <span
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'conic-gradient(from 30deg at 50% 50%, rgba(255,255,255,0.24), transparent 22%, rgba(56,189,248,0.24) 48%, transparent 72%, rgba(255,255,255,0.2))',
            mixBlendMode: 'screen',
          }}
        />
      )}

      <span className={`effect-preview-overlay ${effectId}`} />
      <span className="effect-preview-description">{description}</span>
    </span>
  )
}

/**
 * Resting mid-transition clip-path/transform so every transition card looks
 * visually distinct at a glance (warm Scene A → cool Scene B) AND animates on hover.
 */
function getTransitionRestingStyle(transId: string): CSSProperties {
  switch (transId) {
    case 'trans-cross-dissolve':
      return { clipPath: 'inset(0)', opacity: 0.52 }
    case 'trans-fade-black':
      return { clipPath: 'inset(0 0 0 50%)', opacity: 0.6 }
    case 'trans-fade-white':
      return { clipPath: 'inset(0 0 0 50%)', opacity: 0.7 }
    case 'trans-slide-left':
      return { clipPath: 'inset(0 0 0 42%)', opacity: 1 }
    case 'trans-slide-right':
      return { clipPath: 'inset(0 42% 0 0)', opacity: 1 }
    case 'trans-push-up':
      return { clipPath: 'inset(44% 0 0 0)', opacity: 1 }
    case 'trans-push-down':
      return { clipPath: 'inset(0 0 44% 0)', opacity: 1 }
    case 'trans-linear-wipe':
      return { clipPath: 'polygon(36% 0, 100% 0, 100% 100%, 56% 100%)', opacity: 1 }
    case 'trans-iris-circle':
      return { clipPath: 'circle(34% at 50% 50%)', opacity: 1 }
    case 'trans-clock-wipe':
      return { clipPath: 'polygon(50% 50%, 50% 0%, 100% 0%, 100% 68%)', opacity: 1 }
    case 'trans-zoom-in':
      return { clipPath: 'inset(14% 18% round 8px)', opacity: 0.96, boxShadow: '0 0 12px rgba(0,0,0,0.45)' }
    case 'trans-spin-rotate':
      return { clipPath: 'inset(12% 18% round 6px)', transform: 'rotate(-16deg)', opacity: 0.96 }
    case 'trans-glitch':
      return { clipPath: 'polygon(0 18%, 100% 18%, 100% 42%, 0 42%, 0 64%, 100% 64%, 100% 82%, 0 82%)', opacity: 0.96 }
    case 'trans-light-leak':
      return { clipPath: 'inset(0 0 0 48%)', opacity: 0.94 }
    default:
      return { clipPath: 'inset(0 0 0 50%)', opacity: 0.95 }
  }
}

export function TransitionPreviewThumb({
  transId,
  srcA,
  srcB,
  description,
}: {
  transId: string
  srcA?: string
  srcB?: string
  description: string
}) {
  const restingStyle = getTransitionRestingStyle(transId)

  return (
    <span className="transition-preview-thumb" data-transition={transId} aria-hidden="true">
      {/* Outgoing Scene A (Warm) */}
      <span className="effect-preview-scene transition-preview-old">
        <SceneMedia src={srcA} variant="warm" />
      </span>
      {/* Incoming Scene B (Cool) */}
      <span
        className={`effect-preview-scene transition-preview-new ${srcB ? '' : 'transition-preview-cool-b'}`}
        style={restingStyle}
      >
        <SceneMedia src={srcB} variant="cool" />
      </span>

      {/* Resting seam/flash accent for black, white, light-leak, iris, clock */}
      {transId === 'trans-fade-black' && (
        <span
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{ background: 'linear-gradient(90deg, transparent 15%, rgba(0,0,0,0.88) 50%, transparent 85%)' }}
        />
      )}
      {transId === 'trans-fade-white' && (
        <span
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{ background: 'linear-gradient(90deg, transparent 15%, rgba(255,255,255,0.92) 50%, transparent 85%)' }}
        />
      )}
      {transId === 'trans-light-leak' && (
        <span
          className="absolute inset-0 z-[2] pointer-events-none"
          style={{
            background:
              'linear-gradient(115deg, transparent 28%, rgba(251,146,60,0.78) 46%, rgba(254,240,138,0.85) 54%, transparent 72%)',
            mixBlendMode: 'screen',
          }}
        />
      )}

      <span className="transition-preview-flash" />
      <span className="effect-preview-description">{description}</span>
    </span>
  )
}
