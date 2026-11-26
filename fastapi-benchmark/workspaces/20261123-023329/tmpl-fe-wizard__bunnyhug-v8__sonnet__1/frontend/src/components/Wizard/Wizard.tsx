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
import { isFirstStep, isLastStep, nextStep, prevStep } from "./steps"

export type WizardStep<T extends FieldValues> = {
  title: string
  /** Fields validated before the user may leave this step. */
  fields: FieldPath<T>[]
  content: ReactNode
}

type WizardProps<T extends FieldValues> = {
  /** Owned by the caller, who also supplies the (zod) resolver. */
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  submitLabel?: string
  loading?: boolean
}

export function Wizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  submitLabel = "Submit",
  loading = false,
}: WizardProps<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const last = isLastStep(index, steps.length)

  const goNext = async () => {
    if (await form.trigger(step.fields)) {
      setIndex(nextStep(index, steps.length))
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={(e) => {
          // Enter on a non-final step advances instead of submitting.
          if (!last) {
            e.preventDefault()
            void goNext()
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
                i <= index
                  ? "border-primary font-medium"
                  : "border-muted text-muted-foreground",
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-4">{step.content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={isFirstStep(index) || loading}
            onClick={() => setIndex(prevStep(index))}
          >
            Back
          </Button>
          {last ? (
            <LoadingButton type="submit" loading={loading}>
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
