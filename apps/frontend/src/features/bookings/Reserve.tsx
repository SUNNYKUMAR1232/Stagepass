import type { Outcome } from '../../provider'
import type { Show } from '../../domain'
import React, { useState, useEffect, useRef } from 'react'
import { Ticket, MapPin, Plus, Minus } from 'lucide-react'
import { CATEGORY_META, formatPrice, formatEventDate } from '../../domain'
import { useGsap } from '../../motion'
import { cn, Button, Separator, Dialog } from '../../ui'

export function BookingModal({
  event,
  onClose,
  onConfirm
}: {
  event: Show | null
  onClose: () => void
  onConfirm: (id: string, tickets: number) => Promise<Outcome>
}) {
  const { gsap } = useGsap()
  const [tickets, setTickets] = useState(1)
  const [animatedTotal, setAnimatedTotal] = useState(event?.ticketPrice || 0)
  const [error, setError] = useState('')
  const dotsRef = useRef<HTMLDivElement>(null)
  const prevTotalRef = useRef(event?.ticketPrice || 0)

  useEffect(() => {
    setTickets(1)
    setError('')
    const initial = event?.ticketPrice || 0
    setAnimatedTotal(initial)
    prevTotalRef.current = initial
  }, [event?.id])

  useEffect(() => {
    if (!event) return
    const targetTotal = event.ticketPrice * tickets

    if (!gsap) {
      setAnimatedTotal(targetTotal)
      prevTotalRef.current = targetTotal
      return
    }

    const priceProxy = { val: prevTotalRef.current }
    const priceTween = gsap.to(priceProxy, {
      val: targetTotal,
      duration: 0.35,
      ease: 'power2.out',
      onUpdate: () => setAnimatedTotal(Math.round(priceProxy.val * 100) / 100),
      onComplete: () => {
        prevTotalRef.current = targetTotal
      }
    })

    const ctx = gsap.context(() => {
      const targetDot = dotsRef.current?.querySelector(`[data-seat-idx="${tickets - 1}"]`)
      if (targetDot) {
        gsap.fromTo(targetDot, { scale: 1.55 }, { scale: 1.1, duration: 0.45, ease: 'elastic.out(1, 0.5)' })
      }
    }, dotsRef)

    return () => {
      priceTween.kill()
      ctx.revert()
    }
  }, [tickets, event, gsap])

  if (!event) return null
  const meta = CATEGORY_META[event.category] || CATEGORY_META.concert
  const dateInfo = formatEventDate(event.dateTime)
  const previewDots = Math.min(event.seatsAvailable, 24)

  const handleSubmit = async () => {
    const res = await onConfirm(event.id, tickets)
    if (res && !res.ok) setError(res.error)
  }

  return (
    <Dialog
      open={Boolean(event)}
      onClose={onClose}
      title={event.name}
      description={`${event.eventCode} • ${dateInfo.full} at ${dateInfo.time}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit}>
            <Ticket className="h-4 w-4" />
            Confirm &bull; {formatPrice(event.ticketPrice * tickets)}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3 text-xs text-zinc-600 dark:text-zinc-400 flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 shrink-0" />
          <span>{event.venue}</span>
        </div>

        <div ref={dotsRef} className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono uppercase text-zinc-500">Live Seat Preview</span>
            <span className="font-mono text-zinc-500 tabular-nums">
              Claiming <strong className="text-zinc-950 dark:text-zinc-50">{tickets}</strong> of{' '}
              {event.seatsAvailable}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: previewDots }, (_, i) => {
              const claimed = i < tickets
              return (
                <span
                  key={i}
                  data-seat-idx={i}
                  className={cn(
                    'h-3 w-3 rounded-full transition-colors duration-200',
                    claimed
                      ? cn(meta.dot, 'scale-110 ring-2 ring-offset-1 ring-zinc-400 dark:ring-offset-zinc-950')
                      : 'bg-zinc-200 dark:bg-zinc-800'
                  )}
                />
              )
            })}
            {event.seatsAvailable > previewDots && (
              <span className="text-[10px] font-mono text-zinc-500 self-center ml-1">
                +{event.seatsAvailable - previewDots} more
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 p-3">
          <span className="text-sm font-medium">Number of Passes</span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setError('')
                setTickets((t) => Math.max(1, t - 1))
              }}
              aria-label="Remove one pass"
              disabled={tickets <= 1}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <span className="w-8 text-center font-mono font-bold tabular-nums">{tickets}</span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => {
                setError('')
                setTickets((t) => Math.min(event.seatsAvailable, t + 1))
              }}
              aria-label="Add one pass"
              disabled={tickets >= event.seatsAvailable}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <Separator />

        <div className="flex items-baseline justify-between">
          <span className="text-sm text-zinc-500">
            {formatPrice(event.ticketPrice)} &times; {tickets} pass{tickets > 1 ? 'es' : ''}
          </span>
          <span className="text-2xl font-bold font-mono tabular-nums">{formatPrice(animatedTotal)}</span>
        </div>
      </div>
    </Dialog>
  )
}
