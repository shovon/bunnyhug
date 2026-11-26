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
  fields: FieldPath<TFieldValues>[]
  /** Step body, typically a set of `FormField`s. */
  content: ReactNode
}

interface FormWizardProps<TFieldValues extends FieldValues> {
  /** A react-hook-form instance, ideally configured with a zod resolver. */
  form: UseFormReturn<TFieldValues>
  steps: WizardStep<TFieldValues>[]
  onSubmit: SubmitHandler<TFieldValues>
  isSubmitting?: boolean
  submitLabel?: string
  className?: string
}

/**
 * Multi-step form wizard. Each step declares the fields it owns; "Next"
 * validates only those fields, and the final step submits the whole form.
 */
function FormWizard<TFieldValues extends FieldValues>({
  form,
  steps,
  onSubmit,
  isSubmitting = false,
  submitLabel = "Submit",
  className,
}: FormWizardProps<TFieldValues>) {
  const [currentIndex, setCurrentIndex] = useState(0)

  const step = steps[currentIndex]
  const isFirst = currentIndex === 0
  const isLast = currentIndex === steps.length - 1

  const goNext = async () => {
    const valid = await form.trigger(step.fields, { shouldFocus: true })
    if (valid) {
      setCurrentIndex((i) => Math.min(i + 1, steps.length - 1))
    }
  }

  const goBack = () => setCurrentIndex((i) => Math.max(i - 1, 0))

  const handleSubmit = form.handleSubmit(async (data) => {
    await onSubmit(data)
  })

  // Allow jumping back freely; jumping forward requires passing each step.
  const goTo = async (target: number) => {
    if (target <= currentIndex) {
      setCurrentIndex(target)
      return
    }
    for (let i = currentIndex; i < target; i++) {
      const valid = await form.trigger(steps[i].fields, { shouldFocus: true })
      if (!valid) {
        setCurrentIndex(i)
        return
      }
    }
    setCurrentIndex(target)
  }

  return (
    <Form {...form}>
      <form
        className={cn("grid gap-6", className)}
        onSubmit={(e) => {
          // Enter on a non-final step advances instead of submitting.
          if (!isLast) {
            e.preventDefault()
            void goNext()
            return
          }
          void handleSubmit(e)
        }}
      >
        <nav aria-label="Progress">
          <ol className="flex items-center gap-2">
            {steps.map((s, index) => {
              const isComplete = index < currentIndex
              const isCurrent = index === currentIndex
              return (
                <li key={s.id} className="flex flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void goTo(index)}
                    aria-current={isCurrent ? "step" : undefined}
                    className="flex items-center gap-2 text-left text-sm"
                  >
                    <span
                      className={cn(
                        "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-medium",
                        isComplete &&
                          "border-primary bg-primary text-primary-foreground",
                        isCurrent && "border-primary text-primary",
                        !isComplete &&
                          !isCurrent &&
                          "border-muted-foreground/40 text-muted-foreground",
                      )}
                    >
                      {isComplete ? <Check className="size-4" /> : index + 1}
                    </span>
                    <span
                      className={cn(
                        "hidden sm:inline",
                        isCurrent ? "font-medium" : "text-muted-foreground",
                      )}
                    >
                      {s.title}
                    </span>
                  </button>
                  {index < steps.length - 1 && (
                    <span
                      aria-hidden
                      className={cn(
                        "h-px flex-1",
                        isComplete ? "bg-primary" : "bg-border",
                      )}
                    />
                  )}
                </li>
              )
            })}
          </ol>
        </nav>

        <section aria-labelledby={`wizard-step-${step.id}`} className="grid gap-4">
          <div>
            <h3 id={`wizard-step-${step.id}`} className="font-semibold">
              {step.title}
            </h3>
            {step.description && (
              <p className="text-muted-foreground text-sm">
                {step.description}
              </p>
            )}
          </div>
          {step.content}
        </section>

        <div className="flex justify-between gap-2">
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
            <Button type="button" onClick={() => void goNext()}>
              Next
            </Button>
          )}
        </div>
      </form>
    </Form>
  )
}

export default FormWizard
