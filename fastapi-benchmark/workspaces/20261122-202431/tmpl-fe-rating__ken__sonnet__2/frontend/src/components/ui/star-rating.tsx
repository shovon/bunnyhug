import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  value: number // 0 = no rating
  onChange?: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
} & Omit<
  React.ComponentProps<"div">,
  "onChange" | "role" | "children" | "defaultValue"
>

// A radio group of stars: click or arrow keys to rate, click the current
// star again to clear. Controlled; works with react-hook-form's field.
function StarRating({
  value,
  onChange,
  max = 5,
  disabled,
  className,
  ...props
}: StarRatingProps) {
  const [hover, setHover] = React.useState(0)
  const refs = React.useRef<(HTMLButtonElement | null)[]>([])
  const shown = hover || value
  // Only one star is tabbable: the selected one, else the first.
  const tabStop = value > 0 ? value : 1

  const set = (n: number) => {
    if (!disabled) onChange?.(n)
  }

  const onKeyDown = (e: React.KeyboardEvent, n: number) => {
    let next = n
    if (e.key === "ArrowRight" || e.key === "ArrowUp") next = Math.min(n + 1, max)
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = Math.max(n - 1, 1)
    else if (e.key === "Home") next = 1
    else if (e.key === "End") next = max
    else return
    e.preventDefault()
    set(next)
    refs.current[next - 1]?.focus()
  }

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      aria-disabled={disabled || undefined}
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          ref={(el) => {
            refs.current[n - 1] = el
          }}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          tabIndex={n === tabStop ? 0 : -1}
          disabled={disabled}
          className="rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
          onClick={() => set(value === n ? 0 : n)}
          onMouseEnter={() => !disabled && setHover(n)}
          onKeyDown={(e) => onKeyDown(e, n)}
        >
          <StarIcon
            className={cn(
              "size-5",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground"
            )}
          />
        </button>
      ))}
    </div>
  )
}

export { StarRating }
