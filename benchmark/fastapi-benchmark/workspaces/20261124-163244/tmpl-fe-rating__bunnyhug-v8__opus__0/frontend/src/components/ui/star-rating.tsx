import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange" | "orientation"
> & {
  /** Controlled rating, 0 means unrated. */
  value?: number
  /** Initial rating when uncontrolled, 0 means unrated. */
  defaultValue?: number
  onValueChange?: (value: number) => void
  /** Number of stars. */
  max?: number
}

function StarRating({
  value,
  defaultValue = 0,
  onValueChange,
  max = 5,
  disabled,
  className,
  ...props
}: StarRatingProps) {
  const [uncontrolled, setUncontrolled] = React.useState(defaultValue)
  const [hovered, setHovered] = React.useState<number | null>(null)
  const current = value ?? uncontrolled
  const shown = hovered ?? current

  const select = (next: string) => {
    const rating = Number(next)
    setUncontrolled(rating)
    onValueChange?.(rating)
  }

  return (
    <RadioGroupPrimitive.Root
      data-slot="star-rating"
      orientation="horizontal"
      disabled={disabled}
      value={current > 0 ? String(current) : ""}
      onValueChange={select}
      onMouseLeave={() => setHovered(null)}
      className={cn(
        "inline-flex items-center gap-0.5 disabled:cursor-not-allowed",
        className,
      )}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => {
        const star = i + 1
        return (
          <RadioGroupPrimitive.Item
            key={star}
            value={String(star)}
            aria-label={`${star} star${star === 1 ? "" : "s"}`}
            data-slot="star-rating-item"
            onMouseEnter={() => !disabled && setHovered(star)}
            className="text-muted-foreground focus-visible:ring-ring/50 rounded-sm outline-none transition-colors focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <StarIcon
              className={cn(
                "size-5",
                star <= shown && "fill-yellow-400 text-yellow-400",
              )}
            />
          </RadioGroupPrimitive.Item>
        )
      })}
    </RadioGroupPrimitive.Root>
  )
}

export { StarRating }
export type { StarRatingProps }
