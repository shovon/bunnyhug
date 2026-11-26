import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Pure helpers. Kept free of React so they can be reasoned about and tested
 * in isolation.
 */

/** Coerce any number to an integer rating in [0, max]. Non-finite input becomes 0. */
export function clampRating(rating: number, max: number): number {
  if (!Number.isFinite(rating)) return 0
  return Math.min(max, Math.max(0, Math.round(rating)))
}

/**
 * Move a selected rating by one step, staying within [1, max].
 * A rating once chosen can never be stepped back to "unrated" via keyboard.
 */
export function stepRating(current: number, delta: 1 | -1, max: number): number {
  return Math.min(max, Math.max(1, current + delta))
}

type StarRatingProps = {
  /** Controlled rating. Use with `onValueChange`. */
  value?: number
  /** Initial rating for uncontrolled usage. */
  defaultValue?: number
  onValueChange?: (rating: number) => void
  /** Number of stars. Defaults to 5. */
  max?: number
  disabled?: boolean
  /** Displays the rating without allowing changes. */
  readOnly?: boolean
  /** When set, renders a hidden input so the rating participates in native form submission. */
  name?: string
  id?: string
  className?: string
  "aria-label"?: string
  "aria-labelledby"?: string
  "aria-describedby"?: string
  "aria-invalid"?: boolean
}

function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = 5,
  disabled = false,
  readOnly = false,
  name,
  id,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
}: StarRatingProps) {
  const [internalValue, setInternalValue] = React.useState(() =>
    clampRating(defaultValue, max)
  )
  const [hoverValue, setHoverValue] = React.useState<number | null>(null)
  const starRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  const isControlled = value !== undefined
  const current = isControlled ? clampRating(value, max) : internalValue
  const interactive = !disabled && !readOnly
  // While hovering, preview the hovered rating; otherwise show the committed one.
  const displayed = interactive && hoverValue !== null ? hoverValue : current

  const commit = (next: number) => {
    if (!interactive || next === current) return
    if (!isControlled) setInternalValue(next)
    onValueChange?.(next)
  }

  const focusStar = (rating: number) => {
    starRefs.current[rating - 1]?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, star: number) => {
    if (!interactive) return

    let next: number | null = null
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = stepRating(star, 1, max)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = stepRating(star, -1, max)
        break
      case "Home":
        next = 1
        break
      case "End":
        next = max
        break
      default:
        return
    }

    event.preventDefault()
    commit(next)
    focusStar(next)
  }

  // Roving tabindex: only the selected star (or the first, when unrated) is in the tab order.
  const tabStop = current === 0 ? 1 : current

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      aria-invalid={ariaInvalid || undefined}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      id={id}
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHoverValue(null)}
    >
      {Array.from({ length: max }, (_, index) => {
        const star = index + 1
        const filled = star <= displayed
        return (
          <button
            key={star}
            ref={(el) => {
              starRefs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={star === current}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            tabIndex={star === tabStop ? 0 : -1}
            disabled={disabled}
            data-slot="star-rating-item"
            data-filled={filled || undefined}
            className={cn(
              "rounded-sm p-0.5 text-muted-foreground/40 transition-colors outline-none",
              "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
              filled && "text-amber-500",
              interactive && "cursor-pointer",
              disabled && "cursor-not-allowed opacity-50"
            )}
            onClick={() => commit(star)}
            onMouseEnter={() => {
              if (interactive) setHoverValue(star)
            }}
            onKeyDown={(event) => handleKeyDown(event, star)}
          >
            <StarIcon
              aria-hidden="true"
              className={cn("size-5", filled && "fill-current")}
            />
          </button>
        )
      })}
      {name !== undefined && (
        <input type="hidden" name={name} value={current} />
      )}
    </div>
  )
}

export { StarRating }
