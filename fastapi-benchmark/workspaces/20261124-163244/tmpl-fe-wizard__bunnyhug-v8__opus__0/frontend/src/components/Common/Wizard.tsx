import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import {
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  get,
  type UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<T extends FieldValues> {
  title: string
  description?: string
  /** Fields validated before leaving this step. */
  fields: readonly FieldPath<T>[]
  content: ReactNode
}

export type WizardSteps<T extends FieldValues> = readonly [
  WizardStep<T>,
  ...WizardStep<T>[],
]

interface WizardProps<T extends FieldValues> {
  form: UseFormReturn<T>
  steps: WizardSteps<T>
  onSubmit: (data: T) => void
  submitting?: boolean
  submitLabel?: string
  className?: string
}

/** Index of the first step owning a field that has an error, if any. */
export const firstStepWithError = <T extends FieldValues>(
  steps: readonly WizardStep<T>[],
  errors: FieldErrors<T>,
): number | undefined => {
  const index = steps.findIndex((step) =>
    step.fields.some((field) => get(errors, field) !== undefined),
  )
  return index === -1 ? undefined : index
}

/** A step may be jumped to directly only if it has already been reached. */
export const canJumpTo = (target: number, current: number): boolean =>
  target < current

export function Wizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  submitting = false,
  submitLabel = "Submit",
  className,
}: WizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const lastIndex = steps.length - 1
  const isLast = current === lastIndex
  const step = steps[Math.min(current, lastIndex)]

  const next = async () => {
    const valid = await form.trigger([...step.fields])
    if (valid) setCurrent((i) => Math.min(i + 1, lastIndex))
  }

  const back = () => setCurrent((i) => Math.max(i - 1, 0))

  const submit = form.handleSubmit(onSubmit, (errors) => {
    const index = firstStepWithError(steps, errors)
    if (index !== undefined) setCurrent(index)
  })

  // Enter on an intermediate step advances instead of submitting.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (isLast) return submit(event)
    event.preventDefault()
    return next()
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} className={cn("grid gap-6", className)}>
        <ol className="flex items-center gap-2" aria-label="Progress">
          {steps.map((s, index) => {
            const done = index < current
            const active = index === current
            return (
              <li key={s.title} className="flex flex-1 items-center gap-2">
                <button
                  type="button"
                  disabled={!canJumpTo(index, current) || submitting}
                  onClick={() => setCurrent(index)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-full border text-sm font-medium",
                    active && "border-primary bg-primary text-primary-foreground",
                    done && "border-primary text-primary",
                    !active && !done && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" /> : index + 1}
                  <span className="sr-only">{s.title}</span>
                </button>
                {index < lastIndex && (
                  <div
                    className={cn(
                      "h-px flex-1 bg-border",
                      done && "bg-primary",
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
            onClick={back}
            disabled={current === 0 || submitting}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={submitting}>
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
