import React, { useLayoutEffect, useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  Ticket,
  Plus,
  Archive,
  Search,
  Edit3,
  ShieldCheck,
  User,
  LogOut,
  ChevronDown,
  ArrowUp,
  Compass,
  CircleHelp,
  Sun,
  Moon,
  Layers,
  Armchair,
  TrendingUp,
  ArrowUpRight,
  Music2,
  Trophy,
  Drama,
  Mic2
} from 'lucide-react'
import { QueryClientProvider } from '@tanstack/react-query'
import { client } from './api'
import { EVENT_BATCH_SIZE, FeedEnd, Pager } from './features/events/useCatalog'
import {
  type Show,
  CATEGORY_META,
  formatPrice,
  isEventPast,
  canCancelBooking,
  formatEventDate
} from './domain'
import { useStagepassContext, EventBookingProvider, useEvents, useBookings } from './provider'
import { useGsap } from './motion'
import { EventSkeletons, StagepassLoader } from './intro'
import { Button, Badge, Card, TabsList, TabsTrigger, AppShell, PageContainer, PageHeader } from './ui'
import { FeaturedHero, FilterDock, EventCard } from './features/events/Catalog'
import { TicketStubCard } from './features/bookings/Pass'
import { KpiCard } from './features/admin/Metrics'
import { FinancialOverview } from './features/admin/FinancialOverview'
import { BookingModal } from './features/bookings/Reserve'
import { AuthModal } from './features/auth/SignIn'
import { EventFormModal, AddSeatsModal } from './features/admin/Forms'

function ProfileMenu() {
  const { currentUser, logout, busy } = useStagepassContext()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  if (!currentUser) return null
  const name = currentUser.name?.trim() || currentUser.email?.split('@')[0] || 'Account'
  const words = name.split(/\s+/)
  return (
    <div
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(e) => {
        if (open && e.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <button
        ref={trigger}
        aria-label={`Profile for ${name}`}
        aria-expanded={open}
        aria-controls="profile-panel"
        onClick={() => setOpen((value) => !value)}
        className="flex h-11 items-center gap-2 rounded-full pl-1 pr-2 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
      >
        <span
          aria-hidden="true"
          className="grid size-8 place-items-center rounded-full bg-[#d8ff3e] text-zinc-950 text-xs font-bold"
        >
          <User size={16} />
        </span>
        <span className="hidden sm:block max-w-24 truncate text-sm font-semibold">{words[0]}</span>
        <ChevronDown size={15} className={open ? 'rotate-180' : ''} />
      </button>
      <div
        hidden={!open}
        id="profile-panel"
        className="absolute right-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 dark:border-white/15 bg-white dark:bg-[#151918] shadow-xl p-2"
      >
        <div className="p-3 wrap-anywhere">
          <p className="text-xs text-zinc-500">
            {currentUser.role === 'admin' ? 'Administrator' : 'Signed in as'}
          </p>
          <p className="mt-1 font-semibold">{name}</p>
          <p className="text-sm text-zinc-500">{currentUser.email}</p>
        </div>
        <div className="border-t border-zinc-200 dark:border-white/10 pt-1">
          <button
            onClick={logout}
            disabled={busy}
            className="w-full flex items-center gap-2 rounded-xl p-3 text-sm font-medium cursor-pointer hover:bg-zinc-100 dark:hover:bg-white/10"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </div>
    </div>
  )
}

export function StagepassShell() {
  const { currentUser, summary, loading, failure, busy, pending, retryBooking } = useStagepassContext()
  useEffect(() => {
    if (!currentUser) {
      setActivePage('discover')
      setBookingEvent(null)
      setSeatsEvent(null)
      setEventModalState({ open: false, event: null })
    }
  }, [currentUser])
  const { events, createEvent, updateEvent, deleteEvent, addSeats } = useEvents()
  const { bookings, bookTickets, cancelBooking } = useBookings()
  const { gsap } = useGsap()

  const [theme, setTheme] = useState('dark')
  const [activePage, setActivePage] = useState('discover')
  const {
    searching,
    catalog,
    inventory,
    inventoryQuery,
    setInventoryQuery,
    inventoryCategory,
    setInventoryCategory,
    upcomingOnly,
    setUpcomingOnly,
    wallet,
    bookingFilter,
    setBookingFilter,
    filters,
    setFilters,
    resetFilters,
    showPastEvents,
    setShowPastEvents,
    maxAvailablePrice,
    effectiveFilters
  } = useStagepassContext().pages

  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authDestination, setAuthDestination] = useState<'bookings' | null>(null)
  const [bookingEvent, setBookingEvent] = useState<Show | null>(null)
  useEffect(() => {
    if (pending) setBookingEvent(null)
  }, [pending])
  const [eventModalState, setEventModalState] = useState<{ open: boolean; event: Show | null }>({
    open: false,
    event: null
  })
  const [seatsEvent, setSeatsEvent] = useState<Show | null>(null)

  const pageContentRef = useRef(null)
  const bookingsGridRef = useRef(null)

  const highlights = useMemo(
    () =>
      events
        .slice(0, EVENT_BATCH_SIZE)
        .filter((event) => !isEventPast(event))
        .sort((a, b) => Number(!!b.featured) - Number(!!a.featured))
        .slice(0, 5),
    [events]
  )

  const filteredEvents = events
  const filteredUserBookings = bookings

  const studio = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (activePage !== 'admin' || !gsap || !studio.current) return
    const ctx = gsap.context(() => {
      gsap.from('.studio-stat', { y: 14, opacity: 0, duration: 0.4, stagger: 0.06, ease: 'power3.out' })
    }, studio)
    return () => ctx.revert()
  }, [activePage, gsap])

  useLayoutEffect(() => {
    if (activePage !== 'admin' || !gsap || !studio.current || !inventory.items.length) return
    const ctx = gsap.context(() => {
      gsap.from('.seat-fill', {
        scaleX: 0,
        transformOrigin: 'left',
        duration: 0.55,
        stagger: { amount: 0.24 },
        ease: 'power3.out'
      })
    }, studio)
    return () => ctx.revert()
  }, [activePage, inventory.data, gsap])

  const adminMetrics = {
    totalEvents: summary?.totalEvents,
    availableSeats: summary?.availableSeats,
    confirmedBookings: summary?.confirmedBookings,
    grossRevenue: summary && Number(summary.grossMinor) / 100
  }

  // Smooth Tab / View Transitions
  useEffect(() => {
    if (!gsap || !pageContentRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        pageContentRef.current,
        { y: 12, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }
      )
    }, pageContentRef)
    return () => ctx.revert()
  }, [activePage, gsap])

  const walletReady = filteredUserBookings.length > 0
  useLayoutEffect(() => {
    if (activePage !== 'bookings' || !gsap || !bookingsGridRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-ticket-stub',
        { y: 20, rotation: -1.5, opacity: 0 },
        { y: 0, rotation: 0, opacity: 1, duration: 0.45, stagger: { amount: 0.32 }, ease: 'power3.out' }
      )
    }, bookingsGridRef)
    return () => ctx.revert()
  }, [activePage, bookingFilter, walletReady, wallet.pager.page, gsap])

  const handleOpenBook = useCallback(
    (ev: Show) => {
      if (!currentUser) {
        setAuthModalOpen(true)
        return
      }
      setBookingEvent(ev)
    },
    [currentUser]
  )

  const openBookings = () => {
    if (!currentUser) {
      setAuthDestination('bookings')
      setAuthModalOpen(true)
      return
    }
    setActivePage('bookings')
  }

  const handleConfirmBooking = async (eventId: string, tickets: number) => {
    if (!bookingEvent || bookingEvent.id !== eventId) return { ok: false as const, error: 'Select an event.' }
    const res = await bookTickets(eventId, tickets, bookingEvent.ticketPriceMinor)
    if ('details' in res && res.details?.code === 'PRICE_CHANGED') {
      const price = res.details.unitPriceMinor
      setBookingEvent((prev) =>
        prev?.id === eventId ? { ...prev, ticketPriceMinor: price, ticketPrice: price / 100 } : prev
      )
    }
    if (res.ok) {
      setBookingEvent(null)
      setBookingFilter('all')
      wallet.pager.reset()
      setActivePage('bookings')
    }
    return res
  }

  const backToTop = () => {
    document.getElementById('stagepass-home')?.focus({ preventScroll: true })
    window.scrollTo({
      top: 0,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'
    })
  }
  const brand = (
    <span className="inline-flex items-center gap-2 text-xl sm:text-2xl font-black tracking-[-.065em]">
      <svg aria-hidden="true" width="36" height="32" viewBox="0 0 36 32" className="-rotate-6">
        <path
          fill="#d8ff3e"
          stroke="#151817"
          strokeWidth=".6"
          d="M5 2H31Q35 2 35 6V12A4 4 0 0 0 35 20V26Q35 30 31 30H5Q1 30 1 26V20A4 4 0 0 0 1 12V6Q1 2 5 2Z"
        />
        <path
          d="M10 14v4m4-8v12m4-15v18m4-13v8m4-6v4"
          stroke="#101410"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
      Stagepass
    </span>
  )
  const headerNode = (
    <PageContainer className="flex flex-wrap items-center gap-x-3 lg:gap-x-12">
      <button
        id="stagepass-home"
        aria-label="Stagepass home"
        className="flex items-center h-16 lg:h-18 cursor-pointer"
        onClick={() => {
          setActivePage('discover')
          backToTop()
        }}
      >
        {brand}
      </button>
      {currentUser && (
        <nav aria-label="Main" className="stage-nav">
          <button
            aria-current={activePage === 'discover' ? 'page' : undefined}
            onClick={() => {
              setActivePage('discover')
              backToTop()
            }}
          >
            <Compass size={17} /> Discover
          </button>
          <button
            aria-current={activePage === 'bookings' ? 'page' : undefined}
            onClick={() => {
              openBookings()
              backToTop()
            }}
          >
            <Ticket size={17} /> My Bookings
            {!!wallet.data?.total && (
              <span className="hidden sm:inline rounded-full bg-zinc-200 dark:bg-white/10 px-2 text-xs">
                {wallet.data.total}
              </span>
            )}
          </button>
          {currentUser.role === 'admin' && (
            <button
              aria-current={activePage === 'admin' ? 'page' : undefined}
              onClick={() => {
                setActivePage('admin')
                backToTop()
              }}
            >
              <ShieldCheck size={17} /> Admin Studio
            </button>
          )}
        </nav>
      )}
      <div className="ml-auto flex items-center gap-2 sm:gap-4">
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full!"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </Button>
        {currentUser ? (
          <ProfileMenu key={currentUser.id} />
        ) : (
          <Button size="sm" className="rounded-full! px-4!" onClick={() => setAuthModalOpen(true)}>
            Sign In <ArrowUpRight size={15} />
          </Button>
        )}
      </div>
    </PageContainer>
  )
  const footerNode = (
    <PageContainer className="py-8">
      <div className="flex flex-wrap items-center justify-between gap-6">
        {brand}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <details className="group">
            <summary className="flex items-center gap-2 cursor-pointer group-open:underline underline-offset-4">
              <CircleHelp size={16} /> Booking help
            </summary>
            <p className="mt-3 max-w-sm leading-relaxed text-zinc-500">
              Sign in and choose an event to reserve passes. Open My Bookings to view your passes or cancel
              before the event starts.
            </p>
          </details>
          <button
            className="inline-flex items-center gap-2 cursor-pointer hover:underline"
            onClick={backToTop}
          >
            Back to top <ArrowUp size={16} />
          </button>
        </div>
      </div>
      <div className="mt-6 flex items-center justify-between border-t border-zinc-300/70 dark:border-white/10 pt-5 text-xs text-zinc-500">
        <span>© {new Date().getFullYear()} Stagepass</span>
        <span
          aria-hidden="true"
          className="h-5 w-24 opacity-60 bg-[repeating-linear-gradient(90deg,currentColor_0_2px,transparent_2px_4px,currentColor_4px_5px,transparent_5px_8px,currentColor_8px_12px,transparent_12px_14px)]"
        />
      </div>
    </PageContainer>
  )

  return (
    <AppShell theme={theme} header={headerNode} footer={footerNode}>
      {pending && (
        <PageContainer>
          <Card className="p-5 mb-4 space-y-3" role="alert">
            <h2 className="font-semibold">Booking confirmation interrupted</h2>
            <p>
              {pending.name} · {pending.body.ticketCount} pass(es) ·{' '}
              {formatPrice((pending.body.ticketCount * pending.body.expectedUnitPriceMinor) / 100)}
            </p>
            <p className="text-sm">
              Retry to retrieve your receipt or complete the original reservation if it did not go through.
            </p>
            <Button
              disabled={busy}
              onClick={async () => {
                const result = await retryBooking()
                if (result.ok) setActivePage('bookings')
              }}
            >
              Retry original booking
            </Button>
          </Card>
        </PageContainer>
      )}
      {failure && (
        <div role="alert" className="text-center p-3">
          {failure.message} <Button onClick={() => client.invalidateQueries()}>Retry</Button>
        </div>
      )}
      {loading && <StagepassLoader large label="Loading Stagepass" />}
      {busy && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[150] rounded-full border border-zinc-300 dark:border-white/15 bg-white dark:bg-zinc-900 px-5 py-2 shadow-lg pointer-events-none">
          <StagepassLoader label="Working…" />
        </div>
      )}

      <div ref={pageContentRef}>
        {/* PAGE 1: DISCOVER */}
        {activePage === 'discover' && !loading && !currentUser && (
          <PageContainer>
            <section className="bill">
              <div className="bill-copy">
                <p className="font-mono text-xs uppercase tracking-[.18em] flex items-center gap-3">
                  <span className="size-2 rounded-full bg-[#d8ff3e]" />
                  Live events
                </p>
                <h1>
                  Your night
                  <br />
                  out starts
                  <br />
                  <em>here.</em>
                </h1>
                <p className="text-zinc-300 max-w-sm">
                  Find a show, reserve your seats and keep your digital passes in one place.
                </p>
                <Button size="lg" onClick={() => setAuthModalOpen(true)}>
                  Sign in or register <ArrowUpRight size={18} />
                </Button>
              </div>
              <div className="poster" aria-hidden="true">
                <div className="admit">
                  <div className="flex justify-between items-center">
                    <Ticket /> STAGEPASS
                  </div>
                  <div className="wave">
                    {Array.from({ length: 51 }, (_, i) => (
                      <i
                        key={i}
                        style={{ height: 8 + 88 * Math.abs(Math.sin(i * 0.19) * Math.cos(i * 1.28)) + '%' }}
                      />
                    ))}
                  </div>
                  <div className="flex justify-between text-xs">
                    <span>ALL ACCESS</span>
                    <span>★ ★ ★</span>
                  </div>
                  <div className="stub">
                    <div />
                    ADMIT ONE
                  </div>
                </div>
              </div>
            </section>
            <h2 className="mt-8 mb-4 text-xl font-bold tracking-tight">Browse by category</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {(
                [
                  ['concert', 'Concerts', Music2],
                  ['sports', 'Sports', Trophy],
                  ['theatre', 'Theatre', Drama],
                  ['conference', 'Conferences', Mic2]
                ] as const
              ).map(([category, label, Icon]) => (
                <button
                  key={category}
                  className="genre"
                  aria-pressed={filters.category === category}
                  onClick={() => {
                    setFilters({ ...effectiveFilters, category })
                    setAuthModalOpen(true)
                  }}
                >
                  <Icon size={20} />
                  {label}
                  <ArrowUpRight size={16} className="ml-auto" />
                </button>
              ))}
            </div>
          </PageContainer>
        )}
        {activePage === 'discover' && currentUser && !loading && (
          <PageContainer className="space-y-8">
            <FeaturedHero
              events={highlights}
              onBook={handleOpenBook}
              suspended={searching || !!bookingEvent || authModalOpen}
            />

            <FilterDock
              filters={effectiveFilters}
              onChange={setFilters}
              onReset={resetFilters}
              maxAvailablePrice={maxAvailablePrice}
              resultCount={filteredEvents.length}
            />

            <section className="space-y-4" aria-busy={searching}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {showPastEvents ? 'All Catalog Events' : 'Upcoming Live Events'}
                  {searching && !!filteredEvents.length && (
                    <span className="ml-3">
                      <StagepassLoader label="Updating" />
                    </span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPastEvents((s) => !s)}
                  className="text-xs font-mono text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4 cursor-pointer"
                >
                  {showPastEvents ? 'Hide Past Events' : 'Include Past Archive'}
                </button>
              </div>

              {searching && !filteredEvents.length ? (
                <EventSkeletons />
              ) : filteredEvents.length === 0 ? (
                <Card className="p-10 text-center space-y-3">
                  <p className="text-sm text-zinc-500">
                    No events match your current search or filter criteria.
                  </p>
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Clear Filters
                  </Button>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredEvents.map((ev) => (
                    <EventCard key={ev.id} event={ev} onBook={handleOpenBook} />
                  ))}
                </div>
              )}
              {!searching && <FeedEnd catalog={catalog} />}
            </section>
          </PageContainer>
        )}

        {/* PAGE 2: MY BOOKINGS */}
        {activePage === 'bookings' && (
          <PageContainer className="space-y-6">
            <PageHeader
              eyebrow="Pass wallet"
              title="My Bookings"
              description="View your passes or cancel a booking before showtime."
              actions={
                currentUser && (
                  <TabsList>
                    {['all', 'confirmed', 'cancelled'].map((status) => (
                      <TabsTrigger
                        key={status}
                        active={bookingFilter === status}
                        onClick={() => setBookingFilter(status)}
                        className="capitalize"
                      >
                        {status}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                )
              }
            />

            {!currentUser ? (
              <Card className="p-10 text-center space-y-4">
                <User className="h-8 w-8 mx-auto text-zinc-400" />
                <div className="space-y-1">
                  <h3 className="font-semibold">Sign in to view your passes</h3>
                  <p className="text-sm text-zinc-500">
                    Your confirmed and cancelled passes will appear here.
                  </p>
                </div>
                <Button onClick={() => setAuthModalOpen(true)}>Sign In</Button>
              </Card>
            ) : wallet.isLoading ? (
              <StagepassLoader large label="Loading bookings" />
            ) : filteredUserBookings.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
                <Ticket className="h-8 w-8 mx-auto text-zinc-400" />
                <p className="text-sm text-zinc-500">
                  {bookingFilter === 'all'
                    ? 'Your first pass will appear here.'
                    : `No ${bookingFilter} bookings yet.`}
                </p>
                <Button variant="outline" size="sm" onClick={() => setActivePage('discover')}>
                  Explore Events
                </Button>
              </Card>
            ) : (
              <div ref={bookingsGridRef} className="grid grid-cols-1 lg:grid-cols-2 items-start gap-6">
                {filteredUserBookings.map((b) => {
                  const liveEv = b.eventSnapshot
                  return (
                    <TicketStubCard
                      key={b.id}
                      booking={b}
                      canCancel={canCancelBooking(b, liveEv, currentUser.id)}
                      onCancel={() => cancelBooking(b.id)}
                    />
                  )
                })}
              </div>
            )}
            <Pager label="bookings" pager={wallet.pager} />
          </PageContainer>
        )}

        {/* PAGE 3: ADMIN STUDIO */}
        {activePage === 'admin' && currentUser?.role === 'admin' && (
          <PageContainer className="space-y-6">
            <PageHeader
              eyebrow="Stagepass / Management"
              title="Admin Studio"
              description="Manage event listings, schedules and ticket availability."
              actions={
                <Button onClick={() => setEventModalState({ open: true, event: null })}>
                  <Plus className="h-4 w-4" />
                  Create Event
                </Button>
              }
            />

            <div ref={studio} className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <KpiCard label="Total Events" numericValue={adminMetrics.totalEvents} icon={Layers} />
                <KpiCard label="Available Seats" numericValue={adminMetrics.availableSeats} icon={Armchair} />
                <KpiCard
                  label="Confirmed Bookings"
                  numericValue={adminMetrics.confirmedBookings}
                  icon={Ticket}
                />
                <KpiCard
                  label="Confirmed value"
                  numericValue={adminMetrics.grossRevenue}
                  prefix="$"
                  icon={TrendingUp}
                />
              </div>

              {summary?.daily && <FinancialOverview daily={summary.daily} topEvents={summary.topEvents} />}
              <Card className="overflow-hidden">
                <div className="studio-toolbar">
                  <h2 className="text-lg font-bold tracking-tight">Event inventory</h2>
                  <label className="relative flex-1 lg:max-w-sm lg:ml-auto">
                    <Search size={16} className="absolute left-3 top-3 text-zinc-500" />
                    <input
                      type="search"
                      aria-label="Search inventory"
                      placeholder="Event, venue or code"
                      maxLength={200}
                      value={inventoryQuery}
                      onChange={(e) => setInventoryQuery(e.target.value)}
                    />
                  </label>
                  <select
                    aria-label="Event category"
                    value={inventoryCategory}
                    onChange={(e) => setInventoryCategory(e.target.value)}
                  >
                    <option value="all">All categories</option>
                    {Object.entries(CATEGORY_META).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                  </select>
                  <button aria-pressed={upcomingOnly} onClick={() => setUpcomingOnly(!upcomingOnly)}>
                    Upcoming
                  </button>
                </div>
                {inventory.isLoading ? (
                  <StagepassLoader large label="Loading events" />
                ) : inventory.error ? (
                  <p className="p-6 text-center">Event inventory unavailable.</p>
                ) : !inventory.items.length ? (
                  <div className="p-8 text-center space-y-3">
                    <p>No events in this view.</p>
                    {(inventoryQuery || upcomingOnly || inventoryCategory !== 'all') && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setInventoryQuery('')
                          setInventoryCategory('all')
                          setUpcomingOnly(false)
                        }}
                      >
                        Clear filters
                      </Button>
                    )}
                  </div>
                ) : (
                  <table className="studio-table">
                    <thead>
                      <tr>
                        <th>Event</th>
                        <th>Schedule</th>
                        <th>Price</th>
                        <th>Seats left</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventory.items.map((ev) => {
                        const meta = CATEGORY_META[ev.category] || CATEGORY_META.concert
                        const date = formatEventDate(ev.dateTime)
                        const percent = (100 * ev.seatsAvailable) / Math.max(1, ev.totalSeats)
                        const past = isEventPast(ev)
                        return (
                          <tr key={ev.id}>
                            <td>
                              <p className="font-semibold text-base">{ev.name}</p>
                              <p className="my-1 text-xs text-zinc-500">
                                {ev.venue} · {ev.eventCode}
                              </p>
                              <Badge variant={meta.badge}>{meta.label}</Badge>
                            </td>
                            <td>
                              <time dateTime={ev.dateTime}>{date.full}</time>
                              <p className="text-xs text-zinc-500">
                                {date.time}
                                {past && ' · Past'}
                              </p>
                            </td>
                            <td className="font-semibold">{formatPrice(ev.ticketPrice)}</td>
                            <td>
                              <div className="flex justify-between gap-2 text-xs tabular-nums">
                                <span>
                                  {ev.seatsAvailable} / {ev.totalSeats}
                                </span>
                                <span>
                                  {!past &&
                                    (ev.seatsAvailable === 0 ? 'Sold out' : percent <= 15 ? 'Low' : '')}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 rounded-full bg-zinc-200 dark:bg-white/15">
                                <div
                                  className={`seat-fill h-full rounded-full ${past ? 'bg-zinc-400' : percent <= 15 ? 'bg-orange-400' : 'bg-lime-600 dark:bg-[#d8ff3e]'}`}
                                  style={{ width: percent + '%' }}
                                />
                              </div>
                            </td>
                            <td>
                              <div className="flex items-center gap-2 lg:justify-end">
                                <Button variant="outline" size="sm" onClick={() => setSeatsEvent(ev)}>
                                  + Seats
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Edit event"
                                  aria-label="Edit event"
                                  onClick={() => setEventModalState({ open: true, event: ev })}
                                >
                                  <Edit3 size={16} />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Archive event"
                                  aria-label="Archive event"
                                  onClick={() => deleteEvent(ev.id)}
                                >
                                  <Archive size={16} />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </Card>
              <Pager label="inventory" pager={inventory.pager} />
            </div>
          </PageContainer>
        )}
      </div>

      {/* MODALS */}
      {authModalOpen && (
        <AuthModal
          open
          onClose={() => {
            setAuthModalOpen(false)
            setAuthDestination(null)
          }}
          onAuthenticated={() => {
            if (authDestination === 'bookings') setActivePage('bookings')
          }}
        />
      )}
      <BookingModal
        event={bookingEvent}
        onClose={() => setBookingEvent(null)}
        onConfirm={handleConfirmBooking}
      />
      <EventFormModal
        open={eventModalState.open}
        initialEvent={eventModalState.event}
        onClose={() => setEventModalState({ open: false, event: null })}
        onSave={(data) =>
          eventModalState.event
            ? updateEvent(eventModalState.event.id, data, eventModalState.event.version)
            : createEvent(data)
        }
      />
      <AddSeatsModal event={seatsEvent} onClose={() => setSeatsEvent(null)} onConfirm={addSeats} />
    </AppShell>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={client}>
      <EventBookingProvider>
        <StagepassShell />
      </EventBookingProvider>
    </QueryClientProvider>
  )
}
