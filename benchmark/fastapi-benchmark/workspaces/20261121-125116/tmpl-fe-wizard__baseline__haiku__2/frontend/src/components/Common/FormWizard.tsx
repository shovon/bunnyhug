import { zodResolver } from "@hookform/resolvers/zod"
import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import {
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  type Resolver,
  type UseFormReturn,
  useForm,
} from "react-hook-form"
import type { z } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<T extends FieldValues> {
  id: string
  title: string
  description?: string
  /** Fields validated before the user can advance past this step. */
  fields: FieldPath<T>[]
  /** Renders the inputs for this step. Use `form.control` with `FormField`. */
  render: (form: UseFormReturn<T>) => ReactNode
}

export interface FormWizardProps<T extends FieldValues> {
  /** Zod schema for the whole form; run on final submit. */
  schema: z.ZodType<T>
  defaultValues: DefaultValues<T>
  steps: WizardStep<T>[]
  onSubmit: (values: T) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
  onCancel?: () => void
}

/**
 * Multi-step form. All steps share one react-hook-form instance, so values
 * persist when moving back and forth. "Next" validates only the current
 * step's fields; final submit validates the full schema and jumps to the
 * first step containing an error.
 */
export function FormWizard<T extends FieldValues>({
  schema,
  defaultValues,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  onCancel,
}: FormWizardProps<T>) {
  const [currentIndex, setCurrentIndex] = useState(0)

  const form = useForm<T>({
    // zodResolver's generic inference doesn't line up with useForm<T> here.
    resolver: zodResolver(schema) as unknown as Resolver<T>,
    defaultValues,
    mode: "onTouched",
  })

  const step = steps[currentIndex]
  const isFirst = currentIndex === 0
  const isLast = currentIndex === steps.length - 1

  const goNext = async () => {
    const valid =
      step.fields.length === 0 || (await form.trigger(step.fields))
    if (valid) {
      setCurrentIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const goBack = () => {
    setCurrentIndex((i) => Math.max(i - 1, 0))
  }

  const handleInvalid = () => {
    const firstInvalid = steps.findIndex((s) =>
      s.fields.some((field) => form.getFieldState(field).error)
    )
    if (firstInvalid !== -1) {
      setCurrentIndex(firstInvalid)
    }
  }

  // Pressing Enter in an input submits the <form>. On non-final steps that
  // should behave like "Next" instead of submitting the whole form.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!isLast) {
      event.preventDefault()
      void goNext()
      return
    }
    void form.handleSubmit(onSubmit, handleInvalid)(event)
  }

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Form progress">
        <ol className="flex items-center gap-3">
          {steps.map((s, i) => {
            const isDone = i < currentIndex
            const isActive = i === currentIndex
            return (
              <li
                key={s.id}
                aria-current={isActive ? "step" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    isActive && "border-primary bg-primary text-primary-foreground",
                    isDone && "border-primary text-primary",
                    !isActive && !isDone && "text-muted-foreground"
                  )}
                >
                  {isDone ? <Check className="size-4" aria-hidden /> : i + 1}
                </span>
                <span
                  className={cn(
                    "truncate text-sm",
                    !isActive && "text-muted-foreground"
                  )}
                >
                  {s.title}
                </span>
              </li>
            )
          })}
        </ol>
      </nav>

      <Form {...form}>
        <form
          onSubmit={handleFormSubmit}
          noValidate
          className="flex flex-col gap-6"
        >
          <div>
            <h2 className="text-lg font-semibold">{step.title}</h2>
            {step.description && (
              <p className="text-muted-foreground text-sm">
                {step.description}
              </p>
            )}
          </div>

          <div className="grid gap-4">{step.render(form)}</div>

          <div className="flex items-center justify-between gap-2">
            <div>
              {onCancel && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onCancel}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {!isFirst && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={goBack}
                  disabled={isSubmitting}
                >
                  Back
                </Button>
              )}
              {isLast ? (
                <LoadingButton type="submit" loading={isSubmitting}>
                  {submitLabel}
                </LoadingButton>
              ) : (
                <Button type="button" onClick={goNext}>
                  Next
                </Button>
              )}
            </div>
          </div>
        </form>
      </Form>
    </div>
  )
}

export default FormWizard
