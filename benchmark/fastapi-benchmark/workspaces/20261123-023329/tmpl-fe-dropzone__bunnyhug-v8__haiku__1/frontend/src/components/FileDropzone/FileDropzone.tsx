import * as React from "react"
import { Upload } from "lucide-react"

import { cn } from "@/lib/utils"
import { type DropzoneOptions, type Rejection, validateFiles } from "./rules"

export type FileDropzoneProps = DropzoneOptions & {
  /** Called with files that passed validation. */
  onFiles: (accepted: File[]) => void
  /** Called with files that failed validation, if any. */
  onRejected?: (rejected: Rejection[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function hasFiles(event: React.DragEvent) {
  return Array.from(event.dataTransfer.types).includes("Files")
}

function FileDropzone({
  accept,
  maxSizeBytes,
  maxFiles,
  multiple = true,
  disabled = false,
  onFiles,
  onRejected,
  className,
  children,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Counter, not a boolean: dragenter/dragleave fire for every child element.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const result = validateFiles(Array.from(list), {
      accept,
      maxSizeBytes,
      maxFiles: multiple ? maxFiles : 1,
    })
    if (result.accepted.length > 0) onFiles(result.accepted)
    if (result.rejected.length > 0) onRejected?.(result.rejected)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleDragEnter = (event: React.DragEvent) => {
    if (disabled || !hasFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (event: React.DragEvent) => {
    if (disabled || !hasFiles(event)) return
    event.preventDefault() // required so the browser allows a drop
    event.dataTransfer.dropEffect = "copy"
  }

  const handleDragLeave = (event: React.DragEvent) => {
    if (!hasFiles(event)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(event.dataTransfer.files)
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    handleFiles(event.target.files)
    // Clear so selecting the same file again still fires onChange.
    event.target.value = ""
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="file-dropzone"
      data-dragging={isDragging}
      onClick={openPicker}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
        "border-input text-muted-foreground hover:bg-accent/50",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging && "border-ring bg-accent/50",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept?.join(",")}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        onClick={(event) => event.stopPropagation()}
        data-testid="file-dropzone-input"
      />
      <Upload className="size-6" aria-hidden="true" />
      {children ?? (
        <p>
          <span className="font-medium text-foreground">Click to upload</span> or drag and drop
        </p>
      )}
    </div>
  )
}

export { FileDropzone }
