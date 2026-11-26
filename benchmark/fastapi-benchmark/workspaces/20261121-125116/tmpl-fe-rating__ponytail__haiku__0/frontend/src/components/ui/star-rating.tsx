import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

// Radio group semantics: roving tabindex, arrow keys change the value.
function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = 5,
  disabled = false,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const [hovered, setHovered] = React.useState<number | null>(null)
  const current = value ?? internal
  const shown = hovered ?? current

  const select = (next: number) => {
    if (disabled) return
    if (value === undefined) setInternal(next)
    onValueChange?.(next)
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
    if (disabled || step === undefined) return
    event.preventDefault()
    select(Math.min(max, Math.max(1, current + step)))
  }

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHovered(null)}
    >
      {Array.from({ length: max }, (_, index) => {
        const star = index + 1
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={star === current}
            aria-label={`${star} of ${max} stars`}
            tabIndex={star === (current || 1) ? 0 : -1}
            disabled={disabled}
            onClick={() => select(star)}
            onMouseEnter={() => setHovered(star)}
            className="rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              className={cn(
                "size-5 transition-colors",
                star <= shown
                  ? "fill-yellow-400 text-yellow-400"
                  : "text-muted-foreground"
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
