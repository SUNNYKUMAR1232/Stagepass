import type { Show } from './domain'
import React, { useState, useEffect, useMemo, useRef, useCallback, useContext } from 'react'
import {
  Ticket,
  Plus,
  Trash2,
  Edit3,
  ShieldCheck,
  User,
  LogOut,
  LogIn,
  Sun,
  Moon,
  Layers,
  Armchair,
  TrendingUp,
  Palette,
  Play
} from 'lucide-react'
import { QueryClientProvider } from '@tanstack/react-query'
import { client } from './api'
import { Pager } from './features/events/useCatalog'
import { CATEGORY_META, formatPrice, isEventPast, canCancelBooking, formatEventDate } from './domain'
import { useStagepassContext, EventBookingProvider, useEvents, useBookings } from './provider'
import { useGsap } from './motion'
import { StagepassLoader } from './intro'
import { Button, Badge, Card, TabsList, TabsTrigger, AppShell, PageContainer, PageHeader } from './ui'
import { FeaturedHero, FilterDock, EventCard } from './features/events/Catalog'
import { TicketStubCard } from './features/bookings/Pass'
import { KpiCard } from './features/admin/Metrics'
import { BookingModal } from './features/bookings/Reserve'
import { AuthModal } from './features/auth/SignIn'
import { EventFormModal, AddSeatsModal } from './features/admin/Forms'
import { CraftShowcasePage } from './features/craft/Showcase'

export function StagepassShell() {
  const { currentUser, logout, summary, loading, failure, busy, pending, retryBooking } =
    useStagepassContext()
  const finishIntro = useCallback(() => setShowLoader(false), [])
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
  const [showLoader, setShowLoader] = useState(true)
  const [activePage, setActivePage] = useState('discover')
  const {
    searching,
    catalog,
    inventory,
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
  const eventGridRef = useRef(null)
  const bookingsGridRef = useRef(null)

  const featuredEvent = useMemo(
    () => events.find((e) => e.featured && !isEventPast(e)) || events.find((e) => !isEventPast(e)),
    [events]
  )

  const filteredEvents = searching ? [] : events
  const filteredUserBookings = bookings

  const adminMetrics = {
    totalEvents: summary?.totalEvents,
    availableSeats: summary?.availableSeats,
    confirmedBookings: summary?.confirmedBookings,
    grossRevenue: summary && Number(summary.grossMinor) / 100
  }

  // Smooth Tab / View Transitions
  useEffect(() => {
    if (!gsap || !pageContentRef.current || showLoader) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        pageContentRef.current,
        { y: 12, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }
      )
    }, pageContentRef)
    return () => ctx.revert()
  }, [activePage, gsap, showLoader])

  // Event Grid Stagger & Filter Transitions
  const filterKey = `${filters.query}|${filters.category}|${filters.dateFrom}|${filters.dateTo}|${filters.maxPrice}|${showPastEvents}|${filteredEvents.length}`
  useEffect(() => {
    if (activePage !== 'discover' || !gsap || !eventGridRef.current || showLoader) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-event-card',
        { y: 22, opacity: 0, scale: 0.98 },
        { y: 0, opacity: 1, scale: 1, duration: 0.42, stagger: 0.06, ease: 'power3.out' }
      )
    }, eventGridRef)
    return () => ctx.revert()
  }, [filterKey, activePage, gsap, showLoader])

  // Ticket Stubs Slide-In Choreography
  useEffect(() => {
    if (activePage !== 'bookings' || !gsap || !bookingsGridRef.current || showLoader) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-ticket-stub',
        { x: -24, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.45, stagger: 0.08, ease: 'power3.out' }
      )
    }, bookingsGridRef)
    return () => ctx.revert()
  }, [activePage, bookingFilter, gsap, showLoader])

  const handleOpenBook = (ev: Show) => {
    if (!currentUser) {
      setAuthModalOpen(true)
      return
    }
    setBookingEvent(ev)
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

  const headerNode = (
    <PageContainer className="h-16 flex items-center justify-between gap-3">
      <button
        type="button"
        onClick={() => setActivePage('discover')}
        className="flex items-center gap-2.5 cursor-pointer group"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950 shadow-sm group-hover:scale-105 transition-transform">
          <Ticket className="h-4 w-4" />
        </span>
        <div className="text-left leading-none">
          <span className="font-black tracking-[0.14em] text-sm block">STAGEPASS</span>
          <span className="text-[10px] font-mono text-zinc-500">LIVE TICKETING</span>
        </div>
      </button>

      <nav className="hidden md:flex items-center">
        <TabsList>
          <TabsTrigger active={activePage === 'discover'} onClick={() => setActivePage('discover')}>
            Discover
          </TabsTrigger>
          <TabsTrigger active={activePage === 'bookings'} onClick={() => setActivePage('bookings')}>
            My Bookings
            {!!wallet.data?.total && (
              <span className="ml-1 rounded-full bg-violet-500/20 px-1.5 py-0.2 text-[10px] font-mono text-violet-600 dark:text-violet-300">
                {wallet.data?.total}
              </span>
            )}
          </TabsTrigger>
          {currentUser?.role === 'admin' && (
            <TabsTrigger active={activePage === 'admin'} onClick={() => setActivePage('admin')}>
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Studio
            </TabsTrigger>
          )}
          <TabsTrigger active={activePage === 'craft'} onClick={() => setActivePage('craft')}>
            <Palette className="h-3.5 w-3.5" />
            Motion &amp; Craft
          </TabsTrigger>
        </TabsList>
      </nav>

      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setShowLoader(true)}
          title="Replay GSAP Intro"
          aria-label="Replay GSAP Intro"
        >
          <Play className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          aria-label="Toggle theme"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>

        {currentUser ? (
          <Button variant="outline" size="sm" onClick={logout} aria-label="Sign out" disabled={busy}>
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{currentUser.name.split(' ')[0]}</span>
          </Button>
        ) : (
          <Button size="sm" onClick={() => setAuthModalOpen(true)}>
            <LogIn className="h-3.5 w-3.5" />
            Sign In
          </Button>
        )}
      </div>
    </PageContainer>
  )

  return (
    <AppShell theme={theme} header={headerNode}>
      {showLoader && <StagepassLoader onComplete={finishIntro} />}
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
      {(busy || loading) && (
        <div role="status" className="text-center text-sm text-violet-500">
          {busy ? 'Saving…' : 'Loading…'}
        </div>
      )}

      <div ref={pageContentRef}>
        {/* Mobile Nav Bar */}
        <PageContainer className="md:hidden mb-5">
          <TabsList className="w-full justify-between overflow-x-auto">
            <TabsTrigger active={activePage === 'discover'} onClick={() => setActivePage('discover')}>
              Discover
            </TabsTrigger>
            <TabsTrigger active={activePage === 'bookings'} onClick={() => setActivePage('bookings')}>
              Bookings ({wallet.data?.total ?? 0})
            </TabsTrigger>
            {currentUser?.role === 'admin' && (
              <TabsTrigger active={activePage === 'admin'} onClick={() => setActivePage('admin')}>
                Admin
              </TabsTrigger>
            )}
            <TabsTrigger active={activePage === 'craft'} onClick={() => setActivePage('craft')}>
              Motion
            </TabsTrigger>
          </TabsList>
        </PageContainer>

        {/* PAGE 1: DISCOVER */}
        {activePage === 'discover' && !loading && !currentUser && (
          <PageContainer>
            <section className="relative isolate overflow-hidden rounded-3xl bg-zinc-950 px-7 py-20 sm:p-24 text-white">
              <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,#6d28d9,transparent_70%)]" />
              <Ticket
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 top-4 size-96 -rotate-12 opacity-10"
              />
              <p className="font-mono uppercase tracking-widest text-violet-300">Stagepass / Live events</p>
              <h1 className="mt-5 mb-6 text-5xl sm:text-7xl font-bold tracking-tight">
                Find your next show.
              </h1>
              <p className="mb-8 text-zinc-300">
                Sign in to explore events, reserve tickets and manage your passes.
              </p>
              <Button onClick={() => setAuthModalOpen(true)}>Sign in or register</Button>
            </section>
          </PageContainer>
        )}
        {activePage === 'discover' && currentUser && !loading && (
          <PageContainer className="space-y-8">
            <FeaturedHero
              event={searching ? undefined : featuredEvent}
              onBook={() => featuredEvent && handleOpenBook(featuredEvent)}
              animateTrigger={!showLoader}
            />

            <FilterDock
              filters={effectiveFilters}
              onChange={setFilters}
              onReset={resetFilters}
              maxAvailablePrice={maxAvailablePrice}
              resultCount={filteredEvents.length}
            />

            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {showPastEvents ? 'All Catalog Events' : 'Upcoming Live Events'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPastEvents((s) => !s)}
                  className="text-xs font-mono text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline underline-offset-4 cursor-pointer"
                >
                  {showPastEvents ? 'Hide Past Events' : 'Include Past Archive'}
                </button>
              </div>

              {searching ? (
                <p role="status" className="py-10 text-center">
                  Searching events…
                </p>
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
                <div ref={eventGridRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredEvents.map((ev) => (
                    <EventCard key={ev.id} event={ev} onBook={() => handleOpenBook(ev)} />
                  ))}
                </div>
              )}
              {!searching && <Pager label="events" pager={catalog.pager} />}
            </section>
          </PageContainer>
        )}

        {/* PAGE 2: MY BOOKINGS */}
        {activePage === 'bookings' && (
          <PageContainer className="space-y-6">
            <PageHeader
              eyebrow="Digital Pass Wallet"
              title="My Bookings"
              description="Your confirmed and cancelled event passes. Cancel any upcoming reservation before showtime to automatically return seats to live inventory."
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
            ) : filteredUserBookings.length === 0 ? (
              <Card className="p-10 text-center space-y-3">
                <Ticket className="h-8 w-8 mx-auto text-zinc-400" />
                <p className="text-sm text-zinc-500">No bookings in this view yet.</p>
                <Button variant="outline" size="sm" onClick={() => setActivePage('discover')}>
                  Explore Events
                </Button>
              </Card>
            ) : (
              <div ref={bookingsGridRef} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
              eyebrow="Operations Console"
              title="Admin Studio"
              description="Publish new events with unique codes, edit details, replenish seat capacity, or retire listings."
              actions={
                <Button onClick={() => setEventModalState({ open: true, event: null })}>
                  <Plus className="h-4 w-4" />
                  Create Event
                </Button>
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard label="Total Events" numericValue={adminMetrics.totalEvents} icon={Layers} />
              <KpiCard label="Available Seats" numericValue={adminMetrics.availableSeats} icon={Armchair} />
              <KpiCard
                label="Confirmed Bookings"
                numericValue={adminMetrics.confirmedBookings}
                icon={Ticket}
              />
              <KpiCard
                label="Gross Revenue"
                numericValue={adminMetrics.grossRevenue}
                prefix="$"
                icon={TrendingUp}
              />
            </div>

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/70 text-[11px] font-mono uppercase text-zinc-500">
                    <tr>
                      <th className="py-3 px-4">Code &amp; Event</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4">Schedule</th>
                      <th className="py-3 px-4">Price</th>
                      <th className="py-3 px-4">Seats</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                    {inventory.items.map((ev) => {
                      const meta = CATEGORY_META[ev.category] || CATEGORY_META.concert
                      const dateInfo = formatEventDate(ev.dateTime)
                      return (
                        <tr
                          key={ev.id}
                          className="hover:bg-zinc-50/80 dark:hover:bg-zinc-900/40 transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <p className="font-semibold">{ev.name}</p>
                            <p className="text-xs font-mono text-zinc-500">
                              {ev.eventCode} &bull; {ev.venue}
                            </p>
                          </td>
                          <td className="py-3.5 px-4">
                            <Badge variant={meta.badge}>{meta.label}</Badge>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
                            {dateInfo.full}
                            <span className="block font-mono">{dateInfo.time}</span>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-semibold tabular-nums">
                            {formatPrice(ev.ticketPrice)}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                            {ev.seatsAvailable} / {ev.totalSeats}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button variant="outline" size="sm" onClick={() => setSeatsEvent(ev)}>
                                + Seats
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setEventModalState({ open: true, event: ev })}
                                aria-label="Edit event"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => deleteEvent(ev.id)}
                                className="text-red-500 hover:text-red-600"
                                aria-label="Delete event"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
            <Pager label="inventory" pager={inventory.pager} />
          </PageContainer>
        )}

        {/* PAGE 4: MOTION & CRAFT */}
        {activePage === 'craft' && (
          <CraftShowcasePage
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onReplayIntro={() => setShowLoader(true)}
          />
        )}
      </div>

      {/* MODALS */}
      {authModalOpen && <AuthModal open onClose={() => setAuthModalOpen(false)} />}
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
