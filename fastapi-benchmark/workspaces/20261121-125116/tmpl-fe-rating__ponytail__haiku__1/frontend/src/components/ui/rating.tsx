import * as React from "react"
import * as RadioGroupPrimitive from "@radix-ui/react-radio-group"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

type RatingProps = Omit<
  React.ComponentProps<typeof RadioGroupPrimitive.Root>,
  "value" | "defaultValue" | "onValueChange"
> & {
  value: number
  onValueChange: (value: number) => void
  max?: number
}

// Radix RadioGroup works with string values, so convert at this boundary only.
function Rating({ value, onValueChange, max = 5, className, ...props }: RatingProps) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="rating"
      loop={false}
      value={String(value)}
      onValueChange={(next) => onValueChange(Number(next))}
      className={cn("inline-flex items-center gap-1", className)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((star) => (
        <RadioGroupPrimitive.Item
          key={star}
          value={String(star)}
          aria-label={`${star} ${star === 1 ? "star" : "stars"}`}
          className="cursor-pointer rounded-sm p-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <StarIcon
            aria-hidden="true"
            className={cn(
              "size-6 transition-colors",
              star <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground"
            )}
          />
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  )
}

export { Rating }
