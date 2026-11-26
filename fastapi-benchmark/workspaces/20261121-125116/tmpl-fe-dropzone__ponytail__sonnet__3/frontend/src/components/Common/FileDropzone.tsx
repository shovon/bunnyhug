import { useState } from "react"

import { cn } from "@/lib/utils"

interface FileDropzoneProps {
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  className?: string
}

// A label wrapping a native file input: click, keyboard and screen readers work for free.
export function FileDropzone({
  onFiles,
  accept,
  multiple = false,
  className,
}: FileDropzoneProps) {
  const [dragging, setDragging] = useState(false)

  const handle = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (files.length) onFiles(multiple ? files : files.slice(0, 1))
  }

  return (
    <label
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        // shortcut: dropped files ignore `accept`, filter here if the server doesn't validate
        handle(e.dataTransfer.files)
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-8 text-center text-sm text-muted-foreground focus-within:ring-2 focus-within:ring-ring",
        dragging && "border-primary bg-accent",
        className,
      )}
    >
      <span>Drag and drop {multiple ? "files" : "a file"} here, or click to browse</span>
      <input
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
      />
    </label>
  )
}
