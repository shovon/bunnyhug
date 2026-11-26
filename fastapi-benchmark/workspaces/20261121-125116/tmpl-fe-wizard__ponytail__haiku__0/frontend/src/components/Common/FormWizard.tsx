import { Check } from "lucide-react"
import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type WizardStep = {
  title: string
  content: ReactNode
  // Return false to block moving forward, e.g. `() => form.trigger(["email"])`.
  validate?: () => boolean | Promise<boolean>
}

type FormWizardProps = {
  steps: WizardStep[]
  onComplete: () => void | Promise<void>
  submitLabel?: string
  isSubmitting?: boolean
}

export function FormWizard({
  steps,
  onComplete,
  submitLabel = "Submit",
  isSubmitting = false,
}: FormWizardProps) {
  const [current, setCurrent] = useState(0)
  const [busy, setBusy] = useState(false)
  const isLast = current === steps.length - 1
  const disabled = busy || isSubmitting

  const next = async () => {
    setBusy(true)
    try {
      const { validate } = steps[current]
      if (validate && !(await validate())) return
      if (isLast) await onComplete()
      else setCurrent((c) => c + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        void next()
      }}
    >
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((step, index) => (
          <li
            key={step.title}
            aria-current={index === current ? "step" : undefined}
            className={cn(
              "flex flex-1 items-center gap-2 text-sm",
              index === current ? "font-medium text-foreground" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full border text-xs",
                index < current && "bg-primary text-primary-foreground border-primary",
                index === current && "border-primary",
              )}
            >
              {index < current ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className="truncate">{step.title}</span>
          </li>
        ))}
      </ol>

      <div className="min-h-32">{steps[current].content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          onClick={() => setCurrent((c) => c - 1)}
          disabled={current === 0 || disabled}
        >
          Back
        </Button>
        <Button type="submit" disabled={disabled}>
          {isLast ? submitLabel : "Next"}
        </Button>
      </div>
    </form>
  )
}
