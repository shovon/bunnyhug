import { CalendarIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { cn } from "@/lib/utils"

// Controlled: works directly with react-hook-form's field ({value, onChange}).
// Remaining props (id, aria-invalid, aria-describedby from FormControl) go to
// the trigger button.
type DatePickerProps = Omit<
  React.ComponentProps<typeof Button>,
  "value" | "onChange"
> & {
  value?: Date
  onChange: (date: Date) => void
  placeholder?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  className,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          data-empty={!value}
          className={cn(
            "w-[240px] justify-start text-left font-normal data-[empty=true]:text-muted-foreground",
            className,
          )}
          {...props}
        >
          <CalendarIcon />
          {value
            ? value.toLocaleDateString(undefined, { dateStyle: "medium" })
            : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto p-0"
        align="start"
        // Calendar focuses the selected (or today's) day itself.
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Calendar
          selected={value}
          autoFocus
          onSelect={(d) => {
            onChange(d)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker }
