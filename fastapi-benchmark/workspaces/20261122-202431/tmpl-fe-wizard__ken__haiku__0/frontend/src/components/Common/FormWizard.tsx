import { type FormEvent, type ReactNode, useState } from "react"
import type { FieldValues, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Top-level fields this step owns. "Next" validates them; a submit error
  // on any of them jumps the wizard back to this step.
  fields: (keyof T & string)[]
  render: (form: UseFormReturn<T>) => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (values: T) => void
  isSubmitting?: boolean
  submitLabel?: string
}

// One react-hook-form instance spans all steps; values persist across steps
// because fields stay registered (shouldUnregister is left false).
export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const step = steps[current]
  const isLast = current === steps.length - 1

  const next = async () => {
    if (await form.trigger(step.fields)) {
      setCurrent((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const submit = form.handleSubmit(onSubmit, (errors) => {
    const bad = steps.findIndex((s) => s.fields.some((f) => errors[f]))
    if (bad >= 0) setCurrent(bad)
  })

  // Enter in a field fires submit; on non-final steps that means "Next".
  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isLast) void submit()
    else void next()
  }

  return (
    <form onSubmit={handleFormSubmit} className="grid gap-6">
      <div className="grid gap-2">
        <ol className="flex gap-2" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === current ? "step" : undefined}
              title={s.title}
              className={cn(
                "flex h-1.5 flex-1 rounded-full",
                i <= current ? "bg-primary" : "bg-muted",
              )}
            >
              <span className="sr-only">{s.title}</span>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground text-sm">
          Step {current + 1} of {steps.length}: {step.title}
        </p>
      </div>

      <div className="grid gap-4">{step.render(form)}</div>

      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={current === 0 || isSubmitting}
          onClick={() => setCurrent((i) => Math.max(i - 1, 0))}
        >
          Back
        </Button>
        {isLast ? (
          <LoadingButton type="submit" loading={isSubmitting}>
            {submitLabel}
          </LoadingButton>
        ) : (
          <Button type="submit">Next</Button>
        )}
      </div>
    </form>
  )
}
