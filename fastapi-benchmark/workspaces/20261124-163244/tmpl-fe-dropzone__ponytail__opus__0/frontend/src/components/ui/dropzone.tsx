import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type DropzoneProps = Omit<React.ComponentProps<"input">, "type" | "onChange"> & {
  onFiles: (files: File[]) => void
}

function Dropzone({
  onFiles,
  className,
  disabled,
  multiple,
  children,
  ...props
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    if (disabled) return
    // shortcut: dropped files skip the `accept` filter, validate in onFiles if it matters
    const files = Array.from(e.dataTransfer.files)
    onFiles(multiple ? files : files.slice(0, 1))
  }

  return (
    <label
      data-slot="dropzone"
      data-dragging={dragging || undefined}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-sm transition-colors",
        "hover:bg-accent/50 data-[dragging]:border-primary data-[dragging]:bg-accent",
        "focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className,
      )}
    >
      <input
        type="file"
        className="sr-only"
        disabled={disabled}
        multiple={multiple}
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []))
          e.target.value = "" // allow re-selecting the same file
        }}
        {...props}
      />
      {children ?? (
        <>
          <Upload className="size-6" />
          <span>Drag files here or click to browse</span>
        </>
      )}
    </label>
  )
}

export { Dropzone }
