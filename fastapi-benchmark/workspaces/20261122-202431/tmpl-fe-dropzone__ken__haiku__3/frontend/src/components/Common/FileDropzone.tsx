import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export type RejectedFile = {
  file: File
  reason: "type" | "size" | "count"
}

export interface FileDropzoneProps {
  onDrop: (accepted: File[], rejected: RejectedFile[]) => void
  /** Same syntax as <input accept>: "image/*,.pdf,application/json" */
  accept?: string
  multiple?: boolean
  /** Max size per file, in bytes. */
  maxSize?: number
  /** Max number of accepted files. Only used when `multiple` is true. */
  maxFiles?: number
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

// ken: linear scan over tokens; a file is one comparison per token, fine for a picker.
function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true

  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

function partition(
  files: File[],
  { accept, maxSize, maxFiles }: Pick<FileDropzoneProps, "accept" | "maxSize" | "maxFiles">
): [File[], RejectedFile[]] {
  const accepted: File[] = []
  const rejected: RejectedFile[] = []
  for (const file of files) {
    if (accept && !matchesAccept(file, accept)) {
      rejected.push({ file, reason: "type" })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (maxFiles !== undefined && accepted.length >= maxFiles) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }
  return [accepted, rejected]
}

export function FileDropzone({
  onDrop,
  accept,
  multiple = false,
  maxSize,
  maxFiles,
  disabled = false,
  className,
  children,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; counting them keeps the highlight steady.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)

  const handleFiles = (list: FileList | File[] | null) => {
    if (!list || list.length === 0) return
    const files = Array.from(list)
    const limit = multiple ? maxFiles : 1
    const [accepted, rejected] = partition(files, { accept, maxSize, maxFiles: limit })
    onDrop(accepted, rejected)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      open()
    }
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    dragDepth.current += 1
    setIsDragging(true)
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // preventDefault is required, otherwise the browser navigates to the dropped file.
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(event.dataTransfer.files)
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files)
    // Reset so selecting the same file again still fires onChange.
    event.target.value = ""
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="file-dropzone"
      data-dragging={isDragging}
      onClick={open}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging ? "border-primary bg-accent" : "border-input hover:bg-accent/50",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        onClick={(event) => event.stopPropagation()}
      />
      {children ?? (
        <>
          <Upload className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">
            {isDragging ? "Drop to upload" : "Drag files here or click to browse"}
          </p>
          {accept && <p className="text-xs text-muted-foreground">Accepted: {accept}</p>}
          {maxSize !== undefined && (
            <p className="text-xs text-muted-foreground">
              Max size: {(maxSize / (1024 * 1024)).toFixed(1)} MB
            </p>
          )}
        </>
      )}
    </div>
  )
}
