import type * as React from 'react'
import { t } from '../i18n/locale'
import { cn } from '../lib/utils'
import { Marker, MarkerContent, MarkerIcon } from './marker'
import { Spinner } from './spinner'

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-md bg-muted/75', className)}
      {...props}
    />
  )
}

/**
 * Full-workspace NLE boot skeleton shown while the editor chunk loads,
 * matching the real Light/Dark Sparta Video layout with zero jarring flash.
 */
export function EditorBootSkeleton({ label }: { label?: string }) {
  const statusLabel = label ?? t('Preparando estudio de Sparta Video…', 'Preparing Sparta Video studio…')
  return (
    <div
      className="flex h-screen w-full flex-col gap-2 bg-background p-2 text-foreground select-none"
      role="status"
      aria-live="polite"
      aria-label={statusLabel}
    >
      {/* Top titlebar skeleton */}
      <div className="flex h-10 shrink-0 items-center justify-between rounded-xl border border-border bg-card px-3">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-5 w-14 rounded-md" />
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-4 w-12" />
        </div>
        <Skeleton className="h-4 w-32" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-6 rounded-md" />
          <Skeleton className="size-6 rounded-md" />
          <Skeleton className="h-7 w-20 rounded-lg" />
        </div>
      </div>

      {/* Main 3-column NLE studio skeleton */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-2">
        {/* Left media library */}
        <div className="col-span-3 hidden flex-col gap-2.5 rounded-xl border border-border bg-card p-3 md:flex">
          <div className="grid grid-cols-4 gap-1.5">
            <Skeleton className="h-9 rounded-lg" />
            <Skeleton className="h-9 rounded-lg" />
            <Skeleton className="h-9 rounded-lg" />
            <Skeleton className="h-9 rounded-lg" />
          </div>
          <Skeleton className="h-8 w-full rounded-lg" />
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Skeleton className="aspect-video rounded-lg" />
            <Skeleton className="aspect-video rounded-lg" />
            <Skeleton className="aspect-video rounded-lg" />
            <Skeleton className="aspect-video rounded-lg" />
          </div>
        </div>

        {/* Center program monitor with crisp status marker */}
        <div className="col-span-12 flex flex-col items-center justify-center rounded-xl border border-border bg-card p-4 md:col-span-6">
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-lg bg-secondary/45">
            <Marker className="rounded-xl border border-border bg-card px-4 py-2.5 shadow-sm">
              <MarkerIcon className="size-6 rounded-full">
                <Spinner className="size-4" />
              </MarkerIcon>
              <MarkerContent className="text-xs font-medium text-foreground shimmer">
                {statusLabel}
              </MarkerContent>
            </Marker>
          </div>
        </div>

        {/* Right inspector / AI assistant */}
        <div className="col-span-3 hidden flex-col gap-2.5 rounded-xl border border-border bg-card p-3 md:flex">
          <div className="flex items-center gap-2">
            <Skeleton className="size-6 rounded-md" />
            <Skeleton className="h-4 flex-1" />
          </div>
          <Skeleton className="h-16 w-full rounded-lg" />
          <Skeleton className="h-24 w-full rounded-lg" />
          <Skeleton className="mt-auto h-20 w-full rounded-xl" />
        </div>
      </div>

      {/* Bottom timeline skeleton */}
      <div className="flex h-40 shrink-0 flex-col gap-2 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-24" />
          <div className="flex gap-1.5">
            <Skeleton className="size-6 rounded-md" />
            <Skeleton className="size-6 rounded-md" />
            <Skeleton className="size-6 rounded-md" />
          </div>
          <Skeleton className="h-4 w-28" />
        </div>
        <Skeleton className="h-7 w-full rounded-md" />
        <Skeleton className="h-7 w-4/5 rounded-md" />
        <Skeleton className="h-7 w-2/3 rounded-md" />
      </div>
    </div>
  )
}
