import React, { useLayoutEffect, useRef } from 'react'
import { gsap } from 'gsap'

function useLoaderMotion<T extends HTMLElement>(kind: 'wave' | 'cards', immediate = false) {
  const root = useRef<T>(null)
  useLayoutEffect(() => {
    const media = gsap.matchMedia(root)
    media.add('(prefers-reduced-motion: no-preference)', () => {
      if (kind === 'cards') {
        gsap.to('.stage-placeholder', {
          opacity: 0.58,
          duration: 0.8,
          ease: 'sine.inOut',
          stagger: { each: 0.12, repeat: -1, yoyo: true }
        })
        return
      }
      if (!immediate) gsap.from(root.current, { opacity: 0, delay: 0.15, duration: 0.15 })
      gsap.to('.stage-wave i', {
        scaleY: 0.28,
        duration: 0.42,
        ease: 'sine.inOut',
        stagger: { each: 0.09, repeat: -1, yoyo: true }
      })
    })
    return () => media.revert()
  }, [kind, immediate])
  return root
}

export function StagepassLoader({
  label,
  large = false,
  immediate = false
}: {
  label: string
  large?: boolean
  immediate?: boolean
}) {
  const root = useLoaderMotion<HTMLSpanElement>('wave', immediate)
  return (
    <span ref={root} role="status" className={large ? 'stage-load stage-load-large' : 'stage-load'}>
      <span aria-hidden="true" className="stage-wave">
        {[35, 68, 100, 68, 35].map((height, index) => (
          <i key={index} style={{ height: height + '%' }} />
        ))}
      </span>
      {label}
    </span>
  )
}

export function EventSkeletons() {
  const root = useLoaderMotion<HTMLDivElement>('cards')
  return (
    <div ref={root} role="status" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      <span className="sr-only">Loading events</span>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          aria-hidden="true"
          className="stage-placeholder rounded-2xl overflow-hidden border border-zinc-300 dark:border-white/10"
        >
          <div className="aspect-video bg-zinc-200 dark:bg-white/10" />
          <div className="p-5 space-y-4">
            <div className="h-5 w-2/3 rounded bg-zinc-300 dark:bg-white/15" />
            <div className="h-3 w-1/2 rounded bg-zinc-200 dark:bg-white/10" />
            <div className="h-3 w-1/3 rounded bg-zinc-200 dark:bg-white/10" />
          </div>
        </div>
      ))}
    </div>
  )
}
