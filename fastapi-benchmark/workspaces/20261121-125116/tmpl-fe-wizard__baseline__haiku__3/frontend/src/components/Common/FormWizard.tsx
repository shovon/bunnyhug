import { Check } from "lucide-react"
import * as React from "react"
import {
  type FieldErrors,
  type FieldPath,
  type FieldValues,
  type Resolver,
  type UseFormReturn,
  useForm,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<TValues extends FieldValues> = {
  id: string
  title: string
  description?: string
  /**
   * Fields that must be valid before the wizard advances past this step.
   * Use an empty array for a step with no inputs.
   */
  fields: FieldPath<TValues>[]
  render: (form: UseFormReturn<TValues>) => React.ReactNode
}

export type FormWizardProps<TValues extends FieldValues> = {
  steps: WizardStep<TValues>[]
  defaultValues: TValues
  /** Pass `zodResolver(schema)` to validate the whole form on submit. */
  resolver?: Resolver<TValues>
  onSubmit: (values: TValues) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
  className?: string
}

/** True when the react-hook-form error tree contains an error at `path`. */
function hasFieldError(errors: object, path: string): boolean {
  let node: unknown = errors
  for (const key of path.split(".")) {
    if (typeof node !== "object" || node === null || !(key in node)) {
      return false
    }
    node = (node as Record<string, unknown>)[key]
  }
  return node !== undefined
}

/**
 * Multi-step form. Each step validates its own `fields` before advancing.
 * On final submit, if validation fails on a field belonging to an earlier
 * step, the wizard jumps back to that step.
 *
 * @example
 * <FormWizard
 *   steps={[
 *     { id: "account", title: "Account", fields: ["email"],
 *       render: (form) => <EmailInput form={form} /> },
 *     { id: "profile", title: "Profile", fields: ["name"],
 *       render: (form) => <NameInput form={form} /> },
 *   ]}
 *   defaultValues={{ email: "", name: "" }}
 *   resolver={zodResolver(schema)}
 *   onSubmit={(values) => save(values)}
 * />
 */
export function FormWizard<TValues extends FieldValues>({
  steps,
  defaultValues,
  resolver,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
}: FormWizardProps<TValues>) {
  const [currentIndex, setCurrentIndex] = React.useState(0)

  const form = useForm<TValues>({
    resolver,
    defaultValues,
    mode: "onTouched",
  })

  const lastIndex = steps.length - 1
  const isFirst = currentIndex === 0
  const isLast = currentIndex === lastIndex
  const step = steps[currentIndex]

  const goNext = async () => {
    // Steps without fields have nothing to validate; trigger([]) could
    // validate the whole form, so skip it.
    if (step.fields.length > 0) {
      const valid = await form.trigger(step.fields)
      if (!valid) return
    }
    setCurrentIndex((i) => Math.min(i + 1, lastIndex))
  }

  const goBack = () => {
    setCurrentIndex((i) => Math.max(i - 1, 0))
  }

  const handleValid = async (values: TValues) => {
    await onSubmit(values)
  }

  const handleInvalid = (errors: FieldErrors<TValues>) => {
    // Send the user to the first step that has an error.
    const index = steps.findIndex((s) =>
      s.fields.some((f) => hasFieldError(errors, f))
    )
    if (index >= 0) setCurrentIndex(index)
  }

  const submit = form.handleSubmit(handleValid, handleInvalid)

  // Enter in a field on a non-final step should advance, not submit.
  const onFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    if (isLast) {
      void submit(event)
      return
    }
    event.preventDefault()
    void goNext()
  }

  return (
    <Form {...form}>
      <form
        onSubmit={onFormSubmit}
        noValidate
        className={cn("grid gap-6", className)}
      >
        <ol aria-label="Progress" className="flex items-center gap-2">
          {steps.map((s, i) => {
            const state =
              i < currentIndex
                ? "complete"
                : i === currentIndex
                  ? "current"
                  : "upcoming"
            return (
              <li
                key={s.id}
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    state === "complete" &&
                      "border-primary bg-primary text-primary-foreground",
                    state === "current" && "border-primary text-primary",
                    state === "upcoming" && "text-muted-foreground"
                  )}
                >
                  {state === "complete" ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    i + 1
                  )}
                </span>
                <span
                  className={cn(
                    "truncate text-sm",
                    state === "upcoming" && "text-muted-foreground"
                  )}
                >
                  {s.title}
                </span>
              </li>
            )
          })}
        </ol>

        <div className="grid gap-1">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div key={step.id} className="grid gap-4">
          {step.render(form)}
        </div>

        <div className="flex items-center justify-between gap-2">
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
            <Button type="submit" disabled={isSubmitting}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
