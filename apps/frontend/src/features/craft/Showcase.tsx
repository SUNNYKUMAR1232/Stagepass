import React, { useState, useRef } from 'react'
import { Sparkles, Sun, Moon, Play, Check, Cpu, Boxes, Compass } from 'lucide-react'

import { useGsap } from '../../motion'
import {
  Button,
  Badge,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  PageContainer,
  PageHeader
} from '../../ui'

export function CraftShowcasePage({
  theme,
  onToggleTheme,
  onReplayIntro
}: {
  theme: string
  onToggleTheme: () => void
  onReplayIntro: () => void
}) {
  const { gsap } = useGsap()
  const [stampDemoActive, setStampDemoActive] = useState(false)
  const demoStubRef = useRef<HTMLDivElement>(null)
  const demoStampRef = useRef<HTMLDivElement>(null)

  const triggerStampTest = () => {
    setStampDemoActive(true)
    setTimeout(() => {
      if (!gsap || !demoStampRef.current || !demoStubRef.current) return
      const tl = gsap.timeline()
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
      })
    }, 20)
  }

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
  ]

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
          const Icon = item.icon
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
          )
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>shadcn/ui Primitive Tokens</CardTitle>
          <CardDescription>
            Consistent variants shared across Discover, My Bookings, and Admin Studio.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm">
              Primary
            </Button>
            <Button variant="secondary" size="sm">
              Secondary
            </Button>
            <Button variant="outline" size="sm">
              Outline
            </Button>
            <Button variant="ghost" size="sm">
              Ghost
            </Button>
            <Button variant="destructive" size="sm">
              Destructive
            </Button>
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
  )
}

// ============================================================================
// MAIN SHELL CONTROLLER
// ============================================================================
