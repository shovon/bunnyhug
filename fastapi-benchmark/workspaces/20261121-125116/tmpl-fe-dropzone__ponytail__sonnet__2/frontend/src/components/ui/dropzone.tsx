import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface DropzoneProps {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  disabled?: boolean
  className?: string
}

// A label wrapping a hidden input: click, keyboard and screen readers work natively.
function Dropzone({
  onFiles,
  accept,
  multiple = false,
  disabled,
  className,
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)

  const handle = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }

  return (
    <label
      data-slot="dropzone"
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!disabled) handle(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-sm transition-colors",
        "has-[:focus-visible]:border-ring has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
        dragging && "border-primary bg-accent",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className,
      )}
    >
      <Upload className="size-6" />
      <span>Drag and drop {multiple ? "files" : "a file"} here, or click to browse</span>
      <input
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
      />
    </label>
  )
}

export { Dropzone }
