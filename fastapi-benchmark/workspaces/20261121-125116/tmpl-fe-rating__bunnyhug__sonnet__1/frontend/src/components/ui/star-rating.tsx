import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<
  React.ComponentProps<"div">,
  "onChange" | "value" | "defaultValue"
> & {
  /** Current rating, 0 means "no rating". */
  value: number
  onChange?: (value: number) => void
  max?: number
  readOnly?: boolean
  disabled?: boolean
}

/** Next rating after a key press, or undefined if the key is not handled. */
function nextValue(key: string, value: number, max: number) {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return Math.min(max, value + 1)
    case "ArrowLeft":
    case "ArrowDown":
      return Math.max(1, value - 1)
    case "Home":
      return 1
    case "End":
      return max
    default:
      return undefined
  }
}

function StarRating({
  value,
  onChange,
  max = 5,
  readOnly = false,
  disabled = false,
  className,
  ...props
}: StarRatingProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)
  const interactive = !readOnly && !disabled
  const shown = interactive && hovered !== null ? hovered : value

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!interactive) return
    const next = nextValue(e.key, value, max)
    if (next === undefined) return
    e.preventDefault()
    onChange?.(next)
  }

  return (
    <div
      data-slot="star-rating"
      role="slider"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={`${value} of ${max} stars`}
      aria-readonly={readOnly || undefined}
      aria-disabled={disabled || undefined}
      tabIndex={interactive ? 0 : -1}
      onKeyDown={handleKeyDown}
      onMouseLeave={() => setHovered(null)}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        return (
          <StarIcon
            key={star}
            data-filled={star <= shown}
            onMouseEnter={() => interactive && setHovered(star)}
            // Clicking the current rating clears it.
            onClick={() =>
              interactive && onChange?.(star === value ? 0 : star)
            }
            className={cn(
              "size-5 transition-colors",
              star <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground",
              interactive && "cursor-pointer"
            )}
          />
        )
      })}
    </div>
  )
}

export { StarRating }
