import { zodResolver } from "@hookform/resolvers/zod"
import { type FormEvent, type ReactNode, useState } from "react"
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
import {
  canGoBack,
  isLastStep,
  nextStepIndex,
  previousStepIndex,
  progressPercent,
} from "@/components/Wizard/wizard-rules"

export type WizardStep<T extends FieldValues> = {
  id: string
  title: string
  // Fields validated before leaving this step. Empty means no gate.
  fields: readonly FieldPath<T>[]
  render: (form: UseFormReturn<T>) => ReactNode
}

export type FormWizardProps<T extends FieldValues> = {
  schema: z.ZodType<T>
  defaultValues: DefaultValues<T>
  steps: readonly WizardStep<T>[]
  onSubmit: (values: T) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
}

export function FormWizard<T extends FieldValues>({
  schema,
  defaultValues,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [index, setIndex] = useState(0)
  const count = steps.length
  const step = steps[index]
  const last = isLastStep(index, count)

  const form = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onTouched",
  })

  const goNext = async () => {
    const valid =
      step.fields.length === 0 ? true : await form.trigger([...step.fields])
    if (valid) setIndex(nextStepIndex(index, count))
  }

  const goBack = () => setIndex(previousStepIndex(index, count))

  // Enter in a field on a non-final step must advance, not submit the whole form.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!last) {
      event.preventDefault()
      void goNext()
      return
    }
    void form.handleSubmit(onSubmit)(event)
  }

  const percent = progressPercent(index, count)

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} noValidate className="grid gap-6">
        <div className="grid gap-2">
          <div className="text-muted-foreground flex justify-between text-sm">
            <span>
              Step {index + 1} of {count}
            </span>
            <span>{step.title}</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="bg-muted h-2 w-full overflow-hidden rounded-full"
          >
            <div
              className="bg-primary h-full transition-all"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>

        <div key={step.id} className="grid gap-4">
          {step.render(form)}
        </div>

        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={goBack}
            disabled={!canGoBack(index) || isSubmitting}
          >
            Back
          </Button>
          {last ? (
            <LoadingButton type="submit" loading={isSubmitting}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button type="button" onClick={() => void goNext()}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}
