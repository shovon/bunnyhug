import * as React from "react"

import { Input } from "@/components/ui/input"

// Native date picker: value and onChange use "YYYY-MM-DD" strings, and it forwards every
// input prop, so it drops into react-hook-form's <FormControl> like any other Input.
function DatePicker(props: Omit<React.ComponentProps<"input">, "type">) {
  return <Input type="date" data-slot="date-picker" {...props} />
}

export { DatePicker }
