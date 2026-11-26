import { Check } from "lucide-react"
import { type ReactNode, useState } from "react"
import type {
  FieldPath,
  FieldValues,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<T extends FieldValues> {
  id: string
  title: string
  description?: string
  /** Fields validated before the user may advance past this step. */
  fields: FieldPath<T>[]
  /** Step content; typically a set of <FormField /> elements. */
  content: ReactNode
}

interface FormWizardProps<T extends FieldValues> {
  /** The react-hook-form instance (usually created with a zod resolver). */
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  isSubmitting?: boolean
  submitLabel?: string
  onCancel?: () => void
  className?: string
}

function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  onCancel,
  className,
}: FormWizardProps<T>) {
  const [currentIndex, setCurrentIndex] = useState(0)
  const step = steps[currentIndex]
  const isFirst = currentIndex === 0
  const isLast = currentIndex === steps.length - 1

  if (!step) return null

  const goNext = async () => {
    const valid = await form.trigger(step.fields)
    if (valid) {
      setCurrentIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const goBack = () => setCurrentIndex((i) => Math.max(i - 1, 0))

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // Enter key on a non-final step advances instead of submitting.
    if (!isLast) {
      await goNext()
      return
    }
    // Validate every step; jump back to the first one with errors.
    for (let i = 0; i < steps.length; i++) {
      const valid = await form.trigger(steps[i].fields)
      if (!valid) {
        setCurrentIndex(i)
        return
      }
    }
    await form.handleSubmit(onSubmit)(e)
  }

  return (
    <Form {...form}>
      <form onSubmit={handleSubmit} className={cn("grid gap-4", className)}>
        <ol
          aria-label="Progress"
          className="flex items-center gap-2 text-sm"
          data-testid="wizard-progress"
        >
          {steps.map((s, i) => {
            const done = i < currentIndex
            const active = i === currentIndex
            return (
              <li
                key={s.id}
                aria-current={active ? "step" : undefined}
                className="flex flex-1 items-center gap-2"
              >
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    done && "border-primary bg-primary text-primary-foreground",
                    active && "border-primary text-primary",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "hidden truncate sm:inline",
                    active ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {s.title}
                </span>
              </li>
            )
          })}
        </ol>

        <div>
          <h3 className="text-base font-semibold">{step.title}</h3>
          {step.description && (
            <p className="text-sm text-muted-foreground">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4 py-2" data-testid={`wizard-step-${step.id}`}>
          {step.content}
        </div>

        <div className="flex justify-between gap-2">
          <div>
            {onCancel && isFirst && (
              <Button
                type="button"
                variant="outline"
                onClick={onCancel}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
            )}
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
          </div>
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
      </form>
    </Form>
  )
}

export { FormWizard }
