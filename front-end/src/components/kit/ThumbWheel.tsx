import { useEffect, useRef } from 'react'

const RIB_ANGLE = Math.PI / 14
/** One value step turns the drum by exactly three ribs, so it always comes to rest looking the same. */
const STEP_ANGLE = RIB_ANGLE * 3
/** Pointer travel below this is a press, not a drag. */
const PRESS_SLOP = 4
/** One mouse-wheel notch in device pixels, with a little slack for rounding. */
const WHEEL_NOTCH = 95

/** Draws the ribbed drum turned by `steps`. Ribs bunch up towards the top and bottom edges. */
function drawDrum(canvas: HTMLCanvasElement, steps: number) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const ratio = window.devicePixelRatio || 1
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  ctx.scale(ratio, ratio)

  const radius = height / 2
  // The drum bulges: widest at the middle, narrower where it curves away.
  const halfWidth = (angle: number) => (width / 2) * (0.86 + 0.14 * Math.cos(angle))
  const band = (from: number, to: number, fill: string | CanvasGradient) => {
    const a = Math.max(from, -Math.PI / 2)
    const b = Math.min(to, Math.PI / 2)
    if (b <= a) return
    const top = radius + radius * Math.sin(a)
    const bottom = radius + radius * Math.sin(b)
    ctx.beginPath()
    ctx.moveTo(width / 2 - halfWidth(a), top)
    ctx.lineTo(width / 2 + halfWidth(a), top)
    ctx.lineTo(width / 2 + halfWidth(b), bottom)
    ctx.lineTo(width / 2 - halfWidth(b), bottom)
    ctx.fillStyle = fill
    ctx.fill()
  }
  const grey = (level: number) =>
    `rgb(${Math.round(level * 0.92)}, ${Math.round(level * 0.98)}, ${Math.round(level * 1.08)})`

  band(-Math.PI / 2, Math.PI / 2, '#0b0e12')
  // Raising the value rolls the front of the drum upwards.
  const phase = (((-steps * STEP_ANGLE) % RIB_ANGLE) + RIB_ANGLE) % RIB_ANGLE
  for (let angle = -Math.PI / 2 - RIB_ANGLE + phase; angle < Math.PI / 2; angle += RIB_ANGLE) {
    // Lit from slightly above the middle.
    const light = Math.max(Math.cos(angle + 0.3), 0) ** 1.4
    band(angle, angle + RIB_ANGLE * 0.2, grey(48 + 110 * light))
    band(angle + RIB_ANGLE * 0.2, angle + RIB_ANGLE * 0.68, grey(26 + 58 * light))
    band(angle + RIB_ANGLE * 0.68, angle + RIB_ANGLE * 0.8, grey(16 + 22 * light))
  }

  const sides = ctx.createLinearGradient(0, 0, width, 0)
  sides.addColorStop(0, 'rgba(0,0,0,0.6)')
  sides.addColorStop(0.16, 'rgba(0,0,0,0)')
  sides.addColorStop(0.84, 'rgba(0,0,0,0)')
  sides.addColorStop(1, 'rgba(0,0,0,0.6)')
  band(-Math.PI / 2, Math.PI / 2, sides)
}

/**
 * An endless ribbed thumbwheel. Drag or flick it, press its upper or lower half, scroll over it,
 * or use the arrow keys; rolling up raises the value. It reports whole steps and leaves limits
 * and wrap-around to its `className` sizes the touch area and
 * `drumClassName` the drum inside it.
 */
export function ThumbWheel({
  label,
  value,
  min,
  max,
  valueText,
  onStep,
  className,
  drumClassName,
}: {
  label: string
  value: number
  min: number
  max: number
  valueText: string
  onStep: (steps: number) => void
  className?: string
  drumClassName?: string
}) {
  const wheelRef = useRef<HTMLDivElement>(null)
  const drumRef = useRef<HTMLCanvasElement>(null)
  const onStepRef = useRef(onStep)
  useEffect(() => {
    onStepRef.current = onStep
  }, [onStep])

  useEffect(() => {
    const wheel = wheelRef.current
    const drum = drumRef.current
    if (!wheel || !drum) return

    let position = 0 // where the drum is, in steps
    let target = 0 // where it is rolling to
    let reported = 0 // whole steps the owner knows about
    let frame = 0
    let scrolled = 0
    let drag: { y: number; from: number; moved: boolean; lastY: number; lastTime: number } | null =
      null
    let speed = 0 // steps per ms while dragging

    const moveTo = (next: number) => {
      position = next
      drawDrum(drum, position)
      const whole = Math.round(position)
      if (whole !== reported) {
        const steps = whole - reported
        reported = whole
        onStepRef.current(steps)
      }
    }
    const roll = () => {
      const left = target - position
      if (Math.abs(left) < 0.01) {
        frame = 0
        moveTo(target)
        return
      }
      moveTo(position + left * 0.22)
      frame = requestAnimationFrame(roll)
    }
    const rollTo = (next: number) => {
      target = next
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) moveTo(target)
      else if (!frame) frame = requestAnimationFrame(roll)
    }
    const stop = () => {
      cancelAnimationFrame(frame)
      frame = 0
    }

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return
      stop()
      wheel.setPointerCapture(event.pointerId)
      speed = 0
      drag = {
        y: event.clientY,
        from: position,
        moved: false,
        lastY: event.clientY,
        lastTime: event.timeStamp,
      }
    }
    const onPointerMove = (event: PointerEvent) => {
      if (!drag) return
      if (Math.abs(event.clientY - drag.y) > PRESS_SLOP) drag.moved = true
      if (!drag.moved) return
      // The drum's surface keeps up with the finger.
      const stepPx = (drum.clientHeight / 2) * STEP_ANGLE
      const elapsed = event.timeStamp - drag.lastTime
      if (elapsed > 0) speed = (drag.lastY - event.clientY) / stepPx / elapsed
      drag.lastY = event.clientY
      drag.lastTime = event.timeStamp
      moveTo(drag.from + (drag.y - event.clientY) / stepPx)
    }
    const onPointerUp = (event: PointerEvent) => {
      if (!drag) return
      if (drag.moved) {
        const flicked = event.timeStamp - drag.lastTime < 60
        rollTo(Math.round(position + (flicked ? speed * 180 : 0)))
      } else {
        const box = wheel.getBoundingClientRect()
        rollTo(Math.round(target) + (event.clientY < box.top + box.height / 2 ? 1 : -1))
      }
      drag = null
    }
    const onPointerCancel = () => {
      if (!drag) return
      drag = null
      rollTo(Math.round(position))
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      // Pixel deltas shrink with display scaling, so undo that to keep one notch at one step.
      scrolled -= event.deltaY * (event.deltaMode === 0 ? window.devicePixelRatio : 33)
      const steps = Math.trunc(scrolled / WHEEL_NOTCH)
      if (!steps) return
      scrolled -= steps * WHEEL_NOTCH
      rollTo(Math.round(target) + steps)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const steps = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[event.key]
      if (!steps) return
      event.preventDefault()
      rollTo(Math.round(target) + steps)
    }

    // Without this the browser treats a flick as a page fling and swallows the next tap, such as
    // one on the other field.
    const onTouchStart = (event: TouchEvent) => event.preventDefault()

    const resize = new ResizeObserver(() => drawDrum(drum, position))
    resize.observe(drum)
    wheel.addEventListener('pointerdown', onPointerDown)
    wheel.addEventListener('pointermove', onPointerMove)
    wheel.addEventListener('pointerup', onPointerUp)
    wheel.addEventListener('pointercancel', onPointerCancel)
    // Not passive: scrolling over the wheel must not scroll the page.
    wheel.addEventListener('wheel', onWheel, { passive: false })
    wheel.addEventListener('touchstart', onTouchStart, { passive: false })
    wheel.addEventListener('keydown', onKeyDown)
    return () => {
      stop()
      resize.disconnect()
      wheel.removeEventListener('pointerdown', onPointerDown)
      wheel.removeEventListener('pointermove', onPointerMove)
      wheel.removeEventListener('pointerup', onPointerUp)
      wheel.removeEventListener('pointercancel', onPointerCancel)
      wheel.removeEventListener('wheel', onWheel)
      wheel.removeEventListener('touchstart', onTouchStart)
      wheel.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  return (
    <div
      ref={wheelRef}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className={className}
      style={{ touchAction: 'none' }}
    >
      {/* The housing: a raised bevelled frame around a dark slot that the drum sits down in. */}
      <span
        aria-hidden="true"
        className="block rounded-[9px] bg-gradient-to-b from-[#4a525e] to-[#262c35] p-1 shadow-[0_2px_5px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.18)] ring-1 ring-[#0b0e13]"
      >
        <span className="relative block overflow-hidden rounded-[6px] bg-[#05080c] px-0.5 after:absolute after:inset-0 after:rounded-[6px] after:shadow-[inset_0_3px_5px_rgba(0,0,0,0.8),inset_0_-2px_4px_rgba(0,0,0,0.6)]">
          <canvas ref={drumRef} className={drumClassName} />
        </span>
      </span>
    </div>
  )
}
