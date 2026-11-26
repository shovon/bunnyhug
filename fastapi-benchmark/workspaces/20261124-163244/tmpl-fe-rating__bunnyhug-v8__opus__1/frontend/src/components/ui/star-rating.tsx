import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { StarIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange" | "orientation"
> & {
  /** Current rating, 1..max, or null when unrated. */
  value: number | null
  onValueChange: (value: number) => void
  max?: number
  starClassName?: string
}

/**
 * Star rating input built on a Radix radio group, so it gets arrow-key
 * navigation, roving focus and native form submission (via `name`) for free.
 */
function StarRating({
  value,
  onValueChange,
  max = 5,
  className,
  starClassName,
  disabled,
  ...props
}: StarRatingProps) {
  const [hovered, setHovered] = React.useState<number | null>(null)
  const shown = hovered ?? value ?? 0
  const stars = Array.from({ length: max }, (_, i) => i + 1)

  return (
    <RadioGroupPrimitive.Root
      data-slot="star-rating"
      orientation="horizontal"
      value={value === null ? "" : String(value)}
      onValueChange={(v) => {
        const n = Number(v)
        if (Number.isInteger(n) && n >= 1 && n <= max) onValueChange(n)
      }}
      onPointerLeave={() => setHovered(null)}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-0.5 disabled:cursor-not-allowed disabled:opacity-50 data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      {stars.map((star) => (
        <RadioGroupPrimitive.Item
          key={star}
          value={String(star)}
          aria-label={`${star} star${star === 1 ? "" : "s"}`}
          onPointerEnter={() => !disabled && setHovered(star)}
          className="focus-visible:ring-ring/50 rounded-sm outline-none transition-transform focus-visible:ring-[3px] enabled:hover:scale-110 disabled:cursor-not-allowed"
        >
          <StarIcon
            aria-hidden
            className={cn(
              "size-5 transition-colors",
              star <= shown
                ? "fill-amber-400 text-amber-400"
                : "text-muted-foreground fill-transparent",
              starClassName,
            )}
          />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { StarRating }
export type { StarRatingProps }
