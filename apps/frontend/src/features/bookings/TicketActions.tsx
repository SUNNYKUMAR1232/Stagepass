import React, { useState } from 'react'
import { Download, Printer } from 'lucide-react'
import { type Pass, formatEventDate, formatPrice } from '../../domain'
import './ticket.css'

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
  const height = tear + 132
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
  ctx.fillRect(0, tear, 800, 132)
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
  text('BOOKING ID', 40, tear + 34, 14)
  text(booking.id, 40, tear + 62, 21, ink, 526)
  text('EVENT  /  ' + event.eventCode, 40, tear + 99, 16, ink, 526)
  text('ADMIT', 600, tear + 34, 14)
  text(String(booking.tickets), 600, tear + 73, 40, ink, 158)
  text(formatPrice(booking.totalPrice) + ' TOTAL', 600, tear + 102, 16, ink, 158)
  return canvas
}

export function TicketActions({ booking }: { booking: Pass }) {
  const [failed, setFailed] = useState(false)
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
      {failed && <p role="alert">Couldn’t prepare your ticket. Please try again.</p>}
    </div>
  )
}
