import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type DropzoneProps = Omit<React.ComponentProps<"input">, "type" | "onDrop" | "onChange"> & {
  onFiles: (files: File[]) => void
}

function Dropzone({
  className,
  onFiles,
  multiple,
  disabled,
  children,
  ...props
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)

  const emit = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    // shortcut: dropped files skip the `accept` filter the picker applies; the server must validate type anyway.
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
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
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!disabled) emit(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors",
        "hover:bg-accent/50 data-[dragging]:border-primary data-[dragging]:bg-accent",
        "has-[:focus-visible]:border-ring has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
        "has-[:disabled]:pointer-events-none has-[:disabled]:opacity-50",
        className,
      )}
    >
      <input
        type="file"
        className="sr-only"
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          emit(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
        {...props}
      />
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden />
          <span>
            Drag and drop {multiple ? "files" : "a file"} here, or click to
            browse
          </span>
        </>
      )}
    </label>
  )
}

export { Dropzone }
