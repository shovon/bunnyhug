import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

// Clamp an arbitrary number to a whole rating in [0, max].
function clampRating(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, Math.round(value)))
}

type StarRatingProps = {
  value: number
  onValueChange: (rating: number) => void
  max?: number
  name?: string
  disabled?: boolean
  required?: boolean
  className?: string
  "aria-label"?: string
}

function StarRating({
  value,
  onValueChange,
  max = 5,
  name,
  disabled,
  required,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)

  const current = clampRating(value, max)
  const shown = hovered ?? current
  const stars = Array.from({ length: max }, (_, i) => i + 1)

  return (
    <RadioGroupPrimitive.Root
      data-slot="star-rating"
      aria-label={ariaLabel}
      className={cn("inline-flex items-center gap-1", className)}
      value={current > 0 ? String(current) : ""}
      onValueChange={(next) => onValueChange(Number(next))}
      name={name}
      disabled={disabled}
      required={required}
      onMouseLeave={() => setHovered(null)}
    >
      {stars.map((star) => (
        <RadioGroupPrimitive.Item
          key={star}
          value={String(star)}
          aria-label={`${star} star${star === 1 ? "" : "s"}`}
          onMouseEnter={() => setHovered(star)}
          className="cursor-pointer rounded-sm p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5 transition-colors",
              star <= shown
                ? "fill-amber-400 text-amber-400"
                : "text-muted-foreground"
            )}
          />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { StarRating, clampRating }
export type { StarRatingProps }
