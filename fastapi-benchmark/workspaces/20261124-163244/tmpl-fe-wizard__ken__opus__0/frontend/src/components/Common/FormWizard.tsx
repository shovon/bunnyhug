import { type ReactNode, useState } from "react"
import type { FieldPath, FieldValues, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<T extends FieldValues> {
  title: string
  // Fields validated before leaving this step.
  fields: FieldPath<T>[]
  content: ReactNode
}

interface FormWizardProps<T extends FieldValues> {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (data: T) => void
  loading?: boolean
  submitLabel?: string
}

// One <form>, one react-hook-form instance; steps only decide which fields
// are shown and validated. Values persist across steps because unmounted
// fields stay registered (shouldUnregister defaults to false).
// Step index resets on remount: put it in a Dialog (unmounts on close) or
// give it a `key`.
export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  loading = false,
  submitLabel = "Submit",
}: FormWizardProps<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  // Enter key and the Next/Submit button both land here.
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (isLast) {
      await form.handleSubmit(onSubmit)(e)
      return
    }
    if (await form.trigger(step.fields, { shouldFocus: true })) {
      setIndex(index + 1)
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={handleSubmit} noValidate>
        <ol className="flex gap-2 text-sm" aria-label="Progress">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === index ? "step" : undefined}
              className={cn(
                "flex flex-1 flex-col gap-1",
                i > index && "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "h-1 rounded-full",
                  i <= index ? "bg-primary" : "bg-muted",
                )}
              />
              <span className={cn(i === index && "font-medium")}>
                {i + 1}. {s.title}
              </span>
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-4">{step.content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIndex(index - 1)}
            disabled={index === 0 || loading}
            className={cn(index === 0 && "invisible")}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton key="submit" type="submit" loading={loading}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button key="next" type="submit">
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
