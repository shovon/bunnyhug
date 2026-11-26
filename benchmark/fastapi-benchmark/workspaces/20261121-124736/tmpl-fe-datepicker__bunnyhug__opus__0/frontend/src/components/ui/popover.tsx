import * as React from "react"

import { type DismissReason, useDismiss } from "@/hooks/useDismiss"
import { cn } from "@/lib/utils"

type PopoverProps = {
  open: boolean
  onOpenChange: (open: boolean, reason?: DismissReason) => void
  /** Element the content is anchored beneath (usually the trigger). */
  anchor: React.ReactNode
  children: React.ReactNode
  align?: "start" | "end"
  className?: string
  contentClassName?: string
  contentProps?: Omit<React.ComponentProps<"div">, "className" | "children">
}

/**
 * Minimal anchored, non-modal popover: content renders below the anchor and
 * closes on outside pointer-down or Escape.
 */
function Popover({
  open,
  onOpenChange,
  anchor,
  children,
  align = "start",
  className,
  contentClassName,
  contentProps,
}: PopoverProps) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  useDismiss(rootRef, open, (reason) => onOpenChange(false, reason))

  return (
    <div
      ref={rootRef}
      data-slot="popover"
      className={cn("relative inline-block", className)}
    >
      {anchor}
      {open && (
        <div
          data-slot="popover-content"
          data-state="open"
          {...contentProps}
          className={cn(
            "bg-popover text-popover-foreground animate-in fade-in-0 zoom-in-95 absolute top-full z-50 mt-1 rounded-md border shadow-md outline-none",
            align === "start" ? "left-0" : "right-0",
            contentClassName,
          )}
        >
          {children}
        </div>
      )}
    </div>
  )
}

export { Popover }
export type { PopoverProps }
