import { useEffect, useRef, useState } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'

/** Sharp enough for the zoomed-in size on a high-density phone, without huge canvases. */
const PIXEL_WIDTH = 1800

/**
 * Loaded only when a report is opened. Phones can't show a PDF inside a page by themselves, and
 * the legacy build also runs on older ones.
 */
async function openPdf(file: Blob): Promise<PDFDocumentProxy> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise as Promise<PDFDocumentProxy>
}

/** The pages of a PDF, one under the other, with a zoom for small screens. */
export function PdfPreview({ file }: { file: Blob }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null)
  const [failed, setFailed] = useState(false)
  const [zoomed, setZoomed] = useState(false)

  useEffect(() => {
    let active = true
    let opened: PDFDocumentProxy | null = null
    openPdf(file).then(
      (document) => {
        opened = document
        if (active) setPdf(document)
        else void document.loadingTask.destroy()
      },
      (error: unknown) => {
        console.error('Unable to preview the PDF', error)
        if (active) setFailed(true)
      },
    )
    return () => {
      active = false
      void opened?.loadingTask.destroy()
    }
  }, [file])

  if (failed)
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        The preview can’t be shown on this device. You can still download the PDF.
      </p>
    )
  if (!pdf)
    return (
      <p role="status" className="py-10 text-center text-sm text-muted-foreground">
        Opening the report…
      </p>
    )
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {pdf.numPages} {pdf.numPages === 1 ? 'page' : 'pages'}
        </span>
        <button
          type="button"
          onClick={() => setZoomed(!zoomed)}
          className="flex items-center gap-1.5 rounded-xl bg-white/5 px-3 py-1.5 font-medium text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
        >
          {zoomed ? (
            <ZoomOut size={15} aria-hidden="true" />
          ) : (
            <ZoomIn size={15} aria-hidden="true" />
          )}
          {zoomed ? 'Fit width' : 'Zoom in'}
        </button>
      </div>
      <div className="overflow-x-auto rounded-lg">
        <div className="space-y-3" style={{ width: zoomed ? '220%' : '100%' }}>
          {Array.from({ length: pdf.numPages }, (_, i) => (
            <PdfPage key={i} pdf={pdf} number={i + 1} />
          ))}
        </div>
      </div>
    </div>
  )
}

function PdfPage({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let cancel: (() => void) | null = null
    let active = true
    void (async () => {
      try {
        const page = await pdf.getPage(number)
        const canvas = ref.current
        if (!active || !canvas) return
        const viewport = page.getViewport({
          scale: PIXEL_WIDTH / page.getViewport({ scale: 1 }).width,
        })
        canvas.width = Math.round(viewport.width)
        canvas.height = Math.round(viewport.height)
        const task = page.render({ canvas, viewport })
        cancel = () => task.cancel()
        await task.promise
        canvas.dataset.ready = 'true'
      } catch (error) {
        // Closing the preview cancels pages still being drawn.
        if (active) console.error(`Unable to draw page ${number}`, error)
      }
    })()
    return () => {
      active = false
      cancel?.()
    }
  }, [pdf, number])

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={`Page ${number} of ${pdf.numPages}`}
      className="block aspect-[210/297] w-full rounded-lg bg-white"
    />
  )
}
