import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  className?: string
}

// shortcut: click/keyboard (Tab + Enter) only, no hover preview or half stars; add if asked.
function StarRating({
  value,
  onChange,
  max = 5,
  disabled,
  className,
}: StarRatingProps) {
  return (
    <div
      role="group"
      aria-label="Rating"
      data-slot="star-rating"
      className={cn("flex gap-0.5", className)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          aria-pressed={n <= value}
          // clicking the current value clears the rating
          onClick={() => onChange(n === value ? 0 : n)}
          className="focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5",
              n <= value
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
