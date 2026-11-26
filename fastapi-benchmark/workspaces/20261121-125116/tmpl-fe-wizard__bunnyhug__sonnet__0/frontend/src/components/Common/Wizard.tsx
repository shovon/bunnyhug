import { type ReactNode, useReducer, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  initialWizard,
  isFirst,
  isLast,
  wizardReducer,
} from "@/lib/wizard"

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
  onFinish: () => void | Promise<void>
  finishLabel?: string
  className?: string
}

export function Wizard({
  steps,
  onFinish,
  finishLabel = "Finish",
  className,
}: WizardProps) {
  const [state, dispatch] = useReducer(
    wizardReducer,
    steps.length,
    (count) => initialWizard(count),
  )
  const [busy, setBusy] = useState(false)

  const current = steps[state.index]
  if (!current) return null

  const advance = async () => {
    setBusy(true)
    try {
      if (current.validate && !(await current.validate())) return
      if (isLast(state)) await onFinish()
      else dispatch({ type: "next" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((step, i) => (
          <li
            key={step.id}
            aria-current={i === state.index ? "step" : undefined}
            className={cn(
              "flex items-center gap-2 text-sm",
              i === state.index ? "font-medium" : "text-muted-foreground",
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
            {step.title}
          </li>
        ))}
      </ol>

      <div>{current.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={isFirst(state) || busy}
          onClick={() => dispatch({ type: "back" })}
        >
          Back
        </Button>
        <Button type="button" disabled={busy} onClick={advance}>
          {isLast(state) ? finishLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
