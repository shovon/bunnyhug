import { type FormEvent, type ReactNode, useState } from "react"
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

export type WizardStep<T extends FieldValues> = {
  title: string
  /** Fields validated before the user may leave this step. */
  fields: FieldPath<T>[]
  content: ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  isSubmitting?: boolean
  submitLabel?: string
}

/**
 * Multi-step form on top of one react-hook-form instance.
 * Values persist across steps because RHF keeps unmounted fields by default.
 */
function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const isLast = current === steps.length - 1

  const next = async () => {
    if (await form.trigger(steps[current].fields)) setCurrent((s) => s + 1)
  }

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    // Enter on an intermediate step advances instead of validating hidden steps.
    if (isLast) return form.handleSubmit(onSubmit)(e)
    e.preventDefault()
    void next()
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} className="grid gap-6">
        <ol className="flex gap-2" aria-label="Progress">
          {steps.map((step, i) => (
            <li
              key={step.title}
              aria-current={i === current ? "step" : undefined}
              className="flex flex-1 flex-col gap-1"
            >
              <span
                className={cn(
                  "h-1 rounded-full bg-muted",
                  i <= current && "bg-primary",
                )}
              />
              <span
                className={cn(
                  "text-xs text-muted-foreground",
                  i === current && "font-medium text-foreground",
                )}
              >
                {i + 1}. {step.title}
              </span>
            </li>
          ))}
        </ol>

        <div className="grid gap-4">{steps[current].content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCurrent((s) => s - 1)}
            disabled={current === 0 || isSubmitting}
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

export default FormWizard
