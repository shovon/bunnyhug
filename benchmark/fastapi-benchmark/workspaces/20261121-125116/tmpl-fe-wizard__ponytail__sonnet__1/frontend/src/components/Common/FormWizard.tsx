import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export interface WizardStep {
  title: string
  content: ReactNode
  /** Return false to block moving forward (e.g. `form.trigger()`). */
  validate?: () => boolean | Promise<boolean>
}

interface FormWizardProps {
  steps: WizardStep[]
  /** Called after the last step validates. */
  onFinish: () => void | Promise<void>
  finishLabel?: string
}

// Form state lives in the parent (e.g. react-hook-form), so it survives step changes.
export function FormWizard({
  steps,
  onFinish,
  finishLabel = "Submit",
}: FormWizardProps) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const step = steps[index]
  const isLast = index === steps.length - 1

  if (!step) return null

  const next = async () => {
    setBusy(true)
    try {
      if (step.validate && !(await step.validate())) return
      if (isLast) await onFinish()
      else setIndex(index + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.title}
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex-1 border-t-2 pt-2 text-sm text-muted-foreground",
              i <= index && "border-primary",
              i === index && "font-medium text-foreground",
            )}
          >
            {i + 1}. {s.title}
          </li>
        ))}
      </ol>

      <div>{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={index === 0 || busy}
          onClick={() => setIndex(index - 1)}
        >
          Back
        </Button>
        <Button type="button" disabled={busy} onClick={next}>
          {isLast ? finishLabel : "Next"}
        </Button>
      </div>
    </div>
  )
}
