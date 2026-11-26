import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<React.ComponentProps<"div">, "defaultValue"> & {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
}

// Controlled when `value` is set, uncontrolled otherwise.
// 0 means no rating. Click or arrow keys select a star; hover previews.
function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = 5,
  disabled = false,
  className,
  ...props
}: StarRatingProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const [hovered, setHovered] = React.useState<number | null>(null)
  const rootRef = React.useRef<HTMLDivElement>(null)

  const current = value ?? internal
  const shown = hovered ?? current

  function select(next: number) {
    if (disabled) return
    if (value === undefined) setInternal(next)
    onValueChange?.(next)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    let next: number
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = Math.min(max, current + 1)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = Math.max(1, current - 1)
        break
      default:
        return
    }
    e.preventDefault()
    select(next)
    rootRef.current
      ?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [next - 1]?.focus()
  }

  return (
    <div
      ref={rootRef}
      role="radiogroup"
      data-slot="star-rating"
      aria-disabled={disabled || undefined}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHovered(null)}
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        const filled = star <= shown
        // Roving tabindex: only the selected star (or the first, if none) is tabbable.
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={star === current}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            tabIndex={star === Math.max(current, 1) ? 0 : -1}
            disabled={disabled}
            onClick={() => select(star)}
            onMouseEnter={() => {
              if (!disabled) setHovered(star)
            }}
            className="cursor-pointer rounded-sm outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              aria-hidden="true"
              className={cn(
                "size-6",
                filled
                  ? "fill-yellow-400 text-yellow-400"
                  : "fill-transparent text-muted-foreground",
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
