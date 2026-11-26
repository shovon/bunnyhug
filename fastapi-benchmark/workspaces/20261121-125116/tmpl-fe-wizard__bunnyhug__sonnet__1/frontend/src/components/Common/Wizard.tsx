import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { back, initWizard, isFirst, isLast, next } from "@/lib/wizard"
import { cn } from "@/lib/utils"

export type WizardStep = {
  id: string
  title: string
  content: ReactNode
  /** Return false to block advancing. May be async. */
  validate?: () => boolean | Promise<boolean>
}

type WizardProps = {
  steps: WizardStep[]
  /** Called after the last step validates. */
  onComplete: () => void | Promise<void>
  submitLabel?: string
  className?: string
}

export function Wizard({
  steps,
  onComplete,
  submitLabel = "Submit",
  className,
}: WizardProps) {
  const [state, setState] = useState(() => initWizard(steps.length))
  const [busy, setBusy] = useState(false)
  const step = steps[state.index]

  if (!step) return null

  const advance = async () => {
    setBusy(true)
    try {
      if (step.validate && !(await step.validate())) return
      if (isLast(state)) await onComplete()
      else setState(next)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.id}
            aria-current={i === state.index ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              i === state.index
                ? "font-medium text-foreground"
                : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs",
                i <= state.index && "bg-primary text-primary-foreground",
              )}
            >
              {i + 1}
            </span>
            {s.title}
          </li>
        ))}
      </ol>

      <div data-testid="wizard-step">{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={isFirst(state) || busy}
          onClick={() => setState(back)}
        >
          Back
        </Button>
        <Button type="button" disabled={busy} onClick={advance}>
          {isLast(state) ? submitLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
