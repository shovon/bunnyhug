import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  id?: string
  "aria-label"?: string
  className?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  id,
  "aria-label": ariaLabel = "Rating",
  className,
}: StarRatingProps) {
  const [hover, setHover] = React.useState<number | null>(null)
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const shown = hover ?? value
  // Roving tabindex: the checked star is the tab stop; with no selection, the first star is.
  const tabStop = value >= 1 ? value : 1

  function select(next: number) {
    onChange(next)
    refs.current[next - 1]?.focus()
  }

  function handleKeyDown(event: React.KeyboardEvent, star: number) {
    if (disabled) return
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        event.preventDefault()
        select(Math.min(max, star + 1))
        break
      case "ArrowLeft":
      case "ArrowDown":
        event.preventDefault()
        select(Math.max(1, star - 1))
        break
    }
  }

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHover(null)}
    >
      {Array.from({ length: max }, (_, index) => {
        const star = index + 1
        const filled = star <= shown
        return (
          <button
            key={star}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={star === value}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            tabIndex={star === tabStop && !disabled ? 0 : -1}
            disabled={disabled}
            onClick={() => select(star)}
            onMouseEnter={() => !disabled && setHover(star)}
            onKeyDown={(event) => handleKeyDown(event, star)}
            className="rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                filled ? "fill-current text-yellow-500" : "text-muted-foreground",
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
