import { useEffect, useState } from 'react'

/**
 * Whether the phone's own keyboard is on screen. Browsers don't say, but it takes its height from
 * what can be seen of the page; the address bar coming and going takes far less.
 */
export function useKeyboardShown(watch: boolean) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const view = window.visualViewport
    if (!watch || !view) return
    let width = view.width * view.scale
    let tallest = window.innerHeight
    const measure = () => {
      const height = view.height * view.scale
      const turned = Math.abs(view.width * view.scale - width) > 1
      if (turned) {
        width = view.width * view.scale
        tallest = window.innerHeight
      }
      tallest = Math.max(tallest, height)
      setShown(tallest - height > 150)
    }
    measure()
    view.addEventListener('resize', measure)
    return () => {
      view.removeEventListener('resize', measure)
      setShown(false)
    }
  }, [watch])
  return shown
}
