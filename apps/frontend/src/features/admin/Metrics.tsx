import React, { useState, useEffect } from 'react'
import { useGsap } from '../../motion'
import { Card, CardContent } from '../../ui'

export function KpiCard({
  label,
  value = null,
  numericValue,
  prefix = '',
  icon: Icon
}: {
  label: string
  value?: React.ReactNode
  numericValue?: number
  prefix?: string
  icon: React.ElementType
}) {
  const { gsap } = useGsap()
  const [displayNum, setDisplayNum] = useState(numericValue ?? 0)

  useEffect(() => {
    if (typeof numericValue !== 'number') return
    if (!gsap) {
      setDisplayNum(numericValue)
      return
    }
    const obj = { val: 0 }
    const tween = gsap.to(obj, {
      val: numericValue,
      duration: 0.9,
      ease: 'power2.out',
      onUpdate: () => setDisplayNum(Math.round(obj.val * 100) / 100)
    })
    return () => {
      tween.kill()
    }
  }, [numericValue, gsap])

  const renderedValue = typeof numericValue === 'number' ? `${prefix}${displayNum.toLocaleString()}` : value

  return (
    <Card>
      <CardContent className="p-5 flex items-center justify-between">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-zinc-500">{label}</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">{renderedValue}</p>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
          <Icon className="h-4 w-4" />
        </div>
      </CardContent>
    </Card>
  )
}

// ============================================================================
// MODALS (Booking with Seat-Cluster Dots, Auth, Admin CRUD, Add Seats)
// ============================================================================
