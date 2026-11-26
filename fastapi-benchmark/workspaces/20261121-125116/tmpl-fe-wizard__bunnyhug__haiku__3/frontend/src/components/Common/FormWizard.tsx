import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useReducer } from "react"
import {
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  type UseFormReturn,
  useForm,
} from "react-hook-form"
import type { z } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"
import {
  initialWizardState,
  isLastStep,
  issuesToFieldErrors,
  type WizardState,
  wizardReducer,
} from "@/lib/wizard"

export type WizardStep<TValues extends FieldValues> = {
  readonly id: string
  readonly title: string
  readonly description?: string
  // Validates only the fields this step owns. Its result is used for
  // gating "Next" and for locating the first invalid step on submit.
  readonly schema: z.ZodType
  readonly render: (form: UseFormReturn<TValues>) => ReactNode
}

export type FormWizardProps<TValues extends FieldValues> = {
  readonly steps: readonly WizardStep<TValues>[]
  readonly defaultValues: DefaultValues<TValues>
  // Receives the raw form values, which have passed every step's schema.
  readonly onSubmit: (values: TValues) => void | Promise<void>
  readonly isSubmitting?: boolean
  readonly submitLabel?: string
  readonly className?: string
}

export function FormWizard<TValues extends FieldValues>({
  steps,
  defaultValues,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
}: FormWizardProps<TValues>) {
  const form = useForm<TValues>({ defaultValues, mode: "onTouched" })
  const [state, dispatch] = useReducer(wizardReducer, initialWizardState)
  const count = steps.length
  const step = steps[state.current]
  const isLast = isLastStep(state, count)

  const goTo = (index: number) => dispatch({ type: "goTo", index, count })

  // Runs a step's schema against current values; pushes its issues into the
  // form when invalid. Returns whether the step is valid.
  const validateStep = (index: number): boolean => {
    const result = steps[index].schema.safeParse(form.getValues())
    if (result.success) {
      return true
    }
    for (const error of issuesToFieldErrors(result.error.issues)) {
      form.setError(error.path as FieldPath<TValues>, {
        type: "validation",
        message: error.message,
      })
    }
    return false
  }

  const handleNext = () => {
    form.clearErrors()
    if (validateStep(state.current)) {
      dispatch({ type: "next", count })
    }
  }

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isLast) {
      handleNext()
      return
    }

    // Re-validate every step; if one fails, send the user back to it.
    const values = form.getValues()
    for (let index = 0; index < count; index++) {
      const result = steps[index].schema.safeParse(values)
      if (!result.success) {
        form.clearErrors()
        validateStep(index)
        goTo(index)
        return
      }
    }

    await onSubmit(values)
  }

  return (
    <Form {...form}>
      <form
        onSubmit={handleFormSubmit}
        noValidate
        className={cn("grid gap-6", className)}
      >
        <WizardProgress steps={steps} state={state} onSelect={goTo} />

        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div key={step.id} className="grid gap-4">
          {step.render(form)}
        </div>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => dispatch({ type: "back" })}
            disabled={state.current === 0 || isSubmitting}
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
    </Form>
  )
}

type WizardProgressProps<TValues extends FieldValues> = {
  readonly steps: readonly WizardStep<TValues>[]
  readonly state: WizardState
  readonly onSelect: (index: number) => void
}

function WizardProgress<TValues extends FieldValues>({
  steps,
  state,
  onSelect,
}: WizardProgressProps<TValues>) {
  return (
    <ol className="flex flex-wrap gap-2" aria-label="Progress">
      {steps.map((step, index) => {
        const isCurrent = index === state.current
        const isDone = index < state.current
        const isReachable = index <= state.furthest

        return (
          <li key={step.id}>
            <button
              type="button"
              onClick={() => onSelect(index)}
              disabled={!isReachable || isCurrent}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors",
                "disabled:cursor-default",
                isCurrent && "bg-accent font-medium",
                !isCurrent && isReachable && "hover:bg-accent/50",
                !isReachable && "text-muted-foreground opacity-60",
              )}
            >
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border text-xs",
                  (isCurrent || isDone) && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {isDone ? <Check className="size-3" /> : index + 1}
              </span>
              {step.title}
            </button>
          </li>
        )
      })}
    </ol>
  )
}
