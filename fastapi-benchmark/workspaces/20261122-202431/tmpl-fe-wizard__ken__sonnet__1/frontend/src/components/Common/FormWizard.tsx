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
  title: string
  // Fields validated before leaving this step. Validation rules live in the
  // caller's schema (the resolver on `form`); the wizard only asks "are these
  // fields valid?".
  fields: FieldPath<T>[]
  content: ReactNode
}

interface FormWizardProps<T extends FieldValues> {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  isSubmitting?: boolean
  submitLabel?: string
}

// One form, one state value (the step index). The caller owns the form so
// values persist across steps and the final submit sees all of them.
function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  const next = async () => {
    if (await form.trigger(step.fields)) {
      setIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const back = () => setIndex((i) => Math.max(i - 1, 0))

  return (
    <Form {...form}>
      <form
        onSubmit={(e) => {
          // Enter on a non-final step advances instead of submitting.
          if (!isLast) {
            e.preventDefault()
            void next()
            return
          }
          void form.handleSubmit(onSubmit)(e)
        }}
      >
        <ol className="flex gap-2 text-sm" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                "flex-1 border-b-2 pb-1",
                i === index
                  ? "border-primary font-medium"
                  : i < index
                    ? "border-primary/40"
                    : "border-muted text-muted-foreground",
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-4">{step.content}</div>

        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={back}
            disabled={index === 0 || isSubmitting}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={isSubmitting}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button type="button" onClick={() => void next()}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
