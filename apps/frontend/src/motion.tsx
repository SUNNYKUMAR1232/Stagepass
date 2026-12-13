import { gsap as gsapInstance } from 'gsap'
import { useState, useEffect } from 'react'

export function useGsap() {
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReducedMotion(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches)
    mq.addEventListener?.('change', onChange)

    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  return { gsap: reducedMotion ? null : gsapInstance, reducedMotion }
}
