import { UploadCloud } from "lucide-react"
import { useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { type DropzoneLimits, partitionFiles, type Rejection } from "./rules"

type DropzoneProps = Partial<DropzoneLimits> & {
  onFiles: (files: File[]) => void
  onRejected?: (rejections: Rejection[]) => void
  disabled?: boolean
  className?: string
}

export function Dropzone({
  onFiles,
  onRejected,
  disabled = false,
  className,
  accept = [],
  maxBytes = 10 * 1024 * 1024,
  maxFiles = 1,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handle = (list: FileList | null) => {
    if (disabled || !list) return
    const { accepted, rejected } = partitionFiles(Array.from(list), {
      accept,
      maxBytes,
      maxFiles,
    })
    if (accepted.length > 0) onFiles(accepted)
    if (rejected.length > 0) onRejected?.(rejected)
  }

  return (
    <button
      type="button"
      data-slot="dropzone"
      disabled={disabled}
      onClick={() => inputRef.current?.click()}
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
        "flex w-full flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-input p-8 text-sm text-muted-foreground transition-colors outline-none",
        "hover:bg-accent focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "disabled:pointer-events-none disabled:opacity-50",
        dragging && "border-primary bg-accent",
        className,
      )}
    >
      <UploadCloud className="size-8" />
      <span>Drag and drop {maxFiles > 1 ? "files" : "a file"} here, or click to browse</span>
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={maxFiles > 1}
        accept={accept.join(",")}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = ""
        }}
      />
    </button>
  )
}
