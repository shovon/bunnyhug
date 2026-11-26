import { Check } from "lucide-react"
import * as React from "react"
import type {
  FieldErrors,
  FieldPath,
  FieldValues,
  UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<TFieldValues extends FieldValues> {
  /** Stable identifier for the step (used as React key and data attribute). */
  id: string
  /** Short label shown in the step indicator. */
  title: string
  /** Optional helper text shown above the step content. */
  description?: React.ReactNode
  /**
   * Fields validated before leaving this step. Also used to send the user
   * back to the right step when final submission fails validation.
   * Omit for steps without inputs (e.g. a review step).
   */
  fields?: FieldPath<TFieldValues>[]
  /** The step body, typically a set of `<FormField>`s. */
  content: React.ReactNode
}

export interface FormWizardProps<TFieldValues extends FieldValues> {
  form: UseFormReturn<TFieldValues>
  steps: WizardStep<TFieldValues>[]
  onSubmit: (data: TFieldValues) => void | Promise<void>
  /** Show a spinner on the submit button and disable navigation. */
  isSubmitting?: boolean
  /** When provided, a cancel button is rendered on the first step. */
  onCancel?: () => void
  onStepChange?: (index: number) => void
  initialStep?: number
  submitLabel?: React.ReactNode
  nextLabel?: React.ReactNode
  backLabel?: React.ReactNode
  cancelLabel?: React.ReactNode
  className?: string
}

function stepOwnsError(fields: readonly string[] | undefined, key: string) {
  if (!fields) return false
  return fields.some(
    (field) =>
      field === key ||
      field.startsWith(`${key}.`) ||
      key.startsWith(`${field}.`),
  )
}

function FormWizard<TFieldValues extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  onCancel,
  onStepChange,
  initialStep = 0,
  submitLabel = "Submit",
  nextLabel = "Next",
  backLabel = "Back",
  cancelLabel = "Cancel",
  className,
}: FormWizardProps<TFieldValues>) {
  const lastIndex = steps.length - 1
  const clamp = React.useCallback(
    (index: number) => Math.min(Math.max(index, 0), Math.max(lastIndex, 0)),
    [lastIndex],
  )

  const [current, setCurrent] = React.useState(() => clamp(initialStep))
  const [furthest, setFurthest] = React.useState(() => clamp(initialStep))
  const [isValidating, setIsValidating] = React.useState(false)

  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const hasMounted = React.useRef(false)
  const baseId = React.useId()

  // Keep indices valid if the number of steps shrinks.
  React.useEffect(() => {
    setCurrent((c) => clamp(c))
    setFurthest((f) => clamp(f))
  }, [clamp])

  // Move focus to the step heading on navigation so screen reader and
  // keyboard users land at the start of the new step.
  React.useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true
      return
    }
    headingRef.current?.focus()
  }, [current])

  const goTo = React.useCallback(
    (index: number) => {
      const next = clamp(index)
      setCurrent(next)
      setFurthest((f) => Math.max(f, next))
      onStepChange?.(next)
    },
    [clamp, onStepChange],
  )

  const validateSteps = async (from: number, to: number) => {
    const fields = steps
      .slice(from, to + 1)
      .flatMap((step) => step.fields ?? [])
    if (fields.length === 0) return true
    return form.trigger(fields, { shouldFocus: true })
  }

  const navigateTo = async (target: number) => {
    if (target === current || isValidating || isSubmitting) return
    if (target < current) {
      goTo(target)
      return
    }
    setIsValidating(true)
    try {
      if (await validateSteps(current, target - 1)) goTo(target)
    } finally {
      setIsValidating(false)
    }
  }

  const handleInvalid = (errors: FieldErrors<TFieldValues>) => {
    const keys = Object.keys(errors)
    const index = steps.findIndex((step) =>
      keys.some((key) => stepOwnsError(step.fields, key)),
    )
    if (index !== -1 && index !== current) goTo(index)
  }

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    // Pressing Enter in an intermediate step advances instead of submitting.
    if (current < lastIndex) {
      event.preventDefault()
      void navigateTo(current + 1)
      return
    }
    return form.handleSubmit(onSubmit, handleInvalid)(event)
  }

  if (steps.length === 0) return null

  const step = steps[current]
  const isFirst = current === 0
  const isLast = current === lastIndex
  const busy = isValidating || isSubmitting
  const headingId = `${baseId}-heading`

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={handleFormSubmit}
        className={cn("flex flex-col gap-6", className)}
        data-slot="form-wizard"
      >
        <nav aria-label="Form progress">
          <ol className="flex items-center gap-2">
            {steps.map((s, index) => {
              const isComplete = index < current
              const isCurrent = index === current
              const reachable = index <= furthest
              return (
                <li
                  key={s.id}
                  className={cn(
                    "flex items-center gap-2",
                    index < lastIndex && "flex-1",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void navigateTo(index)}
                    disabled={!reachable || busy}
                    aria-current={isCurrent ? "step" : undefined}
                    aria-label={`Step ${index + 1} of ${steps.length}: ${s.title}${
                      isComplete ? " (completed)" : ""
                    }`}
                    className="group flex items-center gap-2 rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed"
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition-colors",
                        isCurrent &&
                          "border-primary bg-primary text-primary-foreground",
                        isComplete && "border-primary text-primary",
                        !isCurrent &&
                          !isComplete &&
                          "border-input text-muted-foreground",
                      )}
                    >
                      {isComplete ? <Check className="size-4" /> : index + 1}
                    </span>
                    <span
                      className={cn(
                        "hidden text-sm sm:inline",
                        isCurrent
                          ? "font-medium text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      {s.title}
                    </span>
                  </button>
                  {index < lastIndex && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-px flex-1 bg-border",
                        isComplete && "bg-primary",
                      )}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </nav>

        <section
          aria-labelledby={headingId}
          data-step={step.id}
          className="grid gap-4"
        >
          <div className="grid gap-1">
            <h3
              id={headingId}
              ref={headingRef}
              tabIndex={-1}
              className="text-base font-semibold outline-none"
            >
              {step.title}
            </h3>
            <p className="sr-only" aria-live="polite">
              Step {current + 1} of {steps.length}
            </p>
            {step.description && (
              <p className="text-sm text-muted-foreground">
                {step.description}
              </p>
            )}
          </div>
          <div key={step.id} className="grid gap-4">
            {step.content}
          </div>
        </section>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {isFirst
            ? onCancel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancel}
                  disabled={isSubmitting}
                >
                  {cancelLabel}
                </Button>
              )
            : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void navigateTo(current - 1)}
                  disabled={busy}
                >
                  {backLabel}
                </Button>
              )}
          {/*
            Always type="submit" so Enter advances steps; the form's submit
            handler decides whether to go to the next step or submit.
          */}
          <LoadingButton
            type="submit"
            loading={isLast ? isSubmitting : isValidating}
            disabled={busy}
          >
            {isLast ? submitLabel : nextLabel}
          </LoadingButton>
        </div>
      </form>
    </Form>
  )
}

export { FormWizard }
