import { zodResolver } from "@hookform/resolvers/zod"
import { Check } from "lucide-react"
import * as React from "react"
import {
  type DefaultValues,
  type FieldPath,
  type FieldValues,
  FormProvider,
  type Resolver,
  useForm,
} from "react-hook-form"
import type { ZodType } from "zod"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface WizardStep<T extends FieldValues> {
  /** Stable identifier, used as the React key for the step. */
  id: string
  title: string
  description?: string
  /**
   * Fields that must pass validation before the user can leave this step.
   * Use an empty array for steps without inputs.
   */
  fields: FieldPath<T>[]
  /** Renders the step body. Inputs can use `useFormContext()` / `FormField`. */
  render: () => React.ReactNode
}

export interface FormWizardProps<T extends FieldValues> {
  steps: WizardStep<T>[]
  /** Zod schema for the whole form; per-step checks use its `fields` subset. */
  schema: ZodType<T, any>
  defaultValues: DefaultValues<T>
  /** Called with the validated values of every step on the final submit. */
  onSubmit: (values: T) => void | Promise<void>
  nextLabel?: string
  backLabel?: string
  submitLabel?: string
  className?: string
}

export function FormWizard<T extends FieldValues>({
  steps,
  schema,
  defaultValues,
  onSubmit,
  nextLabel = "Next",
  backLabel = "Back",
  submitLabel = "Submit",
  className,
}: FormWizardProps<T>) {
  const [index, setIndex] = React.useState(0)
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const hasMounted = React.useRef(false)

  const step = steps[index]
  const isFirst = index === 0
  const isLast = index === steps.length - 1

  const form = useForm<T>({
    resolver: zodResolver(schema) as Resolver<T>,
    defaultValues,
    mode: "onTouched",
  })

  // Move focus to the new step's heading so keyboard and screen reader users
  // land on the content. Skipped on first render so page load isn't hijacked.
  React.useEffect(() => {
    if (!hasMounted.current) {
      hasMounted.current = true
      return
    }
    headingRef.current?.focus()
  }, [index])

  const next = async () => {
    const valid =
      step.fields.length === 0 || (await form.trigger(step.fields))
    if (valid) {
      setIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const back = () => {
    setIndex((i) => Math.max(i - 1, 0))
  }

  const handleValid = async (values: T) => {
    await onSubmit(values)
  }

  // If the final submit fails validation on a step the user already passed
  // (e.g. they edited an earlier field), jump back to the first such step.
  const handleInvalid = () => {
    const firstInvalid = steps.findIndex((s) =>
      s.fields.some((f) => form.getFieldState(f, form.formState).error),
    )
    if (firstInvalid !== -1) {
      setIndex(firstInvalid)
    }
  }

  const submit = form.handleSubmit(handleValid, handleInvalid)

  return (
    <FormProvider {...form}>
      <form
        noValidate
        data-slot="form-wizard"
        className={cn("flex flex-col gap-6", className)}
        onSubmit={(e) => {
          // Enter key: advance on intermediate steps, submit on the last one.
          if (isLast) {
            void submit(e)
          } else {
            e.preventDefault()
            void next()
          }
        }}
      >
        <ol aria-label="Progress" className="flex items-center gap-2">
          {steps.map((s, i) => {
            const done = i < index
            const current = i === index
            return (
              <li
                key={s.id}
                className="flex flex-1 items-center gap-2 last:flex-none"
                aria-current={current ? "step" : undefined}
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    done && "border-primary bg-primary text-primary-foreground",
                    current && "border-primary text-primary",
                    !done && !current && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "hidden text-sm sm:inline",
                    current ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {s.title}
                </span>
                {i < steps.length - 1 && (
                  <span className="h-px flex-1 bg-border" aria-hidden="true" />
                )}
              </li>
            )
          })}
        </ol>

        <div className="flex flex-col gap-1">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="text-lg font-semibold outline-none"
          >
            {step.title}
          </h2>
          {step.description && (
            <p className="text-sm text-muted-foreground">{step.description}</p>
          )}
        </div>

        <div key={step.id} className="flex flex-col gap-4">
          {step.render()}
        </div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={back}
            disabled={isFirst || form.formState.isSubmitting}
          >
            {backLabel}
          </Button>
          {isLast ? (
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {submitLabel}
            </Button>
          ) : (
            <Button type="button" onClick={() => void next()}>
              {nextLabel}
            </Button>
          )}
        </div>
      </form>
    </FormProvider>
  )
}

export default FormWizard
