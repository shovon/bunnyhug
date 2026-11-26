import type { FormEvent, ReactNode } from "react"
import { useState } from "react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before leaving this step.
  fields: Path<T>[]
  // Renders the step body. Closes over the caller's form, e.g. FormField with form.control.
  render: () => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  // Caller owns useForm + zodResolver, same as AddItem.tsx.
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (values: T) => void
  isSubmitting?: boolean
  submitLabel?: string
}

// ken: linear step list; no persisted step index (resets when the component unmounts).
export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  const goNext = async () => {
    // trigger(names) only reports errors for the named fields, even though
    // the resolver validates the whole schema.
    const valid = await form.trigger(step.fields)
    if (valid) {
      setIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const goBack = () => {
    setIndex((i) => Math.max(i - 1, 0))
  }

  // Enter in a text input fires submit. On a non-final step that must advance
  // the wizard, not validate and submit the whole form.
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!isLast) {
      event.preventDefault()
      void goNext()
      return
    }
    void form.handleSubmit(onSubmit)(event)
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} noValidate>
        <p className="text-muted-foreground text-sm">
          Step {index + 1} of {steps.length}: {step.title}
        </p>

        <div className="grid gap-4 py-4">{step.render()}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={goBack}
            disabled={index === 0 || isSubmitting}
          >
            Back
          </Button>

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

export default FormWizard
