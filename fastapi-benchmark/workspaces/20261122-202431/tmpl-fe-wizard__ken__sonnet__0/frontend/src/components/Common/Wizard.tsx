import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export interface WizardStep {
  id: string
  title: string
  content: ReactNode
  // Return false to block moving forward. Works with react-hook-form:
  // validate: () => form.trigger(["email", "name"])
  validate?: () => boolean | Promise<boolean>
}

interface WizardProps {
  steps: WizardStep[]
  onFinish: () => void | Promise<void>
  finishLabel?: string
  className?: string
}

// State of the field values belongs to the caller (one form, many steps);
// the wizard only owns which step is showing.
export function Wizard({
  steps,
  onFinish,
  finishLabel = "Finish",
  className,
}: WizardProps) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)

  if (steps.length === 0) return null
  const step = steps[index]
  const last = index === steps.length - 1

  async function next() {
    setBusy(true)
    try {
      if (step.validate && !(await step.validate())) return
      if (last) await onFinish()
      else setIndex(index + 1)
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
            aria-current={i === index ? "step" : undefined}
            className={cn(
              "flex flex-1 flex-col gap-1 border-t-2 pt-2 text-sm",
              i <= index
                ? "border-primary text-foreground"
                : "border-border text-muted-foreground",
            )}
          >
            <span className="text-xs">Step {i + 1}</span>
            <span className="font-medium">{s.title}</span>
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
        <LoadingButton type="button" loading={busy} onClick={next}>
          {last ? finishLabel : "Next"}
        </LoadingButton>
      </div>
    </div>
  )
}
