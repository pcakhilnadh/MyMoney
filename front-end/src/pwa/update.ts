/** How long to wait for a new build to install before reloading anyway. */
const INSTALL_TIMEOUT_MS = 15_000

/** Resolves once a new service worker has taken over, or has failed or taken too long. */
export function workerReady(worker: ServiceWorker, timeout = INSTALL_TIMEOUT_MS): Promise<void> {
  const done = () => worker.state === 'activated' || worker.state === 'redundant'
  if (done()) return Promise.resolve()
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', check)
      resolve()
    }
    const check = () => {
      if (done()) finish()
    }
    const timer = setTimeout(finish, timeout)
    worker.addEventListener('statechange', check)
  })
}

/**
 * Get the deployed build: fetch the new service worker, let it finish installing, then reload.
 * Reloading any sooner would open the old build again from the offline cache.
 */
export async function reloadToUpdate(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration()
    await registration?.update()
    const worker = registration?.installing ?? registration?.waiting
    if (worker) await workerReady(worker)
  } catch {
    // A plain reload still picks up whatever is already waiting.
  }
  window.location.reload()
}
