import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type Rejection = { file: File; reason: "type" | "size" }

type DropzoneProps = {
  onFiles: (accepted: File[], rejected: Rejection[]) => void
  accept?: string // same syntax as <input accept>: ".pdf,image/*,text/plain"
  multiple?: boolean
  maxSize?: number // bytes
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

// Dropped files bypass the input's accept attribute, so check it ourselves.
function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.split(",").some((raw) => {
    const a = raw.trim().toLowerCase()
    if (!a) return false
    if (a.startsWith(".")) return name.endsWith(a)
    if (a.endsWith("/*")) return type.startsWith(a.slice(0, -1))
    return type === a
  })
}

function Dropzone({
  onFiles,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)

  function take(list: FileList | null) {
    if (!list || disabled) return
    let files = Array.from(list)
    if (!multiple) files = files.slice(0, 1)
    const accepted: File[] = []
    const rejected: Rejection[] = []
    for (const file of files) {
      if (!matchesAccept(file, accept)) rejected.push({ file, reason: "type" })
      else if (maxSize !== undefined && file.size > maxSize)
        rejected.push({ file, reason: "size" })
      else accepted.push(file)
    }
    onFiles(accepted, rejected)
  }

  return (
    <label
      data-slot="dropzone"
      data-dragging={dragging || undefined}
      aria-disabled={disabled || undefined}
      onDragOver={(e) => {
        e.preventDefault() // required, or the browser opens the file
        if (!disabled) setDragging(true)
      }}
      onDragLeave={(e) => {
        // dragleave also fires when moving onto a child; ignore that.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        take(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors",
        "hover:bg-accent/50 focus-within:border-ring focus-within:ring-ring/50 focus-within:ring-[3px]",
        "data-[dragging]:border-primary data-[dragging]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        className,
      )}
    >
      <input
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden />
          <span>
            <span className="text-foreground font-medium">Click to upload</span>{" "}
            or drag and drop
          </span>
        </>
      )}
    </label>
  )
}

export { Dropzone, matchesAccept }
export type { DropzoneProps, Rejection }
