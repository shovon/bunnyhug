import { Upload } from "lucide-react"
import * as React from "react"

import {
  describeRejection,
  type FileRejection,
  type FileValidationRules,
  validateFiles,
} from "@/lib/fileValidation"
import { cn } from "@/lib/utils"

export interface FileDropzoneProps extends FileValidationRules {
  onFilesAccepted: (files: File[]) => void
  onFilesRejected?: (rejections: FileRejection[]) => void
  disabled?: boolean
  className?: string
  label?: string
  description?: string
}

function FileDropzone({
  onFilesAccepted,
  onFilesRejected,
  accept,
  maxSize,
  maxFiles,
  disabled = false,
  className,
  label = "Drop files here or click to browse",
  description,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; counting keeps the highlight stable.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const rules: FileValidationRules = { accept, maxSize, maxFiles }

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const result = validateFiles(Array.from(list), rules)

    const firstRejection = result.rejected[0]
    setError(firstRejection ? describeRejection(firstRejection.reason, rules) : null)

    if (result.accepted.length > 0) onFilesAccepted(result.accepted)
    if (result.rejected.length > 0) onFilesRejected?.(result.rejected)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (disabled) return
    dragDepth.current++
    setIsDragging(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // Required so the browser allows a drop.
    event.preventDefault()
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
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
    // Reset so selecting the same file again still fires onChange.
    event.target.value = ""
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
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
          "flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center transition-colors outline-none",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging ? "border-primary bg-primary/5" : "border-input hover:bg-accent/40",
          error && "border-destructive",
          disabled && "pointer-events-none cursor-not-allowed opacity-50"
        )}
      >
        <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
        <span className="text-sm font-medium">{label}</span>
        {description && (
          <span className="text-xs text-muted-foreground">{description}</span>
        )}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          data-testid="file-dropzone-input"
          accept={accept?.join(",")}
          multiple={maxFiles === undefined || maxFiles > 1}
          disabled={disabled}
          onChange={handleInputChange}
          onClick={(event) => event.stopPropagation()}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export { FileDropzone }
