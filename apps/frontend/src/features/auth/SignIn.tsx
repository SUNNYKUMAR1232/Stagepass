import React, { useState } from 'react'
import { useAuth } from '../../provider'
import { Button, Input, Label, TabsList, TabsTrigger, Dialog } from '../../ui'

export function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { login, register } = useAuth()
  const [mode, setMode] = useState('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    const res = await (mode === 'login' ? login(email, password) : register(name, email, password))
    if (!res.ok) {
      setError(res.error)
    } else {
      onClose()
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={mode === 'login' ? 'Sign in to STAGEPASS' : 'Create your STAGEPASS account'}
      description={
        mode === 'login'
          ? 'Access your events and digital passes.'
          : 'Use a password with at least 12 characters.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <TabsList className="w-full grid grid-cols-2">
          <TabsTrigger active={mode === 'login'} onClick={() => setMode('login')} className="justify-center">
            Sign In
          </TabsTrigger>
          <TabsTrigger
            active={mode === 'register'}
            onClick={() => setMode('register')}
            className="justify-center"
          >
            Register
          </TabsTrigger>
        </TabsList>

        {mode === 'register' && (
          <div className="space-y-1">
            <Label htmlFor="field-full-name">Full Name</Label>
            <Input
              id="field-full-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jordan Taylor"
              required
            />
          </div>
        )}

        <div className="space-y-1">
          <Label htmlFor="field-email">Email</Label>
          <Input
            id="field-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />
        </div>

        <div className="space-y-1">
          <Label htmlFor="field-password">Password</Label>
          <Input
            id="field-password"
            type="password"
            minLength={12}
            maxLength={256}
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
  )
}
