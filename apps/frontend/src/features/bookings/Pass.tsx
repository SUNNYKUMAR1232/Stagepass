import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { Calendar, MapPin, ChevronDown, CircleCheck, CircleX, Ticket } from 'lucide-react'
import { type Pass, CATEGORY_META, formatPrice, formatEventDate } from '../../domain'
import { useGsap } from '../../motion'
import { TicketActions } from './TicketActions'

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
  const [expanded, setExpanded] = useState(false)
  const receipt = useRef<HTMLDivElement>(null)
  const stamp = useRef<HTMLSpanElement>(null)
  const receiptId = useId()
  const ev = booking.eventSnapshot
  const date = formatEventDate(ev.dateTime)
  const cancelled = booking.status === 'cancelled'
  const previous = useRef(cancelled)

  useLayoutEffect(() => {
    const panel = receipt.current
    if (!panel || !gsap || !expanded) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panel,
        { height: 0, opacity: 0 },
        {
          height: 'auto',
          opacity: 1,
          duration: 0.32,
          ease: 'power3.out'
        }
      )
    }, panel)
    return () => ctx.revert()
  }, [expanded, gsap])

  useLayoutEffect(() => {
    const changed = cancelled !== previous.current
    previous.current = cancelled
    if (!gsap || !changed || !stamp.current) return
    const ink = stamp.current
    const press = gsap
      .timeline()
      .fromTo(
        ink,
        { scale: 2.1, rotation: -24, opacity: 0, y: -28 },
        { scale: 0.92, rotation: -11, opacity: 1, y: 2, duration: 0.24, ease: 'power3.in' }
      )
      .addLabel('impact')
      .to(ink, { scale: 1, y: 0, rotation: -12, duration: 0.36, ease: 'back.out(2.7)' })
      .fromTo(
        ink.querySelector('.stamp-echo'),
        { scale: 1, opacity: 0.8 },
        { scale: 1.35, opacity: 0, duration: 0.38, ease: 'power2.out' },
        'impact'
      )
    return () => {
      press.revert()
    }
  }, [cancelled, gsap])

  return (
    <article
      className="js-ticket-stub wallet-pass relative"
      data-category={ev.category}
      data-cancelled={cancelled}
    >
      {cancelled && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
        >
          <span ref={stamp} className="cancel-stamp">
            <span className="stamp-echo" />
            <span className="stamp-ink">CANCELLED</span>
          </span>
        </div>
      )}
      <div className="pass-date" aria-hidden="true">
        <span>{date.month}</span>
        <strong>{date.day}</strong>
        <Ticket size={24} className="mt-auto -rotate-12" />
      </div>
      <div className="min-w-0 p-4 sm:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs tracking-widest uppercase text-zinc-500">
            {CATEGORY_META[ev.category]?.label ?? ev.category}
          </span>
          <span role="status" className="pass-status">
            {cancelled ? (
              <>
                <CircleX size={14} /> Cancelled
              </>
            ) : (
              <>
                <CircleCheck size={14} /> Confirmed
              </>
            )}
          </span>
        </div>
        <div className="space-y-2">
          <h3 className="text-xl sm:text-2xl font-bold leading-tight tracking-tight">{ev.name}</h3>
          <p className="flex items-start gap-2 text-sm">
            <Calendar size={15} className="mt-0.5 shrink-0" />
            <time dateTime={ev.dateTime}>
              {date.full} · {date.time}
            </time>
          </p>
          <p className="flex items-start gap-2 text-sm text-zinc-500">
            <MapPin size={15} className="mt-0.5 shrink-0" />
            {ev.venue}
          </p>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {booking.tickets} {booking.tickets === 1 ? 'pass' : 'passes'}
          </span>
          <strong className="text-base tabular-nums">{formatPrice(booking.totalPrice)} total</strong>
        </div>
        <TicketActions booking={booking} />
        <div className="border-t border-dashed border-zinc-300 dark:border-white/20">
          <div className="flex flex-wrap items-center justify-between gap-x-3 pt-2 text-sm">
            <button
              className="inline-flex items-center gap-1 py-2 font-medium cursor-pointer hover:underline"
              aria-controls={receiptId}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              Booking details <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
            </button>
            {canCancel ? (
              <button
                className="text-red-700 dark:text-red-300 cursor-pointer py-2 hover:underline"
                onClick={onCancel}
              >
                Cancel Pass
              </button>
            ) : (
              <span className="text-xs text-zinc-500">{cancelled ? 'Seats Returned' : 'Event Started'}</span>
            )}
          </div>
          <div id={receiptId} ref={receipt} hidden={!expanded} className="overflow-hidden">
            <dl className="mt-2 rounded-xl bg-black/5 dark:bg-white/5 p-4 text-xs">
              <dt className="text-zinc-500">Booking ID</dt>
              <dd className="mt-1 font-mono select-all">{booking.id}</dd>
              <dt className="mt-3 text-zinc-500">Event code</dt>
              <dd className="mt-1 font-mono select-all">{ev.eventCode}</dd>
            </dl>
          </div>
        </div>
      </div>
    </article>
  )
}
