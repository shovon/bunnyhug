import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** Current rating (0 = no rating). */
  value?: number
  /** Called with the new rating. Clicking the current rating again clears it (0). */
  onChange?: (value: number) => void
  /** Number of stars. Defaults to 5. */
  max?: number
  disabled?: boolean
  readOnly?: boolean
  error?: string
  /** Icon size class, e.g. "size-6". */
  starClassName?: string
}

const StarRating = React.forwardRef<HTMLDivElement, StarRatingProps>(
  (
    {
      value = 0,
      onChange,
      max = 5,
      disabled,
      readOnly,
      error,
      className,
      starClassName,
      ...props
    },
    ref
  ) => {
    const [hovered, setHovered] = React.useState<number | null>(null)
    const itemRefs = React.useRef<Array<HTMLButtonElement | null>>([])
    const interactive = !disabled && !readOnly
    const display = hovered ?? value

    const select = (next: number) => {
      if (!interactive) return
      onChange?.(next === value ? 0 : next)
    }

    const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
      if (!interactive) return
      let next: number | null = null
      switch (e.key) {
        case "ArrowRight":
        case "ArrowUp":
          next = Math.min(max, (value || index + 1) + (value ? 1 : 0))
          break
        case "ArrowLeft":
        case "ArrowDown":
          next = Math.max(1, (value || index + 1) - 1)
          break
        case "Home":
          next = 1
          break
        case "End":
          next = max
          break
      }
      if (next !== null) {
        e.preventDefault()
        onChange?.(next)
        itemRefs.current[next - 1]?.focus()
      }
    }

    // Roving tabindex: the selected star (or first) is the tab stop.
    const tabStop = value > 0 ? value - 1 : 0

    return (
      <div
        ref={ref}
        role="radiogroup"
        aria-invalid={!!error}
        aria-disabled={disabled}
        aria-readonly={readOnly}
        className={cn(
          "inline-flex items-center gap-0.5",
          disabled && "opacity-50",
          className
        )}
        onMouseLeave={() => setHovered(null)}
        {...props}
      >
        {Array.from({ length: max }, (_, i) => {
          const starValue = i + 1
          const filled = starValue <= display
          return (
            <button
              key={starValue}
              ref={(el) => {
                itemRefs.current[i] = el
              }}
              type="button"
              role="radio"
              aria-checked={value === starValue}
              aria-label={`${starValue} ${starValue === 1 ? "star" : "stars"}`}
              disabled={disabled}
              tabIndex={i === tabStop ? 0 : -1}
              className={cn(
                "rounded-sm p-0.5 outline-none transition-colors",
                "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                interactive ? "cursor-pointer" : "cursor-default"
              )}
              onClick={() => select(starValue)}
              onMouseEnter={() => interactive && setHovered(starValue)}
              onKeyDown={(e) => handleKeyDown(e, i)}
            >
              <Star
                aria-hidden="true"
                className={cn(
                  "size-5",
                  filled
                    ? "fill-yellow-400 text-yellow-400"
                    : "text-muted-foreground",
                  error && !filled && "text-destructive",
                  starClassName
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

export { StarRating }
export type { StarRatingProps }
