import React, { useLayoutEffect, useRef } from 'react'
import { useGsap } from '../../motion'

export function KpiCard({
  label,
  numericValue,
  prefix = '',
  icon: Icon
}: {
  label: string
  numericValue?: number
  prefix?: string
  icon: React.ElementType
}) {
  const { gsap } = useGsap()
  const number = useRef<HTMLSpanElement>(null)
  const last = useRef(0)
  const format = (value: number) =>
    prefix +
    value.toLocaleString('en-US', {
      minimumFractionDigits: prefix ? 2 : 0,
      maximumFractionDigits: prefix ? 2 : 0
    })
  useLayoutEffect(() => {
    const node = number.current
    if (!node || numericValue === undefined) return
    const counter = { value: last.current }
    last.current = numericValue
    if (!gsap) {
      node.textContent = format(numericValue)
      return
    }
    const tween = gsap.to(counter, {
      value: numericValue,
      duration: 0.65,
      ease: 'power3.out',
      onUpdate: () => {
        node.textContent = format(counter.value)
      }
    })
    return () => {
      tween.kill()
    }
  }, [gsap, numericValue, prefix])
  const value = numericValue === undefined ? '—' : format(numericValue)
  return (
    <div className="studio-stat">
      <div className="flex items-center justify-between gap-1 text-xs sm:text-sm font-medium">
        {label}
        <Icon size={17} aria-hidden="true" className="shrink-0" />
      </div>
      <span
        ref={number}
        aria-hidden="true"
        className="block mt-4 text-xl sm:text-3xl font-bold tracking-tight tabular-nums wrap-anywhere"
      >
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </div>
  )
}
