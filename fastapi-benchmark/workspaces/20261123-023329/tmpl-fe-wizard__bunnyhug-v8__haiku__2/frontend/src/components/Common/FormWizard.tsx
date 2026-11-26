import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  canGoBack,
  clampStep,
  isLastStep,
} from "@/components/Common/wizard-steps"

export type WizardStep = {
  id: string
  title: string
  description?: string
  content: React.ReactNode
  /**
   * Runs before leaving this step forward (and before completing, on the last
   * step). Return false to keep the user on the current step. Going back never
   * validates.
   */
  validate?: () => boolean | Promise<boolean>
}

export type FormWizardProps = {
  steps: readonly WizardStep[]
  /** Called when the forward action is pressed on the last step and validation passes. */
  onComplete: () => void | Promise<void>
  initialStep?: number
  submitLabel?: string
  className?: string
}

export function FormWizard({
  steps,
  onComplete,
  initialStep = 0,
  submitLabel = "Submit",
  className,
}: FormWizardProps) {
  const [current, setCurrent] = React.useState(() =>
    clampStep(initialStep, steps.length)
  )
  const [busy, setBusy] = React.useState(false)
  const headingId = React.useId()

  const count = steps.length
  if (count === 0) {
    return null
  }

  const index = clampStep(current, count)
  const step = steps[index]
  const last = isLastStep(index, count)

  const move = async (direction: 1 | -1) => {
    if (busy) return
    setBusy(true)
    try {
      if (direction === 1 && step.validate && !(await step.validate())) {
        return
      }
      if (direction === 1 && last) {
        await onComplete()
        return
      }
      setCurrent(clampStep(index + direction, count))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className={cn("flex flex-col gap-6", className)}
      onSubmit={(event) => {
        event.preventDefault()
        void move(1)
      }}
    >
      <ol aria-label="Progress" className="flex flex-wrap items-center gap-3">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              i <= index ? "text-foreground" : "text-muted-foreground"
            )}
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs",
                i <= index && "border-primary bg-primary text-primary-foreground"
              )}
            >
              {i + 1}
            </span>
            <span className="hidden sm:inline">{s.title}</span>
          </li>
        ))}
      </ol>

      <section
        key={step.id}
        aria-labelledby={headingId}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="text-lg font-semibold">
            {step.title}
          </h2>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>
        <div>{step.content}</div>
      </section>

      <div className="flex justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!canGoBack(index) || busy}
          onClick={() => void move(-1)}
        >
          Back
        </Button>
        <Button type="submit" disabled={busy}>
          {last ? submitLabel : "Next"}
        </Button>
      </div>
    </form>
  )
}
