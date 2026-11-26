import { Check } from "lucide-react"

import { cn } from "@/lib/utils"

export type StepperItem = {
  readonly id: string
  readonly title: string
}

type StepperProps = {
  readonly steps: readonly StepperItem[]
  readonly current: number
  // Highest index the user may navigate to; later steps are disabled.
  readonly furthest: number
  readonly onSelect: (index: number) => void
}

export function Stepper({ steps, current, furthest, onSelect }: StepperProps) {
  return (
    <nav aria-label="Progress">
      <ol className="flex flex-wrap items-center gap-2">
        {steps.map((step, index) => {
          const active = index === current
          const done = index < current
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onSelect(index)}
                disabled={index > furthest}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors disabled:opacity-50",
                  active
                    ? "text-foreground font-semibold"
                    : "text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border text-xs",
                    (active || done) &&
                      "bg-primary text-primary-foreground border-primary",
                  )}
                >
                  {done ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
                </span>
                {step.title}
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
