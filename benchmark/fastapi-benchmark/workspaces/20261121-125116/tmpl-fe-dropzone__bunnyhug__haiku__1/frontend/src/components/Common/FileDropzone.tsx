import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import { type Rejection, validateFiles } from "@/lib/fileValidation"

export type FileDropzoneProps = {
  /** Called with files that passed validation. Never called with an empty array. */
  onFilesAccepted: (files: File[]) => void
  /** Called with files that failed validation. Never called with an empty array. */
  onFilesRejected?: (rejections: Rejection<File>[]) => void
  /** MIME patterns or extensions, e.g. ["image/*", ".pdf"]. */
  accept?: string[]
  /** Max size per file in bytes. */
  maxSize?: number
  /** Max total files held (see currentCount). Ignored as "1" when multiple is false. */
  maxFiles?: number
  /** Files the consumer already holds; counted against maxFiles. */
  currentCount?: number
  multiple?: boolean
  disabled?: boolean
  className?: string
  label?: React.ReactNode
  description?: React.ReactNode
}

function hasFiles(event: React.DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes("Files")
}

export function FileDropzone({
  onFilesAccepted,
  onFilesRejected,
  accept,
  maxSize,
  maxFiles,
  currentCount,
  multiple = false,
  disabled = false,
  className,
  label = "Drop files here, or click to browse",
  description,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; a depth counter keeps
  // the highlight stable while the pointer moves over nested nodes.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const descriptionId = React.useId()

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return

    const { accepted, rejected } = validateFiles(Array.from(list), {
      accept,
      maxSize,
      maxFiles: multiple ? maxFiles : 1,
      currentCount,
    })

    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  const onDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    dragDepth.current += 1
    if (!disabled) setIsDragging(true)
  }

  const onDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return
    // Must preventDefault or the browser navigates to the dropped file.
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    if (!hasFiles(event)) return
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    handleFiles(event.dataTransfer.files)
  }

  return (
    <>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-describedby={description ? descriptionId : undefined}
        data-slot="file-dropzone"
        data-dragging={isDragging || undefined}
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-input px-6 py-8 text-center text-sm transition-colors outline-none hover:bg-accent/40",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging && "border-primary bg-accent/60",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
          className
        )}
      >
        <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
        <div className="font-medium">{label}</div>
        {description && (
          <div id={descriptionId} className="text-muted-foreground text-xs">
            {description}
          </div>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        data-slot="file-dropzone-input"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        multiple={multiple}
        accept={accept?.join(",")}
        disabled={disabled}
        onChange={(event) => {
          handleFiles(event.target.files)
          // Reset so selecting the same file again still fires onChange.
          event.target.value = ""
        }}
      />
    </>
  )
}
