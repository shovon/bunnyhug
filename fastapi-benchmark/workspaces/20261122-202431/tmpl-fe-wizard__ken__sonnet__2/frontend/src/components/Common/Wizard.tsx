import { useState } from "react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before leaving this step.
  fields: Path<T>[]
  content: React.ReactNode
}

type WizardProps<T extends FieldValues> = {
  // Caller owns the form (one zod schema for all steps); the wizard only paginates it.
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (data: T) => void
  submitLabel?: string
  loading?: boolean
}

function Wizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  submitLabel = "Submit",
  loading = false,
}: WizardProps<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  const next = async () => {
    // Validate only this step's fields; later steps stay untouched.
    if (await form.trigger(step.fields, { shouldFocus: true })) {
      setIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  // Enter in a text input submits the form; on non-final steps it means "next".
  const handleSubmit = form.handleSubmit(onSubmit)
  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isLast) handleSubmit(e)
    else void next()
  }

  return (
    <Form {...form}>
      <form onSubmit={onFormSubmit} noValidate>
        <ol className="mb-4 flex gap-2" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                "flex-1 border-b-2 pb-1 text-sm",
                i <= index
                  ? "border-primary text-foreground"
                  : "border-muted text-muted-foreground",
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-4">{step.content}</div>

        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={index === 0 || loading}
            onClick={() => setIndex((i) => Math.max(i - 1, 0))}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={loading}>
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

export default Wizard
