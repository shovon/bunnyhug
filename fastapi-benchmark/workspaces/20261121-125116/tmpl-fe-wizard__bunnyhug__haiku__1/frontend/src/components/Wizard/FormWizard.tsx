import { ArrowLeft, ArrowRight } from "lucide-react"
import { type FormEvent, type ReactNode, useReducer } from "react"
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

import { createWizardState, wizardReducer } from "./wizard-model"

// A step owns a set of form fields. "Next" validates only those fields
// before advancing; the final step submits the whole form.
export type WizardStep<T extends FieldValues> = {
  id: string
  title: string
  description?: string
  fields: readonly FieldPath<T>[]
  render: (form: UseFormReturn<T>) => ReactNode
}

export type FormWizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: readonly WizardStep<T>[]
  onSubmit: (values: T) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
  onCancel?: () => void
  className?: string
}

export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  onCancel,
  className,
}: FormWizardProps<T>) {
  const [state, dispatch] = useReducer(
    wizardReducer,
    steps.length,
    createWizardState,
  )

  // Clamped so the wizard stays valid if `steps` shrinks mid-flow.
  // `index` is the single source of truth; navigation goes through goTo.
  const index = Math.min(state.current, steps.length - 1)
  const step = steps[index]
  const first = index === 0
  const last = index === steps.length - 1

  const advance = async () => {
    const valid = await form.trigger([...step.fields])
    if (valid) dispatch({ type: "goTo", index: index + 1 })
  }

  // Enter in a text input submits the form; on non-final steps that should
  // advance (with validation), not submit.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!last) {
      event.preventDefault()
      void advance()
      return
    }
    void form.handleSubmit(onSubmit)(event)
  }

  return (
    <Form {...form}>
      <form
        onSubmit={handleFormSubmit}
        noValidate
        className={cn("grid gap-6", className)}
      >
        <ol aria-label="Progress" className="flex items-center gap-2 text-sm">
          {steps.map((s, i) => {
            const completed = i < index
            return (
              <li
                key={s.id}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "flex items-center gap-2",
                  i === index
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {completed ? (
                  <button
                    type="button"
                    onClick={() => dispatch({ type: "goTo", index: i })}
                    className="underline-offset-4 hover:underline"
                  >
                    {i + 1}. {s.title}
                  </button>
                ) : (
                  <span>
                    {i + 1}. {s.title}
                  </span>
                )}
                {i < steps.length - 1 && (
                  <span aria-hidden="true" className="text-muted-foreground">
                    /
                  </span>
                )}
              </li>
            )
          })}
        </ol>

        <div className="grid gap-1" aria-live="polite">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4" key={step.id}>
          {step.render(form)}
        </div>

        <div className="flex items-center justify-between gap-2">
          {first ? (
            onCancel && (
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
            )
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => dispatch({ type: "goTo", index: index - 1 })}
              disabled={isSubmitting}
            >
              <ArrowLeft />
              Back
            </Button>
          )}

          {last ? (
            <LoadingButton type="submit" loading={isSubmitting}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button type="submit">
              Next
              <ArrowRight />
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}
