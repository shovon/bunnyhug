import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import {
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  get,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

import { canJumpTo, clampStep, firstStepWithError, isLastStep } from "./steps"

export interface WizardStep<T extends FieldValues> {
  title: string
  description?: string
  /** Fields validated before leaving this step. */
  fields: readonly FieldPath<T>[]
  content: ReactNode
}

interface WizardProps<T extends FieldValues> {
  form: UseFormReturn<T>
  steps: readonly WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  submitLabel?: string
  loading?: boolean
  className?: string
}

/**
 * Multi-step form built on react-hook-form. Each step validates only its own
 * fields before advancing; the final submit validates everything and jumps
 * back to the first step holding an error.
 */
export function Wizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  submitLabel = "Submit",
  loading = false,
  className,
}: WizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const count = steps.length
  const step = steps[clampStep(current, count)]
  const last = isLastStep(current, count)

  const goTo = (index: number) => setCurrent(clampStep(index, count))

  const next = async () => {
    if (await form.trigger([...step.fields], { shouldFocus: true })) {
      goTo(current + 1)
    }
  }

  const onInvalid = (errors: FieldErrors<T>) => {
    const index = firstStepWithError(
      steps,
      (field) => get(errors, field) !== undefined,
    )
    if (index !== -1) goTo(index)
  }

  // Enter on an intermediate step advances instead of submitting.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!last) {
      event.preventDefault()
      void next()
      return
    }
    void form.handleSubmit(onSubmit, onInvalid)(event)
  }

  if (!step) return null

  return (
    <Form {...form}>
      <form
        onSubmit={handleSubmit}
        className={cn("flex flex-col gap-6", className)}
      >
        <ol className="flex items-center gap-2">
          {steps.map((s, index) => {
            const done = index < current
            const active = index === current
            return (
              <li
                key={s.title}
                className="flex flex-1 items-center gap-2"
                aria-current={active ? "step" : undefined}
              >
                <button
                  type="button"
                  disabled={!canJumpTo(index, current) || loading}
                  onClick={() => goTo(index)}
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium transition-colors",
                    active && "border-primary bg-primary text-primary-foreground",
                    done && "border-primary text-primary hover:bg-accent",
                    !active && !done && "text-muted-foreground",
                  )}
                  aria-label={`Step ${index + 1}: ${s.title}`}
                >
                  {done ? <Check className="size-4" /> : index + 1}
                </button>
                <span
                  className={cn(
                    "hidden text-sm sm:inline",
                    active ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {s.title}
                </span>
                {index < count - 1 && (
                  <div
                    className={cn(
                      "h-px flex-1",
                      done ? "bg-primary" : "bg-border",
                    )}
                  />
                )}
              </li>
            )
          })}
        </ol>

        <div className="grid gap-1">
          <h3 className="text-lg font-semibold">{step.title}</h3>
          {step.description && (
            <p className="text-sm text-muted-foreground">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4">{step.content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => goTo(current - 1)}
            disabled={current === 0 || loading}
          >
            Back
          </Button>
          {/* Distinct keys so React never morphs the Next button into submit mid-click. */}
          {last ? (
            <LoadingButton key="submit" type="submit" loading={loading}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button key="next" type="button" onClick={() => void next()}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}
