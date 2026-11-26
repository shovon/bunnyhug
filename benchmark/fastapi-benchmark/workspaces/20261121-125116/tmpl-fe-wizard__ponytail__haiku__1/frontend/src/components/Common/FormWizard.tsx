import { type FormEvent, type ReactNode, useState } from "react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { LoadingButton } from "@/components/ui/loading-button"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields that must be valid before leaving this step
  fields: Path<T>[]
  content: ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (data: T) => void
  isSubmitting?: boolean
}

export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
}: FormWizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const isLast = current === steps.length - 1
  const step = steps[current]

  const next = async () => {
    if (await form.trigger(step.fields)) {
      setCurrent((i) => i + 1)
    }
  }

  // Enter in a field on a non-final step must advance, not submit the whole form
  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (isLast) {
      form.handleSubmit(onSubmit)(e)
    } else {
      e.preventDefault()
      next()
    }
  }

  return (
    <form onSubmit={handleFormSubmit} className="grid gap-6">
      <p className="text-muted-foreground text-sm" aria-live="polite">
        Step {current + 1} of {steps.length}: {step.title}
      </p>

      <div>{step.content}</div>

      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => setCurrent((i) => Math.max(i - 1, 0))}
          disabled={current === 0 || isSubmitting}
        >
          Back
        </Button>
        {isLast ? (
          <LoadingButton type="submit" loading={isSubmitting}>
            Submit
          </LoadingButton>
        ) : (
          <Button type="button" onClick={next}>
            Next
          </Button>
        )}
      </div>
    </form>
  )
}
