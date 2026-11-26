import { type FormEvent, type ReactNode, useState } from "react"
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

import {
  isLastStep,
  nextStepIndex,
  previousStepIndex,
  progressPercent,
} from "./wizardRules"

export type WizardStep<TValues extends FieldValues> = {
  id: string
  title: string
  // Fields validated before the wizard is allowed to move past this step.
  fields: readonly FieldPath<TValues>[]
  content: ReactNode
}

// A wizard always has at least one step; the type enforces it.
export type NonEmptySteps<TValues extends FieldValues> = readonly [
  WizardStep<TValues>,
  ...WizardStep<TValues>[],
]

export type WizardProps<TValues extends FieldValues> = {
  form: UseFormReturn<TValues>
  steps: NonEmptySteps<TValues>
  // Called only after the whole form passes validation (via form.handleSubmit).
  onComplete: (values: TValues) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
}

export function Wizard<TValues extends FieldValues>({
  form,
  steps,
  onComplete,
  isSubmitting = false,
  submitLabel = "Submit",
}: WizardProps<TValues>) {
  const [index, setIndex] = useState(0)
  const [isAdvancing, setIsAdvancing] = useState(false)

  const step = steps[index]
  if (!step) {
    return null
  }

  const last = isLastStep(index, steps.length)
  const busy = isAdvancing || isSubmitting

  const handleNext = async () => {
    if (busy) return
    setIsAdvancing(true)
    try {
      const valid = await form.trigger([...step.fields])
      if (valid) {
        setIndex((current) => nextStepIndex(current, steps.length))
      }
    } finally {
      setIsAdvancing(false)
    }
  }

  const handleBack = () => {
    setIndex((current) => previousStepIndex(current, steps.length))
  }

  // Pressing Enter inside a field submits the native form. Before the last
  // step that means "next", not "finish".
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!last) {
      event.preventDefault()
      void handleNext()
      return
    }
    void form.handleSubmit(onComplete)(event)
  }

  return (
    <form onSubmit={handleFormSubmit} className="flex flex-col gap-6" noValidate>
      <nav aria-label="Progress" className="flex flex-col gap-2">
        <ol className="flex gap-2">
          {steps.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                "h-1 flex-1 rounded-full bg-muted",
                i <= index && "bg-primary",
              )}
            >
              <span className="sr-only">{s.title}</span>
            </li>
          ))}
        </ol>
        <p aria-live="polite" className="text-muted-foreground text-sm">
          Step {index + 1} of {steps.length}: {step.title} (
          {progressPercent(index, steps.length)}% complete)
        </p>
      </nav>

      <div data-testid="wizard-step-content" className="flex flex-col gap-4">
        {step.content}
      </div>

      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={handleBack}
          disabled={index === 0 || busy}
        >
          Back
        </Button>
        {last ? (
          <LoadingButton type="submit" loading={isSubmitting} disabled={busy}>
            {submitLabel}
          </LoadingButton>
        ) : (
          <Button type="button" onClick={handleNext} disabled={busy}>
            Next
          </Button>
        )}
      </div>
    </form>
  )
}

export default Wizard
