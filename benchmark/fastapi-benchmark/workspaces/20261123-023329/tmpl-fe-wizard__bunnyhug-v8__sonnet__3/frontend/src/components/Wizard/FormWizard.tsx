import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"
import { isLastStep, move } from "./rules"

export interface WizardStep {
  id: string
  title: string
  content: ReactNode
  /** Return true when the step may be left going forward. Defaults to always valid. */
  validate?: () => boolean | Promise<boolean>
}

interface FormWizardProps {
  steps: readonly WizardStep[]
  /** Called when the final step's validation passes. */
  onComplete: () => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
}

export function FormWizard({
  steps,
  onComplete,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps) {
  const [index, setIndex] = useState(0)
  const [checking, setChecking] = useState(false)
  const step = steps[index]
  if (!step) return null
  const last = isLastStep(index, steps.length)

  const goBack = () => {
    const to = move(index, steps.length, "back", true)
    if (to !== null) setIndex(to)
  }

  const goNext = async () => {
    setChecking(true)
    try {
      const valid = (await step.validate?.()) ?? true
      if (last) {
        if (valid) await onComplete()
        return
      }
      const to = move(index, steps.length, "next", valid)
      if (to !== null) setIndex(to)
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              i === index ? "font-semibold" : "text-muted-foreground",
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
          onClick={goBack}
          disabled={index === 0 || isSubmitting || checking}
        >
          Back
        </Button>
        <LoadingButton
          type="button"
          onClick={goNext}
          loading={isSubmitting || checking}
        >
          {last ? submitLabel : "Next"}
        </LoadingButton>
      </div>
    </div>
  )
}
