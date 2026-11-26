import { Upload } from "lucide-react"
import { type DragEvent, type KeyboardEvent, useRef, useState } from "react"
import {
  type FileRules,
  formatBytes,
  type Rejection,
  toAcceptAttribute,
  validateFiles,
} from "@/lib/fileValidation"
import { cn } from "@/lib/utils"

export interface DropzoneProps extends FileRules {
  /** Called with files that passed every rule. Never called with an empty array. */
  onFilesAccepted: (files: File[]) => void
  /** Called with files that failed a rule, along with the reason. */
  onFilesRejected?: (rejections: Rejection[]) => void
  /** Allow more than one file per selection. Defaults to false. */
  multiple?: boolean
  /** Number of files the caller already holds, so `maxFiles` counts the running total. */
  currentCount?: number
  disabled?: boolean
  label?: string
  className?: string
}

function Dropzone({
  accept,
  maxSize,
  maxFiles,
  multiple = false,
  currentCount = 0,
  disabled = false,
  onFilesAccepted,
  onFilesRejected,
  label = "Drop files here, or click to browse",
  className,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  // Nested children fire dragenter/dragleave, so count entries to avoid flicker.
  const dragDepth = useRef(0)
  const [isDragging, setIsDragging] = useState(false)

  const rules: FileRules = {
    accept,
    maxSize,
    maxFiles: multiple ? maxFiles : 1,
  }

  function handleFiles(incoming: File[]) {
    const { accepted, rejected } = validateFiles(incoming, rules, currentCount)
    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setIsDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    // Required so the browser allows a drop here.
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(Array.from(event.dataTransfer.files))
  }

  const sizeHint = maxSize !== undefined ? `Max ${formatBytes(maxSize)} per file` : null

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-dragging={isDragging}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          "flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
          "border-input hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging && "border-primary bg-accent/60",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <Upload className="size-6 text-muted-foreground" aria-hidden="true" />
        <p className="font-medium">{label}</p>
        {sizeHint && <p className="text-xs text-muted-foreground">{sizeHint}</p>}
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple={multiple}
          accept={toAcceptAttribute(accept)}
          disabled={disabled}
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => {
            handleFiles(Array.from(event.target.files ?? []))
            // Clear so selecting the same file again still fires onChange.
            event.target.value = ""
          }}
        />
      </div>
    </div>
  )
}

export { Dropzone }
