import { Check } from "lucide-react"
import { type ReactNode, useState } from "react"
import type {
  FieldPath,
  FieldValues,
  SubmitHandler,
  UseFormReturn,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep<TFieldValues extends FieldValues> {
  id: string
  title: string
  description?: string
  /** Fields validated before the user may advance past this step. */
  fields?: FieldPath<TFieldValues>[]
  /** Step body; typically a set of <FormField /> elements. */
  content: ReactNode
}

interface FormWizardProps<TFieldValues extends FieldValues> {
  /** A react-hook-form instance shared by all steps. */
  form: UseFormReturn<TFieldValues>
  steps: WizardStep<TFieldValues>[]
  onSubmit: SubmitHandler<TFieldValues>
  isSubmitting?: boolean
  submitLabel?: string
  className?: string
  onStepChange?: (index: number) => void
}

function FormWizard<TFieldValues extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
  onStepChange,
}: FormWizardProps<TFieldValues>) {
  const [currentIndex, setCurrentIndex] = useState(0)

  if (steps.length === 0) return null

  const step = steps[currentIndex]
  const isFirst = currentIndex === 0
  const isLast = currentIndex === steps.length - 1

  const goTo = (index: number) => {
    setCurrentIndex(index)
    onStepChange?.(index)
  }

  const handleNext = async () => {
    const valid = step.fields?.length
      ? await form.trigger(step.fields, { shouldFocus: true })
      : true
    if (valid) goTo(currentIndex + 1)
  }

  const handleBack = () => {
    if (!isFirst) goTo(currentIndex - 1)
  }

  // Wrap submit so an invalid earlier step is surfaced rather than silently failing.
  const handleSubmit = form.handleSubmit(onSubmit, (errors) => {
    const errorIndex = steps.findIndex((s) =>
      s.fields?.some((name) => name.split(".")[0] in errors),
    )
    if (errorIndex !== -1 && errorIndex !== currentIndex) goTo(errorIndex)
  })

  return (
    <Form {...form}>
      <form
        className={cn("grid gap-6", className)}
        onSubmit={(e) => {
          e.preventDefault()
          // Enter key on a non-final step should advance, not submit.
          if (isLast) {
            void handleSubmit(e)
          } else {
            void handleNext()
          }
        }}
        noValidate
      >
        <nav aria-label="Progress">
          <ol className="flex items-center gap-2">
            {steps.map((s, i) => {
              const done = i < currentIndex
              const active = i === currentIndex
              return (
                <li
                  key={s.id}
                  className="flex flex-1 items-center gap-2"
                  aria-current={active ? "step" : undefined}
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
                      "hidden truncate text-sm sm:inline",
                      active ? "font-medium" : "text-muted-foreground",
                    )}
                  >
                    {s.title}
                  </span>
                  {i < steps.length - 1 && (
                    <span
                      className={cn(
                        "h-px flex-1",
                        done ? "bg-primary" : "bg-border",
                      )}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </nav>

        <div className="grid gap-1">
          <h3 className="text-lg font-semibold">{step.title}</h3>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4">{step.content}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleBack}
            disabled={isFirst || isSubmitting}
          >
            Back
          </Button>
          {isLast ? (
            <LoadingButton type="submit" loading={isSubmitting}>
              {submitLabel}
            </LoadingButton>
          ) : (
            <Button type="button" onClick={handleNext}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
