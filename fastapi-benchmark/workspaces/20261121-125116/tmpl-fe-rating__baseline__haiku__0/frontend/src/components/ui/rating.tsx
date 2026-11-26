import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type RatingSize = "sm" | "md" | "lg"

const sizeClasses: Record<RatingSize, string> = {
  sm: "size-4",
  md: "size-6",
  lg: "size-8",
}

interface RatingProps {
  /** Controlled value. Use together with `onValueChange`. */
  value?: number
  /** Initial value when uncontrolled. */
  defaultValue?: number
  /** Called with the newly selected star count (1..max). */
  onValueChange?: (value: number) => void
  /** Number of stars. Defaults to 5. */
  max?: number
  /** Form field name for the underlying radio inputs. */
  name?: string
  disabled?: boolean
  /** Renders the rating as a non-interactive display. */
  readOnly?: boolean
  size?: RatingSize
  className?: string
  "aria-label"?: string
  "aria-labelledby"?: string
}

function Rating({
  value,
  defaultValue = 0,
  onValueChange,
  max = 5,
  name,
  disabled = false,
  readOnly = false,
  size = "md",
  className,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
}: RatingProps) {
  const [internalValue, setInternalValue] = React.useState(defaultValue)
  const [hovered, setHovered] = React.useState<number | null>(null)
  const generatedName = React.useId()

  const isControlled = value !== undefined
  const currentValue = isControlled ? value : internalValue
  const groupName = name ?? generatedName
  const stars = Array.from({ length: max }, (_, i) => i + 1)
  const starClass = sizeClasses[size]

  if (readOnly) {
    return (
      <div
        data-slot="rating"
        role="img"
        aria-label={ariaLabel ?? `${currentValue} out of ${max} stars`}
        aria-labelledby={ariaLabelledBy}
        className={cn("inline-flex items-center gap-1", className)}
      >
        {stars.map((star) => (
          <StarIcon
            key={star}
            aria-hidden="true"
            className={cn(
              starClass,
              "shrink-0",
              star <= currentValue
                ? "fill-current text-yellow-400"
                : "text-muted-foreground/40"
            )}
          />
        ))}
      </div>
    )
  }

  const interactive = !disabled
  const displayValue = interactive && hovered !== null ? hovered : currentValue

  const select = (next: number) => {
    if (!isControlled) {
      setInternalValue(next)
    }
    onValueChange?.(next)
  }

  return (
    <div
      data-slot="rating"
      role="radiogroup"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-disabled={disabled || undefined}
      className={cn(
        "inline-flex items-center gap-1",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      onMouseLeave={() => setHovered(null)}
    >
      {stars.map((star) => {
        const filled = star <= displayValue
        const label = `${star} ${star === 1 ? "star" : "stars"}`
        return (
          <label
            key={star}
            className={cn(
              "relative inline-flex shrink-0 rounded-sm",
              interactive ? "cursor-pointer" : "cursor-not-allowed"
            )}
            onMouseEnter={interactive ? () => setHovered(star) : undefined}
          >
            {/* Native radio inputs give us keyboard support (arrow keys, tab) for free. */}
            <input
              type="radio"
              name={groupName}
              value={star}
              aria-label={label}
              checked={currentValue === star}
              disabled={disabled}
              onChange={() => select(star)}
              className="peer sr-only"
            />
            <StarIcon
              aria-hidden="true"
              className={cn(
                starClass,
                "shrink-0 transition-colors",
                filled
                  ? "fill-current text-yellow-400"
                  : "text-muted-foreground/40",
                "peer-focus-visible:ring-ring/50 peer-focus-visible:ring-[3px] peer-focus-visible:rounded-sm"
              )}
            />
          </label>
        )
      })}
    </div>
  )
}

export { Rating }
export type { RatingProps }
