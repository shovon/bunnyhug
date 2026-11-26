// Multi-step form wizard.
//
// One react-hook-form instance spans every step, so values persist across
// navigation. Each step may carry a validator; "Next" validates only the current
// step, and submit re-validates every step before calling `onComplete`.
//
// Usage:
//   <FormWizard
//     defaultValues={{ name: "", email: "" }}
//     steps={[
//       { id: "name", title: "Name", validate: zodValidator(nameSchema),
//         render: (form) => <NameFields form={form} /> },
//       { id: "email", title: "Email", validate: zodValidator(emailSchema),
//         render: (form) => <EmailFields form={form} /> },
//     ]}
//     onComplete={(values) => save(values)}
//   />

import { useState, type ReactNode } from "react"
import {
  type FieldPath,
  type FieldValues,
  type UseFormReturn,
  useForm,
} from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"

import { Stepper } from "./Stepper"
import {
  findFirstInvalidStep,
  type StepValidator,
  type ValidationIssue,
} from "./validation"
import {
  createWizard,
  isFirstStep,
  isLastStep,
  jumpTo,
  nextStep,
  prevStep,
} from "./wizard-state"

export type WizardStep<V extends FieldValues> = {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly validate?: StepValidator<V>
  readonly render: (form: UseFormReturn<V>) => ReactNode
}

export type FormWizardProps<V extends FieldValues> = {
  readonly steps: readonly WizardStep<V>[]
  readonly defaultValues: V
  readonly onComplete: (values: V) => void | Promise<void>
  readonly isSubmitting?: boolean
  readonly submitLabel?: string
}

export function FormWizard<V extends FieldValues>({
  steps,
  defaultValues,
  onComplete,
  isSubmitting = false,
  submitLabel = "Submit",
}: FormWizardProps<V>) {
  if (steps.length === 0) {
    throw new Error("FormWizard requires at least one step")
  }

  const form = useForm<V>({ defaultValues })
  const [wizard, setWizard] = useState(() => createWizard(steps.length))
  const step = steps[wizard.current]
  const last = isLastStep(wizard)

  const applyIssues = (issues: readonly ValidationIssue[]) => {
    for (const issue of issues) {
      const name = (issue.path === "" ? "root" : issue.path) as FieldPath<V>
      form.setError(name, { type: "validate", message: issue.message })
    }
  }

  const handleAdvance = async () => {
    form.clearErrors()

    if (!last) {
      const issues = step.validate?.(form.getValues()) ?? []
      if (issues.length > 0) {
        applyIssues(issues)
        return
      }
      setWizard(nextStep)
      return
    }

    const failing = findFirstInvalidStep(
      steps.map((s) => s.validate),
      form.getValues(),
    )
    if (failing) {
      applyIssues(failing.issues)
      setWizard((w) => jumpTo(w, failing.index))
      return
    }

    await onComplete(form.getValues())
  }

  return (
    <Form {...form}>
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void handleAdvance()
        }}
      >
        <Stepper
          steps={steps}
          current={wizard.current}
          furthest={wizard.furthest}
          onSelect={(index) => setWizard((w) => jumpTo(w, index))}
        />

        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-semibold">{step.title}</h2>
          {step.description && (
            <p className="text-muted-foreground text-sm">{step.description}</p>
          )}
        </div>

        <div className="grid gap-4">{step.render(form)}</div>

        <div className="flex justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setWizard(prevStep)}
            disabled={isFirstStep(wizard) || isSubmitting}
          >
            Back
          </Button>
          <LoadingButton type="submit" loading={isSubmitting}>
            {last ? submitLabel : "Next"}
          </LoadingButton>
        </div>
      </form>
    </Form>
  )
}
