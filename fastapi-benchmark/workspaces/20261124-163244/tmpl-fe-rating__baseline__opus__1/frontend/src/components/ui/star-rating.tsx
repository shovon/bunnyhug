import { cva, type VariantProps } from "class-variance-authority"
import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

const starRatingVariants = cva("", {
  variants: {
    size: {
      sm: "size-4",
      default: "size-5",
      lg: "size-7",
    },
  },
  defaultVariants: {
    size: "default",
  },
})

type StarRatingProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "defaultValue" | "children"
> &
  VariantProps<typeof starRatingVariants> & {
    /** Current rating (controlled). 0 means no rating. */
    value?: number
    /** Initial rating when uncontrolled. */
    defaultValue?: number
    /** Called with the new rating whenever the user changes it. */
    onChange?: (value: number) => void
    /** Number of stars to render. */
    max?: number
    /** Allow clicking the currently selected star to clear the rating back to 0. */
    clearable?: boolean
    disabled?: boolean
    readOnly?: boolean
    /** When provided, a hidden input with this name is rendered for native form submission. */
    name?: string
    /** Builds the accessible label for each star. */
    getStarLabel?: (value: number, max: number) => string
  }

const defaultStarLabel = (value: number, max: number) =>
  `${value} ${value === 1 ? "star" : "stars"} out of ${max}`

function clamp(value: number, max: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(Math.round(value), 0), max)
}

function StarRating({
  value: valueProp,
  defaultValue = 0,
  onChange,
  max = 5,
  clearable = false,
  disabled = false,
  readOnly = false,
  name,
  size,
  getStarLabel = defaultStarLabel,
  className,
  onMouseLeave,
  ...props
}: StarRatingProps) {
  const isControlled = valueProp !== undefined
  const [uncontrolledValue, setUncontrolledValue] = React.useState(() =>
    clamp(defaultValue, max),
  )
  const value = clamp(isControlled ? valueProp : uncontrolledValue, max)
  const [hoverValue, setHoverValue] = React.useState<number | null>(null)
  const starRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  const interactive = !disabled && !readOnly
  const displayValue = interactive && hoverValue !== null ? hoverValue : value

  const setValue = (next: number) => {
    const clamped = clamp(next, max)
    if (!isControlled) setUncontrolledValue(clamped)
    if (clamped !== value) onChange?.(clamped)
  }

  const focusStar = (starValue: number) => {
    starRefs.current[starValue - 1]?.focus()
  }

  const handleSelect = (starValue: number) => {
    if (!interactive) return
    setValue(clearable && starValue === value ? 0 : starValue)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!interactive) return
    let next: number | null = null
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = Math.min(value + 1, max)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = Math.max(value - 1, clearable ? 0 : 1)
        break
      case "Home":
        next = clearable ? 0 : 1
        break
      case "End":
        next = max
        break
      case "Delete":
      case "Backspace":
        if (clearable) next = 0
        break
      default:
        return
    }
    if (next === null) return
    event.preventDefault()
    setValue(next)
    // Keep focus on a star; when cleared, keep it on the first one.
    focusStar(Math.max(next, 1))
  }

  // Roving tabindex: only the selected star (or the first, if none) is tabbable.
  const tabbableStar = value > 0 ? value : 1

  return (
    <div
      role="radiogroup"
      data-slot="star-rating"
      aria-disabled={disabled || undefined}
      aria-readonly={readOnly || undefined}
      className={cn(
        "inline-flex items-center gap-0.5",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
      onMouseLeave={(event) => {
        setHoverValue(null)
        onMouseLeave?.(event)
      }}
      {...props}
    >
      {Array.from({ length: max }, (_, index) => {
        const starValue = index + 1
        const filled = starValue <= displayValue
        const checked = starValue === value
        return (
          <button
            key={starValue}
            ref={(element) => {
              starRefs.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={getStarLabel(starValue, max)}
            data-slot="star-rating-item"
            data-state={filled ? "on" : "off"}
            tabIndex={starValue === tabbableStar && !disabled ? 0 : -1}
            disabled={disabled}
            onClick={() => handleSelect(starValue)}
            onKeyDown={handleKeyDown}
            onMouseEnter={() => interactive && setHoverValue(starValue)}
            className={cn(
              "text-muted-foreground/40 rounded-sm transition-[color,transform] outline-none",
              "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
              "data-[state=on]:text-amber-400",
              interactive
                ? "cursor-pointer hover:scale-110"
                : "cursor-default disabled:cursor-not-allowed",
            )}
          >
            <StarIcon
              aria-hidden="true"
              className={cn(
                starRatingVariants({ size }),
                filled && "fill-current",
              )}
            />
          </button>
        )
      })}
      {name !== undefined && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
    </div>
  )
}

export { StarRating, starRatingVariants }
export type { StarRatingProps }
