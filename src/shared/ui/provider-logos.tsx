import type { SVGProps } from 'react'
import type { ProviderKind } from '../../features/editor/services/ai-provider-registry'

interface ProviderLogoProps extends SVGProps<SVGSVGElement> {
  kind: ProviderKind
  size?: number
}

/**
 * Clean, lightweight SVGL-style brand marks for AI providers.
 * Rendered inline so they work 100% offline in Tauri & Web and adapt to Light/Dark themes.
 */
export function ProviderLogo({ kind, size = 16, className = '', ...props }: ProviderLogoProps) {
  const shared = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    'aria-hidden': true as const,
    className: `shrink-0 ${className}`.trim(),
    ...props,
  }

  switch (kind) {
    case 'openai':
      return (
        <svg {...shared} fill="currentColor">
          <path d="M22.28 9.82a5.98 5.98 0 0 0-.52-4.91 6.05 6.05 0 0 0-6.51-2.9A6.07 6.07 0 0 0 4.98 4.18a5.98 5.98 0 0 0-4 2.9 6.05 6.05 0 0 0 .74 7.1 5.98 5.98 0 0 0 .51 4.91 6.05 6.05 0 0 0 6.51 2.9 5.98 5.98 0 0 0 4.5 2.01 6.06 6.06 0 0 0 5.77-4.21 5.99 5.99 0 0 0 4-2.9 6.06 6.06 0 0 0-.73-7.07Zm-9.02 12.61a4.48 4.48 0 0 1-2.88-1.04l.14-.08 4.78-2.76a.8.8 0 0 0 .39-.68v-6.74l2.02 1.17a.07.07 0 0 1 .04.05v5.58a4.5 4.5 0 0 1-4.49 4.5Zm-9.66-4.13a4.47 4.47 0 0 1-.54-3.01l.14.09 4.78 2.75a.77.77 0 0 0 .78 0l5.84-3.37v2.33a.08.08 0 0 1-.03.06l-4.84 2.79a4.5 4.5 0 0 1-6.13-1.64ZM2.34 7.9a4.49 4.49 0 0 1 2.37-1.97V11.6a.77.77 0 0 0 .39.68l5.81 3.35-2.02 1.17a.08.08 0 0 1-.07 0l-4.83-2.79A4.5 4.5 0 0 1 2.34 7.9Zm16.6 3.86-5.84-3.37 2.02-1.16a.08.08 0 0 1 .07 0l4.83 2.79a4.49 4.49 0 0 1-.68 8.1v-5.68a.79.79 0 0 0-.4-.68Zm2.01-3.02-.14-.09-4.77-2.78a.78.78 0 0 0-.79 0L9.41 9.23V6.9a.07.07 0 0 1 .03-.06l4.83-2.79a4.5 4.5 0 0 1 6.68 4.69ZM8.31 12.86l-2.02-1.16a.08.08 0 0 1-.04-.06V6.07a4.5 4.5 0 0 1 7.38-3.45l-.14.08-4.78 2.76a.8.8 0 0 0-.39.68l-.01 6.72Zm1.1-2.36 2.6-1.5 2.6 1.5v3l-2.6 1.5-2.6-1.5v-3Z" />
        </svg>
      )

    case 'gemini':
      return (
        <svg {...shared}>
          <defs>
            <linearGradient id="svgl-gemini" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="50%" stopColor="#9B72CB" />
              <stop offset="100%" stopColor="#D96570" />
            </linearGradient>
          </defs>
          <path
            fill="url(#svgl-gemini)"
            d="M12 2c.6 5.2 4.8 9.4 10 10-5.2.6-9.4 4.8-10 10-.6-5.2-4.8-9.4-10-10 5.2-.6 9.4-4.8 10-10Z"
          />
        </svg>
      )

    case 'veo':
      return (
        <svg {...shared}>
          <defs>
            <linearGradient id="svgl-veo" x1="2" y1="4" x2="22" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="55%" stopColor="#34A853" />
              <stop offset="100%" stopColor="#FBBC05" />
            </linearGradient>
          </defs>
          <rect x="2" y="4" width="20" height="16" rx="4.5" fill="url(#svgl-veo)" />
          <path d="M10 8.8 15.8 12 10 15.2V8.8Z" fill="#ffffff" />
        </svg>
      )

    case 'anthropic':
      return (
        <svg {...shared} fill="#D97757">
          <path d="M13.83 4h2.85l5.32 16h-2.9l-1.08-3.46h-4.78L12.15 20H9.3l4.53-16Zm1.42 4.1-1.64 5.3h3.28l-1.64-5.3ZM6.55 4h2.75l4.2 16h-2.8L6.55 4Z" />
        </svg>
      )

    case 'elevenlabs':
      return (
        <svg {...shared} fill="currentColor">
          <rect x="7.5" y="4" width="3.2" height="16" rx="1" />
          <rect x="13.3" y="4" width="3.2" height="16" rx="1" />
        </svg>
      )

    case 'fal':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#7C3AED" />
          <path
            d="M12 6.5a5.5 5.5 0 1 0 5.5 5.5h-3.1a2.4 2.4 0 1 1-2.4-2.4V6.5Z"
            fill="#ffffff"
          />
          <circle cx="15.8" cy="8.2" r="1.6" fill="#C4B5FD" />
        </svg>
      )

    case 'pollinations':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#10B981" />
          <circle cx="12" cy="12" r="3" fill="#FEF08A" />
          <circle cx="12" cy="6.8" r="2" fill="#ffffff" />
          <circle cx="12" cy="17.2" r="2" fill="#ffffff" />
          <circle cx="6.8" cy="12" r="2" fill="#ffffff" />
          <circle cx="17.2" cy="12" r="2" fill="#ffffff" />
        </svg>
      )

    case 'cloudflare':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#F38020" />
          <path
            d="M16.5 14.8H8.2a2.7 2.7 0 0 1-.3-5.4 4.1 4.1 0 0 1 7.8-1 2.8 2.8 0 0 1 .8 6.4Z"
            fill="#ffffff"
          />
        </svg>
      )

    case 'huggingface':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9.5" fill="#FFD21E" />
          <circle cx="9" cy="10.2" r="1.2" fill="#1F2937" />
          <circle cx="15" cy="10.2" r="1.2" fill="#1F2937" />
          <path d="M8.5 14.2c1 1.6 2.2 2.2 3.5 2.2s2.5-.6 3.5-2.2" stroke="#1F2937" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )

    case 'runway':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#10B981" />
          <path
            d="M7.5 16.5V7.5h5.1c1.9 0 3.2 1.1 3.2 2.8 0 1.3-.7 2.2-1.9 2.6l2.3 3.6h-2.5l-2-3.2H9.8v3.2H7.5Zm2.3-5.1h2.5c.8 0 1.3-.4 1.3-1.1s-.5-1.1-1.3-1.1H9.8v2.2Z"
            fill="#ffffff"
          />
        </svg>
      )

    case 'groq':
      return (
        <svg {...shared}>
          <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#F55036" />
          <path
            d="M12 7a5 5 0 1 0 4.6 6.95H12v-2.1h7v.65A7 7 0 1 1 12 5a6.9 6.9 0 0 1 4.9 2l-1.5 1.5A4.9 4.9 0 0 0 12 7Z"
            fill="#ffffff"
          />
        </svg>
      )

    case 'mistral':
      return (
        <svg {...shared}>
          <rect x="3" y="4" width="3.6" height="3.6" fill="#FFD800" />
          <rect x="17.4" y="4" width="3.6" height="3.6" fill="#FFD800" />
          <rect x="3" y="7.6" width="7.2" height="3.6" fill="#FFAF00" />
          <rect x="13.8" y="7.6" width="7.2" height="3.6" fill="#FFAF00" />
          <rect x="3" y="11.2" width="18" height="3.6" fill="#FF8205" />
          <rect x="3" y="14.8" width="3.6" height="3.6" fill="#FA500F" />
          <rect x="10.2" y="14.8" width="3.6" height="3.6" fill="#FA500F" />
          <rect x="17.4" y="14.8" width="3.6" height="3.6" fill="#FA500F" />
        </svg>
      )

    case 'deepseek':
      return (
        <svg {...shared}>
          <circle cx="12" cy="12" r="9.5" fill="#4D6BFE" />
          <path
            d="M7 13.5c1.6-3.2 4.4-4.7 7.6-4.1 1.6.3 2.7 1.3 2.4 2.4-.3 1.2-1.9 1.6-3.4 1.3-1-.2-1.8-.8-2.8-.6-1.2.2-1.9 1.5-2.5 2.5-.6-.2-1-.8-1.3-1.5Z"
            fill="#ffffff"
          />
          <circle cx="14.5" cy="11.2" r="0.9" fill="#4D6BFE" />
        </svg>
      )

    case 'openrouter':
      return (
        <svg {...shared} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6" cy="12" r="2.2" fill="currentColor" stroke="none" />
          <circle cx="18" cy="6.5" r="2.2" fill="currentColor" stroke="none" />
          <circle cx="18" cy="17.5" r="2.2" fill="currentColor" stroke="none" />
          <path d="M8.2 12H12l3.8-4.5M12 12l3.8 4.5" />
        </svg>
      )

    case 'video_local':
      return (
        <svg {...shared}>
          <rect x="2.5" y="4" width="19" height="16" rx="4" fill="#0EA5E9" />
          <path d="M9.5 8.8 15.5 12l-6 3.2V8.8Z" fill="#ffffff" />
          <circle cx="18" cy="7.5" r="1.5" fill="#BAE6FD" />
        </svg>
      )

    case 'compatible':
    default:
      return (
        <svg {...shared} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="3.5" />
          <rect x="8.5" y="8.5" width="7" height="7" rx="1.2" fill="currentColor" stroke="none" />
          <path d="M9 1.8V4M15 1.8V4M9 20v2.2M15 20v2.2M1.8 9H4M1.8 15H4M20 9h2.2M20 15h2.2" />
        </svg>
      )
  }
}
