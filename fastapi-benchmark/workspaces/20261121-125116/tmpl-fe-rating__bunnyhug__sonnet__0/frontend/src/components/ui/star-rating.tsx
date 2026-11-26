import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "value" | "defaultValue"> {
  /** Current rating; 0 means unset. */
  value: number
  onChange?: (value: number) => void
  max?: number
  disabled?: boolean
  /** Clicking the current value clears it to 0. Default true. */
  clearable?: boolean
  error?: string
}

/** Pure: keep a rating within [0, max] as an integer. */
const clampRating = (value: number, max: number): number =>
  Math.min(max, Math.max(0, Math.round(Number.isFinite(value) ? value : 0)))

const StarRating = React.forwardRef<HTMLDivElement, StarRatingProps>(
  (
    {
      value,
      onChange,
      max = 5,
      disabled = false,
      clearable = true,
      error,
      className,
      ...props
    },
    ref
  ) => {
    const [hovered, setHovered] = React.useState<number | null>(null)
    const buttons = React.useRef<Array<HTMLButtonElement | null>>([])

    const current = clampRating(value, max)
    const shown = hovered ?? current
    const interactive = !disabled && !!onChange

    const select = (next: number) => {
      if (!interactive) return
      onChange?.(clearable && next === current ? 0 : next)
    }

    const onKeyDown = (e: React.KeyboardEvent) => {
      if (!interactive) return
      const keys: Record<string, number> = {
        ArrowRight: (current || 0) + 1,
        ArrowUp: (current || 0) + 1,
        ArrowLeft: (current || 2) - 1,
        ArrowDown: (current || 2) - 1,
        Home: 1,
        End: max,
      }
      if (!(e.key in keys)) return
      e.preventDefault()
      const next = clampRating(keys[e.key], max) || 1
      onChange?.(next)
      buttons.current[next - 1]?.focus()
    }

    return (
      <div
        ref={ref}
        role="radiogroup"
        aria-invalid={!!error}
        aria-disabled={disabled}
        data-slot="star-rating"
        className={cn("inline-flex items-center gap-0.5", className)}
        onMouseLeave={() => setHovered(null)}
        onKeyDown={onKeyDown}
        {...props}
      >
        {Array.from({ length: max }, (_, i) => {
          const n = i + 1
          const checked = n === current
          return (
            <button
              key={n}
              ref={(el) => {
                buttons.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
              tabIndex={checked || (current === 0 && n === 1) ? 0 : -1}
              disabled={disabled}
              onClick={() => select(n)}
              onMouseEnter={() => interactive && setHovered(n)}
              className={cn(
                "rounded-sm p-0.5 outline-none transition-colors focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50",
                error && "text-destructive"
              )}
            >
              <Star
                className={cn(
                  "size-5",
                  n <= shown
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
)

StarRating.displayName = "StarRating"

export { StarRating, clampRating }
