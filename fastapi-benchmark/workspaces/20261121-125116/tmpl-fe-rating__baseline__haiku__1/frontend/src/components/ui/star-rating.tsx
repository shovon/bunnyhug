import * as React from "react"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  ref?: React.Ref<HTMLDivElement>
  /** Controlled rating value (0 = no rating). */
  value?: number
  /** Initial rating when uncontrolled. */
  defaultValue?: number
  /** Called with the new rating whenever the user changes it. */
  onValueChange?: (value: number) => void
  /** Number of stars. */
  max?: number
  /** Icon size in pixels. */
  size?: number
  disabled?: boolean
  /** Shows the rating but prevents changes. */
  readOnly?: boolean
  /** Clicking the currently selected star clears the rating. */
  allowClear?: boolean
  /** Renders a hidden input so the value is included in native form submissions. */
  name?: string
  id?: string
  className?: string
  onBlur?: React.FocusEventHandler<HTMLDivElement>
  "aria-label"?: string
  "aria-invalid"?: boolean
}

function clamp(n: number, min: number, max: number) {
  return Math.min(Math.max(n, min), max)
}

function StarRating({
  ref,
  value: controlledValue,
  defaultValue = 0,
  onValueChange,
  max = 5,
  size = 24,
  disabled = false,
  readOnly = false,
  allowClear = true,
  name,
  id,
  className,
  onBlur,
  "aria-label": ariaLabel = "Rating",
  "aria-invalid": ariaInvalid,
}: StarRatingProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue)
  const [hoverValue, setHoverValue] = React.useState<number | null>(null)
  const buttonRefs = React.useRef<(HTMLButtonElement | null)[]>([])

  const isControlled = controlledValue !== undefined
  const value = clamp(isControlled ? controlledValue : internalValue, 0, max)
  const interactive = !disabled && !readOnly
  const displayValue = hoverValue ?? value

  const commit = (next: number) => {
    if (!interactive) return
    if (!isControlled) setInternalValue(next)
    if (next !== value) onValueChange?.(next)
  }

  // Roving tabindex: the selected star (or the first star when nothing is selected)
  // is the single tab stop for the group.
  const tabStop = value === 0 ? 1 : value

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return

    let next: number | null = null
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = clamp(value + 1, 1, max)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = clamp(value - 1, 1, max)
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
    buttonRefs.current[next - 1]?.focus()
  }

  return (
    <div
      ref={ref}
      id={id}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      aria-invalid={ariaInvalid || undefined}
      data-slot="star-rating"
      data-disabled={disabled || undefined}
      onKeyDown={handleKeyDown}
      onBlur={onBlur}
      onMouseLeave={() => setHoverValue(null)}
      className={cn(
        "inline-flex items-center gap-1",
        disabled && "opacity-50",
        className
      )}
    >
      {Array.from({ length: max }, (_, index) => {
        const starValue = index + 1
        const filled = starValue <= displayValue
        const checked = starValue === value

        return (
          <button
            key={starValue}
            ref={(el) => {
              buttonRefs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${starValue} ${starValue === 1 ? "star" : "stars"}`}
            tabIndex={interactive && starValue === tabStop ? 0 : -1}
            disabled={disabled}
            data-slot="star-rating-item"
            data-state={filled ? "filled" : "empty"}
            onClick={() =>
              commit(allowClear && starValue === value ? 0 : starValue)
            }
            onMouseEnter={() => {
              if (interactive) setHoverValue(starValue)
            }}
            className={cn(
              "rounded-sm p-0.5 outline-none transition-transform focus-visible:ring-[3px] focus-visible:ring-ring/50",
              interactive && "cursor-pointer hover:scale-110",
              (disabled || readOnly) && "cursor-default",
              disabled && "cursor-not-allowed"
            )}
          >
            <Star
              aria-hidden="true"
              size={size}
              className={cn(
                "transition-colors",
                filled
                  ? "fill-amber-400 text-amber-400"
                  : "fill-transparent text-muted-foreground"
              )}
            />
          </button>
        )
      })}
      {name !== undefined && (
        <input type="hidden" name={name} value={value} />
      )}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
