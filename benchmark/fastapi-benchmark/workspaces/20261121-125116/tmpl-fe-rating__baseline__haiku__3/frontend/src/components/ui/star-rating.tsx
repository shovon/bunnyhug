import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

const sizeClasses = {
  sm: "size-4",
  md: "size-6",
  lg: "size-8",
} as const

type StarRatingProps = {
  /** Controlled rating value (0 means no rating yet). */
  value?: number
  /** Initial rating for uncontrolled usage. */
  defaultValue?: number
  /** Called with the new rating when the user picks a star. */
  onValueChange?: (value: number) => void
  /** Number of stars to render. */
  max?: number
  /** Show the rating without allowing changes. */
  readOnly?: boolean
  disabled?: boolean
  /** When set, a hidden input with this name is rendered for native form submission. */
  name?: string
  size?: keyof typeof sizeClasses
  id?: string
  className?: string
  "aria-label"?: string
  "aria-labelledby"?: string
}

function StarRating({
  value: controlledValue,
  defaultValue = 0,
  onValueChange,
  max = 5,
  readOnly = false,
  disabled = false,
  name,
  size = "md",
  id,
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: StarRatingProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue)
  const isControlled = controlledValue !== undefined
  const value = isControlled ? controlledValue : internalValue

  const [hovered, setHovered] = React.useState<number | null>(null)
  const groupRef = React.useRef<HTMLDivElement>(null)
  const generatedId = React.useId()
  const groupId = id ?? generatedId

  const interactive = !readOnly && !disabled
  const displayValue = hovered ?? value
  const starClass = sizeClasses[size]
  const stars = Array.from({ length: max }, (_, index) => index + 1)

  const commit = (next: number) => {
    const clamped = Math.min(max, Math.max(0, Math.round(next)))
    if (clamped === value) return
    if (!isControlled) setInternalValue(clamped)
    onValueChange?.(clamped)
  }

  const focusStar = (star: number) => {
    groupRef.current
      ?.querySelector<HTMLButtonElement>(`[data-star="${star}"]`)
      ?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent, star: number) => {
    let next: number
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = Math.min(max, star + 1)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = Math.max(1, star - 1)
        break
      default:
        return
    }
    event.preventDefault()
    commit(next)
    focusStar(next)
  }

  if (readOnly) {
    return (
      <span
        id={groupId}
        role="img"
        aria-label={ariaLabel ?? `Rated ${value} out of ${max} stars`}
        aria-labelledby={ariaLabelledBy}
        data-slot="star-rating"
        className={cn("inline-flex items-center gap-1", className)}
      >
        {stars.map((star) => (
          <StarIcon
            key={star}
            aria-hidden="true"
            className={cn(
              starClass,
              star <= value
                ? "fill-amber-400 text-amber-400"
                : "fill-transparent text-muted-foreground"
            )}
          />
        ))}
      </span>
    )
  }

  // Roving tabindex: only the selected star (or the first star when nothing
  // is selected) sits in the tab order; arrow keys move between stars.
  const tabStop = value > 0 ? value : 1

  return (
    <div
      ref={groupRef}
      id={groupId}
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-disabled={disabled || undefined}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHovered(null)}
    >
      {stars.map((star) => (
        <button
          key={star}
          type="button"
          role="radio"
          data-star={star}
          aria-checked={value === star}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          tabIndex={star === tabStop ? 0 : -1}
          disabled={disabled}
          onClick={() => commit(star)}
          onMouseEnter={() => interactive && setHovered(star)}
          onKeyDown={(event) => handleKeyDown(event, star)}
          className={cn(
            "rounded-sm p-0.5 transition-transform outline-none",
            "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
            "disabled:cursor-not-allowed disabled:opacity-50",
            interactive && "cursor-pointer hover:scale-110"
          )}
        >
          <StarIcon
            aria-hidden="true"
            className={cn(
              starClass,
              "transition-colors",
              star <= displayValue
                ? "fill-amber-400 text-amber-400"
                : "fill-transparent text-muted-foreground"
            )}
          />
        </button>
      ))}
      {name ? (
        <input type="hidden" name={name} value={value} />
      ) : null}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
