import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"

export interface WizardStep {
  title: string
  content: ReactNode
  /** Return false to block moving forward (e.g. trigger form validation). */
  validate?: () => boolean | Promise<boolean>
}

interface FormWizardProps {
  steps: WizardStep[]
  onFinish: () => void | Promise<void>
  isSubmitting?: boolean
}

export function FormWizard({ steps, onFinish, isSubmitting }: FormWizardProps) {
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const step = steps[index]
  const isLast = index === steps.length - 1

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
      <ol className="flex gap-2 text-sm" aria-label="Progress">
        {steps.map((s, i) => (
          <li
            key={s.title}
            aria-current={i === index ? "step" : undefined}
            className={
              i === index ? "font-semibold" : "text-muted-foreground"
            }
          >
            {i + 1}. {s.title}
            {i < steps.length - 1 && <span className="ml-2">›</span>}
          </li>
        ))}
      </ol>

      <div>{step.content}</div>

      <div className="flex justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={index === 0 || busy || isSubmitting}
          onClick={() => setIndex(index - 1)}
        >
          Back
        </Button>
        <Button type="button" disabled={busy || isSubmitting} onClick={next}>
          {isLast ? "Finish" : "Next"}
        </Button>
      </div>
    </div>
  )
}
