import { gsap as gsapInstance } from 'gsap'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { api, client, collect, restore, signIn, signOut, localDate, eventView, bookingView } from './api'
import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useEffect,
  useCallback,
  useRef
} from 'react';
import {
  Ticket,
  Calendar,
  MapPin,
  Search,
  SlidersHorizontal,
  Plus,
  Minus,
  Trash2,
  Edit3,
  ShieldCheck,
  User,
  LogOut,
  LogIn,
  Sparkles,
  Flame,
  ArrowRight,
  Sun,
  Moon,
  X,
  CheckCircle2,
  AlertCircle,
  Layers,
  Armchair,
  TrendingUp,
  Palette,
  Play,
  RotateCcw,
  Clock,
  Check,
  Cpu,
  Boxes,
  Compass
} from 'lucide-react';

// ============================================================================
// LAYER 1: PURE DOMAIN CONSTANTS & BUSINESS RULES (SRP, DRY, Pure Functions)
// ============================================================================

const CATEGORY_META = {
  concert: {
    label: 'Concert',
    badge: 'violet',
    strip: 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-purple-500',
    glow: 'from-violet-500/30 via-fuchsia-500/10 to-transparent',
    bar: 'bg-violet-500',
    dot: 'bg-violet-500'
  },
  conference: {
    label: 'Conference',
    badge: 'cyan',
    strip: 'bg-gradient-to-r from-cyan-500 via-sky-400 to-blue-500',
    glow: 'from-cyan-500/30 via-sky-500/10 to-transparent',
    bar: 'bg-cyan-500',
    dot: 'bg-cyan-500'
  },
  sports: {
    label: 'Sports',
    badge: 'lime',
    strip: 'bg-gradient-to-r from-lime-400 via-emerald-400 to-green-500',
    glow: 'from-lime-500/30 via-emerald-500/10 to-transparent',
    bar: 'bg-lime-500',
    dot: 'bg-lime-500'
  },
  theatre: {
    label: 'Theatre',
    badge: 'amber',
    strip: 'bg-gradient-to-r from-amber-400 via-orange-400 to-rose-500',
    glow: 'from-amber-500/30 via-orange-500/10 to-transparent',
    bar: 'bg-amber-500',
    dot: 'bg-amber-500'
  }
};


function offsetDateIso(daysOffset, hours = 19, minutes = 30) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hours, minutes, 0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}


function formatPrice(amount) {
  return `$${Number(amount || 0).toLocaleString('en-US')}`;
}

/** Pure domain helpers */
function isEventPast(event, now = new Date()) {
  if (!event?.dateTime) return false;
  return new Date(event.dateTime).getTime() <= now.getTime();
}

function isEventSoldOut(event) {
  return !event || event.seatsAvailable <= 0;
}

function canBookEvent(event, now = new Date()) {
  return Boolean(event) && !isEventPast(event, now) && !isEventSoldOut(event);
}

function validateTicketBooking(event, tickets, now = new Date()) {
  if (!event) return { valid: false, error: 'Event not found.' };
  if (isEventPast(event, now)) {
    return { valid: false, error: 'Cannot book tickets for an event that has already started.' };
  }
  const num = Number(tickets);
  if (!Number.isInteger(num) || num < 1) {
    return { valid: false, error: 'Ticket count must be a whole number of at least 1.' };
  }
  if (num > event.seatsAvailable) {
    return {
      valid: false,
      error: `Only ${event.seatsAvailable} seat${event.seatsAvailable === 1 ? '' : 's'} remaining.`
    };
  }
  return { valid: true, error: null };
}

function validateEventForm(data, existingEvents, editingId = null) {
  const code = (data.eventCode || '').trim().toUpperCase();
  if (!code) return { valid: false, error: 'Event code is required.' };
  const duplicate = existingEvents.find(
    (e) => e.eventCode.toUpperCase() === code && e.id !== editingId
  );
  if (duplicate) {
    return { valid: false, error: `Event code "${code}" is already in use.` };
  }
  if (!(data.name || '').trim()) return { valid: false, error: 'Event name is required.' };
  if (!(data.venue || '').trim()) return { valid: false, error: 'Venue is required.' };
  if (!data.dateTime) return { valid: false, error: 'Date and time are required.' };

  const price = Number(data.ticketPrice);
  if (Number.isNaN(price) || price < 0) {
    return { valid: false, error: 'Ticket price must be a non-negative number.' };
  }

  const seats = Number(data.seatsAvailable);
  if (!Number.isInteger(seats) || seats < 0) {
    return { valid: false, error: 'Available seats must be a whole number (0 or more).' };
  }

  return { valid: true, error: null };
}

function canCancelBooking(booking, liveEvent, currentUserId, now = new Date()) {
  if (!booking || !currentUserId) return false;
  if (booking.userId !== currentUserId) return false;
  if (booking.status !== 'confirmed') return false;
  const eventDate = liveEvent?.dateTime || booking.eventSnapshot?.dateTime;
  if (!eventDate) return false;
  return new Date(eventDate).getTime() > now.getTime();
}

function filterEvents(events, filters) {
  const q = (filters.query || '').trim().toLowerCase();
  return events.filter((ev) => {
    if (q) {
      const hay = `${ev.name} ${ev.venue} ${ev.eventCode} ${ev.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.category && filters.category !== 'all' && ev.category !== filters.category) {
      return false;
    }
    if (filters.dateFrom) {
      const evDay = localDate(ev.dateTime).slice(0, 10);
      if (evDay < filters.dateFrom) return false;
    }
    if (filters.dateTo) {
      const evDay = localDate(ev.dateTime).slice(0, 10);
      if (evDay > filters.dateTo) return false;
    }
    if (typeof filters.maxPrice === 'number' && ev.ticketPrice > filters.maxPrice) {
      return false;
    }
    return true;
  });
}



function formatEventDate(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    return { month: 'TBD', day: '--', full: 'TBD', time: '--:--' };
  }
  return {
    month: d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    day: String(d.getDate()).padStart(2, '0'),
    full: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }),
    time: d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
  };
}

// ============================================================================
// LAYER 2: DEPENDENCY INVERSION SERVICE LAYER & CUSTOM HOOKS (DIP, ISP)
// ============================================================================

const EventBookingContext = createContext(null);

function EventBookingProvider({ children }) {
  const session = useQuery({ queryKey: ['session'], queryFn: restore, staleTime: Infinity })
  const currentUser = session.data
  const query = (name, fn, enabled = true) => ({
    queryKey: ['data', currentUser?.id, name], queryFn: fn,
    enabled: !!currentUser && enabled, refetchInterval: 60000
  })
  const catalog = useQuery(query('events', ({ signal }) => collect('events', eventView, signal)))
  const wallet = useQuery(query('bookings', ({ signal }) => collect('bookings/me', bookingView, signal)))
  const summary = useQuery(query('summary', () => api('bookings/summary'), currentUser?.role === 'admin'))
  const events = catalog.data ?? []
  const bookings = wallet.data ?? []
  const locked = useRef(false)
  const [busy, setBusy] = useState(false)
  const storageKey = currentUser && 'stagepass.booking.' + currentUser.id
  const [unresolved, setUnresolved] = useState(null)
  useEffect(() => {
    try {
      setUnresolved(storageKey ? JSON.parse(sessionStorage.getItem(storageKey)) : null)
    } catch { setUnresolved(null) }
  }, [storageKey])
  const pending = unresolved?.userId === currentUser?.id ? unresolved : null
  const [toasts, setToasts] = useState([]);

  const pushToast = useCallback((title, description = '', variant = 'default') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, title, description, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  async function run(action, message, refresh = true) {
    if (locked.current) return { ok: false, error: 'Please wait for the previous request.' }
    locked.current = true
    setBusy(true)
    try {
      await action()
      if (refresh) await client.invalidateQueries({ queryKey: ['data'] })
      pushToast(message, '', 'success')
      return { ok: true }
    } catch (error) {
      if (error.status === 409) client.invalidateQueries({ queryKey: ['data'] })
      pushToast('Request failed', error.message, 'error')
      return { ok: false, error: error.message, details: error.details }
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  const login = (email, password) => run(() => signIn(email, password), 'Signed in', false)
  const register = (name, email, password) => run(() => signIn(email, password, name), 'Account created', false)
  const logout = () => run(signOut, 'Signed out', false)

  function save(form, id) {
    const check = validateEventForm(form, events, id)
    if (!check.valid) return { ok: false, error: check.error }
    if (new Date(form.dateTime) <= new Date()) return { ok: false, error: 'Choose a future start time.' }
    const { name, venue, category, eventCode } = form
    const data = { name, venue, category, startsAt: new Date(form.dateTime).toISOString(),
      ticketPriceMinor: Math.round(Number(form.ticketPrice) * 100) }
    return id ? run(() => api('events/' + id, 'PUT', data), 'Event updated')
      : run(() => api('events', 'POST', { ...data, eventCode, totalSeats: Number(form.seatsAvailable) }), 'Event published')
  }

  function submitBooking(intent) {
    return run(async () => {
      sessionStorage.setItem(storageKey, JSON.stringify(intent))
      try {
        const receipt = await api('events/' + intent.id + '/book', 'POST', intent.body,
          { 'Idempotency-Key': intent.key })
        if (!receipt?.id) throw new Error('Booking status unknown. Retry the original booking.')
      } catch (error) {
        if (![400, 404, 409].includes(error.status)) {
          setUnresolved(intent)
          throw error
        }
        sessionStorage.removeItem(storageKey)
        setUnresolved(null)
        throw error
      }
      sessionStorage.removeItem(storageKey)
      setUnresolved(null)
    }, 'Booking confirmed')
  }

  function bookTickets(id, ticketCount, expectedUnitPriceMinor) {
    const event = events.find(e => e.id === id)
    if (pending) return { ok: false, error: 'Close this window and resolve your previous booking first.' }
    const check = validateTicketBooking(event, ticketCount)
    if (!check.valid) return { ok: false, error: check.error }
    return submitBooking({ id, name: event.name, userId: currentUser.id, key: crypto.randomUUID(),
      body: { ticketCount: Number(ticketCount), expectedUnitPriceMinor } })
  }

  const value = {
    currentUser, login, register, logout, busy, events, bookings, bookTickets,
    pending, retryBooking: () => submitBooking(pending),
    createEvent: form => save(form), updateEvent: (id, form) => save(form, id),
    deleteEvent: id => window.confirm('Archive this event? Existing passes will remain in booking history.') &&
      run(() => api('events/' + id, 'DELETE'), 'Event archived'),
    addSeats: (id, seats) => run(() => api('events/' + id + '/add-seats', 'POST', { seats: Number(seats) }), 'Seats added'),
    cancelBooking: id => window.confirm('Cancel this pass and return its seats?') &&
      run(() => api('bookings/' + id + '/cancel', 'POST'), 'Booking cancelled'),
    summary: summary.data, loading: session.isLoading || catalog.isLoading || wallet.isLoading,
    failure: session.error || catalog.error || wallet.error || summary.error,
    toasts, pushToast, dismissToast
  }

  return <EventBookingContext.Provider value={value}>{children}</EventBookingContext.Provider>;
}

function useAuth() {
  const ctx = useContext(EventBookingContext);
  return {
    currentUser: ctx.currentUser,
    login: ctx.login,
    register: ctx.register,
    logout: ctx.logout,

  };
}

function useEvents() {
  const ctx = useContext(EventBookingContext);
  return {
    events: ctx.events,
    createEvent: ctx.createEvent,
    updateEvent: ctx.updateEvent,
    deleteEvent: ctx.deleteEvent,
    addSeats: ctx.addSeats
  };
}

function useBookings() {
  const ctx = useContext(EventBookingContext);
  return {
    bookings: ctx.bookings,
    bookTickets: ctx.bookTickets,
    cancelBooking: ctx.cancelBooking
  };
}

function useToast() {
  const ctx = useContext(EventBookingContext);
  return {
    toasts: ctx.toasts,
    pushToast: ctx.pushToast,
    dismissToast: ctx.dismissToast
  };
}


function useGsap() {

  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);


    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  return { gsap: reducedMotion ? null : gsapInstance, reducedMotion };
}

// ============================================================================
// THEATRICAL GSAP PRELOADER (Split Curtain, Perforated Seam & Ticket Reveal)
// ============================================================================

const LOADER_LETTERS = 'STAGEPASS'.split('');

function StagepassLoader({ onComplete }) {
  const { gsap, reducedMotion } = useGsap();
  const rootRef = useRef(null);
  const [percent, setPercent] = useState(0);
  const [statusText, setStatusText] = useState('CALIBRATING STAGE LIGHTS...');
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    if (reducedMotion) {
      finish();
      return;
    }

    const fallbackTimer = setTimeout(() => {
      finish();
    }, 2600);

    if (!gsap || !rootRef.current) {
      return () => clearTimeout(fallbackTimer);
    }

    clearTimeout(fallbackTimer);

    const ctx = gsap.context(() => {
      const counter = { val: 0 };

      gsap.to('.js-eq-bar', {
        scaleY: () => 0.35 + Math.random() * 0.95,
        duration: 0.28,
        repeat: -1,
        yoyo: true,
        stagger: { each: 0.06, from: 'center' },
        ease: 'sine.inOut'
      });

      gsap.fromTo(
        '.js-loader-beam',
        { xPercent: -60, opacity: 0.2 },
        { xPercent: 60, opacity: 0.55, duration: 1.8, ease: 'power2.inOut', repeat: -1, yoyo: true }
      );

      const tl = gsap.timeline({ onComplete: finish });

      tl.fromTo(
        '.js-loader-letter',
        { y: 36, opacity: 0, rotateX: -65 },
        { y: 0, opacity: 1, rotateX: 0, duration: 0.55, stagger: 0.045, ease: 'back.out(1.6)' }
      )
        .fromTo(
          '.js-loader-accent',
          { scaleX: 0, opacity: 0 },
          { scaleX: 1, opacity: 1, duration: 0.45, ease: 'power3.out' },
          '-=0.3'
        )
        .to(
          counter,
          {
            val: 100,
            duration: 1.35,
            ease: 'power2.inOut',
            onUpdate: () => {
              const p = Math.round(counter.val);
              setPercent(p);
              if (p < 38) setStatusText('CALIBRATING STAGE LIGHTS...');
              else if (p < 76) setStatusText('SYNCING LIVE INVENTORY...');
              else setStatusText('PRINTING DIGITAL PASSES...');
            }
          },
          '-=0.25'
        )
        .to('.js-loader-center', { opacity: 0, scale: 0.94, duration: 0.25, ease: 'power2.in' })
        .fromTo(
          '.js-seam-flash',
          { scaleX: 0, opacity: 1 },
          { scaleX: 1, opacity: 1, duration: 0.24, ease: 'expo.out' },
          '-=0.1'
        )
        .to('.js-seam-flash', { opacity: 0, duration: 0.18 })
        .to('.js-curtain-top', { yPercent: -100, duration: 0.72, ease: 'expo.inOut' }, '-=0.05')
        .to('.js-curtain-bottom', { yPercent: 100, duration: 0.72, ease: 'expo.inOut' }, '<');
    }, rootRef);

    return () => {
      clearTimeout(fallbackTimer);
      ctx.revert();
    };
  }, [gsap, reducedMotion, finish]);

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-50 overflow-hidden select-none"
      aria-label="Loading STAGEPASS"
    >
      <div className="js-curtain-top absolute inset-x-0 top-0 h-1/2 bg-[#09090B] border-b border-dashed border-zinc-700/80 overflow-hidden">
        <div className="js-loader-beam pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-96 rounded-full bg-gradient-to-b from-violet-500/30 via-cyan-500/15 to-transparent blur-3xl" />
      </div>

      <div className="js-curtain-bottom absolute inset-x-0 bottom-0 h-1/2 bg-[#09090B] border-t border-dashed border-zinc-700/80 overflow-hidden">
        <div className="pointer-events-none absolute -bottom-24 left-1/2 -translate-x-1/2 h-72 w-96 rounded-full bg-gradient-to-t from-amber-500/20 via-violet-500/10 to-transparent blur-3xl" />
      </div>

      <div className="js-seam-flash pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] bg-gradient-to-r from-violet-500 via-cyan-400 to-amber-400 shadow-[0_0_24px_rgba(139,92,246,0.95)] opacity-0" />

      <div className="js-loader-center relative z-10 flex h-full w-full flex-col items-center justify-center px-6 text-zinc-50">
        <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-hidden py-1">
          {LOADER_LETTERS.map((ch, idx) => (
            <span
              key={idx}
              className="js-loader-letter inline-block text-3xl sm:text-5xl md:text-6xl font-black tracking-[0.18em] text-zinc-50"
            >
              {ch}
            </span>
          ))}
        </div>

        <div className="js-loader-accent mt-3 h-1 w-48 sm:w-64 rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-amber-400 origin-center" />

        <div className="mt-7 flex items-end gap-1.5 h-7" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((bar) => (
            <span
              key={bar}
              className="js-eq-bar w-1.5 h-full rounded-full bg-gradient-to-t from-violet-500 to-cyan-300 origin-bottom"
            />
          ))}
        </div>

        <div className="mt-5 flex flex-col items-center gap-1.5 font-mono">
          <span className="text-2xl sm:text-3xl font-bold tabular-nums tracking-wider text-zinc-100">
            {String(percent).padStart(2, '0')}%
          </span>
          <span className="text-[11px] tracking-[0.22em] text-zinc-400 uppercase">
            {statusText}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={finish}
        className="absolute bottom-6 right-6 z-20 rounded-full border border-zinc-700/80 bg-zinc-900/80 px-3.5 py-1.5 text-xs font-mono text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer backdrop-blur-sm"
      >
        Skip Intro &rarr;
      </button>
    </div>
  );
}

// ============================================================================
// LAYER 3: REUSABLE SHADCN/UI COMPONENT PRIMITIVES (OCP, LSP, Composition)
// ============================================================================

function cn(...classes) {
  return classes.filter(Boolean).join(' ');
}

function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...props
}) {
  const variants = {
    primary:
      'bg-zinc-900 text-zinc-50 hover:bg-zinc-800 dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-200 shadow-sm',
    secondary:
      'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700',
    outline:
      'border border-zinc-200 bg-transparent text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800/80',
    ghost:
      'bg-transparent text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
    destructive:
      'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 shadow-sm'
  };

  const sizes = {
    sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
    md: 'h-9 px-4 text-sm rounded-lg gap-2',
    lg: 'h-11 px-6 text-sm rounded-xl gap-2',
    icon: 'h-9 w-9 rounded-lg justify-center'
  };

  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/60 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
        variants[variant] || variants.primary,
        sizes[size] || sizes.md,
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

function Badge({ variant = 'default', className = '', children }) {
  const variants = {
    default: 'bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950',
    secondary: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    outline: 'border border-zinc-200 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300',
    destructive: 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/30',
    success: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30',
    violet: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border border-violet-500/30',
    cyan: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30',
    lime: 'bg-lime-500/15 text-lime-700 dark:text-lime-300 border border-lime-500/30',
    amber: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium tracking-wide',
        variants[variant] || variants.default,
        className
      )}
    >
      {children}
    </span>
  );
}

function Card({ className = '', children, ...props }) {
  return (
    <div
      className={cn(
        'rounded-xl border border-zinc-200 bg-white text-zinc-950 shadow-sm dark:border-zinc-800/90 dark:bg-[#121216] dark:text-zinc-50',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

function CardHeader({ className = '', children }) {
  return <div className={cn('p-6 pb-3 space-y-1', className)}>{children}</div>;
}

function CardTitle({ className = '', children }) {
  return <h3 className={cn('text-lg font-semibold tracking-tight', className)}>{children}</h3>;
}

function CardDescription({ className = '', children }) {
  return <p className={cn('text-sm text-zinc-500 dark:text-zinc-400', className)}>{children}</p>;
}

function CardContent({ className = '', children }) {
  return <div className={cn('p-6 pt-3', className)}>{children}</div>;
}

function Input({ className = '', ...props }) {
  return (
    <input
      className={cn(
        'flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:placeholder:text-zinc-500',
        className
      )}
      {...props}
    />
  );
}

function Label({ className = '', children, ...props }) {
  return (
    <label
      className={cn('text-xs font-medium text-zinc-700 dark:text-zinc-300', className)}
      {...props}
    >
      {children}
    </label>
  );
}

function Select({ className = '', children, ...props }) {
  return (
    <select
      className={cn(
        'flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

function Separator({ className = '' }) {
  return <div className={cn('h-px w-full bg-zinc-200 dark:bg-zinc-800', className)} />;
}

function Progress({ value = 0, className = '', indicatorClassName = 'bg-violet-500' }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(
        'h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800',
        className
      )}
    >
      <div
        className={cn('h-full rounded-full transition-all duration-300', indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

function TabsList({ className = '', children }) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900',
        className
      )}
    >
      {children}
    </div>
  );
}

function TabsTrigger({ active, onClick, className = '', children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
        active
          ? 'bg-white text-zinc-950 shadow-sm dark:bg-zinc-800 dark:text-zinc-50'
          : 'text-zinc-600 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100',
        className
      )}
    >
      {children}
    </button>
  );
}

function Dialog({ open, onClose, title, description, children, footer, maxWidth = 'max-w-md' }) {
  const { gsap } = useGsap();
  const panelRef = useRef(null);
  const titleId = React.useId()

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    const panel = panelRef.current
    const controls = () => [...panel.querySelectorAll('button:enabled,input:enabled,select:enabled,a[href],textarea:enabled')]
    controls()[0]?.focus()
    function contain(event) {
      if (event.key !== 'Tab') return
      const items = controls()
      const first = items[0], last = items.at(-1)
      if (!panel.contains(document.activeElement) ||
          document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
    document.addEventListener('keydown', contain)
    return () => {
      document.removeEventListener('keydown', contain)
      previous?.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !gsap || !panelRef.current) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { scale: 0.92, y: 20, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 0.34, ease: 'back.out(1.5)' }
      );
    }, panelRef);
    return () => ctx.revert();
  }, [open, gsap]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal="true"
    >
      <div
        ref={panelRef}
        className={cn(
          'relative w-full rounded-xl border border-zinc-200 bg-white text-zinc-950 shadow-2xl dark:border-zinc-800 dark:bg-[#121216] dark:text-zinc-50 overflow-hidden',
          maxWidth
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 p-5 pb-3 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 id={titleId} className="text-base font-semibold tracking-tight">{title}</h3>
            {description && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 max-h-[72vh] overflow-y-auto">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function ToastViewport() {
  const { toasts, dismissToast } = useToast();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'flex items-start gap-3 rounded-xl border p-3.5 shadow-lg backdrop-blur-md',
            t.variant === 'error'
              ? 'border-red-500/40 bg-red-950/90 text-red-50'
              : t.variant === 'success'
              ? 'border-emerald-500/40 bg-zinc-950/95 text-zinc-50'
              : 'border-zinc-700 bg-zinc-900/95 text-zinc-50'
          )}
        >
          {t.variant === 'error' ? (
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold">{t.title}</p>
            {t.description && <p className="text-xs text-zinc-300 mt-0.5">{t.description}</p>}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function AppShell({ theme, header, children }) {
  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen bg-[#FAFAFA] text-zinc-950 dark:bg-[#09090B] dark:text-zinc-50 transition-colors duration-200 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md dark:border-zinc-800/80 dark:bg-[#09090B]/85">
          {header}
        </header>
        <main className="flex-1 py-6 sm:py-8">{children}</main>
        <footer className="border-t border-zinc-200 dark:border-zinc-800/80 py-6 text-center text-xs text-zinc-500 font-mono">
          STAGEPASS &bull; Live events and digital passes
        </footer>
        <ToastViewport />
      </div>
    </div>
  );
}

function PageContainer({ className = '', children }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>
      {children}
    </div>
  );
}

function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="space-y-1">
        {eyebrow && (
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-violet-600 dark:text-violet-400">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h1>
        {description && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

// ============================================================================
// LAYER 4: FEATURE COMPONENTS (ISP, Derived State, 11 Visual Design Principles)
// ============================================================================

function FeaturedHero({ event, onBook, animateTrigger }) {
  const { gsap } = useGsap();
  const heroRef = useRef(null);

  useEffect(() => {
    if (!gsap || !heroRef.current || !animateTrigger) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-hero-item',
        { y: 24, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.65, stagger: 0.08, ease: 'power3.out' }
      );
      gsap.to('.js-hero-orb', {
        y: -14,
        x: 10,
        scale: 1.06,
        duration: 3.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      });
    }, heroRef);
    return () => ctx.revert();
  }, [gsap, animateTrigger, event?.id]);

  if (!event) return null;

  const meta = CATEGORY_META[event.category] || CATEGORY_META.concert;
  const dateInfo = formatEventDate(event.dateTime);
  const bookable = canBookEvent(event);
  const soldPct = Math.round(((event.totalSeats - event.seatsAvailable) / Math.max(event.totalSeats, 1)) * 100);

  const handleMouseMove = (e) => {
    if (!gsap || !heroRef.current) return;
    const rect = heroRef.current.getBoundingClientRect();
    const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -4;
    const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 4;
    gsap.to(heroRef.current, {
      rotateX: rx,
      rotateY: ry,
      transformPerspective: 900,
      duration: 0.35,
      ease: 'power2.out'
    });
  };

  const handleMouseLeave = () => {
    if (!gsap || !heroRef.current) return;
    gsap.to(heroRef.current, {
      rotateX: 0,
      rotateY: 0,
      duration: 0.55,
      ease: 'power3.out'
    });
  };

  return (
    <section
      ref={heroRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111115] p-6 sm:p-8 lg:p-10 shadow-sm will-change-transform"
    >
      <div
        className={cn(
          'js-hero-orb pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-gradient-to-br blur-3xl opacity-80',
          meta.glow
        )}
      />

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-5">
          <div className="js-hero-item flex flex-wrap items-center gap-2">
            <Badge variant={meta.badge}>
              <Sparkles className="h-3 w-3" />
              Featured Spotlight
            </Badge>
            <Badge variant="outline" className="font-mono">
              {event.eventCode}
            </Badge>
          </div>

          <h1 className="js-hero-item text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-tight leading-[1.08]">
            {event.name}
          </h1>

          <div className="js-hero-item flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-zinc-600 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-violet-500" />
              {dateInfo.full} &bull; {dateInfo.time}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-violet-500" />
              {event.venue}
            </span>
          </div>

          <div className="js-hero-item flex flex-wrap items-center gap-4 pt-1">
            <Button size="lg" onClick={onBook} disabled={!bookable}>
              {bookable ? (
                <>
                  Reserve Pass &bull; {formatPrice(event.ticketPrice)}
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : isEventPast(event) ? (
                'Event Ended'
              ) : (
                'Sold Out'
              )}
            </Button>
            <span className="text-xs font-mono text-zinc-500">
              {event.seatsAvailable} seats left &bull; Instant digital stub
            </span>
          </div>
        </div>

        <div className="lg:col-span-5 js-hero-item">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/75 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono uppercase tracking-widest text-zinc-500">
                Live Stage Capacity
              </span>
              <Badge variant={event.seatsAvailable <= 20 ? 'destructive' : 'success'}>
                {event.seatsAvailable <= 20 ? (
                  <>
                    <Flame className="h-3 w-3" /> Almost Sold Out
                  </>
                ) : (
                  'Open'
                )}
              </Badge>
            </div>

            <div className="flex items-baseline justify-between font-mono">
              <div>
                <span className="text-3xl font-bold tabular-nums">{event.seatsAvailable}</span>
                <span className="text-xs text-zinc-500 ml-1.5">/ {event.totalSeats} seats</span>
              </div>
              <span className="text-xs font-semibold text-violet-600 dark:text-violet-400">
                {soldPct}% booked
              </span>
            </div>

            <Progress value={soldPct} indicatorClassName={meta.bar} />

            <div className="grid grid-cols-2 gap-3 pt-1 text-xs font-mono">
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5 bg-white dark:bg-zinc-900/60">
                <span className="text-[10px] uppercase text-zinc-500 block">Admission</span>
                <span className="font-bold text-sm">{formatPrice(event.ticketPrice)}</span>
              </div>
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-2.5 bg-white dark:bg-zinc-900/60">
                <span className="text-[10px] uppercase text-zinc-500 block">Date</span>
                <span className="font-bold text-sm">
                  {dateInfo.month} {dateInfo.day}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function FilterDock({ filters, onChange, onReset, maxAvailablePrice, resultCount }) {
  const categories = [
    { id: 'all', label: 'All Events' },
    { id: 'concert', label: 'Concert' },
    { id: 'conference', label: 'Conference' },
    { id: 'sports', label: 'Sports' },
    { id: 'theatre', label: 'Theatre' }
  ];

  const hasActiveFilters =
    Boolean(filters.query) ||
    filters.category !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    filters.maxPrice < maxAvailablePrice;

  return (
    <Card className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
          <Input
            aria-label="Search events"
            value={filters.query}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            placeholder="Search by event name, venue, or code (e.g., STG-2026)..."
            className="pl-9"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => {
            const active = filters.category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onChange({ ...filters, category: cat.id })}
                className={cn(
                  'rounded-full px-3 py-1.5 text-xs font-medium transition-all cursor-pointer',
                  active
                    ? 'bg-zinc-900 text-zinc-50 dark:bg-zinc-50 dark:text-zinc-950 shadow-sm'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:bg-zinc-800'
                )}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 pt-2 border-t border-zinc-200/70 dark:border-zinc-800/80 items-end">
        <div className="lg:col-span-3 space-y-1">
          <Label htmlFor="field-from-date">From Date</Label>
          <Input id="field-from-date"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => onChange({ ...filters, dateFrom: e.target.value })}
          />
        </div>

        <div className="lg:col-span-3 space-y-1">
          <Label htmlFor="field-to-date">To Date</Label>
          <Input id="field-to-date"
            type="date"
            value={filters.dateTo}
            onChange={(e) => onChange({ ...filters, dateTo: e.target.value })}
          />
        </div>

        <div className="lg:col-span-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <Label htmlFor="field-max-ticket-price">Max Ticket Price</Label>
            <span className="font-mono font-semibold tabular-nums">
              {formatPrice(filters.maxPrice)}
            </span>
          </div>
          <input id="field-max-ticket-price"
            type="range"
            min={0}
            max={maxAvailablePrice}
            step={0.01}
            value={filters.maxPrice}
            onChange={(e) => onChange({ ...filters, maxPrice: Number(e.target.value) })}
            className="w-full accent-violet-500 cursor-pointer"
          />
        </div>

        <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
          <span className="text-xs font-mono text-zinc-500">{resultCount} shown</span>
          <Button variant="ghost" size="sm" onClick={onReset} disabled={!hasActiveFilters}>
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
        </div>
      </div>
    </Card>
  );
}

/**
 * Self-contained 16:9 atmospheric stage artwork per category (with optional imageUrl support).
 * Guarantees zero broken images while delivering a concert-poster visual header.
 */
function EventCardMedia({ event }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (event.imageUrl && !imgFailed) {
    return (
      <img
        src={event.imageUrl}
        alt={event.name}
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
      />
    );
  }

  const uid = `art-${event.id}`;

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
    );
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
        <ellipse cx="200" cy="186" rx="58" ry="16" fill="none" stroke="#BEF264" strokeWidth="1.8" opacity="0.55" />
        <line x1="200" y1="152" x2="200" y2="225" stroke="#BEF264" strokeWidth="1.4" opacity="0.4" />
        {/* Stadium stands silhouette */}
        <path d="M0 152 Q200 112 400 152 L400 132 Q200 94 0 132 Z" fill="#040D09" opacity="0.85" />
      </svg>
    );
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
    );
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
  );
}

function EventCard({ event, onBook }) {
  const meta = CATEGORY_META[event.category] || CATEGORY_META.concert;
  const dateInfo = formatEventDate(event.dateTime);
  const past = isEventPast(event);
  const soldOut = isEventSoldOut(event);
  const bookable = canBookEvent(event);
  const pctLeft = Math.round((event.seatsAvailable / Math.max(event.totalSeats, 1)) * 100);
  const almostSoldOut = bookable && pctLeft <= 15;

  return (
    <Card
      className={cn(
        'js-event-card group flex flex-col overflow-hidden transition-all duration-200',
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
            <Badge variant="destructive" className="animate-pulse backdrop-blur-md bg-red-600/85 text-white border-red-400/40">
              <Flame className="h-3 w-3" /> Almost Sold Out
            </Badge>
          )}
          {soldOut && !past && (
            <Badge variant="secondary" className="backdrop-blur-md bg-zinc-900/85 text-zinc-200 border border-zinc-700">
              Sold Out
            </Badge>
          )}
          {past && (
            <Badge variant="outline" className="backdrop-blur-md bg-zinc-900/80 text-zinc-200 border-zinc-600">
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

            <Button size="sm" onClick={onBook} disabled={!bookable}>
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
  );
}

function ProceduralBarcode({ seed }) {
  const bars = useMemo(() => {
    const str = String(seed || 'STG');
    const result = [];
    for (let i = 0; i < 28; i++) {
      const code = str.charCodeAt(i % str.length) + i * 17;
      result.push({ x: i * 4, w: code % 3 === 0 ? 2.5 : 1.3 });
    }
    return result;
  }, [seed]);

  return (
    <svg viewBox="0 0 112 28" className="h-7 w-28 text-zinc-800 dark:text-zinc-200" aria-hidden="true">
      {bars.map((b, idx) => (
        <rect key={idx} x={b.x} y="0" width={b.w} height="28" fill="currentColor" rx="0.5" />
      ))}
    </svg>
  );
}

function TicketStubCard({ booking, canCancel, onCancel }) {
  const { gsap } = useGsap();
  const cardRef = useRef(null);
  const stampRef = useRef(null);
  const prevStatusRef = useRef(booking.status);

  const ev = booking.eventSnapshot;
  const meta = CATEGORY_META[ev.category] || CATEGORY_META.concert;
  const dateInfo = formatEventDate(ev.dateTime);
  const isCancelled = booking.status === 'cancelled';

  useEffect(() => {
    const justCancelled = prevStatusRef.current !== 'cancelled' && booking.status === 'cancelled';
    prevStatusRef.current = booking.status;

    if (!justCancelled || !gsap || !stampRef.current || !cardRef.current) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline();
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
      });
    }, cardRef);

    return () => ctx.revert();
  }, [booking.status, gsap]);

  return (
    <div ref={cardRef} className="js-ticket-stub">
      <Card
        className={cn(
          'relative overflow-hidden flex flex-col sm:flex-row transition-all duration-200',
          !isCancelled && 'hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md',
          isCancelled && 'opacity-75'
        )}
      >
        {!isCancelled && (
          <div className="pointer-events-none absolute inset-0 opacity-0 hover:opacity-100 transition-opacity duration-500 bg-gradient-to-tr from-transparent via-white/5 to-transparent" />
        )}

        {isCancelled && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <span
              ref={stampRef}
              className="-rotate-12 border-2 border-red-500/70 bg-red-500/5 text-red-500/80 px-4 py-1 text-xl font-mono font-black tracking-[0.25em] uppercase rounded shadow-sm"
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
  );
}

function KpiCard({ label, value, numericValue, prefix = '', icon: Icon }) {
  const { gsap } = useGsap();
  const [displayNum, setDisplayNum] = useState(numericValue ?? 0);

  useEffect(() => {
    if (typeof numericValue !== 'number') return;
    if (!gsap) {
      setDisplayNum(numericValue);
      return;
    }
    const obj = { val: 0 };
    const tween = gsap.to(obj, {
      val: numericValue,
      duration: 0.9,
      ease: 'power2.out',
      onUpdate: () => setDisplayNum(Math.round(obj.val * 100) / 100)
    });
    return () => tween.kill();
  }, [numericValue, gsap]);

  const renderedValue =
    typeof numericValue === 'number' ? `${prefix}${displayNum.toLocaleString()}` : value;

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
  );
}

// ============================================================================
// MODALS (Booking with Seat-Cluster Dots, Auth, Admin CRUD, Add Seats)
// ============================================================================

function BookingModal({ event, onClose, onConfirm }) {
  const { gsap } = useGsap();
  const [tickets, setTickets] = useState(1);
  const [animatedTotal, setAnimatedTotal] = useState(event?.ticketPrice || 0);
  const [error, setError] = useState('');
  const dotsRef = useRef(null);
  const prevTotalRef = useRef(event?.ticketPrice || 0);

  useEffect(() => {
    setTickets(1);
    setError('');
    const initial = event?.ticketPrice || 0;
    setAnimatedTotal(initial);
    prevTotalRef.current = initial;
  }, [event?.id]);

  useEffect(() => {
    if (!event) return;
    const targetTotal = event.ticketPrice * tickets;

    if (!gsap) {
      setAnimatedTotal(targetTotal);
      prevTotalRef.current = targetTotal;
      return;
    }

    const priceProxy = { val: prevTotalRef.current };
    const priceTween = gsap.to(priceProxy, {
      val: targetTotal,
      duration: 0.35,
      ease: 'power2.out',
      onUpdate: () => setAnimatedTotal(Math.round(priceProxy.val * 100) / 100),
      onComplete: () => {
        prevTotalRef.current = targetTotal;
      }
    });

    const ctx = gsap.context(() => {
      const targetDot = dotsRef.current?.querySelector(`[data-seat-idx="${tickets - 1}"]`);
      if (targetDot) {
        gsap.fromTo(
          targetDot,
          { scale: 1.55 },
          { scale: 1.1, duration: 0.45, ease: 'elastic.out(1, 0.5)' }
        );
      }
    }, dotsRef);

    return () => {
      priceTween.kill();
      ctx.revert();
    };
  }, [tickets, event, gsap]);

  if (!event) return null;
  const meta = CATEGORY_META[event.category] || CATEGORY_META.concert;
  const dateInfo = formatEventDate(event.dateTime);
  const previewDots = Math.min(event.seatsAvailable, 24);

  const handleSubmit = async () => {
    const res = await onConfirm(event.id, tickets);
    if (res && !res.ok) setError(res.error);
  };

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
              const claimed = i < tickets;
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
              );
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
                setError('');
                setTickets((t) => Math.max(1, t - 1));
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
                setError('');
                setTickets((t) => Math.min(event.seatsAvailable, t + 1));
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
  );
}

function AuthModal({ open, onClose }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const res = await (mode === 'login' ? login(email, password) : register(name, email, password));
    if (!res.ok) {
      setError(res.error);
    } else {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'login' ? 'Sign in to STAGEPASS' : 'Create your STAGEPASS account'}
      description={mode === 'login' ? 'Access your events and digital passes.' : 'Use a password with at least 12 characters.'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <TabsList className="w-full grid grid-cols-2">
          <TabsTrigger active={mode === 'login'} onClick={() => setMode('login')} className="justify-center">
            Sign In
          </TabsTrigger>
          <TabsTrigger active={mode === 'register'} onClick={() => setMode('register')} className="justify-center">
            Register
          </TabsTrigger>
        </TabsList>

        {mode === 'register' && (
          <div className="space-y-1">
            <Label htmlFor="field-full-name">Full Name</Label>
            <Input id="field-full-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Taylor"
              required
            />
          </div>
        )}

        <div className="space-y-1">
          <Label htmlFor="field-email">Email</Label>
          <Input id="field-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="field-password">Password</Label>
          <Input id="field-password"
            type="password"
            minLength={12} maxLength={256}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
          />
        </div>



        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <Button type="submit" className="w-full">
          {mode === 'login' ? 'Sign In' : 'Create Account'}
        </Button>
      </form>
    </Dialog>
  );
}

function EventFormModal({ open, initialEvent, onClose, onSave }) {
  const [form, setForm] = useState({
    eventCode: '',
    name: '',
    venue: '',
    category: 'concert',
    dateTime: offsetDateIso(10, 19, 0),
    ticketPrice: 90,
    seatsAvailable: 100
  });
  const [error, setError] = useState('');

  useEffect(() => {
    if (initialEvent) {
      setForm({
        eventCode: initialEvent.eventCode,
        name: initialEvent.name,
        venue: initialEvent.venue,
        category: initialEvent.category,
        dateTime: localDate(initialEvent.dateTime),
        ticketPrice: initialEvent.ticketPrice,
        seatsAvailable: initialEvent.seatsAvailable
      });
    } else {
      setForm({
        eventCode: `STG-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        name: '',
        venue: '',
        category: 'concert',
        dateTime: offsetDateIso(14, 19, 30),
        ticketPrice: 95,
        seatsAvailable: 100
      });
    }
    setError('');
  }, [initialEvent, open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await onSave(form);
    if (!res.ok) {
      setError(res.error);
    } else {
      onClose();
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initialEvent ? 'Edit Event' : 'Create New Event'}
      description="Event codes must be unique across the catalog."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="field-unique-event-code">Unique Event Code</Label>
            <Input id="field-unique-event-code"
              disabled={!!initialEvent}
              value={form.eventCode}
              onChange={(e) => setForm({ ...form, eventCode: e.target.value })}
              placeholder="STG-2026-SHOW"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="field-category">Category</Label>
            <Select id="field-category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              <option value="concert">Concert</option>
              <option value="conference">Conference</option>
              <option value="sports">Sports</option>
              <option value="theatre">Theatre</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="field-event-title">Event Title</Label>
          <Input id="field-event-title"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Synthwave Nights Live"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="field-venue">Venue</Label>
          <Input id="field-venue"
            value={form.venue}
            onChange={(e) => setForm({ ...form, venue: e.target.value })}
            placeholder="Grand Arena, City"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor="field-price-">Price ($)</Label>
            <Input id="field-price-"
              type="number"
              min={0}
              step={0.01}
              value={form.ticketPrice}
              onChange={(e) => setForm({ ...form, ticketPrice: e.target.value })}
              required
            />
          </div>
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor="field-seats-available">Seats Available</Label>
            <Input id="field-seats-available"
              type="number"
              min={0}
              disabled={!!initialEvent}
              value={form.seatsAvailable}
              onChange={(e) => setForm({ ...form, seatsAvailable: e.target.value })}
              required
            />
          </div>
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor="field-date-amp-time">Date &amp; Time</Label>
            <Input id="field-date-amp-time"
              type="datetime-local"
              value={form.dateTime}
              onChange={(e) => setForm({ ...form, dateTime: e.target.value })}
              required
            />
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">{initialEvent ? 'Save Changes' : 'Publish Event'}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function AddSeatsModal({ event, onClose, onConfirm }) {
  const [seats, setSeats] = useState(25);
  const [error, setError] = useState('');

  useEffect(() => {
    setSeats(25);
    setError('');
  }, [event?.id]);

  if (!event) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const res = await onConfirm(event.id, seats);
    if (!res.ok) setError(res.error);
    else onClose();
  };

  return (
    <Dialog
      open={Boolean(event)}
      onClose={onClose}
      title="Replenish Seat Capacity"
      description={`${event.eventCode} • Currently ${event.seatsAvailable} seats available`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1">
          <Label htmlFor="field-seats-to-add">Seats to Add</Label>
          <Input id="field-seats-to-add"
            type="number"
            min={1}
            value={seats}
            onChange={(e) => setSeats(e.target.value)}
            required
          />
        </div>
        {error && (
          <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Add +{seats || 0} Seats</Button>
        </div>
      </form>
    </Dialog>
  );
}

// ============================================================================
// MOTION & CRAFT SHOWCASE PAGE
// ============================================================================

function CraftShowcasePage({ theme, onToggleTheme, onReplayIntro }) {
  const { gsap } = useGsap();
  const [stampDemoActive, setStampDemoActive] = useState(false);
  const demoStubRef = useRef(null);
  const demoStampRef = useRef(null);

  const triggerStampTest = () => {
    setStampDemoActive(true);
    setTimeout(() => {
      if (!gsap || !demoStampRef.current || !demoStubRef.current) return;
      const tl = gsap.timeline();
      tl.fromTo(
        demoStampRef.current,
        { scale: 2.8, opacity: 0, rotation: -26 },
        { scale: 1, opacity: 1, rotation: -12, duration: 0.32, ease: 'expo.in' }
      ).to(demoStubRef.current, {
        keyframes: [
          { x: -3, y: 2, duration: 0.04 },
          { x: 3, y: -2, duration: 0.04 },
          { x: 0, y: 0, duration: 0.05 }
        ]
      });
    }, 20);
  };

  const architecturePillars = [
    {
      icon: Cpu,
      title: 'SOLID & Pure Domain Rules',
      desc: 'Validation, filtering, and cancellation policies live in pure, testable functions decoupled from React UI.'
    },
    {
      icon: Boxes,
      title: 'Dependency Inversion Hooks',
      desc: 'Components consume focused hooks (useAuth, useEvents, useBookings, useGsap) instead of concrete storage.'
    },
    {
      icon: Compass,
      title: '11 Visual Design Principles',
      desc: 'Asymmetrical balance, high-contrast typography, category rhythm, generous whitespace, and clear visual hierarchy.'
    }
  ];

  return (
    <PageContainer className="space-y-8">
      <PageHeader
        eyebrow="GSAP Motion & Design System"
        title="Motion & Craft"
        description="Preview the ticket cancellation animation, replay the intro and compare light and dark themes."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="primary" size="sm" onClick={onReplayIntro}>
              <Play className="h-3.5 w-3.5" />
              Replay Intro
            </Button>
            <Button variant="outline" size="sm" onClick={onToggleTheme}>
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {theme === 'dark' ? 'Light' : 'Dark'}
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-violet-500" />
            Interactive Motion Lab
          </CardTitle>
          <CardDescription>
            Test the theatrical split-curtain preloader and the CANCELLED rubber-stamp impact physics live.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div
            ref={demoStubRef}
            className="relative flex-1 w-full rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-4 flex items-center justify-between"
          >
            <div>
              <span className="text-[10px] font-mono uppercase text-zinc-500">DEMO PASS &bull; STG-LAB</span>
              <p className="font-semibold text-sm">GSAP Stamp Slam Sandbox</p>
            </div>
            <Badge variant={stampDemoActive ? 'destructive' : 'success'}>
              {stampDemoActive ? 'CANCELLED' : 'CONFIRMED'}
            </Badge>
            {stampDemoActive && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span
                  ref={demoStampRef}
                  className="-rotate-12 border-2 border-red-500/80 bg-red-500/10 text-red-500 px-3 py-0.5 text-base font-mono font-black tracking-[0.22em] uppercase rounded"
                >
                  CANCELLED
                </span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={triggerStampTest}>
              Test Stamp Slam
            </Button>
            {stampDemoActive && (
              <Button variant="ghost" size="sm" onClick={() => setStampDemoActive(false)}>
                Reset
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {architecturePillars.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title}>
              <CardHeader>
                <div className="w-9 h-9 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 flex items-center justify-center mb-2">
                  <Icon className="h-4 w-4" />
                </div>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-zinc-600 dark:text-zinc-400">{item.desc}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>shadcn/ui Primitive Tokens</CardTitle>
          <CardDescription>Consistent variants shared across Discover, My Bookings, and Admin Studio.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm">Primary</Button>
            <Button variant="secondary" size="sm">Secondary</Button>
            <Button variant="outline" size="sm">Outline</Button>
            <Button variant="ghost" size="sm">Ghost</Button>
            <Button variant="destructive" size="sm">Destructive</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="violet">Concert</Badge>
            <Badge variant="cyan">Conference</Badge>
            <Badge variant="lime">Sports</Badge>
            <Badge variant="amber">Theatre</Badge>
            <Badge variant="success">
              <Check className="h-3 w-3" /> Confirmed
            </Badge>
          </div>
        </CardContent>
      </Card>
    </PageContainer>
  );
}

// ============================================================================
// MAIN SHELL CONTROLLER
// ============================================================================

function StagepassShell() {
  const { currentUser, logout, summary, loading, failure, busy, pending, retryBooking } = useContext(EventBookingContext)
  const finishIntro = useCallback(() => setShowLoader(false), [])
  useEffect(() => {
    if (!currentUser) {
      setActivePage('discover')
      setBookingEvent(null)
      setSeatsEvent(null)
      setEventModalState({ open: false, event: null })
    }
  }, [currentUser])
  const { events, createEvent, updateEvent, deleteEvent, addSeats } = useEvents();
  const { bookings, bookTickets, cancelBooking } = useBookings();
  const { gsap } = useGsap();

  const [theme, setTheme] = useState('dark');
  const [showLoader, setShowLoader] = useState(true);
  const [activePage, setActivePage] = useState('discover');
  const [showPastEvents, setShowPastEvents] = useState(false);
  const [bookingFilter, setBookingFilter] = useState('all');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [bookingEvent, setBookingEvent] = useState(null);
  useEffect(() => { if (pending) setBookingEvent(null) }, [pending])
  const [eventModalState, setEventModalState] = useState({ open: false, event: null });
  const [seatsEvent, setSeatsEvent] = useState(null);

  const pageContentRef = useRef(null);
  const eventGridRef = useRef(null);
  const bookingsGridRef = useRef(null);

  const maxAvailablePrice = useMemo(
    () => Math.max(400, ...events.map((e) => e.ticketPrice)),
    [events]
  );

  const [filters, setFilters] = useState({
    query: '',
    category: 'all',
    dateFrom: '',
    dateTo: '',
    maxPrice: null
  });
  const effectiveFilters = { ...filters, maxPrice: filters.maxPrice ?? maxAvailablePrice }
  const resetFilters = () =>
    setFilters({
      query: '',
      category: 'all',
      dateFrom: '',
      dateTo: '',
      maxPrice: null
    });

  const featuredEvent = useMemo(
    () => events.find((e) => e.featured && !isEventPast(e)) || events.find((e) => !isEventPast(e)),
    [events]
  );

  const filteredEvents = useMemo(() => {
    const base = filterEvents(events, filters);
    if (showPastEvents) return base;
    return base.filter((ev) => !isEventPast(ev));
  }, [events, filters, showPastEvents]);

  const userBookings = useMemo(() => {
    if (!currentUser) return [];
    return bookings.filter((b) => b.userId === currentUser.id);
  }, [bookings, currentUser]);

  const filteredUserBookings = useMemo(() => {
    if (bookingFilter === 'all') return userBookings;
    return userBookings.filter((b) => b.status === bookingFilter);
  }, [userBookings, bookingFilter]);

  const adminMetrics = {
    totalEvents: events.length, availableSeats: events.reduce((sum, e) => sum + e.seatsAvailable, 0),
    confirmedBookings: summary?.confirmedBookings, grossRevenue: summary && Number(summary.grossMinor) / 100
  }

  // Smooth Tab / View Transitions
  useEffect(() => {
    if (!gsap || !pageContentRef.current || showLoader) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        pageContentRef.current,
        { y: 12, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }
      );
    }, pageContentRef);
    return () => ctx.revert();
  }, [activePage, gsap, showLoader]);

  // Event Grid Stagger & Filter Transitions
  const filterKey = `${filters.query}|${filters.category}|${filters.dateFrom}|${filters.dateTo}|${filters.maxPrice}|${showPastEvents}|${filteredEvents.length}`;
  useEffect(() => {
    if (activePage !== 'discover' || !gsap || !eventGridRef.current || showLoader) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-event-card',
        { y: 22, opacity: 0, scale: 0.98 },
        { y: 0, opacity: 1, scale: 1, duration: 0.42, stagger: 0.06, ease: 'power3.out' }
      );
    }, eventGridRef);
    return () => ctx.revert();
  }, [filterKey, activePage, gsap, showLoader]);

  // Ticket Stubs Slide-In Choreography
  useEffect(() => {
    if (activePage !== 'bookings' || !gsap || !bookingsGridRef.current || showLoader) return;
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.js-ticket-stub',
        { x: -24, opacity: 0 },
        { x: 0, opacity: 1, duration: 0.45, stagger: 0.08, ease: 'power3.out' }
      );
    }, bookingsGridRef);
    return () => ctx.revert();
  }, [activePage, bookingFilter, gsap, showLoader]);

  const handleOpenBook = (ev) => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setBookingEvent(ev);
  };

  const handleConfirmBooking = async (eventId, tickets) => {
    const res = await bookTickets(eventId, tickets, bookingEvent.ticketPriceMinor);
    if (res.details?.code === 'PRICE_CHANGED') {
      const price = res.details.unitPriceMinor
      setBookingEvent(prev => prev?.id === eventId
        ? { ...prev, ticketPriceMinor: price, ticketPrice: price / 100 } : prev)
    }
    if (res.ok) {
      setBookingEvent(null);
      setActivePage('bookings');
    }
    return res;
  };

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
            {userBookings.length > 0 && (
              <span className="ml-1 rounded-full bg-violet-500/20 px-1.5 py-0.2 text-[10px] font-mono text-violet-600 dark:text-violet-300">
                {userBookings.length}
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
  );

  return (
    <AppShell theme={theme} header={headerNode}>
      {showLoader && <StagepassLoader onComplete={finishIntro} />}
      {pending && <PageContainer>
        <Card className="p-5 mb-4 space-y-3" role="alert">
          <h2 className="font-semibold">Booking confirmation interrupted</h2>
          <p>{pending.name} · {pending.body.ticketCount} pass(es) · {formatPrice(pending.body.ticketCount * pending.body.expectedUnitPriceMinor / 100)}</p>
          <p className="text-sm">Retry to retrieve your receipt or complete the original reservation if it did not go through.</p>
          <Button disabled={busy} onClick={async () => {
            const result = await retryBooking()
            if (result.ok) setActivePage('bookings')
          }}>Retry original booking</Button>
        </Card>
      </PageContainer>}
      {failure && <div role="alert" className="text-center p-3">{failure.message} <Button onClick={() => client.invalidateQueries()}>Retry</Button></div>}
      {(busy || loading) && <div role="status" className="text-center text-sm text-violet-500">{busy ? 'Saving…' : 'Loading…'}</div>}

      <div ref={pageContentRef}>
        {/* Mobile Nav Bar */}
        <PageContainer className="md:hidden mb-5">
          <TabsList className="w-full justify-between overflow-x-auto">
            <TabsTrigger active={activePage === 'discover'} onClick={() => setActivePage('discover')}>
              Discover
            </TabsTrigger>
            <TabsTrigger active={activePage === 'bookings'} onClick={() => setActivePage('bookings')}>
              Bookings ({userBookings.length})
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
              <Ticket aria-hidden="true" className="pointer-events-none absolute -right-16 top-4 size-96 -rotate-12 opacity-10" />
              <p className="font-mono uppercase tracking-widest text-violet-300">Stagepass / Live events</p>
              <h1 className="mt-5 mb-6 text-5xl sm:text-7xl font-bold tracking-tight">Find your next show.</h1>
              <p className="mb-8 text-zinc-300">Sign in to explore events, reserve tickets and manage your passes.</p>
              <Button onClick={() => setAuthModalOpen(true)}>Sign in or register</Button>
            </section>
          </PageContainer>
        )}
        {activePage === 'discover' && currentUser && !loading && (
          <PageContainer className="space-y-8">
            <FeaturedHero
              event={featuredEvent}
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

              {filteredEvents.length === 0 ? (
                <Card className="p-10 text-center space-y-3">
                  <p className="text-sm text-zinc-500">
                    No events match your current search or filter criteria.
                  </p>
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Clear Filters
                  </Button>
                </Card>
              ) : (
                <div
                  ref={eventGridRef}
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
                >
                  {filteredEvents.map((ev) => (
                    <EventCard key={ev.id} event={ev} onBook={() => handleOpenBook(ev)} />
                  ))}
                </div>
              )}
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
                  const liveEv = events.find((e) => e.id === b.eventId);
                  return (
                    <TicketStubCard
                      key={b.id}
                      booking={b}
                      canCancel={canCancelBooking(b, liveEv, currentUser.id)}
                      onCancel={() => cancelBooking(b.id)}
                    />
                  );
                })}
              </div>
            )}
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
              <KpiCard
                label="Available Seats"
                numericValue={adminMetrics.availableSeats}
                icon={Armchair}
              />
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
                    {events.map((ev) => {
                      const meta = CATEGORY_META[ev.category] || CATEGORY_META.concert;
                      const dateInfo = formatEventDate(ev.dateTime);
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
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setSeatsEvent(ev)}
                              >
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
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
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
            ? updateEvent(eventModalState.event.id, data)
            : createEvent(data)
        }
      />
      <AddSeatsModal
        event={seatsEvent}
        onClose={() => setSeatsEvent(null)}
        onConfirm={addSeats}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={client}><EventBookingProvider>
      <StagepassShell />
    </EventBookingProvider></QueryClientProvider>
  );
}
