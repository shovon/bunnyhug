import { Star } from "lucide-react"
import { type KeyboardEvent, useState } from "react"

import { cn } from "@/lib/utils"

interface StarRatingProps {
  value: number // 0 = unrated
  onChange?: (value: number) => void // omit for a read-only display
  max?: number
  disabled?: boolean
  label?: string
  className?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  label = "Rating",
  className,
}: StarRatingProps) {
  const [hover, setHover] = useState<number | null>(null)
  const interactive = !!onChange && !disabled
  const shown = hover ?? value

  const select = (next: number) => {
    if (interactive && next >= 1 && next <= max) onChange?.(next)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (!interactive) return
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault()
      select(Math.min(value + 1, max))
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault()
      select(Math.max(value - 1, 1))
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={!interactive || undefined}
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHover(null)}
      onKeyDown={onKeyDown}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        const filled = star <= shown
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            tabIndex={value === star || (value === 0 && star === 1) ? 0 : -1}
            disabled={!interactive}
            onClick={() => select(star)}
            onMouseEnter={() => interactive && setHover(star)}
            className={cn(
              "rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default",
              interactive && "cursor-pointer",
            )}
          >
            <Star
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                filled
                  ? "fill-yellow-400 text-yellow-400"
                  : "text-muted-foreground",
              )}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
