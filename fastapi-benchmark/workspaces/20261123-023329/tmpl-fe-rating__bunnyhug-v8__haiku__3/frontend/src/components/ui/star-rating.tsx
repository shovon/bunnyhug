import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { Star } from "lucide-react"

import { cn } from "@/lib/utils"

// The rating rule: a rating is a whole number from 0 (unrated) to `max`.
// Every input path into the component goes through here.
export function normalizeRating(raw: number, max: number): number {
  if (!Number.isFinite(raw)) return 0
  return Math.min(max, Math.max(0, Math.round(raw)))
}

type StarRatingProps = {
  value: number
  onValueChange: (value: number) => void
  max?: number
  disabled?: boolean
  name?: string
  id?: string
  className?: string
  "aria-label"?: string
}

function StarRating({
  value,
  onValueChange,
  max = 5,
  disabled = false,
  name,
  id,
  className,
  "aria-label": ariaLabel = "Rating",
}: StarRatingProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)

  const current = normalizeRating(value, max)
  // While the pointer is over the stars, preview that rating without committing it.
  const shown = hovered ?? current
  const stars = Array.from({ length: max }, (_, i) => i + 1)

  return (
    <RadioGroupPrimitive.Root
      data-slot="star-rating"
      id={id}
      name={name}
      aria-label={ariaLabel}
      disabled={disabled}
      orientation="horizontal"
      value={current > 0 ? String(current) : ""}
      onValueChange={(next) => onValueChange(normalizeRating(Number(next), max))}
      onMouseLeave={() => setHovered(null)}
      className={cn("inline-flex items-center gap-1", className)}
    >
      {stars.map((star) => (
        <RadioGroupPrimitive.Item
          key={star}
          value={String(star)}
          disabled={disabled}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          onPointerEnter={() => setHovered(star)}
          className="cursor-pointer rounded-sm bg-transparent p-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Star
            aria-hidden="true"
            className={cn(
              "size-6 transition-colors",
              star <= shown ? "fill-primary text-primary" : "text-muted-foreground"
            )}
          />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { StarRating }
