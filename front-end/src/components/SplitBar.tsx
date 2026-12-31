/** One bar divided into coloured parts, each as wide as its share. */
export function SplitBar({
  parts,
  label,
  className = '',
}: {
  parts: { name: string; value: number; color: string }[]
  /** What it says to a screen reader. */
  label: string
  className?: string
}) {
  return (
    <div role="img" aria-label={label} className={`split-bar flex gap-[3px] ${className}`}>
      {parts
        .filter((part) => part.value > 0)
        .map((part) => (
          <span
            key={part.name}
            className="h-full min-w-1.5 basis-0 rounded-full"
            style={{ flexGrow: part.value, background: part.color }}
          />
        ))}
    </div>
  )
}
