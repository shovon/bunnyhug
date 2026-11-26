import { Upload } from "lucide-react"
import { type DragEvent, useRef, useState } from "react"

import { cn } from "@/lib/utils"
import {
  type DropzoneConstraints,
  type FileSelection,
  selectFiles,
} from "./dropzoneRules"

type FileDropzoneProps = Partial<DropzoneConstraints> & {
  onFiles: (selection: FileSelection) => void
  disabled?: boolean
  className?: string
}

export function FileDropzone({
  onFiles,
  accept,
  maxSizeBytes,
  multiple = true,
  disabled = false,
  className,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handle = (files: FileList | null) => {
    if (disabled || !files || files.length === 0) return
    onFiles(selectFiles(Array.from(files), { accept, maxSizeBytes, multiple }))
  }

  const onDragOver = (e: DragEvent) => {
    e.preventDefault()
    if (!disabled) setDragging(true)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    handle(e.dataTransfer.files)
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => inputRef.current?.click()}
      onDragOver={onDragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-sm text-muted-foreground transition-colors",
        "hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        dragging && "border-primary bg-muted/50",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      <Upload className="size-6" />
      <span>Drag and drop {multiple ? "files" : "a file"} here, or click to browse</span>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          handle(e.target.files)
          e.target.value = ""
        }}
      />
    </button>
  )
}
