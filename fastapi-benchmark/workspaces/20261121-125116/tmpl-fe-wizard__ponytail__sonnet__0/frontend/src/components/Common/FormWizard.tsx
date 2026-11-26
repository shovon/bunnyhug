import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface WizardStep {
  title: string
  content: ReactNode
  /** Return false to block moving forward (e.g. invalid fields). */
  validate?: () => boolean
}

interface FormWizardProps {
  steps: WizardStep[]
  onFinish: () => void
  finishLabel?: string
}

export function FormWizard({
  steps,
  onFinish,
  finishLabel = "Finish",
}: FormWizardProps) {
  const [index, setIndex] = useState(0)
  const isLast = index === steps.length - 1

  const next = () => {
    if (steps[index].validate?.() === false) return
    if (isLast) onFinish()
    else setIndex(index + 1)
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex gap-2" aria-label="Progress">
        {steps.map((step, i) => (
          <li
            key={step.title}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex-1 border-b-2 pb-2 text-sm",
              i <= index
                ? "border-primary font-medium"
                : "border-muted text-muted-foreground",
            )}
          >
            {i + 1}. {step.title}
          </li>
        ))}
      </ol>
      <div>{steps[index].content}</div>
      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          Back
        </Button>
        <Button type="button" onClick={next}>
          {isLast ? finishLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
