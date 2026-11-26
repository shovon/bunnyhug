import { zodResolver } from "@hookform/resolvers/zod"
import { type FormEvent, type ReactNode, useState } from "react"
import {
  type FieldValues,
  type Path,
  type UseFormReturn,
  useForm,
} from "react-hook-form"
import type { ZodType } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before leaving this step
  fields: Path<T>[]
  render: (form: UseFormReturn<T>) => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  steps: WizardStep<T>[]
  // Full-form schema; each step's fields are checked against it on "Next"
  schema: ZodType<T, T>
  defaultValues: T
  onSubmit: (data: T) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
}

export function FormWizard<T extends FieldValues>({
  steps,
  schema,
  defaultValues,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const isLast = current === steps.length - 1

  const form = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onTouched",
  })

  const next = async () => {
    if (await form.trigger(steps[current].fields)) {
      setCurrent((c) => c + 1)
    }
  }

  // Enter in a text field would submit the native form; only the last step may submit
  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (isLast) {
      form.handleSubmit(onSubmit)(e)
    } else {
      e.preventDefault()
      next()
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} className="grid gap-6">
        <ol className="flex gap-2 text-sm">
          {steps.map((step, i) => (
            <li
              key={step.title}
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "flex-1 border-t-2 pt-2",
                i <= current
                  ? "border-primary text-foreground"
                  : "border-border text-muted-foreground",
              )}
            >
              {i + 1}. {step.title}
            </li>
          ))}
        </ol>

        {steps[current].render(form)}

        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => setCurrent((c) => c - 1)}
            disabled={current === 0 || isSubmitting}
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
