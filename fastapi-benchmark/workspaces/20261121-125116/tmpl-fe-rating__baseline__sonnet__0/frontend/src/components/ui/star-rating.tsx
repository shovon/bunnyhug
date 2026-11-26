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
  /** Star size class, e.g. "size-5". */
  starClassName?: string
}

function StarRating({
  value,
  defaultValue = 0,
  onChange,
  max = 5,
  disabled = false,
  readOnly = false,
  className,
  starClassName,
  ...props
}: StarRatingProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const [hovered, setHovered] = React.useState<number | null>(null)
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])

  const current = value ?? internal
  const display = hovered ?? current
  const interactive = !disabled && !readOnly

  const commit = (next: number) => {
    if (value === undefined) setInternal(next)
    onChange?.(next)
  }

  // Clicking the current rating clears it.
  const select = (next: number) => {
    if (!interactive) return
    commit(next === current ? 0 : next)
  }

  const handleKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (!interactive) return
    let target: number | null = null
    switch (e.key) {
      case "ArrowRight":
      case "ArrowUp":
        target = Math.min(index + 1, max - 1)
        break
      case "ArrowLeft":
      case "ArrowDown":
        target = Math.max(index - 1, 0)
        break
      case "Home":
        target = 0
        break
      case "End":
        target = max - 1
        break
    }
    if (target === null) return
    e.preventDefault()
    commit(target + 1)
    refs.current[target]?.focus()
  }

  // Roving tabindex: focusable star is the selected one, or the first.
  const tabbable = current > 0 ? current - 1 : 0

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHovered(null)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const n = i + 1
        const filled = n <= display
        return (
          <button
            key={n}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={n === current}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
            disabled={disabled}
            tabIndex={i === tabbable ? 0 : -1}
            onClick={() => select(n)}
            onMouseEnter={() => interactive && setHovered(n)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            className={cn(
              "rounded-sm p-0.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
              interactive ? "cursor-pointer" : "cursor-default",
              filled ? "text-yellow-500" : "text-muted-foreground/40"
            )}
          >
            <StarIcon
              className={cn("size-5", starClassName)}
              fill={filled ? "currentColor" : "none"}
            />
          </button>
        )
      })}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
