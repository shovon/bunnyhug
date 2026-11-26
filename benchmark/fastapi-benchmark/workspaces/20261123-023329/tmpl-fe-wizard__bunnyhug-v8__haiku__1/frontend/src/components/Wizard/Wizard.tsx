import { type FormEvent, useState } from "react"
import type { FieldValues, SubmitHandler, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"
import {
  clampStep,
  firstStepWithError,
  isLastStep,
  stepProgress,
  type WizardStep,
} from "./wizard-logic"

/**
 * Multi-step form wizard. The caller owns the form (`useForm` with the full
 * schema via `zodResolver`, exactly as in other forms) and describes the pages
 * as `steps`. The wizard handles navigation, per-page validation, and submit.
 *
 * Example:
 *   const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues })
 *   <Wizard form={form} steps={steps} onSubmit={save} />
 */
export interface WizardProps<TValues extends FieldValues> {
  form: UseFormReturn<TValues>
  steps: readonly WizardStep<TValues>[]
  onSubmit: SubmitHandler<TValues>
  isSubmitting?: boolean
  submitLabel?: string
}

export function Wizard<TValues extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: WizardProps<TValues>) {
  const [current, setCurrent] = useState(0)
  const count = steps.length
  const index = clampStep(current, count)
  const step = steps[index]
  const last = isLastStep(index, count)

  if (!step) {
    return null
  }

  // Validates only the fields on the current page, then moves forward.
  const goNext = async () => {
    const valid =
      step.fields.length === 0 || (await form.trigger([...step.fields]))
    if (valid) {
      setCurrent(clampStep(index + 1, count))
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    // Enter key or Next button on a non-final page: advance instead of submitting.
    if (!last) {
      event.preventDefault()
      void goNext()
      return
    }
    // Final page: validate everything; if something is wrong on an earlier
    // page, jump there so the user can see the error.
    void form.handleSubmit(onSubmit, () => {
      const target = firstStepWithError(steps, (name) =>
        Boolean(form.getFieldState(name).error)
      )
      if (target >= 0) {
        setCurrent(target)
      }
    })(event)
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <div className="bg-muted h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="bg-primary h-full transition-all"
            style={{ width: `${stepProgress(index, count) * 100}%` }}
          />
        </div>
        <ol className="text-muted-foreground flex flex-wrap gap-x-4 text-sm">
          {steps.map((s, i) => (
            <li
              key={s.id}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                i === index && "text-foreground font-medium",
                i < index && "text-primary"
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>
      </div>

      <Form {...form}>
        <form onSubmit={handleSubmit} className="grid gap-6">
          <div key={step.id} className="grid gap-4">
            {step.render()}
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={index === 0 || isSubmitting}
              onClick={() => setCurrent(clampStep(index - 1, count))}
            >
              Back
            </Button>
            {last ? (
              <LoadingButton type="submit" loading={isSubmitting}>
                {submitLabel}
              </LoadingButton>
            ) : (
              <Button type="submit" disabled={isSubmitting}>
                Next
              </Button>
            )}
          </div>
        </form>
      </Form>
    </div>
  )
}
