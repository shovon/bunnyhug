import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

// Same rules as <input accept>: ".png", "image/*", "image/png".
// Dropped files bypass the input's own accept filter, so we check here.
function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .some((a) =>
      a.startsWith(".")
        ? name.endsWith(a)
        : a.endsWith("/*")
          ? file.type.toLowerCase().startsWith(a.slice(0, -1))
          : file.type.toLowerCase() === a,
    )
}

interface DropzoneProps {
  onFiles: (files: File[]) => void
  onReject?: (rejected: { file: File; reason: string }[]) => void
  accept?: string
  multiple?: boolean
  maxSize?: number // bytes
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function Dropzone({
  onFiles,
  onReject,
  accept,
  multiple = false,
  maxSize,
  disabled,
  className,
  children,
}: DropzoneProps) {
  const [dragging, setDragging] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)

  const handle = (list: FileList | null) => {
    if (!list || disabled) return
    const ok: File[] = []
    const bad: { file: File; reason: string }[] = []
    for (const file of Array.from(list)) {
      if (!matchesAccept(file, accept)) bad.push({ file, reason: "type" })
      else if (maxSize !== undefined && file.size > maxSize)
        bad.push({ file, reason: "size" })
      else ok.push(file)
    }
    if (bad.length) onReject?.(bad)
    if (ok.length) onFiles(multiple ? ok : ok.slice(0, 1))
  }

  return (
    <label
      data-slot="dropzone"
      data-dragging={dragging}
      aria-disabled={disabled}
      onDragOver={(e) => {
        e.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        handle(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-8 text-center text-sm transition-colors",
        "hover:bg-accent/50 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
        "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:opacity-50",
        className,
      )}
    >
      <input
        ref={inputRef}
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
