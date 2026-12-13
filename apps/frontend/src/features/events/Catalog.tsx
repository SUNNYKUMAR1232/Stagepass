import React, { useState, useEffect } from 'react'
import {
  Ticket,
  Calendar,
  MapPin,
  Search,
  Pause,
  Play,
  Flame,
  ArrowRight,
  SlidersHorizontal,
  Clock
} from 'lucide-react'
import {
  type Show,
  CATEGORY_META,
  formatPrice,
  isEventPast,
  isEventSoldOut,
  canBookEvent,
  formatEventDate
} from '../../domain'
import { cn, Button, Badge, Card, Input, Label, Progress } from '../../ui'

export function FeaturedHero({
  events,
  onBook,
  suspended
}: {
  events: Show[]
  onBook: (event: Show) => void
  suspended: boolean
}) {
  const [selected, select] = useState<string>()
  const [paused, pause] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [hover, setHover] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const index = Math.max(
    0,
    events.findIndex((item) => item.id === selected)
  )
  const event = events[index]
  const multiple = events.length > 1
  const playing = multiple && !paused && !hover && !hidden && !suspended
  const next = events[(index + 1) % events.length]?.id

  useEffect(() => {
    const visibility = () => setHidden(document.hidden)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const reduce = () => {
      if (motion.matches) pause(true)
    }
    document.addEventListener('visibilitychange', visibility)
    motion.addEventListener('change', reduce)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', reduce)
    }
  }, [])

  if (!event) return null
  const date = formatEventDate(event.dateTime)
  return (
    <section
      aria-label="Event highlights"
      aria-roledescription={multiple ? 'carousel' : undefined}
      className="spotlight"
      data-playing={playing}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) pause(true)
      }}
    >
      <div className="spot-art" key={event.id}>
        <EventCardMedia event={event} />
      </div>
      {multiple && (
        <div className="spot-controls">
          <button aria-label={paused ? 'Play slideshow' : 'Pause slideshow'} onClick={() => pause(!paused)}>
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <span className="font-mono text-xs tabular-nums px-2">
            {index + 1} / {events.length}
          </span>
        </div>
      )}
      <div className="spot-copy">
        <div aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
          <div key={event.id} className="spot-details">
            <p className="flex items-center gap-3 uppercase font-mono text-xs tracking-widest text-[#d8ff3e]">
              <span className="h-px w-8 bg-current" />
              {event.featured ? 'Featured' : 'Spotlight'} · {CATEGORY_META[event.category]?.label}
            </p>
            <h1 title={event.name}>{event.name}</h1>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-zinc-200">
              <span className="flex items-center gap-2">
                <Calendar size={16} />
                {date.full} · {date.time}
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <MapPin size={16} className="shrink-0" />
                <span className="truncate">{event.venue}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Button
            size="lg"
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            disabled={!canBookEvent(event)}
            onClick={() => onBook(event)}
          >
            {canBookEvent(event) ? (
              <>
                Reserve Pass · {formatPrice(event.ticketPrice)} <ArrowRight size={16} />
              </>
            ) : (
              'Sold Out'
            )}
          </Button>
          <span className="text-xs text-zinc-300">{event.seatsAvailable} seats left</span>
        </div>
      </div>
      {multiple && (
        <div aria-hidden="true" className="absolute bottom-0 flex w-full gap-1">
          {events.map((item, i) => (
            <span key={item.id} className="h-1 flex-1 bg-white/20">
              {i === index && <span className="spot-timer" onAnimationEnd={() => select(next)} />}
            </span>
          ))}
        </div>
      )}
    </section>
  )
}

export function FilterDock({
  filters,
  onChange,
  onReset,
  maxAvailablePrice,
  resultCount
}: {
  filters: import('./search').Filters & { maxPrice: number }
  onChange: (filters: import('./search').Filters) => void
  onReset: () => void
  maxAvailablePrice: number
  resultCount: number
}) {
  const [expanded, setExpanded] = useState(false)
  const count =
    Number(Boolean(filters.dateFrom || filters.dateTo)) + Number(filters.maxPrice < maxAvailablePrice)
  const categories = [
    { id: 'all', label: 'All Events' },
    { id: 'concert', label: 'Concert' },
    { id: 'conference', label: 'Conference' },
    { id: 'sports', label: 'Sports' },
    { id: 'theatre', label: 'Theatre' }
  ]

  const hasActiveFilters =
    Boolean(filters.query) ||
    filters.category !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    filters.maxPrice < maxAvailablePrice

  return (
    <section aria-label="Find events" className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 size-4 text-zinc-500" />
          <Input
            type="search"
            aria-label="Search events"
            value={filters.query}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            placeholder="Search by event or venue"
            className="h-11! rounded-xl! pl-11! dark:bg-white/5!"
          />
        </div>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="event-options"
          onClick={() => setExpanded(!expanded)}
          className="flex h-11 items-center gap-2 rounded-xl border border-zinc-300 dark:border-white/15 px-4 text-sm font-medium cursor-pointer aria-expanded:bg-zinc-200 dark:aria-expanded:bg-white/10"
        >
          <SlidersHorizontal size={16} /> Filters{count > 0 && ` (${count})`}
        </button>
      </div>
      <div className="flex items-center flex-wrap gap-x-5 border-b border-zinc-300 dark:border-white/10">
        {categories.map((cat) => {
          const active = filters.category === cat.id
          return (
            <button
              key={cat.id}
              aria-pressed={active}
              type="button"
              onClick={() => onChange({ ...filters, category: cat.id })}
              className={cn(
                'border-b-2 py-2.5 text-sm font-medium cursor-pointer',
                active
                  ? 'border-black dark:border-[#d8ff3e] dark:text-[#d8ff3e]'
                  : 'border-transparent text-zinc-500 hover:border-zinc-400'
              )}
            >
              {cat.label}
            </button>
          )
        })}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onReset}
            className="ml-auto py-2 text-sm underline underline-offset-4 cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>
      <div
        id="event-options"
        hidden={!expanded}
        className="grid sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end dark:scheme-dark"
      >
        <div className="lg:col-span-3 space-y-1">
          <Label htmlFor="field-from-date">From Date</Label>
          <Input
            id="field-from-date"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
          />
        </div>

        <div className="lg:col-span-3 space-y-1">
          <Label htmlFor="field-to-date">To Date</Label>
          <Input
            id="field-to-date"
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="field-max-ticket-price">Max Ticket Price</Label>
            <span className="font-mono font-semibold tabular-nums">{formatPrice(filters.maxPrice)}</span>
          </div>
          <input
            id="field-max-ticket-price"
            type="range"
            min={0}
            max={maxAvailablePrice}
            step={0.01}
            value={filters.maxPrice}
            onChange={(e) => onChange({ ...filters, maxPrice: Number(e.target.value) })}
            className="w-full accent-zinc-900 dark:accent-[#d8ff3e] cursor-pointer"
          />
        </div>

        <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
          <span className="text-xs font-mono text-zinc-500">{resultCount} shown</span>
        </div>
      </div>
    </section>
  )
}

/**
 * Self-contained 16:9 atmospheric stage artwork per category (with optional imageUrl support).
 * Guarantees zero broken images while delivering a concert-poster visual header.
 */
export function EventCardMedia({ event }: { event: Show & { imageUrl?: string | null } }) {
  const uid = React.useId()
  const [imgFailed, setImgFailed] = useState(false)

  if (event.imageUrl && !imgFailed) {
    return (
      <img
        src={event.imageUrl}
        decoding="async"
        alt={event.name}
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
      />
    )
  }

  if (event.category === 'conference') {
    return (
      <svg
        viewBox="0 0 400 225"
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#050B18" />
            <stop offset="55%" stopColor="#0C2446" />
            <stop offset="100%" stopColor="#071324" />
          </linearGradient>
          <linearGradient id={`${uid}-screen`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="50%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#0EA5E9" />
          </linearGradient>
          <radialGradient id={`${uid}-glow`} cx="50%" cy="42%" r="55%">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#050B18" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="225" fill={`url(#${uid}-bg)`} />
        <rect width="400" height="225" fill={`url(#${uid}-glow)`} />
        {/* Stage beams */}
        <polygon points="90,0 130,0 175,160 110,160" fill="#38BDF8" opacity="0.12" />
        <polygon points="270,0 310,0 290,160 225,160" fill="#60A5FA" opacity="0.12" />
        {/* Widescreen keynote display */}
        <rect x="74" y="42" width="252" height="96" rx="4" fill={`url(#${uid}-screen)`} opacity="0.92" />
        <circle cx="268" cy="92" r="32" fill="#E0F2FE" opacity="0.28" />
        <rect x="92" y="64" width="84" height="10" rx="2" fill="#FFFFFF" opacity="0.85" />
        <rect x="92" y="82" width="120" height="6" rx="2" fill="#BAE6FD" opacity="0.7" />
        <rect x="92" y="96" width="96" height="6" rx="2" fill="#BAE6FD" opacity="0.5" />
        {/* Stage & speaker silhouette */}
        <rect x="0" y="152" width="400" height="73" fill="#040812" />
        <circle cx="200" cy="134" r="5" fill="#0B1120" />
        <path d="M193 152 L196 140 L204 140 L207 152 Z" fill="#0B1120" />
        {/* Audience rows */}
        <path
          d="M0 185 Q20 172 40 185 T80 185 T120 185 T160 185 T200 185 T240 185 T280 185 T320 185 T360 185 T400 185 L400 225 L0 225 Z"
          fill="#02050B"
        />
      </svg>
    )
  }

  if (event.category === 'sports') {
    return (
      <svg
        viewBox="0 0 400 225"
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#07150F" />
            <stop offset="55%" stopColor="#0F2D1E" />
            <stop offset="100%" stopColor="#05100B" />
          </linearGradient>
          <radialGradient id={`${uid}-flood`} cx="50%" cy="22%" r="60%">
            <stop offset="0%" stopColor="#A3E635" stopOpacity="0.4" />
            <stop offset="60%" stopColor="#10B981" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#07150F" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="225" fill={`url(#${uid}-bg)`} />
        <rect width="400" height="225" fill={`url(#${uid}-flood)`} />
        {/* Stadium floodlight beams */}
        <polygon points="48,18 68,18 195,180 120,180" fill="#BEF264" opacity="0.16" />
        <polygon points="332,18 352,18 280,180 205,180" fill="#BEF264" opacity="0.16" />
        <circle cx="58" cy="20" r="9" fill="#ECFCCB" opacity="0.9" />
        <circle cx="342" cy="20" r="9" fill="#ECFCCB" opacity="0.9" />
        {/* Illuminated turf & pitch lines */}
        <polygon points="0,152 400,152 400,225 0,225" fill="#0B3B24" />
        <line x1="0" y1="176" x2="400" y2="176" stroke="#84CC16" strokeWidth="1.5" opacity="0.45" />
        <ellipse
          cx="200"
          cy="186"
          rx="58"
          ry="16"
          fill="none"
          stroke="#BEF264"
          strokeWidth="1.8"
          opacity="0.55"
        />
        <line x1="200" y1="152" x2="200" y2="225" stroke="#BEF264" strokeWidth="1.4" opacity="0.4" />
        {/* Stadium stands silhouette */}
        <path d="M0 152 Q200 112 400 152 L400 132 Q200 94 0 132 Z" fill="#040D09" opacity="0.85" />
      </svg>
    )
  }

  if (event.category === 'theatre') {
    return (
      <svg
        viewBox="0 0 400 225"
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1A0A0D" />
            <stop offset="60%" stopColor="#3B1219" />
            <stop offset="100%" stopColor="#120608" />
          </linearGradient>
          <radialGradient id={`${uid}-spot`} cx="50%" cy="55%" r="55%">
            <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.6" />
            <stop offset="50%" stopColor="#F97316" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#1A0A0D" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="400" height="225" fill={`url(#${uid}-bg)`} />
        <rect width="400" height="225" fill={`url(#${uid}-spot)`} />
        {/* Warm golden spotlight cone */}
        <polygon points="182,0 218,0 290,190 110,190" fill="#FDE68A" opacity="0.2" />
        {/* Velvet stage curtains */}
        <path d="M0 0 L95 0 Q65 95 82 225 L0 225 Z" fill="#4C0519" opacity="0.92" />
        <path d="M400 0 L305 0 Q335 95 318 225 L400 225 Z" fill="#4C0519" opacity="0.92" />
        <path d="M0 0 Q200 46 400 0 L400 24 Q200 68 0 24 Z" fill="#881337" opacity="0.88" />
        {/* Stage floor */}
        <ellipse cx="200" cy="186" rx="115" ry="18" fill="#F59E0B" opacity="0.24" />
        <rect x="0" y="186" width="400" height="39" fill="#0E0507" opacity="0.9" />
      </svg>
    )
  }

  // Default: Concert (Vibrant neon magenta/violet laser beams, LED stage screen & crowd silhouettes)
  return (
    <svg
      viewBox="0 0 400 225"
      className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#130624" />
          <stop offset="50%" stopColor="#3B0764" />
          <stop offset="100%" stopColor="#160726" />
        </linearGradient>
        <radialGradient id={`${uid}-haze`} cx="50%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#E879F9" stopOpacity="0.65" />
          <stop offset="50%" stopColor="#9333EA" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#130624" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${uid}-led`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#22D3EE" />
          <stop offset="55%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#C084FC" />
        </linearGradient>
      </defs>
      <rect width="400" height="225" fill={`url(#${uid}-bg)`} />
      <rect width="400" height="225" fill={`url(#${uid}-haze)`} />
      {/* Crossing magenta & violet stage lasers */}
      <polygon points="115,0 135,0 250,175 185,175" fill="#F0ABFC" opacity="0.22" />
      <polygon points="265,0 285,0 215,175 150,175" fill="#E879F9" opacity="0.24" />
      <polygon points="20,0 45,0 155,175 95,175" fill="#C084FC" opacity="0.16" />
      <polygon points="355,0 380,0 305,175 245,175" fill="#C084FC" opacity="0.16" />
      {/* Truss lights */}
      {[120, 145, 170, 200, 230, 255, 280].map((cx) => (
        <circle key={cx} cx={cx} cy="64" r="3.5" fill="#F5D0FE" opacity="0.92" />
      ))}
      {/* Glowing stage LED backdrop */}
      <rect x="142" y="80" width="116" height="62" rx="3" fill={`url(#${uid}-led)`} opacity="0.88" />
      <circle cx="195" cy="110" r="24" fill="#FFFFFF" opacity="0.25" />
      {/* Performer silhouettes */}
      <rect x="172" y="128" width="6" height="16" rx="2" fill="#1E0936" />
      <rect x="197" y="125" width="7" height="19" rx="2" fill="#1E0936" />
      <rect x="220" y="129" width="6" height="15" rx="2" fill="#1E0936" />
      {/* Crowd silhouette foreground */}
      <path
        d="M0 170 Q12 154 24 168 Q36 150 48 166 Q60 154 74 168 Q88 148 102 167 Q116 154 130 169 Q146 152 162 167 Q178 156 194 168 Q210 150 226 167 Q242 154 258 168 Q274 150 290 166 Q306 155 322 168 Q338 152 354 167 Q370 154 386 168 L400 162 L400 225 L0 225 Z"
        fill="#090512"
      />
    </svg>
  )
}

export const EventCard = React.memo(function EventCard({
  event,
  onBook
}: {
  event: Show
  onBook: (event: Show) => void
}) {
  const meta = CATEGORY_META[event.category] || CATEGORY_META.concert
  const dateInfo = formatEventDate(event.dateTime)
  const past = isEventPast(event)
  const soldOut = isEventSoldOut(event)
  const bookable = canBookEvent(event)
  const pctLeft = Math.round((event.seatsAvailable / Math.max(event.totalSeats, 1)) * 100)
  const almostSoldOut = bookable && pctLeft <= 15

  return (
    <Card
      className={cn(
        'js-event-card group flex flex-col overflow-hidden transition-[translate,border-color,box-shadow] duration-200',
        bookable
          ? 'hover:-translate-y-1 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-lg'
          : 'opacity-75'
      )}
    >
      {/* 16:9 Visual Stage Banner */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-zinc-950">
        <EventCardMedia event={event} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

        {/* Status pills overlaid top-left */}
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          {almostSoldOut && (
            <Badge
              variant="destructive"
              className="animate-pulse backdrop-blur-md bg-red-600/85 text-white border-red-400/40"
            >
              <Flame className="h-3 w-3" /> Almost Sold Out
            </Badge>
          )}
          {soldOut && !past && (
            <Badge
              variant="secondary"
              className="backdrop-blur-md bg-zinc-900/85 text-zinc-200 border border-zinc-700"
            >
              Sold Out
            </Badge>
          )}
          {past && (
            <Badge
              variant="outline"
              className="backdrop-blur-md bg-zinc-900/80 text-zinc-200 border-zinc-600"
            >
              <Clock className="h-3 w-3" /> Past
            </Badge>
          )}
        </div>

        {/* Date pill overlaid top-right */}
        <div className="absolute top-3 right-3 rounded-lg border border-white/15 bg-black/60 backdrop-blur-md px-2.5 py-1 text-center font-mono leading-tight text-white">
          <span className="block text-[10px] uppercase text-zinc-300">{dateInfo.month}</span>
          <span className="block text-sm font-bold">{dateInfo.day}</span>
        </div>

        {/* Subtle category accent hairline along bottom of image */}
        <div className={cn('absolute bottom-0 inset-x-0 h-1', meta.strip)} />
      </div>

      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant={meta.badge}>{meta.label}</Badge>
            <span className="text-[11px] font-mono text-zinc-500">{event.eventCode}</span>
          </div>

          <h3 className="text-base font-semibold tracking-tight leading-snug group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors">
            {event.name}
          </h3>

          <div className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{event.venue}</span>
            </p>
            <p className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>
                {dateInfo.full} &bull; {dateInfo.time}
              </span>
            </p>
          </div>
        </div>

        <div className="space-y-3 pt-3 border-t border-zinc-100 dark:border-zinc-800/80">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono">
              <span className="text-zinc-500">Seats Remaining</span>
              <span className="font-semibold tabular-nums">
                {event.seatsAvailable} / {event.totalSeats}
              </span>
            </div>
            <Progress value={pctLeft} indicatorClassName={meta.bar} />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <div>
              <span className="text-[10px] font-mono uppercase text-zinc-500 block">Per Pass</span>
              <span className="text-lg font-bold font-mono tabular-nums">
                {formatPrice(event.ticketPrice)}
              </span>
            </div>

            <Button size="sm" onClick={() => onBook(event)} disabled={!bookable}>
              {bookable ? (
                <>
                  <Ticket className="h-3.5 w-3.5" />
                  Book Pass
                </>
              ) : past ? (
                'Event Ended'
              ) : (
                'Sold Out'
              )}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  )
})
