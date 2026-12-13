import React, { useEffect, useRef } from 'react'
import { CheckCircle2, AlertCircle, X } from 'lucide-react'
import { useToast } from './provider'
import { useGsap } from './motion'

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(' ')
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string; size?: string }) {
  const variants: Record<string, string> = {
    primary: 'bg-[#d8ff3e] text-[#0b0d0c] hover:bg-[#c8ef2c] shadow-[0_8px_24px_rgba(216,255,62,0.18)]',
    secondary:
      'bg-zinc-100 text-zinc-900 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700',
    outline:
      'border border-zinc-200 bg-transparent text-zinc-900 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800/80',
    ghost: 'bg-transparent text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
    destructive: 'bg-red-600 text-white hover:bg-red-700 dark:bg-red-600 dark:hover:bg-red-500 shadow-sm'
  }

  const sizes: Record<string, string> = {
    sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
    md: 'h-9 px-4 text-sm rounded-lg gap-2',
    lg: 'h-11 px-6 text-sm rounded-xl gap-2',
    icon: 'h-9 w-9 rounded-lg justify-center'
  }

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
  )
}

export function Badge({
  variant = 'default',
  className = '',
  children
}: React.HTMLAttributes<HTMLDivElement> & { variant?: string }) {
  const variants: Record<string, string> = {
    default: 'bg-zinc-900 text-zinc-50 dark:bg-zinc-100 dark:text-zinc-950',
    secondary: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    outline: 'border border-zinc-200 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300',
    destructive: 'bg-red-500/15 text-red-800 dark:text-red-400 border border-red-500/30',
    success: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-400 border border-emerald-500/30',
    violet: 'bg-violet-500/15 text-violet-800 dark:text-violet-300 border border-violet-500/30',
    cyan: 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/30',
    lime: 'bg-lime-500/15 text-lime-800 dark:text-lime-300 border border-lime-500/30',
    amber: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30'
  }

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
  )
}

export function Card({ className = '', children, ...props }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-zinc-200/80 bg-white/90 text-zinc-950 shadow-[0_16px_50px_rgba(15,23,42,0.06)] dark:border-white/10 dark:bg-[#121615] dark:text-zinc-50 dark:shadow-none',
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export function CardHeader({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return <div className={cn('p-6 pb-3 space-y-1', className)}>{children}</div>
}

export function CardTitle({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return <h3 className={cn('text-lg font-semibold tracking-tight', className)}>{children}</h3>
}

export function CardDescription({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return <p className={cn('text-sm text-zinc-500 dark:text-zinc-400', className)}>{children}</p>
}

export function CardContent({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return <div className={cn('p-6 pt-3', className)}>{children}</div>
}

export function Input({ className = '', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'flex h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500/50 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-50 dark:placeholder:text-zinc-500',
        className
      )}
      {...props}
    />
  )
}

export function Label({ className = '', children, ...props }: React.ComponentProps<'label'>) {
  return (
    <label className={cn('text-xs font-medium text-zinc-700 dark:text-zinc-300', className)} {...props}>
      {children}
    </label>
  )
}

export function Select({ className = '', children, ...props }: React.ComponentProps<'select'>) {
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
  )
}

export function Separator({ className = '' }) {
  return <div className={cn('h-px w-full bg-zinc-200 dark:bg-zinc-800', className)} />
}

export function Progress({ value = 0, className = '', indicatorClassName = 'bg-violet-500' }) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800', className)}>
      <div
        className={cn('h-full rounded-full transition-all duration-300', indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  )
}

export function TabsList({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return (
    <div
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-100/80 p-1 dark:border-zinc-800 dark:bg-zinc-900',
        className
      )}
    >
      {children}
    </div>
  )
}

export function TabsTrigger({
  active,
  onClick,
  className = '',
  children
}: React.HTMLAttributes<HTMLDivElement> & { active: boolean; onClick: () => void }) {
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
  )
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer = null,
  maxWidth = 'max-w-md'
}: Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> & {
  open: boolean
  onClose: () => void
  title: React.ReactNode
  description?: React.ReactNode
  footer?: React.ReactNode
  maxWidth?: string
}) {
  const { gsap } = useGsap()
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = React.useId()

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement
    const panel = panelRef.current
    if (!panel) return
    const controls = () => [
      ...panel.querySelectorAll<HTMLElement>(
        'button:enabled,input:enabled,select:enabled,a[href],textarea:enabled'
      )
    ]
    controls()[0]?.focus()
    const contain = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return
      const items = controls()
      const first = items[0],
        last = items.at(-1)
      if (
        !panel.contains(document.activeElement) ||
        document.activeElement === (event.shiftKey ? first : last)
      ) {
        event.preventDefault()
        ;(event.shiftKey ? last : first)?.focus()
      }
    }
    document.addEventListener('keydown', contain)
    return () => {
      document.removeEventListener('keydown', contain)
      if (previous instanceof HTMLElement) previous.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  useEffect(() => {
    if (!open || !gsap || !panelRef.current) return
    const ctx = gsap.context(() => {
      gsap.fromTo(
        panelRef.current,
        { scale: 0.92, y: 20, opacity: 0 },
        { scale: 1, y: 0, opacity: 1, duration: 0.34, ease: 'back.out(1.5)' }
      )
    }, panelRef)
    return () => ctx.revert()
  }, [open, gsap])

  if (!open) return null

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
        <div className="dialog-header flex items-start justify-between gap-4 p-5 pb-3 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 id={titleId} className="text-base font-semibold tracking-tight">
              {title}
            </h3>
            {description && <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{description}</p>}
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

        <div className="dialog-body p-5 max-h-[72vh] overflow-y-auto">{children}</div>

        {footer && (
          <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export function ToastViewport() {
  const { toasts, dismissToast } = useToast()
  if (!toasts.length) return null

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
            aria-label="Dismiss notification"
            onClick={() => dismissToast(t.id)}
            className="text-zinc-400 hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  )
}

export function AppShell({
  theme,
  header,
  footer,
  children
}: React.HTMLAttributes<HTMLDivElement> & {
  theme: string
  header: React.ReactNode
  footer: React.ReactNode
}) {
  return (
    <div className={theme === 'dark' ? 'dark' : ''}>
      <div className="min-h-screen bg-[#f4f4ef] text-zinc-950 dark:bg-[#090d0c] dark:text-zinc-50 transition-colors duration-200 flex flex-col">
        <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-[#f4f4ef]/90 backdrop-blur-md dark:border-white/10 dark:bg-[#090d0c]/90">
          {header}
        </header>
        <main className="flex-1 py-6 sm:py-8">{children}</main>
        <footer className="mt-6 border-t border-zinc-300/70 dark:border-white/10 bg-black/[.025] dark:bg-white/[.025]">
          {footer}
        </footer>
        <ToastViewport />
      </div>
    </div>
  )
}

export function PageContainer({ className = '', children }: React.HTMLAttributes<HTMLDivElement> & {}) {
  return <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8', className)}>{children}</div>
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions
}: React.HTMLAttributes<HTMLDivElement> & {
  eyebrow?: string
  title: string
  description?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="space-y-1">
        {eyebrow && (
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-violet-600 dark:text-violet-400">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  )
}

// ============================================================================
// LAYER 4: FEATURE COMPONENTS (ISP, Derived State, 11 Visual Design Principles)
// ============================================================================
