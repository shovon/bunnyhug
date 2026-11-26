import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

type DropzoneProps = {
  onFiles: (accepted: File[], rejected: File[]) => void
  accept?: string // same syntax as <input accept>: ".png,image/*,application/pdf"
  multiple?: boolean
  maxSize?: number // bytes
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

// The input's accept attribute filters the file dialog but not drops,
// so both paths go through this check.
function matches(file: File, accept?: string): boolean {
  if (!accept) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.split(",").some((raw) => {
    const t = raw.trim().toLowerCase()
    if (!t) return false
    if (t.startsWith(".")) return name.endsWith(t)
    if (t.endsWith("/*")) return type.startsWith(t.slice(0, -1))
    return type === t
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
  const [over, setOver] = React.useState(false)

  function take(list: FileList | null) {
    if (!list || disabled) return
    let files = Array.from(list)
    const rejected: File[] = []
    if (!multiple && files.length > 1) {
      rejected.push(...files.slice(1))
      files = files.slice(0, 1)
    }
    const accepted: File[] = []
    for (const f of files) {
      if (matches(f, accept) && (maxSize === undefined || f.size <= maxSize))
        accepted.push(f)
      else rejected.push(f)
    }
    onFiles(accepted, rejected)
  }

  return (
    // A <label> wrapping the input gives click-to-browse and keyboard
    // access (the input stays focusable) without any handlers.
    <label
      data-slot="dropzone"
      data-dragging={over || undefined}
      aria-disabled={disabled || undefined}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors",
        "hover:bg-accent/50 data-[dragging]:border-primary data-[dragging]:bg-accent",
        "has-[:focus-visible]:border-ring has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
        "aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className,
      )}
      onDragOver={(e) => {
        e.preventDefault() // required, or the browser opens the file
        if (!disabled) setOver(true)
      }}
      onDragLeave={(e) => {
        // dragleave also fires when crossing into a child; ignore those.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files)
      }}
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

export { Dropzone }
