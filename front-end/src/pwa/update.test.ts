import { describe, expect, it } from 'vitest'
import { workerReady } from './update'

class FakeWorker extends EventTarget {
  state = 'installing'
  become(state: string) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}
const asWorker = (worker: FakeWorker) => worker as unknown as ServiceWorker

describe('workerReady', () => {
  it('waits until the new build has taken over', async () => {
    const worker = new FakeWorker()
    let ready = false
    const waiting = workerReady(asWorker(worker)).then(() => (ready = true))
    worker.become('installed')
    await Promise.resolve()
    expect(ready).toBe(false)
    worker.become('activated')
    await waiting
    expect(ready).toBe(true)
  })

  it('gives up on a build that fails or takes too long', async () => {
    const failed = new FakeWorker()
    const waiting = workerReady(asWorker(failed))
    failed.become('redundant')
    await waiting
    await workerReady(asWorker(new FakeWorker()), 5)
  })
})
