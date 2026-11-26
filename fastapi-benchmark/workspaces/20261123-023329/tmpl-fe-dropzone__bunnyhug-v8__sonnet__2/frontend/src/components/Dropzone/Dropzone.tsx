import { Upload } from "lucide-react"
import { useRef, useState } from "react"

import { cn } from "@/lib/utils"
import { type DropzoneLimits, type Partition, partitionFiles } from "./rules"

type DropzoneProps = Partial<DropzoneLimits> & {
  /** Called with the result of applying the limits to each drop/selection. */
  onFiles: (result: Partition) => void
  disabled?: boolean
  className?: string
}

export function Dropzone({
  onFiles,
  accept = [],
  maxSize = 10 * 1024 * 1024,
  maxFiles = 1,
  disabled = false,
  className,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handle = (list: FileList | null) => {
    if (!list || list.length === 0) return
    onFiles(partitionFiles(Array.from(list), { accept, maxSize, maxFiles }))
  }

  return (
    <button
      type="button"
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
        if (!disabled) handle(e.dataTransfer.files)
      }}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground transition-colors",
        "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        dragging && "border-primary bg-muted",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <Upload className="h-6 w-6" />
      <span>Drag and drop {maxFiles > 1 ? "files" : "a file"} here, or click to browse</span>
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept.join(",")}
        multiple={maxFiles > 1}
        disabled={disabled}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = ""
        }}
      />
    </button>
  )
}
