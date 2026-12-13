import React, { useState } from 'react'
import { ArrowUpRight, Eye, EyeOff, LockKeyhole, Mail, Ticket, UserRound } from 'lucide-react'
import { useAuth } from '../../provider'
import { Dialog } from '../../ui'
import './sign-in.css'

export function AuthModal({
  open,
  onClose,
  onAuthenticated
}: {
  open: boolean
  onClose: () => void
  onAuthenticated?: () => void
}) {
  const { login, register } = useAuth()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  function switchMode(next: boolean) {
    if (creating === next) return
    setCreating(next)
    setPassword('')
    setVisible(false)
    setError('')
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    const result = await (creating
      ? register(name.trim(), email.trim(), password)
      : login(email.trim(), password))
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onAuthenticated?.()
    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="auth-sheet"
      title={
        <>
          <span className="auth-brand">
            <Ticket size={21} aria-hidden="true" /> STAGEPASS
          </span>
          <span className="auth-title">{creating ? 'Create your account' : 'Welcome back'}</span>
        </>
      }
      description={
        creating
          ? 'Save your bookings and digital tickets in one place.'
          : 'Sign in to see your events and passes.'
      }
    >
      <form onSubmit={submit} className="auth-form" aria-busy={pending} onChange={() => setError('')}>
        <div className="auth-modes" role="group" aria-label="Account access">
          <button type="button" aria-pressed={!creating} disabled={pending} onClick={() => switchMode(false)}>
            Sign in
          </button>
          <button type="button" aria-pressed={creating} disabled={pending} onClick={() => switchMode(true)}>
            Register
          </button>
        </div>
        {creating && (
          <div>
            <label htmlFor="field-full-name">Full name</label>
            <div className="auth-field">
              <UserRound aria-hidden="true" />
              <input
                id="field-full-name"
                autoComplete="name"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Taylor"
                required
                readOnly={pending}
              />
            </div>
          </div>
        )}
        <div>
          <label htmlFor="field-email">Email</label>
          <div className="auth-field">
            <Mail aria-hidden="true" />
            <input
              id="field-email"
              type="email"
              name="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              readOnly={pending}
            />
          </div>
        </div>
        <div>
          <label htmlFor="field-password">Password</label>
          <div className="auth-field">
            <LockKeyhole aria-hidden="true" />
            <input
              id="field-password"
              type={visible ? 'text' : 'password'}
              name="password"
              autoComplete={creating ? 'new-password' : 'current-password'}
              minLength={12}
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={creating ? 'Create a password' : 'Enter your password'}
              aria-describedby={creating ? 'password-hint' : undefined}
              required
              readOnly={pending}
            />
            <button
              type="button"
              onClick={() => setVisible(!visible)}
              aria-label={visible ? 'Hide password' : 'Show password'}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {creating && <p id="password-hint">Use at least 12 characters.</p>}
        </div>
        {error && <p role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={pending}>
          {pending
            ? creating
              ? 'Creating account…'
              : 'Signing in…'
            : creating
              ? 'Create account'
              : 'Sign in'}
          <ArrowUpRight size={20} aria-hidden="true" />
        </button>
      </form>
    </Dialog>
  )
}
