import { type ReactNode, useState } from "react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  /** Fields validated before leaving this step. */
  fields?: Path<T>[]
  content: ReactNode
}

type FormWizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (data: T) => void
  loading?: boolean
  submitLabel?: string
}

/**
 * Multi-step form on top of react-hook-form. Each step's `fields` are
 * validated before moving on; the full schema is validated on final submit.
 *
 * const form = useForm<FormData>({ resolver: zodResolver(schema) })
 * <FormWizard form={form} onSubmit={save} steps={[
 *   { title: "Account", fields: ["email"], content: <FormField name="email" ... /> },
 *   { title: "Profile", fields: ["full_name"], content: ... },
 * ]} />
 */
export function FormWizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  loading = false,
  submitLabel = "Save",
}: FormWizardProps<T>) {
  const [step, setStep] = useState(0)
  const isLast = step === steps.length - 1

  // One submit handler so Enter in an input advances instead of submitting early.
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    if (isLast) return form.handleSubmit(onSubmit)(e)
    e.preventDefault()
    const fields = steps[step].fields
    // trigger() with no args validates the whole form, so skip steps without fields.
    if (!fields?.length || (await form.trigger(fields))) setStep(step + 1)
  }

  return (
    <Form {...form}>
      <form onSubmit={handleSubmit} className="grid gap-4">
        <ol className="flex gap-2 text-sm">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "flex-1 border-t-2 pt-2",
                i <= step
                  ? "border-primary font-medium"
                  : "border-muted text-muted-foreground",
              )}
            >
              {i + 1}. {s.title}
            </li>
          ))}
        </ol>

        <div className="grid gap-4 py-2">{steps[step].content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setStep(step - 1)}
            disabled={step === 0 || loading}
          >
            Back
          </Button>
          <LoadingButton type="submit" loading={loading}>
            {isLast ? submitLabel : "Next"}
          </LoadingButton>
        </div>
      </form>
    </Form>
  )
}
