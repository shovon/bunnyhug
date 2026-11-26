import { cva, type VariantProps } from "class-variance-authority"
import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

const ratingStarVariants = cva("", {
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

type RatingProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "defaultValue" | "children"
> &
  VariantProps<typeof ratingStarVariants> & {
    /** Controlled value (0 means no rating). */
    value?: number
    /** Initial value when uncontrolled. */
    defaultValue?: number
    /** Called when the user picks a new rating. */
    onChange?: (value: number) => void
    /** Number of stars. Defaults to 5. */
    max?: number
    /** Allow clearing the rating by selecting the current value again. */
    allowClear?: boolean
    readOnly?: boolean
    disabled?: boolean
    /** Name for a hidden input, so the value is submitted with native forms. */
    name?: string
    /** Accessible label for a single star, e.g. `(n) => \`${n} stars\``. */
    getStarLabel?: (value: number, max: number) => string
  }

const defaultStarLabel = (value: number, max: number) =>
  `${value} ${value === 1 ? "star" : "stars"} out of ${max}`

function clamp(value: number, max: number) {
  if (!Number.isFinite(value)) return 0
  return Math.min(Math.max(Math.round(value), 0), max)
}

function Rating({
  value: valueProp,
  defaultValue = 0,
  onChange,
  max = 5,
  allowClear = false,
  readOnly = false,
  disabled = false,
  name,
  size,
  getStarLabel = defaultStarLabel,
  className,
  onBlur,
  onMouseLeave,
  "aria-label": ariaLabel,
  ...props
}: RatingProps) {
  const isControlled = valueProp !== undefined
  const [uncontrolledValue, setUncontrolledValue] = React.useState(() =>
    clamp(defaultValue, max),
  )
  const value = clamp(isControlled ? valueProp : uncontrolledValue, max)
  const [hoverValue, setHoverValue] = React.useState<number | null>(null)
  const starRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  const interactive = !readOnly && !disabled
  const displayValue = interactive && hoverValue !== null ? hoverValue : value

  const commit = (next: number) => {
    if (!interactive) return
    const clamped = clamp(next, max)
    if (!isControlled) setUncontrolledValue(clamped)
    if (clamped !== value) onChange?.(clamped)
  }

  const focusStar = (starValue: number) => {
    starRefs.current[starValue - 1]?.focus()
  }

  const handleSelect = (starValue: number) => {
    if (allowClear && starValue === value) {
      commit(0)
    } else {
      commit(starValue)
    }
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
        next = Math.max(value - 1, allowClear ? 0 : 1)
        break
      case "Home":
        next = allowClear ? 0 : 1
        break
      case "End":
        next = max
        break
      case "Backspace":
      case "Delete":
        if (allowClear) next = 0
        break
      default:
        if (/^[0-9]$/.test(event.key)) {
          const digit = Number(event.key)
          if (digit <= max && (digit > 0 || allowClear)) next = digit
        }
    }
    if (next === null) return
    event.preventDefault()
    commit(next)
    focusStar(next === 0 ? 1 : next)
  }

  // Roving tabindex: only the selected star (or the first one) is tabbable.
  const tabbableStar = value > 0 ? value : 1

  return (
    <div
      {...props}
      data-slot="rating"
      role={readOnly ? "img" : "radiogroup"}
      aria-label={
        readOnly ? (ariaLabel ?? getStarLabel(value, max)) : ariaLabel
      }
      aria-readonly={readOnly || undefined}
      aria-disabled={disabled || undefined}
      data-disabled={disabled || undefined}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md outline-none",
        "aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:ring-[3px]",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
      onMouseLeave={(event) => {
        setHoverValue(null)
        onMouseLeave?.(event)
      }}
      onBlur={(event) => {
        // Only report blur when focus leaves the whole group (react-hook-form
        // uses this to mark the field as touched).
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setHoverValue(null)
          onBlur?.(event)
        }
      }}
    >
      {Array.from({ length: max }, (_, index) => {
        const starValue = index + 1
        const filled = starValue <= displayValue
        const icon = (
          <StarIcon
            aria-hidden="true"
            className={cn(
              ratingStarVariants({ size }),
              "transition-colors",
              filled
                ? "fill-amber-400 text-amber-400"
                : "fill-transparent text-muted-foreground/50",
            )}
          />
        )

        if (readOnly) {
          return (
            <span key={starValue} data-slot="rating-star" data-filled={filled}>
              {icon}
            </span>
          )
        }

        return (
          <button
            key={starValue}
            ref={(el) => {
              starRefs.current[index] = el
            }}
            type="button"
            role="radio"
            data-slot="rating-star"
            data-filled={filled}
            aria-checked={starValue === value}
            aria-label={getStarLabel(starValue, max)}
            tabIndex={starValue === tabbableStar ? 0 : -1}
            disabled={disabled}
            className={cn(
              "rounded-sm p-0.5 outline-none transition-transform",
              "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
              interactive && "cursor-pointer hover:scale-110",
              "disabled:cursor-not-allowed",
            )}
            onClick={() => handleSelect(starValue)}
            onMouseEnter={() => interactive && setHoverValue(starValue)}
            onKeyDown={handleKeyDown}
          >
            {icon}
          </button>
        )
      })}
      {name !== undefined && (
        <input type="hidden" name={name} value={value} disabled={disabled} />
      )}
    </div>
  )
}

export { Rating, ratingStarVariants }
export type { RatingProps }
