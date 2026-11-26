import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "value"> {
  /** Current rating, 0 (none) to `max`. */
  value: number
  onChange?: (value: number) => void
  max?: number
  disabled?: boolean
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  className,
  ...props
}: StarRatingProps) {
  const [hover, setHover] = React.useState<number | null>(null)
  const shown = hover ?? value
  // Roving tabindex: the selected star, or the first when nothing is selected.
  const tabStop = value > 0 ? value : 1

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowUp"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowDown"
          ? -1
          : 0
    if (step === 0) return
    e.preventDefault()
    const next = Math.min(max, Math.max(1, (value || 0) + step))
    onChange?.(next)
    const buttons = e.currentTarget.parentElement?.querySelectorAll("button")
    buttons?.[next - 1]?.focus()
  }

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-disabled={disabled}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(null)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          tabIndex={n === tabStop ? 0 : -1}
          disabled={disabled}
          className="rounded-sm text-yellow-500 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange?.(n === value ? 0 : n)}
          onKeyDown={handleKeyDown}
        >
          <StarIcon
            className={cn("size-5", n <= shown ? "fill-current" : "fill-none")}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
