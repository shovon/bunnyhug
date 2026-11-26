import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type StarRatingProps = Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange"
> & {
  value?: number
  onValueChange?: (value: number) => void
  max?: number
}

// A rating is a radio group: Radix gives arrow-key navigation and screen reader semantics.
function StarRating({
  value = 0,
  onValueChange,
  max = 5,
  className,
  ...props
}: StarRatingProps) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="star-rating"
      orientation="horizontal"
      value={value ? String(value) : ""}
      onValueChange={(v) => onValueChange?.(Number(v))}
      className={cn("flex gap-1", className)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <RadioGroupPrimitive.Item
          key={n}
          value={String(n)}
          aria-label={`${n} star${n > 1 ? "s" : ""}`}
          className="text-muted-foreground focus-visible:ring-ring/50 rounded-sm outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            className={cn(
              "size-5",
              n <= value && "fill-yellow-400 text-yellow-400"
            )}
          />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { StarRating }
