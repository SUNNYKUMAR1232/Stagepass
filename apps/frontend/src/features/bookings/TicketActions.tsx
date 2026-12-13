import React, { useState } from 'react'
import { Download, Printer, QrCode } from 'lucide-react'
import { encode } from 'uqr'
import { type Pass, formatEventDate, formatPrice } from '../../domain'
import './ticket.css'

function ticketQr(booking: Pass, target = 600) {
  const event = booking.eventSnapshot
  const details = [
    'STAGEPASS',
    'Event: ' + event.name.replace(/\s+/g, ' '),
    'When: ' +
      new Date(event.dateTime).toLocaleString('en-US', {
        dateStyle: 'full',
        timeStyle: 'long'
      }),
    'Venue: ' + event.venue.replace(/\s+/g, ' '),
    'Admit: ' + booking.tickets,
    'Total: ' + formatPrice(booking.totalPrice),
    'Event code: ' + event.eventCode,
    'Booking ID: ' + booking.id
  ].join('\n')
  const { size, data } = encode(details, { border: 4, ecc: 'M' })
  const canvas = document.createElement('canvas')
  const unit = Math.max(2, Math.floor(target / size))
  canvas.width = canvas.height = unit * size
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'black'
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect(x * unit, y * unit, unit, unit)
    })
  )
  return canvas
}

function drawTicket(booking: Pass) {
  const event = booking.eventSnapshot
  const date = formatEventDate(event.dateTime)
  const time = new Date(event.dateTime).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short'
  })
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  const ink = '#171431'
  const violet = '#5632cd'
  const lime = '#dcff73'
  const font = (size: number, weight = 700) => weight + ' ' + size + 'px Arial, sans-serif'
  function wrap(text: string, size: number) {
    ctx!.font = font(size)
    const lines: string[] = []
    let line = ''
    for (const word of text.split(/\s+/)) {
      if (line && ctx!.measureText(line + ' ' + word).width > 714) {
        lines.push(line)
        line = ''
      }
      if (line) line += ' '
      for (const char of word) {
        if (ctx!.measureText(line + char).width > 714) {
          lines.push(line)
          line = ''
        }
        line += char
      }
    }
    return [...lines, line]
  }
  const size = event.name.length > 55 ? 30 : 46
  const title = wrap(event.name, size)
  const venue = wrap(event.venue, 23)
  const when = 152 + title.length * (size + 6)
  const tear = when + 124 + venue.length * 30
  const height = tear + 256
  canvas.width = 2400
  canvas.height = height * 3
  ctx.scale(3, 3)
  ctx.beginPath()
  ctx.roundRect(1, 1, 798, height - 2, 28)
  ctx.clip()
  ctx.fillStyle = '#f8f7ff'
  ctx.fillRect(0, 0, 800, height)
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, 800, 96)
  ctx.fillStyle = lime
  ctx.fillRect(0, tear, 800, height - tear)
  function text(value: string, x: number, y: number, px: number, color = ink, width = 720) {
    ctx!.font = font(px)
    ctx!.fillStyle = color
    ctx!.fillText(value, x, y, width)
  }
  text('STAGEPASS', 40, 60, 32, lime)
  for (let i = 0; i < 64; i++) {
    const h = 6 + 47 * Math.abs(Math.sin(i * 0.23) * Math.cos(i * 0.61))
    ctx.fillRect(288 + i * 5, 48 - h / 2, 3, h)
  }
  text('LIVE  /  ENTRY', 634, 54, 17, '#fff')
  title.forEach((line, i) => text(line, 40, 116 + (i + 1) * (size + 6), size))
  text('DATE', 40, when, 14, violet)
  text('TIME', 410, when, 14, violet)
  text(date.full, 40, when + 32, 24, ink, 350)
  text(time, 410, when + 32, 24, ink, 345)
  text('VENUE', 40, when + 74, 14, violet)
  venue.forEach((line, i) => text(line, 40, when + 106 + i * 30, 23))
  ctx.strokeStyle = ink
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.setLineDash([6, 6])
  ctx.beginPath()
  ctx.moveTo(0, tear)
  ctx.lineTo(800, tear)
  ctx.stroke()
  text('ADMIT', 40, tear + 46, 14)
  text(String(booking.tickets), 40, tear + 91, 40, ink, 155)
  text('TOTAL', 230, tear + 46, 14)
  text(formatPrice(booking.totalPrice), 230, tear + 91, 40, ink, 286)
  text('BOOKING ID', 40, tear + 138, 14)
  text(booking.id, 40, tear + 169, 21, ink, 480)
  text('EVENT  /  ' + event.eventCode, 40, tear + 211, 16, ink, 480)
  text('SCAN FOR DETAILS', 585, tear + 237, 14)
  const qr = ticketQr(booking)
  ctx.resetTransform()
  ctx.drawImage(qr, 1980 - Math.floor(qr.width / 2), 3 * (tear + 115) - Math.floor(qr.height / 2))
  return canvas
}

export function TicketActions({ booking }: { booking: Pass }) {
  const [failed, setFailed] = useState(false)
  const [showCode, setShowCode] = useState(false)
  const qr = React.useMemo(
    () => (showCode && booking.status === 'confirmed' ? ticketQr(booking, 240).toDataURL() : null),
    [showCode, booking]
  )
  if (booking.status !== 'confirmed') return null

  function exportTicket(print: boolean) {
    setFailed(false)
    try {
      const canvas = drawTicket(booking)
      if (print) {
        canvas.className = 'ticket-print'
        document.body.append(canvas)
        try {
          window.print()
        } finally {
          canvas.remove()
        }
      } else {
        canvas.toBlob((blob) => {
          if (!blob) return setFailed(true)
          const link = document.createElement('a')
          link.href = URL.createObjectURL(blob)
          link.download = 'Stagepass-' + booking.eventSnapshot.eventCode + '-' + booking.id + '.png'
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 60000)
        })
      }
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="flex flex-wrap gap-2 text-sm font-semibold">
      <button type="button" className="ticket-action ticket-download" onClick={() => exportTicket(false)}>
        <Download size={16} aria-hidden="true" /> Download ticket
      </button>
      <button type="button" className="ticket-action" onClick={() => exportTicket(true)}>
        <Printer size={16} aria-hidden="true" /> Print ticket
      </button>
      <button
        type="button"
        className="ticket-action"
        aria-expanded={showCode}
        onClick={() => setShowCode(!showCode)}
      >
        <QrCode size={16} aria-hidden="true" /> {showCode ? 'Hide QR' : 'Show QR'}
      </button>
      {qr && (
        <figure className="w-full text-center">
          <img
            className="mx-auto max-w-full [image-rendering:pixelated]"
            src={qr}
            alt="Ticket details QR code"
          />
          <figcaption>Scan for event and booking details</figcaption>
        </figure>
      )}
      {failed && <p role="alert">Couldn’t prepare your ticket. Please try again.</p>}
    </div>
  )
}
