import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<React.ComponentProps<"div">, "onChange"> & {
  value?: number
  onChange?: (value: number) => void
  max?: number
  disabled?: boolean
}

function StarRating({
  value = 0,
  onChange,
  max = 5,
  disabled,
  className,
  ...props
}: StarRatingProps) {
  const [hover, setHover] = React.useState<number | null>(null)
  const shown = hover ?? value

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || !onChange) return
    const delta = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[
      e.key
    ]
    if (!delta) return
    e.preventDefault()
    onChange(Math.min(max, Math.max(1, value + delta)))
  }

  return (
    <div
      role="radiogroup"
      aria-label="Rating"
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHover(null)}
      onKeyDown={onKeyDown}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            disabled={disabled}
            onClick={() => onChange?.(star)}
            onMouseEnter={() => setHover(star)}
            className="rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
          >
            <Star
              className={cn(
                "size-6 transition-colors",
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
