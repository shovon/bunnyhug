import { Upload } from "lucide-react"
import { useId, useState } from "react"

import { cn } from "@/lib/utils"

interface DropzoneProps {
  onFiles: (files: File[]) => void
  accept?: string // same format as <input accept>, e.g. "image/*,.pdf"
  multiple?: boolean
  className?: string
}

function Dropzone({ onFiles, accept, multiple = false, className }: DropzoneProps) {
  const id = useId()
  const [dragging, setDragging] = useState(false)

  const handle = (list: FileList | null) => {
    if (!list?.length) return
    let files = Array.from(list)
    // shortcut: drop ignores `accept` extension/MIME check beyond this simple filter, validate server-side too
    if (accept) {
      const rules = accept.split(",").map((s) => s.trim().toLowerCase())
      files = files.filter((f) =>
        rules.some((r) =>
          r.startsWith(".")
            ? f.name.toLowerCase().endsWith(r)
            : r.endsWith("/*")
              ? f.type.startsWith(r.slice(0, -1))
              : f.type === r,
        ),
      )
    }
    if (!multiple) files = files.slice(0, 1)
    if (files.length) onFiles(files)
  }

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handle(e.dataTransfer.files)
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-muted/50",
        dragging && "border-primary bg-muted/50",
        className,
      )}
    >
      <Upload className="size-6" />
      <span>Drag and drop {multiple ? "files" : "a file"} here, or click to browse</span>
      <input
        id={id}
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

export { Dropzone }
