import { type FormEvent, type ReactNode, useState } from "react"
import {
  type FieldValues,
  type Path,
  type UseFormReturn,
  useForm,
} from "react-hook-form"
import type { z } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"

export type WizardStep<T extends FieldValues> = {
  title: string
  description?: string
  // Validates the fields this step owns. Checked on "Next" and again on submit.
  schema: z.ZodType
  render: (form: UseFormReturn<T>) => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  steps: WizardStep<T>[]
  defaultValues: T
  // Called with every step's values once all steps pass. Handle your own errors.
  onSubmit: (values: T) => void | Promise<void>
  submitLabel?: string
}

// Runs one step's schema against the whole form. On failure, puts each issue on
// its field so FormMessage shows it. Returns true when the step is valid.
function checkStep<T extends FieldValues>(
  form: UseFormReturn<T>,
  schema: z.ZodType,
): boolean {
  form.clearErrors()
  const result = schema.safeParse(form.getValues())
  if (result.success) return true
  for (const issue of result.error.issues) {
    const key = issue.path.length ? String(issue.path[0]) : "root"
    form.setError(key as Path<T> | "root", {
      type: "validate",
      message: issue.message,
    })
  }
  return false
}

// Usage:
//   <FormWizard
//     steps={[{ title: "Account", schema: accountSchema, render: (form) => <...> }, ...]}
//     defaultValues={{ email: "", name: "" }}
//     onSubmit={(values) => mutation.mutateAsync(values)}
//   />
export function FormWizard<T extends FieldValues>({
  steps,
  defaultValues,
  onSubmit,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [index, setIndex] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const form = useForm<T>({ defaultValues })

  const step = steps[index]
  const isLast = index === steps.length - 1

  const handleNext = () => {
    if (checkStep(form, step.schema)) setIndex(index + 1)
  }

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isLast) {
      handleNext()
      return
    }
    // Earlier steps may have been edited after passing. Recheck all of them and
    // jump to the first one that fails.
    const firstBad = steps.findIndex((s) => !checkStep(form, s.schema))
    if (firstBad !== -1) {
      setIndex(firstBad)
      return
    }
    setSubmitting(true)
    try {
      await onSubmit(form.getValues())
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} noValidate className="grid gap-6">
        <div className="grid gap-1">
          <p className="text-muted-foreground text-sm">
            Step {index + 1} of {steps.length}
          </p>
          <h3 className="font-semibold text-lg">{step.title}</h3>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4">{step.render(form)}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={index === 0 || submitting}
            onClick={() => {
              form.clearErrors()
              setIndex(index - 1)
            }}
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
