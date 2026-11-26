import { Check } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  initWizard,
  isFirst,
  isLast,
  wizardReducer,
} from "@/lib/wizard"

export type WizardStep = {
  id: string
  title: string
  content: React.ReactNode
  /** Return false to block advancing (or finishing) from this step. */
  validate?: () => boolean | Promise<boolean>
}

type WizardProps = {
  steps: WizardStep[]
  onFinish: () => void | Promise<void>
  finishLabel?: string
  className?: string
}

function Wizard({
  steps,
  onFinish,
  finishLabel = "Finish",
  className,
}: WizardProps) {
  const [state, dispatch] = React.useReducer(
    wizardReducer,
    steps.length,
    initWizard,
  )
  const [busy, setBusy] = React.useState(false)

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
    <div data-slot="wizard" className={cn("flex flex-col gap-6", className)}>
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((step, i) => {
          const done = i < state.index
          const active = i === state.index
          return (
            <li key={step.id} className="flex items-center gap-2">
              <button
                type="button"
                disabled={i > state.furthest || busy}
                aria-current={active ? "step" : undefined}
                onClick={() => dispatch({ type: "goTo", index: i })}
                className="flex items-center gap-2 text-sm disabled:cursor-not-allowed"
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full border text-xs",
                    (done || active) &&
                      "bg-primary text-primary-foreground border-primary",
                  )}
                >
                  {done ? <Check className="size-3" /> : i + 1}
                </span>
                <span
                  className={cn(!active && "text-muted-foreground")}
                >
                  {step.title}
                </span>
              </button>
              {i < steps.length - 1 && (
                <span className="bg-border h-px w-6" aria-hidden />
              )}
            </li>
          )
        })}
      </ol>

      <div data-slot="wizard-content">{current.content}</div>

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

export { Wizard }
