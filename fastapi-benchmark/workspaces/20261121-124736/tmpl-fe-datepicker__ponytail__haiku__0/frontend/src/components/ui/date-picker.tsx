import * as React from "react"

import { Input } from "@/components/ui/input"

// Native picker: no dependency, and the browser supplies the calendar UI.
// Value is the "YYYY-MM-DD" string the platform uses, so there is no timezone conversion.
function DatePicker({ ...props }: React.ComponentProps<"input">) {
  return <Input data-slot="date-picker" {...props} type="date" />
}

export { DatePicker }
