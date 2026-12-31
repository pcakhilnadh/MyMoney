import { useEffect, useRef } from 'react'

const LINES = 14
const HEIGHT = 300
/** How far each step along a line rises, so the lines read as soft hills. */
const HILLS = [0.2, 0.5, 0.3, 0.1, 0.42, 0.7, 0.36, 0.2, 0.16, 0.55, 0.3, 0.24, 0.62, 0.8, 0.4, 0.2]

function draw(g: CanvasRenderingContext2D, width: number, color: string, seconds: number) {
  g.setTransform(2, 0, 0, 2, 0, 0)
  g.clearRect(0, 0, width, HEIGHT)
  const ink = g.createLinearGradient(width * 0.15, 0, width, 0)
  ink.addColorStop(0, 'transparent')
  ink.addColorStop(1, color)
  g.strokeStyle = ink
  for (let line = 0; line < LINES; line++) {
    const depth = line / (LINES - 1)
    const ridge = Math.exp(-(((depth - 0.45) * 2.4) ** 2))
    const x = (step: number) => step * (width / 11) - 24
    const y = (step: number) =>
      82 +
      depth * 190 -
      HILLS[(step + (line >> 2) + 3) % HILLS.length] * ridge * 56 -
      Math.sin(step * 0.55 + seconds * 0.7 + line * 0.42) * 5 -
      Math.sin(step * 0.23 - seconds * 0.45 + line * 0.2) * 7
    g.globalAlpha = 0.12 + ridge * 0.3
    g.lineWidth = 0.7 + depth * 0.5
    g.beginPath()
    g.moveTo(x(0), y(0))
    for (let step = 0; step < 13; step++)
      g.quadraticCurveTo(x(step), y(step), (x(step) + x(step + 1)) / 2, (y(step) + y(step + 1)) / 2)
    g.stroke()
  }
}

/** Soft lines in the app's colour that move slowly behind a page's title. */
export function PageWaves() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const g = canvas?.getContext('2d')
    if (!canvas || !g) return
    const width = canvas.clientWidth
    const color = getComputedStyle(canvas).color
    canvas.width = width * 2
    canvas.height = HEIGHT * 2
    draw(g, width, color, 0)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    let last = 0
    const tick = (now: number) => {
      // 25 times a second is enough for a slow drift, and none are needed once it's scrolled off.
      if (now - last > 40 && window.scrollY < HEIGHT) {
        last = now
        draw(g, width, color, now / 1000)
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <canvas ref={ref} aria-hidden="true" className="page-waves" />
}
