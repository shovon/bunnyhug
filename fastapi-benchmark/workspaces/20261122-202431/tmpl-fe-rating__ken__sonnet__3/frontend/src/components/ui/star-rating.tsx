import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  value?: number
  onChange?: (value: number) => void
  max?: number
  disabled?: boolean
}

// Radio group of star buttons. Click the current value again to clear it (0).
// Works as a controlled field: <StarRating value={field.value} onChange={field.onChange} />
function StarRating({
  value = 0,
  onChange,
  max = 5,
  disabled,
  className,
  ...props
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  const set = (n: number) => onChange?.(Math.min(max, Math.max(0, n)))

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault()
      set(value + 1)
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault()
      set(value - 1)
    }
  }

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-disabled={disabled}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          disabled={disabled}
          // roving tabindex: one tab stop, on the selected star (or the first)
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          onClick={() => set(value === n ? 0 : n)}
          onMouseEnter={() => !disabled && setHover(n)}
          onKeyDown={onKeyDown}
          className="rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5 transition-colors",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground",
            )}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRating }
