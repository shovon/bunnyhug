import { type ReactNode, useState } from "react"
import type {
  FieldValues,
  Path,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before leaving this step.
  fields: Path<T>[]
  children: ReactNode
}

type Props<T extends FieldValues> = {
  // Caller owns useForm (and its zod resolver); the wizard only sequences it.
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: SubmitHandler<T>
  submitting?: boolean
  submitLabel?: string
}

// One form, many steps. Next validates the current step's fields only;
// the last step submits through the form's normal handleSubmit.
function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  submitting = false,
  submitLabel = "Submit",
}: Props<T>) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const last = index === steps.length - 1

  const next = async () => {
    if (await form.trigger(step.fields)) setIndex(index + 1)
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)}>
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
                    ? "border-primary/40 text-muted-foreground"
                    : "border-border text-muted-foreground",
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-4">{step.children}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={index === 0 || submitting}
            onClick={() => setIndex(index - 1)}
          >
            Back
          </Button>
          {last ? (
            <LoadingButton type="submit" loading={submitting}>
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
