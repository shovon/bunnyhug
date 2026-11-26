import { Check } from "lucide-react"
import { type FormEvent, type ReactNode, useState } from "react"
import {
  type DefaultValues,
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

export interface WizardStep<TValues extends FieldValues> {
  id: string
  title: string
  description?: string
  /**
   * Validates only the fields this step owns. Keys that belong to other
   * steps are ignored (zod objects strip unknown keys by default).
   */
  schema: ZodType
  /** Renders the step body. Use the shared `form` for `FormField`s. */
  render: (form: UseFormReturn<TValues>) => ReactNode
}

export interface FormWizardProps<TValues extends FieldValues> {
  steps: WizardStep<TValues>[]
  defaultValues: DefaultValues<TValues>
  onSubmit: (values: TValues) => void | Promise<void>
  isSubmitting?: boolean
  submitLabel?: string
  className?: string
}

interface ValidationIssue {
  path: PropertyKey[]
  message: string
}

/**
 * Multi-step form. A single react-hook-form instance backs every step so
 * values persist across Back/Next. Each step is validated with its own zod
 * schema before advancing; the final submit re-validates every step and
 * jumps to the first one that fails.
 */
export function FormWizard<TValues extends FieldValues>({
  steps,
  defaultValues,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
}: FormWizardProps<TValues>) {
  const [index, setIndex] = useState(0)
  const form = useForm<TValues>({ defaultValues })

  if (steps.length === 0) return null

  const lastIndex = steps.length - 1
  const current = steps[index]
  const isLast = index === lastIndex

  const runStep = (step: WizardStep<TValues>): ValidationIssue[] => {
    const result = step.schema.safeParse(form.getValues())
    return result.success ? [] : result.error.issues
  }

  const applyIssues = (issues: ValidationIssue[]) => {
    for (const issue of issues) {
      const name = issue.path.map(String).join(".") as Path<TValues>
      form.setError(name, { type: "validation", message: issue.message })
    }
  }

  const handleNext = () => {
    const issues = runStep(current)
    form.clearErrors()
    if (issues.length > 0) {
      applyIssues(issues)
      return
    }
    setIndex((i) => Math.min(i + 1, lastIndex))
  }

  const handleBack = () => {
    form.clearErrors()
    setIndex((i) => Math.max(i - 1, 0))
  }

  const handleFinish = async () => {
    form.clearErrors()
    for (let i = 0; i <= lastIndex; i++) {
      const issues = runStep(steps[i])
      if (issues.length > 0) {
        setIndex(i)
        applyIssues(issues)
        return
      }
    }
    await onSubmit(form.getValues())
  }

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isLast) {
      void handleFinish()
    } else {
      handleNext()
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={handleFormSubmit}
        className={cn("flex flex-col gap-6", className)}
        noValidate
      >
        <ol aria-label="Form progress" className="flex items-center gap-2">
          {steps.map((step, i) => {
            const done = i < index
            const active = i === index
            return (
              <li
                key={step.id}
                aria-current={active ? "step" : undefined}
                className="flex min-w-0 flex-1 items-center gap-2"
              >
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                    done && "border-primary bg-primary text-primary-foreground",
                    active && "border-primary text-primary",
                    !done && !active && "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "hidden truncate text-sm sm:block",
                    active ? "font-medium" : "text-muted-foreground",
                  )}
                >
                  {step.title}
                </span>
              </li>
            )
          })}
        </ol>

        <div className="flex flex-col gap-1">
          <h3 className="font-semibold leading-none">{current.title}</h3>
          {current.description && (
            <p className="text-muted-foreground text-sm">
              {current.description}
            </p>
          )}
        </div>

        <div key={current.id} className="grid gap-4">
          {current.render(form)}
        </div>

        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleBack}
            disabled={index === 0 || isSubmitting}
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
