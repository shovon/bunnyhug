import { CalendarIcon } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { cn } from "@/lib/utils"

interface DatePickerProps {
  value?: Date
  onChange?: (date: Date | undefined) => void
  placeholder?: string
  minDate?: Date
  maxDate?: Date
  disabled?: boolean
  className?: string
  id?: string
}

function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  minDate,
  maxDate,
  disabled,
  className,
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)
  const containerRef = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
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
          "w-[240px] justify-start font-normal",
          !value && "text-muted-foreground",
        )}
        onClick={() => setOpen((o) => !o)}
      >
        <CalendarIcon className="size-4" />
        {value ? value.toLocaleDateString() : placeholder}
      </Button>
      {open && (
        <div
          role="dialog"
          className="bg-popover text-popover-foreground absolute left-0 top-full z-50 mt-1 rounded-md border shadow-md"
        >
          <Calendar
            selected={value}
            minDate={minDate}
            maxDate={maxDate}
            onSelect={(d) => {
              onChange?.(d)
              setOpen(false)
            }}
          />
        </div>
      )}
    </div>
  )
}

export { DatePicker }
