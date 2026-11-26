import { Check } from "lucide-react"
import * as React from "react"
import type {
  FieldErrors,
  FieldPath,
  FieldValues,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<TFieldValues extends FieldValues> {
  /** Stable identifier for the step (used for keys and test ids). */
  id: string
  /** Short label shown in the step indicator. */
  title: string
  /** Optional helper text shown above the step content. */
  description?: string
  /**
   * Fields that must be valid before the user may leave this step going
   * forward. Steps without fields are always considered valid.
   */
  fields?: FieldPath<TFieldValues>[]
  /** The step body, typically a set of `<FormField>`s. */
  content: React.ReactNode
}

export interface FormWizardProps<TFieldValues extends FieldValues> {
  form: UseFormReturn<TFieldValues>
  steps: WizardStep<TFieldValues>[]
  /** Called with the validated values when the final step is submitted. */
  onSubmit: SubmitHandler<TFieldValues>
  /** Shows a spinner on, and disables, the navigation buttons. */
  isSubmitting?: boolean
  submitLabel?: React.ReactNode
  nextLabel?: React.ReactNode
  backLabel?: React.ReactNode
  /** Rendered at the start of the footer, e.g. a `<DialogClose>` button. */
  cancelSlot?: React.ReactNode
  onStepChange?: (stepIndex: number) => void
  className?: string
}

/** Returns the index of the first step that owns one of the errored fields. */
function findFirstStepWithError<TFieldValues extends FieldValues>(
  steps: WizardStep<TFieldValues>[],
  errors: FieldErrors<TFieldValues>,
): number {
  const errorKeys = Object.keys(errors)
  return steps.findIndex((step) =>
    step.fields?.some((field) =>
      errorKeys.some(
        (key) =>
          field === key ||
          field.startsWith(`${key}.`) ||
          key.startsWith(`${field}.`),
      ),
    ),
  )
}

interface WizardStepsIndicatorProps {
  steps: { id: string; title: string }[]
  currentStep: number
  onStepClick?: (index: number) => void
}

function WizardStepsIndicator({
  steps,
  currentStep,
  onStepClick,
}: WizardStepsIndicatorProps) {
  return (
    <nav aria-label="Form progress">
      <ol className="flex items-center gap-2">
        {steps.map((step, index) => {
          const isComplete = index < currentStep
          const isCurrent = index === currentStep
          const canNavigate = isComplete && !!onStepClick

          return (
            <li
              key={step.id}
              className={cn(
                "flex items-center gap-2",
                index < steps.length - 1 && "flex-1",
              )}
            >
              <button
                type="button"
                onClick={
                  canNavigate && onStepClick
                    ? () => onStepClick(index)
                    : undefined
                }
                disabled={!canNavigate}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Step ${index + 1}: ${step.title}${
                  isComplete ? " (completed)" : ""
                }`}
                data-testid={`wizard-step-${step.id}`}
                className={cn(
                  "flex items-center gap-2 rounded-md text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  canNavigate ? "cursor-pointer" : "cursor-default",
                )}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium transition-colors",
                    isComplete &&
                      "border-primary bg-primary text-primary-foreground",
                    isCurrent && "border-primary text-primary",
                    !isComplete &&
                      !isCurrent &&
                      "border-muted-foreground/40 text-muted-foreground",
                  )}
                >
                  {isComplete ? <Check className="size-4" /> : index + 1}
                </span>
                <span
                  className={cn(
                    "hidden sm:inline",
                    isCurrent
                      ? "font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {step.title}
                </span>
              </button>
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "h-px flex-1",
                    isComplete ? "bg-primary" : "bg-border",
                  )}
                />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/**
 * A multi-step form built on react-hook-form.
 *
 * All steps share a single form instance, so values persist while moving
 * between steps. Advancing validates only the current step's `fields`;
 * the final submit validates the whole schema and, if an earlier step is
 * somehow invalid, jumps back to it.
 */
function FormWizard<TFieldValues extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  nextLabel = "Next",
  backLabel = "Back",
  cancelSlot,
  onStepChange,
  className,
}: FormWizardProps<TFieldValues>) {
  const [currentStep, setCurrentStep] = React.useState(0)
  const [isValidatingStep, setIsValidatingStep] = React.useState(false)

  const lastIndex = steps.length - 1
  const safeStep = Math.min(currentStep, Math.max(lastIndex, 0))
  const step = steps[safeStep]
  const isFirst = safeStep === 0
  const isLast = safeStep === lastIndex
  const busy = isSubmitting || isValidatingStep

  const goTo = React.useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(index, lastIndex))
      setCurrentStep(clamped)
      onStepChange?.(clamped)
    },
    [lastIndex, onStepChange],
  )

  const goNext = async () => {
    if (!step) return
    if (step.fields?.length) {
      setIsValidatingStep(true)
      try {
        const valid = await form.trigger(step.fields, { shouldFocus: true })
        if (!valid) return
      } finally {
        setIsValidatingStep(false)
      }
    }
    goTo(safeStep + 1)
  }

  const submit = form.handleSubmit(onSubmit, (errors) => {
    const index = findFirstStepWithError(steps, errors)
    if (index !== -1 && index !== safeStep) goTo(index)
  })

  // Both "Next" and the final submit are `type="submit"` so that pressing
  // Enter inside an input behaves the same as clicking the primary button.
  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (busy) return
    if (isLast) {
      void submit(event)
    } else {
      void goNext()
    }
  }

  if (!step) return null

  return (
    <Form {...form}>
      <form
        onSubmit={handleFormSubmit}
        noValidate
        className={cn("grid gap-4", className)}
        data-testid="form-wizard"
      >
        <WizardStepsIndicator
          steps={steps}
          currentStep={safeStep}
          onStepClick={busy ? undefined : goTo}
        />

        <section
          key={step.id}
          aria-labelledby={`wizard-step-title-${step.id}`}
          className="grid gap-4 py-2"
        >
          <div className="grid gap-1">
            <p className="text-muted-foreground text-xs">
              Step {safeStep + 1} of {steps.length}
            </p>
            <h3
              id={`wizard-step-title-${step.id}`}
              className="font-medium leading-none"
            >
              {step.title}
            </h3>
            {step.description && (
              <p className="text-muted-foreground text-sm">
                {step.description}
              </p>
            )}
          </div>
          {step.content}
        </section>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
          {cancelSlot}
          <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
            {!isFirst && (
              <Button
                type="button"
                variant="outline"
                onClick={() => goTo(safeStep - 1)}
                disabled={busy}
              >
                {backLabel}
              </Button>
            )}
            {isLast ? (
              <LoadingButton
                key="wizard-submit"
                type="submit"
                loading={isSubmitting}
              >
                {submitLabel}
              </LoadingButton>
            ) : (
              <LoadingButton
                key="wizard-next"
                type="submit"
                loading={isValidatingStep}
                disabled={isSubmitting}
              >
                {nextLabel}
              </LoadingButton>
            )}
          </div>
        </div>
      </form>
    </Form>
  )
}

export { FormWizard, WizardStepsIndicator }
