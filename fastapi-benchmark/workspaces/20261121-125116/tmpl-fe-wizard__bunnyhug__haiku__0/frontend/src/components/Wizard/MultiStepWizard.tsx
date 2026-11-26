import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"
import * as wizard from "./wizard-state"

export type WizardStep<TValues extends FieldValues> = {
  id: string
  title: string
  description?: string
  // Fields validated before leaving this step.
  fields: readonly FieldPath<TValues>[]
  render: (form: UseFormReturn<TValues>) => ReactNode
}

export type MultiStepWizardProps<TValues extends FieldValues> = {
  // The form is created by the caller, so schema and default values are
  // decided at the composition point, not inside the wizard.
  form: UseFormReturn<TValues>
  steps: readonly WizardStep<TValues>[]
  onComplete: (values: TValues) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
  className?: string
}

export function MultiStepWizard<TValues extends FieldValues>({
  form,
  steps,
  onComplete,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
}: MultiStepWizardProps<TValues>) {
  const [state, setState] = useState(() => wizard.createWizard(steps.length))
  const step = steps[state.current]
  const last = wizard.isLast(state)

  const handleNext = async () => {
    const valid = await form.trigger(step.fields as FieldPath<TValues>[])
    if (valid) setState((s) => wizard.next(s))
  }

  const handleBack = () => setState((s) => wizard.back(s))

  const handleJump = (index: number) => setState((s) => wizard.goTo(s, index))

  // Enter inside an early step must not submit the whole form.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!last) {
      void handleNext()
      return
    }
    void form.handleSubmit(onComplete)()
  }

  return (
    <div className={cn("grid gap-6", className)} data-slot="multi-step-wizard">
      <ol className="flex flex-wrap items-center gap-2" aria-label="Progress">
        {steps.map((s, index) => {
          const reachable = wizard.isReachable(state, index)
          const active = index === state.current
          const done = index < state.current
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => handleJump(index)}
                disabled={!reachable}
                aria-current={active ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm",
                  active && "bg-accent font-medium",
                  !active && reachable && "text-muted-foreground hover:bg-accent/50",
                  !reachable && "text-muted-foreground/50 cursor-not-allowed"
                )}
              >
                <span
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border text-xs",
                    (done || active) && "border-primary"
                  )}
                >
                  {done ? <Check className="size-3" /> : index + 1}
                </span>
                {s.title}
              </button>
            </li>
          )
        })}
      </ol>

      <Form {...form}>
        <form onSubmit={handleFormSubmit} noValidate>
          <section
            key={step.id}
            aria-labelledby={`wizard-step-${step.id}`}
            className="grid gap-4"
          >
            <header className="grid gap-1">
              <h2 id={`wizard-step-${step.id}`} className="font-semibold">
                {step.title}
              </h2>
              {step.description && (
                <p className="text-muted-foreground text-sm">
                  {step.description}
                </p>
              )}
            </header>

            {step.render(form)}
          </section>

          <div className="mt-6 flex justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleBack}
              disabled={wizard.isFirst(state) || isSubmitting}
            >
              Back
            </Button>

            {last ? (
              <LoadingButton type="submit" loading={isSubmitting}>
                {submitLabel}
              </LoadingButton>
            ) : (
              <Button type="button" onClick={handleNext}>
                Next
              </Button>
            )}
          </div>
        </form>
      </Form>
    </div>
  )
}

export default MultiStepWizard
