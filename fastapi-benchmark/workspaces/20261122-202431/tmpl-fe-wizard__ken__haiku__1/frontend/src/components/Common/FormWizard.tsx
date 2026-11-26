import { zodResolver } from "@hookform/resolvers/zod"
import { Check } from "lucide-react"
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
import { cn } from "@/lib/utils"

// A step lists the fields it owns. Advancing validates only those fields
// against the shared schema; submit validates everything.
export type WizardStep<T extends FieldValues> = {
  title: string
  fields: FieldPath<T>[]
  render: (form: UseFormReturn<T>) => ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  steps: WizardStep<T>[]
  schema: z.ZodType<T>
  defaultValues: DefaultValues<T>
  onSubmit: (data: T) => void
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
  const form = useForm<T>({
    resolver: zodResolver(schema),
    defaultValues,
    mode: "onTouched",
  })

  const step = steps[current]
  const isLast = current === steps.length - 1

  const next = async () => {
    if (await form.trigger(step.fields)) {
      setCurrent((c) => Math.min(c + 1, steps.length - 1))
    }
  }

  // Final submit found an error on an earlier step: jump back to it.
  const onInvalid = () => {
    const idx = steps.findIndex((s) =>
      s.fields.some((f) => form.getFieldState(f).error),
    )
    if (idx !== -1) setCurrent(idx)
  }

  // Enter on a non-final step should advance, not submit the whole form.
  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (isLast) {
      form.handleSubmit(onSubmit, onInvalid)(e)
    } else {
      e.preventDefault()
      void next()
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={handleFormSubmit} noValidate className="grid gap-6">
        <ol className="flex gap-2 text-sm">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "flex flex-1 items-center gap-2 border-b-2 pb-2",
                i === current
                  ? "border-primary font-medium"
                  : "border-border text-muted-foreground",
              )}
            >
              {i < current ? (
                <Check className="size-4" aria-hidden />
              ) : (
                <span aria-hidden>{i + 1}.</span>
              )}
              {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4">{step.render(form)}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={current === 0 || isSubmitting}
            onClick={() => setCurrent((c) => Math.max(c - 1, 0))}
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
