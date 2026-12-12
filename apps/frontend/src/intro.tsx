import React, { useState, useEffect, useRef, useCallback } from 'react'
import { Ticket } from 'lucide-react'
import { useGsap } from './motion'

// ============================================================================
// THEATRICAL GSAP PRELOADER (Split Curtain, Perforated Seam & Ticket Reveal)
// ============================================================================

export const LOADER_LETTERS = 'STAGEPASS'.split('');

export function StagepassLoader({ onComplete }) {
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
