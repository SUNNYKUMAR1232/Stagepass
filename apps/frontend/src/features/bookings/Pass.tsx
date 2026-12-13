import { TicketActions } from './TicketActions'
import React, { useEffect, useMemo, useRef } from 'react'
import { Calendar, MapPin } from 'lucide-react'
import { type Pass, CATEGORY_META, formatPrice, formatEventDate } from '../../domain'
import { useGsap } from '../../motion'
import { cn, Button, Badge, Card } from '../../ui'

export function ProceduralBarcode({ seed }: { seed: string }) {
  const bars = useMemo(() => {
    const str = String(seed || 'STG')
    const result = []
    for (let i = 0; i < 28; i++) {
      const code = str.charCodeAt(i % str.length) + i * 17
      result.push({ x: i * 4, w: code % 3 === 0 ? 2.5 : 1.3 })
    }
    return result
  }, [seed])

  return (
    <svg viewBox="0 0 112 28" className="h-7 w-28 text-zinc-800 dark:text-zinc-200" aria-hidden="true">
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y="0" width={b.w} height="28" fill="currentColor" rx="0.5" />
      ))}
    </svg>
  )
}

export function TicketStubCard({
  booking,
  canCancel,
  onCancel
}: {
  booking: Pass
  canCancel: boolean
  onCancel: () => void
}) {
  const { gsap } = useGsap()
  const cardRef = useRef<HTMLDivElement>(null)
  const stampRef = useRef<HTMLDivElement>(null)
  const prevStatusRef = useRef(booking.status)

  const ev = booking.eventSnapshot
  const meta = CATEGORY_META[ev.category] || CATEGORY_META.concert
  const dateInfo = formatEventDate(ev.dateTime)
  const isCancelled = booking.status === 'cancelled'

  useEffect(() => {
    const justCancelled = prevStatusRef.current !== 'cancelled' && booking.status === 'cancelled'
    prevStatusRef.current = booking.status

    if (!justCancelled || !gsap || !stampRef.current || !cardRef.current) return

    const ctx = gsap.context(() => {
      const tl = gsap.timeline()
      tl.fromTo(
        stampRef.current,
        { scale: 2.8, opacity: 0, rotation: -26 },
        { scale: 1, opacity: 1, rotation: -12, duration: 0.32, ease: 'expo.in' }
      ).to(cardRef.current, {
        keyframes: [
          { x: -3, y: 2, duration: 0.04 },
          { x: 3, y: -2, duration: 0.04 },
          { x: -2, y: 1, duration: 0.04 },
          { x: 0, y: 0, duration: 0.05 }
        ]
      })
    }, cardRef)

    return () => ctx.revert()
  }, [booking.status, gsap])

  return (
    <div ref={cardRef} className="js-ticket-stub">
      <Card
        className={cn(
          'relative overflow-hidden flex flex-col sm:flex-row transition-all duration-200',
          !isCancelled && 'hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md',
          isCancelled && 'border-red-400'
        )}
      >
        {!isCancelled && (
          <div className="pointer-events-none absolute inset-0 opacity-0 hover:opacity-100 transition-opacity duration-500 bg-gradient-to-tr from-transparent via-white/5 to-transparent" />
        )}

        {isCancelled && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span
              ref={stampRef}
              className="-rotate-12 border-2 border-red-500/70 bg-red-500/5 text-red-800 dark:text-red-300 px-4 py-1 text-xl font-mono font-black tracking-[0.25em] uppercase rounded shadow-sm"
            >
              CANCELLED
            </span>
          </div>
        )}

        <div className={cn('w-full h-1.5 sm:w-1.5 sm:h-auto shrink-0', meta.strip)} />

        <div className="flex-1 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Badge variant={meta.badge}>{meta.label}</Badge>
              <span className="text-[11px] font-mono text-zinc-500">{ev.eventCode}</span>
            </div>
            <Badge variant={isCancelled ? 'destructive' : 'success'}>
              {isCancelled ? 'Cancelled' : 'Confirmed'}
            </Badge>
          </div>

          <div>
            <h3 className="font-semibold text-base leading-snug">{ev.name}</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              {ev.venue}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              {dateInfo.full} &bull; {dateInfo.time}
            </p>
          </div>

          <TicketActions booking={booking} />
          <div className="flex items-center gap-6 pt-1 font-mono text-xs">
            <div>
              <span className="text-[10px] uppercase text-zinc-500 block">Admit</span>
              <span className="font-bold text-sm">{booking.tickets}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-zinc-500 block">Total Paid</span>
              <span className="font-bold text-sm tabular-nums">{formatPrice(booking.totalPrice)}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-zinc-500 block">Booking ID</span>
              <span className="font-semibold break-all">{booking.id.toUpperCase()}</span>
            </div>
          </div>
        </div>

        {/* Perforated Stub Right Panel */}
        <div className="sm:w-44 border-t sm:border-t-0 sm:border-l border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/60 p-4 flex flex-col items-center justify-between gap-3">
          <div className="text-center">
            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">
              DIGITAL PASS
            </span>
            <div className="mt-2">
              <ProceduralBarcode seed={`${booking.id}-${ev.eventCode}`} />
            </div>
          </div>

          {canCancel ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onCancel}
              className="w-full text-red-600 dark:text-red-400 hover:bg-red-500/10 border-red-500/30"
            >
              Cancel Pass
            </Button>
          ) : (
            <span className="text-center text-[10px] font-mono uppercase tracking-wider text-zinc-500 py-1">
              {isCancelled ? 'Seats Returned' : 'Event Started'}
            </span>
          )}
        </div>
      </Card>
    </div>
  )
}
