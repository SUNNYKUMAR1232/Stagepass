import React, { useLayoutEffect, useRef, useState } from 'react'
import { useGsap } from '../../motion'
import { Card } from '../../ui'

type Day = { day: string; grossMinor: string; bookings: number; tickets: number; cancelled: number }
type RankedEvent = { name: string; code: string; grossMinor: string }
const dollars = (cents: bigint) =>
  '$' + (cents / 100n).toLocaleString('en-US') + '.' + String(cents % 100n).padStart(2, '0')
const label = (day: string) =>
  new Date(day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  })

export function FinancialOverview({ daily, topEvents }: { daily: Day[]; topEvents: RankedEvent[] }) {
  const [range, setRange] = useState(7)
  const [selected, setSelected] = useState('')
  const days = daily.slice(-range)
  const active = days.find((item) => item.day === selected) ?? days.at(-1)
  const total = days.reduce((sum, item) => sum + BigInt(item.grossMinor), 0n)
  const bookings = days.reduce((sum, item) => sum + item.bookings, 0)
  const tickets = days.reduce((sum, item) => sum + item.tickets, 0)
  const cancelled = days.reduce((sum, item) => sum + item.cancelled, 0)
  const max = Math.max(1, ...days.map((item) => Number(item.grossMinor)))
  const leader = Math.max(1, ...topEvents.map((item) => Number(item.grossMinor)))
  const { gsap } = useGsap()
  const graph = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!gsap || !graph.current) return
    const ctx = gsap.context(() => {
      gsap.from('.day-bar', {
        scaleY: 0,
        transformOrigin: 'bottom',
        duration: 0.45,
        stagger: { amount: 0.24 },
        ease: 'power3.out'
      })
    }, graph)
    return () => ctx.revert()
  }, [gsap, range, daily])

  const stats = [
    ['Tickets', tickets.toLocaleString()],
    ['Bookings', bookings.toLocaleString()],
    ['Avg. booking', bookings ? dollars((total + BigInt(Math.floor(bookings / 2))) / BigInt(bookings)) : '—'],
    [
      'Cancellation rate',
      bookings + cancelled ? ((100 * cancelled) / (bookings + cancelled)).toFixed(1) + '%' : '—'
    ]
  ]
  return (
    <section aria-label="Financial overview" className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
      <Card className="min-w-0 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Confirmed booking value</h2>
          <div className="flex gap-1">
            {[7, 30].map((n) => (
              <button
                key={n}
                aria-pressed={range === n}
                onClick={() => {
                  setRange(n)
                  setSelected('')
                }}
                className="rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer aria-pressed:bg-[#d8ff3e] aria-pressed:text-zinc-950"
              >
                {n} days
              </button>
            ))}
          </div>
        </div>
        <p className="text-3xl font-bold mt-2 tracking-tight wrap-anywhere">{dollars(total)}</p>
        {active && (
          <>
            <p className="mt-3 text-xs text-zinc-500 tabular-nums" aria-live="polite">
              {label(active.day)} · {dollars(BigInt(active.grossMinor))} · {active.bookings} bookings
            </p>
            <div
              ref={graph}
              className="daily-graph"
              role="group"
              aria-label="Daily confirmed booking value in USD"
            >
              {days.map((item) => (
                <button
                  key={item.day}
                  aria-pressed={item.day === active.day}
                  aria-label={label(item.day) + ', ' + dollars(BigInt(item.grossMinor))}
                  onFocus={() => setSelected(item.day)}
                  onMouseEnter={() => setSelected(item.day)}
                  onClick={() => setSelected(item.day)}
                >
                  <span className="day-bar" style={{ height: (Number(item.grossMinor) / max) * 100 + '%' }} />
                </button>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-xs text-zinc-500">
              <span>{label(days[0].day)}</span>
              <span>Booking date · UTC</span>
              <span>{label(days.at(-1)!.day)}</span>
            </div>
          </>
        )}
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-zinc-300 dark:border-white/10 mt-5 pt-4">
          {stats.map(([name, value]) => (
            <div key={name}>
              <dt className="text-xs text-zinc-500">{name}</dt>
              <dd className="font-semibold mt-1 wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card className="min-w-0 p-4 sm:p-6">
        <h2 className="font-semibold">Top events</h2>
        <p className="mt-1 text-xs text-zinc-500">All-time confirmed booking value</p>
        <ol className="mt-5 space-y-5">
          {topEvents.map((item) => (
            <li key={item.code}>
              <div className="flex justify-between gap-2 text-sm font-medium">
                <span className="truncate" title={item.name + ' · ' + item.code}>
                  {item.name}
                </span>
                <span className="tabular-nums wrap-anywhere">{dollars(BigInt(item.grossMinor))}</span>
              </div>
              <div className="mt-2 h-2 bg-zinc-200 dark:bg-white/10 rounded-full">
                <div
                  className="h-full bg-violet-500 dark:bg-violet-400 rounded-full"
                  style={{ width: (Number(item.grossMinor) / leader) * 100 + '%' }}
                />
              </div>
            </li>
          ))}
        </ol>
        {!topEvents.length && (
          <p className="py-10 text-center text-sm text-zinc-500">No confirmed bookings yet.</p>
        )}
      </Card>
    </section>
  )
}
