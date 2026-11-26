import * as React from "react"
import { StarIcon } from "lucide-react"

import { cn } from "@/lib/utils"

interface StarRatingProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  value: number
  onChange: (value: number) => void
  max?: number
  disabled?: boolean
  name?: string
}

// Native radio inputs, one per star: keyboard (arrows, tab) and screen
// readers come from the browser. Stars are the labels.
function StarRating({
  value,
  onChange,
  max = 5,
  disabled,
  name,
  className,
  ...props
}: StarRatingProps) {
  const id = React.useId()
  const [hover, setHover] = React.useState(0)
  const shown = hover || value

  return (
    <div
      data-slot="star-rating"
      role="radiogroup"
      className={cn("inline-flex items-center gap-0.5", className)}
      onMouseLeave={() => setHover(0)}
      {...props}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <label
          key={n}
          className={cn(
            "relative cursor-pointer has-[:focus-visible]:ring-ring/50 rounded-sm has-[:focus-visible]:ring-[3px]",
            disabled && "cursor-not-allowed opacity-50"
          )}
          onMouseEnter={() => !disabled && setHover(n)}
        >
          <input
            type="radio"
            className="sr-only"
            name={name ?? id}
            value={n}
            checked={value === n}
            disabled={disabled}
            aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
            onChange={() => onChange(n)}
          />
          <StarIcon
            className={cn(
              "size-6",
              n <= shown
                ? "fill-yellow-400 text-yellow-400"
                : "text-muted-foreground"
            )}
          />
        </label>
      ))}
    </div>
  )
}

export { StarRating }
