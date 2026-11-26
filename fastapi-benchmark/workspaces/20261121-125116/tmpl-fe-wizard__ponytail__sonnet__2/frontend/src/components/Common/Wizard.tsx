import { type ReactNode, useState } from "react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"

export interface WizardStep {
  title: string
  content: ReactNode
  /** Return false to block moving forward (e.g. invalid fields). */
  validate?: () => boolean
}

interface WizardProps {
  steps: WizardStep[]
  onFinish: () => void
}

export function Wizard({ steps, onFinish }: WizardProps) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const isLast = index === steps.length - 1

  const next = () => {
    if (step.validate && !step.validate()) return
    if (isLast) onFinish()
    else setIndex(index + 1)
  }

  return (
    <Card>
      <CardHeader>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Step {index + 1} of {steps.length}
        </p>
        <CardTitle>{step.title}</CardTitle>
      </CardHeader>
      <CardContent>{step.content}</CardContent>
      <CardFooter className="justify-between">
        <Button
          type="button"
          variant="outline"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          Back
        </Button>
        <Button type="button" onClick={next}>
          {isLast ? "Finish" : "Next"}
        </Button>
      </CardFooter>
    </Card>
  )
}
