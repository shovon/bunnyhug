import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** Controlled value (0 = no rating). */
  value?: number
  /** Initial value when uncontrolled. */
  defaultValue?: number
  onChange?: (value: number) => void
  /** Number of stars. */
  max?: number
  disabled?: boolean
  readOnly?: boolean
  /** Allow clicking the current value again to clear the rating. */
  allowClear?: boolean
  size?: "sm" | "md" | "lg"
}

const sizes = { sm: "size-4", md: "size-6", lg: "size-8" }

function StarRating({
  value,
  defaultValue = 0,
  onChange,
  max = 5,
  disabled = false,
  readOnly = false,
  allowClear = true,
  size = "md",
  className,
  ...props
}: StarRatingProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const [hover, setHover] = React.useState<number | null>(null)
  const current = value ?? internal
  const interactive = !disabled && !readOnly
  const display = interactive && hover !== null ? hover : current

  const select = (next: number) => {
    if (!interactive) return
    const result = allowClear && next === current ? 0 : next
    if (value === undefined) setInternal(result)
    onChange?.(result)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!interactive) return
    let next: number | null = null
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      next = Math.min(max, current + 1)
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      next = Math.max(0, current - 1)
    } else if (e.key === "Home") {
      next = 0
    } else if (e.key === "End") {
      next = max
    }
    if (next === null) return
    e.preventDefault()
    if (value === undefined) setInternal(next)
    onChange?.(next)
  }

  return (
    <div
      data-slot="star-rating"
      role="slider"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={current}
      aria-valuetext={`${current} of ${max} stars`}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      aria-label={props["aria-label"] ?? "Rating"}
      tabIndex={interactive ? 0 : -1}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHover(null)}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const n = i + 1
        const filled = n <= display
        return (
          <span
            key={n}
            data-slot="star-rating-star"
            data-filled={filled}
            onMouseEnter={() => interactive && setHover(n)}
            onClick={() => select(n)}
            className={cn(
              "text-yellow-500 transition-transform",
              interactive && "cursor-pointer hover:scale-110"
            )}
          >
            <StarIcon
              className={cn(sizes[size], filled ? "fill-current" : "fill-transparent")}
              aria-hidden="true"
            />
          </span>
        )
      })}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
