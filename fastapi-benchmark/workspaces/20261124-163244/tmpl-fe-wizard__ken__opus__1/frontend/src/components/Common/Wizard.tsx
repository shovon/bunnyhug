import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"

import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { LoadingButton } from "@/components/ui/loading-button"
import { cn } from "@/lib/utils"

export type WizardStep<T extends FieldValues> = {
  title: string
  // Fields validated before leaving this step. The final step is covered by
  // the full-schema validation of form.handleSubmit.
  fields?: Path<T>[]
  content: ReactNode
}

type WizardProps<T extends FieldValues> = {
  form: UseFormReturn<T>
  steps: WizardStep<T>[]
  onSubmit: (data: T) => void
  loading?: boolean
  submitLabel?: string
}

/**
 * Multi-step form on top of one react-hook-form instance.
 *
 *   const form = useForm<FormData>({ resolver: zodResolver(schema) })
 *   <Wizard
 *     form={form}
 *     onSubmit={(data) => mutation.mutate(data)}
 *     loading={mutation.isPending}
 *     steps={[
 *       { title: "Basics", fields: ["title"], content: <FormField name="title" ... /> },
 *       { title: "Details", fields: ["description"], content: <FormField ... /> },
 *     ]}
 *   />
 *
 * Only the current step is mounted; values of unmounted steps persist
 * because react-hook-form keeps them (shouldUnregister defaults to false).
 * To start over after a successful submit, form.reset() and remount via key.
 */
export function Wizard<T extends FieldValues>({
  form,
  steps,
  onSubmit,
  loading = false,
  submitLabel = "Submit",
}: WizardProps<T>) {
  const [current, setCurrent] = useState(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  // Step to move focus to after a transition; null on first render so the
  // wizard doesn't steal focus when it mounts.
  const focusStep = useRef<number | null>(null)

  const step = steps[current]
  const last = current === steps.length - 1

  useEffect(() => {
    if (focusStep.current === current) {
      headingRef.current?.focus()
      focusStep.current = null
    }
  }, [current])

  const go = (i: number) => {
    focusStep.current = i
    setCurrent(i)
  }

  // Next button and Enter-in-an-input both arrive here, so they behave alike.
  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (last) return form.handleSubmit(onSubmit)(e)
    const fields = step.fields ?? []
    const ok =
      fields.length === 0 ||
      (await form.trigger(fields, { shouldFocus: true }))
    if (ok) go(current + 1)
  }

  return (
    <Form {...form}>
      <form onSubmit={handleSubmit}>
        <ol aria-label="Progress" className="mb-6 flex gap-2">
          {steps.map((s, i) => (
            <li
              key={s.title}
              aria-current={i === current ? "step" : undefined}
              className="flex flex-1 flex-col gap-2 text-xs"
            >
              <span
                className={cn(
                  "h-1 rounded-full",
                  i <= current ? "bg-primary" : "bg-muted",
                )}
              />
              <span
                className={cn(
                  i === current
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {i + 1}. {s.title}
              </span>
            </li>
          ))}
        </ol>

        <h3
          ref={headingRef}
          tabIndex={-1}
          className="mb-4 text-lg font-semibold outline-none"
        >
          Step {current + 1} of {steps.length}: {step.title}
        </h3>

        <div className="grid gap-4">{step.content}</div>

        <div className="mt-6 flex justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => go(current - 1)}
            disabled={current === 0 || loading}
          >
            Back
          </Button>
          <LoadingButton type="submit" loading={last && loading}>
            {last ? submitLabel : "Next"}
          </LoadingButton>
        </div>
      </form>
    </Form>
  )
}
