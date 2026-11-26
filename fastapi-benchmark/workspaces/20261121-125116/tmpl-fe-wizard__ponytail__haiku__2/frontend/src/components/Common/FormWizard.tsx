import { zodResolver } from "@hookform/resolvers/zod"
import type { ReactNode } from "react"
import { useState } from "react"
import {
  type DefaultValues,
  type FieldValues,
  type Path,
  type UseFormReturn,
  useForm,
} from "react-hook-form"
import type { ZodType } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before moving past this step.
  fields: Path<T>[]
  render: (form: UseFormReturn<T>) => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  schema: ZodType<T>
  steps: WizardStep<T>[]
  defaultValues: DefaultValues<T>
  onSubmit: (values: T) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
}

// One form for all steps; each step validates only its own fields before Next.
const FormWizard = <T extends FieldValues>({
  schema,
  steps,
  defaultValues,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) => {
  const [index, setIndex] = useState(0)
  const form = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onTouched",
  })

  const step = steps[index]
  const isLast = index === steps.length - 1

  const next = async () => {
    if (await form.trigger(step.fields)) {
      setIndex((i) => i + 1)
    }
  }

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(e) => {
          // Enter in a field must not submit early from a non-final step.
          if (!isLast) {
            e.preventDefault()
            void next()
            return
          }
          void form.handleSubmit(onSubmit)(e)
        }}
      >
        <div className="grid gap-4 py-4">
          <p className="text-muted-foreground text-sm">
            Step {index + 1} of {steps.length}
          </p>
          <h3 className="font-semibold">{step.title}</h3>
          {step.render(form)}
        </div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIndex((i) => i - 1)}
            disabled={index === 0 || isSubmitting}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={isSubmitting}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button type="button" onClick={next}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
