import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  back,
  goTo,
  initWizard,
  isFirst,
  isLast,
  next,
  type WizardState,
} from "@/lib/wizard"

export type WizardStep = {
  id: string
  title: string
  content: ReactNode
  /** Return false to block advancing. May be async (e.g. form.trigger()). */
  validate?: () => boolean | Promise<boolean>
}

type WizardProps = {
  steps: readonly WizardStep[]
  /** Called after the last step validates. */
  onFinish: () => void | Promise<void>
  nextLabel?: string
  backLabel?: string
  finishLabel?: string
  className?: string
}

export function Wizard({
  steps,
  onFinish,
  nextLabel = "Next",
  backLabel = "Back",
  finishLabel = "Finish",
  className,
}: WizardProps) {
  const [state, setState] = useState<WizardState>(() =>
    initWizard(steps.length),
  )
  const [busy, setBusy] = useState(false)

  const step = steps[state.index]
  if (!step) return null

  const advance = async () => {
    setBusy(true)
    try {
      if (step.validate && !(await step.validate())) return
      if (isLast(state)) await onFinish()
      else setState(next(state))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s.id} className="flex items-center gap-2">
            <button
              type="button"
              disabled={i > state.furthest || busy}
              aria-current={i === state.index ? "step" : undefined}
              onClick={() => setState(goTo(state, i))}
              className={cn(
                "flex items-center gap-2 text-sm disabled:cursor-not-allowed",
                i === state.index
                  ? "font-medium text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border text-xs",
                  i === state.index && "bg-primary text-primary-foreground",
                )}
              >
                {i + 1}
              </span>
              {s.title}
            </button>
            {i < steps.length - 1 && <span className="h-px w-6 bg-border" />}
          </li>
        ))}
      </ol>

      <div>{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={isFirst(state) || busy}
          onClick={() => setState(back(state))}
        >
          {backLabel}
        </Button>
        <Button type="button" disabled={busy} onClick={advance}>
          {isLast(state) ? finishLabel : nextLabel}
        </Button>
      </div>
    </div>
  )
}
