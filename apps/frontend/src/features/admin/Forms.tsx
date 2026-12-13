import type { Outcome } from '../../provider'
import React, { useState, useEffect } from 'react'
import { localDate } from '../../api'
import { type Show, type ShowForm, offsetDateIso } from '../../domain'
import { Button, Input, Label, Select, Dialog } from '../../ui'

export function EventFormModal({
  open,
  initialEvent,
  onClose,
  onSave
}: {
  open: boolean
  initialEvent: Show | null
  onClose: () => void
  onSave: (data: ShowForm) => Promise<Outcome>
}) {
  const [form, setForm] = useState<ShowForm>({
    eventCode: '',
    name: '',
    venue: '',
    category: 'concert',
    dateTime: offsetDateIso(10, 19, 0),
    ticketPrice: 90,
    seatsAvailable: 100
  })
  const [error, setError] = useState('')
  const [imageProcessing, setImageProcessing] = useState(false)

  const readImage = (file: File) => {
    if (!file.type.startsWith('image/')) return setError('Choose an image file.')
    if (file.size > 8_000_000) return setError('Image must be 8 MB or smaller.')
    setImageProcessing(true)
    setError('')
    const reader = new FileReader()
    reader.onerror = () => {
      setImageProcessing(false)
      setError('Could not read this image. Try another file.')
    }
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => {
        setImageProcessing(false)
        setError('Could not decode this image. Try a PNG or JPEG.')
      }
      image.onload = () => {
        const scale = Math.min(1, 480 / image.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(image.width * scale)
        canvas.height = Math.round(image.height * scale)
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height)
        const compressed = canvas.toDataURL('image/jpeg', 0.45)
        setImageProcessing(false)
        if (compressed.length > 80_000) return setError('Image is still too large. Choose a smaller image.')
        setForm((current) => ({ ...current, imageUrl: compressed }))
        setError('')
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  }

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
      })
    } else {
      setForm({
        eventCode: `STG-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
        name: '',
        venue: '',
        category: 'concert',
        dateTime: offsetDateIso(14, 19, 30),
        ticketPrice: 95,
        seatsAvailable: 100
      })
    }
    setError('')
    setImageProcessing(false)
  }, [initialEvent, open])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await onSave(form)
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
      title={initialEvent ? 'Edit Event' : 'Create New Event'}
      description="Event codes must be unique across the catalog."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="field-unique-event-code">Unique Event Code</Label>
            <Input
              id="field-unique-event-code"
              disabled={!!initialEvent}
              value={form.eventCode}
              onChange={(e) => setForm({ ...form, eventCode: e.target.value })}
              placeholder="STG-2026-SHOW"
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="field-category">Category</Label>
            <Select
              id="field-category"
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
          <Input
            id="field-event-title"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Synthwave Nights Live"
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="field-event-image">Event Image</Label>
          <Input
            id="field-event-image"
            type="file"
            accept="image/*"
            onChange={(e) => e.target.files?.[0] && readImage(e.target.files[0])}
          />
          {imageProcessing && <p className="text-xs text-zinc-500">Optimizing image…</p>}
          {form.imageUrl && (
            <img src={form.imageUrl} alt="Event preview" className="h-32 w-full rounded-lg object-cover" />
          )}
        </div>

        <div className="space-y-1">
          <Label htmlFor="field-venue">Venue</Label>
          <Input
            id="field-venue"
            value={form.venue}
            onChange={(e) => setForm({ ...form, venue: e.target.value })}
            placeholder="Grand Arena, City"
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1 sm:col-span-1">
            <Label htmlFor="field-price-">Price ($)</Label>
            <Input
              id="field-price-"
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
            <Input
              id="field-seats-available"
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
            <Input
              id="field-date-amp-time"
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
          <Button type="submit" disabled={imageProcessing}>
            {initialEvent ? 'Save Changes' : 'Publish Event'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}

export function AddSeatsModal({
  event,
  onClose,
  onConfirm
}: {
  event: Show | null
  onClose: () => void
  onConfirm: (id: string, seats: number) => Promise<Outcome>
}) {
  const [seats, setSeats] = useState<number | string>(25)
  const [error, setError] = useState('')

  useEffect(() => {
    setSeats(25)
    setError('')
  }, [event?.id])

  if (!event) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const res = await onConfirm(event.id, Number(seats))
    if (!res.ok) setError(res.error)
    else onClose()
  }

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
          <Input
            id="field-seats-to-add"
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
  )
}

// ============================================================================
// MOTION & CRAFT SHOWCASE PAGE
// ============================================================================
