import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { type Move, navigate } from "./navigation"

export interface WizardStep {
  id: string
  title: string
  content: ReactNode
  /** Returns true when the user may leave this step forwards. Defaults to valid. */
  validate?: () => boolean
}

interface WizardProps {
  steps: readonly WizardStep[]
  onComplete: () => void
  completeLabel?: string
  className?: string
}

export function Wizard({
  steps,
  onComplete,
  completeLabel = "Finish",
  className,
}: WizardProps) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  if (!step) return null
  const isLast = index === steps.length - 1

  const move = (direction: Move) => {
    const result = navigate(
      index,
      steps.length,
      direction,
      step.validate?.() ?? true,
    )
    if (result.kind === "go") setIndex(result.index)
    else if (result.kind === "complete") onComplete()
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              i === index ? "font-medium" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs",
                i <= index && "bg-primary text-primary-foreground",
              )}
            >
              {i + 1}
            </span>
            {s.title}
          </li>
        ))}
      </ol>

      <div>{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={index === 0}
          onClick={() => move("back")}
        >
          Back
        </Button>
        <Button type="button" onClick={() => move("next")}>
          {isLast ? completeLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
