import { Star } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type StarRatingProps = {
  /** Current rating. Use 0 for "no rating yet". */
  value: number
  /** Called with the new rating when the user picks a star. */
  onChange?: (value: number) => void
  /** Number of stars. Defaults to 5. */
  max?: number
  /** Disables interaction and dims the control. */
  disabled?: boolean
  /** Accessible name for the group, e.g. "Product rating". */
  label?: string
  /** Pixel-agnostic size class applied to each star icon. */
  iconClassName?: string
  className?: string
  id?: string
  name?: string
}

function StarRating({
  value,
  onChange,
  max = 5,
  disabled = false,
  label = "Rating",
  iconClassName,
  className,
  id,
  name,
}: StarRatingProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)
  const interactive = !disabled && !!onChange
  // While hovering, preview the hovered value; otherwise show the committed one.
  const displayed = hovered ?? value

  const clamp = (n: number) => Math.min(max, Math.max(1, n))

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, star: number) => {
    if (!interactive) return
    let next: number | null = null
    switch (event.key) {
      case "ArrowRight":
      case "ArrowUp":
        next = clamp(star + 1)
        break
      case "ArrowLeft":
      case "ArrowDown":
        next = clamp(star - 1)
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
    onChange?.(next)
    // Move focus to the newly selected star so the roving focus follows the value.
    const group = event.currentTarget.parentElement
    const target = group?.querySelector<HTMLButtonElement>(
      `[data-star="${next}"]`,
    )
    target?.focus()
  }

  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-slot="star-rating"
      className={cn("inline-flex items-center gap-1", className)}
      onMouseLeave={() => setHovered(null)}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        const filled = star <= displayed
        const checked = star === value
        // Roving tabindex: the selected star (or the first star if none) is tabbable.
        const tabbable = value > 0 ? checked : star === 1
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
            data-star={star}
            data-slot="star-rating-item"
            data-filled={filled || undefined}
            tabIndex={interactive && tabbable ? 0 : -1}
            disabled={!interactive}
            onMouseEnter={() => interactive && setHovered(star)}
            onFocus={() => interactive && setHovered(null)}
            onClick={() => interactive && onChange?.(star)}
            onKeyDown={(e) => handleKeyDown(e, star)}
            className={cn(
              "rounded-sm p-0.5 outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
              interactive ? "cursor-pointer" : "cursor-default",
              disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <Star
              aria-hidden="true"
              className={cn(
                "size-5 transition-colors",
                filled
                  ? "fill-yellow-400 text-yellow-400"
                  : "fill-transparent text-muted-foreground",
                iconClassName,
              )}
            />
          </button>
        )
      })}
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </div>
  )
}

export { StarRating }
export type { StarRatingProps }
