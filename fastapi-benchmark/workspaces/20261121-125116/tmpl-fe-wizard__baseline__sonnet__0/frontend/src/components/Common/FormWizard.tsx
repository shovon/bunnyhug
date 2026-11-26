import { zodResolver } from "@hookform/resolvers/zod"
import { Check } from "lucide-react"
import { type ReactNode, useState } from "react"
import {
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  useForm,
  type UseFormReturn,
} from "react-hook-form"
import type { z } from "zod"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<TValues extends FieldValues> {
  /** Unique id for the step. */
  id: string
  /** Short title shown in the step indicator. */
  title: string
  /** Optional helper text shown under the step title. */
  description?: string
  /** Fields validated before the user may advance past this step. */
  fields: FieldPath<TValues>[]
  /** Step body; receives the form so it can render `FormField`s. */
  render: (form: UseFormReturn<TValues>) => ReactNode
}

interface FormWizardProps<TSchema extends z.ZodType<FieldValues, FieldValues>> {
  /** Zod schema for the entire wizard; each step validates its own `fields`. */
  schema: TSchema
  defaultValues: DefaultValues<z.input<TSchema>>
  steps: WizardStep<z.input<TSchema>>[]
  /** Called with the full validated data after the final step. */
  onSubmit: (data: z.output<TSchema>) => void | Promise<void>
  submitLabel?: string
  /** Disables navigation and shows a spinner on submit. */
  isSubmitting?: boolean
  className?: string
}

export function FormWizard<TSchema extends z.ZodType<FieldValues, FieldValues>>({
  schema,
  defaultValues,
  steps,
  onSubmit,
  submitLabel = "Submit",
  isSubmitting = false,
  className,
}: FormWizardProps<TSchema>) {
  type Input = z.input<TSchema>
  const [stepIndex, setStepIndex] = useState(0)

  const form = useForm<Input, unknown, z.output<TSchema>>({
    // biome-ignore lint/suspicious/noExplicitAny: resolver generics vary per schema
    resolver: zodResolver(schema as any) as any,
    mode: "onBlur",
    defaultValues,
  })

  const step = steps[stepIndex]
  const isFirst = stepIndex === 0
  const isLast = stepIndex === steps.length - 1

  const goNext = async () => {
    const valid = await form.trigger(step.fields, { shouldFocus: true })
    if (valid) setStepIndex((i) => Math.min(i + 1, steps.length - 1))
  }

  const goBack = () => setStepIndex((i) => Math.max(i - 1, 0))

  // Allow jumping back freely; jumping forward requires validating the steps in between.
  const goTo = async (target: number) => {
    if (target <= stepIndex) return setStepIndex(target)
    const fields = steps.slice(stepIndex, target).flatMap((s) => s.fields)
    if (await form.trigger(fields, { shouldFocus: true })) setStepIndex(target)
  }

  const handleSubmit = form.handleSubmit(async (data) => {
    await onSubmit(data)
  }, (errors) => {
    // Return the user to the earliest step containing an error.
    const idx = steps.findIndex((s) =>
      s.fields.some((f) => f.split(".")[0] in errors),
    )
    if (idx >= 0) setStepIndex(idx)
  })

  return (
    <Form {...(form as unknown as UseFormReturn<FieldValues>)}>
      <form
        className={cn("grid gap-6", className)}
        noValidate
        onSubmit={(e) => {
          // Enter on a non-final step should advance, not submit.
          e.preventDefault()
          if (isLast) void handleSubmit(e)
          else void goNext()
        }}
      >
        <nav aria-label="Progress">
          <ol className="flex items-center gap-2">
            {steps.map((s, i) => {
              const done = i < stepIndex
              const current = i === stepIndex
              return (
                <li key={s.id} className="flex flex-1 items-center gap-2">
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void goTo(i)}
                    aria-current={current ? "step" : undefined}
                    className="flex items-center gap-2 text-left text-sm disabled:opacity-50"
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                        done && "border-primary bg-primary text-primary-foreground",
                        current && "border-primary text-primary",
                        !done && !current && "text-muted-foreground",
                      )}
                    >
                      {done ? <Check className="size-4" /> : i + 1}
                    </span>
                    <span
                      className={cn(
                        "hidden sm:inline",
                        current ? "font-medium" : "text-muted-foreground",
                      )}
                    >
                      {s.title}
                    </span>
                  </button>
                  {i < steps.length - 1 && (
                    <span className="h-px flex-1 bg-border" aria-hidden />
                  )}
                </li>
              )
            })}
          </ol>
        </nav>

        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          {step.description && (
            <p className="text-sm text-muted-foreground">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4">{step.render(form as unknown as UseFormReturn<Input>)}</div>

        <div className="flex justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={goBack}
            disabled={isFirst || isSubmitting}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={isSubmitting}>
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

export default FormWizard
