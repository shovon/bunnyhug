import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface DropZoneProps {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
}

// The native input's `accept` only filters the file picker, so dropped files are checked here too.
function matchesAccept(file: File, accept: string) {
  const rules = accept
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean)
  if (rules.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return rules.some((rule) => {
    if (rule.startsWith(".")) return name.endsWith(rule)
    if (rule.endsWith("/*")) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

function DropZone({
  onFiles,
  accept,
  multiple = false,
  disabled = false,
  className,
}: DropZoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)

  const handleFiles = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter(
      (file) => !accept || matchesAccept(file, accept)
    )
    const selected = multiple ? files : files.slice(0, 1)
    if (selected.length > 0) onFiles(selected)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="dropzone"
      data-dragging={dragging || undefined}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          openPicker()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragging(false)
        }
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!disabled) handleFiles(e.dataTransfer.files)
      }}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm text-muted-foreground transition-colors outline-none",
        "hover:border-ring hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging]:border-primary data-[dragging]:bg-accent/60",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className
      )}
    >
      <Upload className="size-6" aria-hidden="true" />
      <p>
        <span className="font-medium text-foreground">Click to upload</span> or
        drag and drop
      </p>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files)
          // Reset so selecting the same file again still fires onChange.
          e.target.value = ""
        }}
      />
    </div>
  )
}

export { DropZone }
