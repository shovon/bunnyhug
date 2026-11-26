import { CalendarIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  disabled?: boolean
  minDate?: Date
  maxDate?: Date
  id?: string
  className?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled,
  minDate,
  maxDate,
  id,
  className,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className={cn("relative inline-block", className)}>
      <Button
        id={id}
        type="button"
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(
          "w-full justify-start font-normal",
          !value && "text-muted-foreground",
        )}
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarIcon />
        {value ? value.toLocaleDateString() : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          className="bg-popover text-popover-foreground absolute z-50 mt-1 rounded-md border shadow-md"
        >
          <Calendar
            selected={value}
            minDate={minDate}
            maxDate={maxDate}
            onSelect={(date) => {
              onChange?.(date)
              setOpen(false)
            }}
          />
        </div>
      )}
    </div>
  )
}

export { DatePicker }
