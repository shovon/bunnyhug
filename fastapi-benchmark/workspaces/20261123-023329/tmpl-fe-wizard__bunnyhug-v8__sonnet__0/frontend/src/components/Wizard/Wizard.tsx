import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { isFirstStep, isLastStep, nextStep, prevStep } from "./steps"

export type WizardStep = {
  id: string
  title: string
  content: ReactNode
  /** Gate for advancing past this step. Defaults to allowed. */
  canAdvance?: boolean
}

type WizardProps = {
  steps: readonly [WizardStep, ...WizardStep[]]
  onFinish: () => void
  finishLabel?: string
  className?: string
}

export function Wizard({
  steps,
  onFinish,
  finishLabel = "Finish",
  className,
}: WizardProps) {
  const [index, setIndex] = useState(0)
  const count = steps.length
  const step = steps[index]
  const last = isLastStep(index, count)
  const allowed = step.canAdvance ?? true

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex flex-1 flex-col gap-1 border-t-2 pt-2 text-sm",
              i <= index
                ? "border-primary text-foreground"
                : "border-muted text-muted-foreground",
            )}
          >
            <span className="text-xs">Step {i + 1}</span>
            <span className="font-medium">{s.title}</span>
          </li>
        ))}
      </ol>

      <div>{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={isFirstStep(index)}
          onClick={() => setIndex(prevStep(index, count))}
        >
          Back
        </Button>
        <Button
          type="button"
          disabled={!allowed}
          onClick={() => (last ? onFinish() : setIndex(nextStep(index, count)))}
        >
          {last ? finishLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
