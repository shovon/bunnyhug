import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export interface FileRejection {
  file: File
  reason: "type" | "size" | "count"
  message: string
}

export interface FileDropzoneProps {
  /** Comma-separated list of accepted MIME types, wildcards, or extensions (e.g. "image/*,.pdf"). */
  accept?: string
  /** Allow selecting more than one file. Defaults to true. */
  multiple?: boolean
  /** Maximum size per file, in bytes. */
  maxSize?: number
  /** Maximum number of files accepted in a single drop/selection. */
  maxFiles?: number
  disabled?: boolean
  /** Called with files that passed validation. */
  onFilesAccepted: (files: File[]) => void
  /** Called with files that failed validation, along with the reason. */
  onFilesRejected?: (rejections: FileRejection[]) => void
  className?: string
  id?: string
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true

  const name = file.name.toLowerCase()
  const type = (file.type || "").toLowerCase()

  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * Validates a list of files against the dropzone constraints.
 * Exported for unit testing and for callers that need the same checks.
 */
export function validateFiles(
  files: File[],
  options: Pick<FileDropzoneProps, "accept" | "maxSize" | "maxFiles" | "multiple">,
): { accepted: File[]; rejected: FileRejection[] } {
  const accepted: File[] = []
  const rejected: FileRejection[] = []
  const limit =
    options.multiple === false
      ? 1
      : options.maxFiles !== undefined
        ? options.maxFiles
        : Number.POSITIVE_INFINITY

  for (const file of files) {
    if (options.accept && !matchesAccept(file, options.accept)) {
      rejected.push({ file, reason: "type", message: `${file.name} is not an accepted file type.` })
      continue
    }
    if (options.maxSize !== undefined && file.size > options.maxSize) {
      rejected.push({
        file,
        reason: "size",
        message: `${file.name} exceeds the ${formatBytes(options.maxSize)} limit.`,
      })
      continue
    }
    if (accepted.length >= limit) {
      rejected.push({
        file,
        reason: "count",
        message: `Only ${limit} file${limit === 1 ? "" : "s"} can be uploaded at a time.`,
      })
      continue
    }
    accepted.push(file)
  }

  return { accepted, rejected }
}

function FileDropzone({
  accept,
  multiple = true,
  maxSize,
  maxFiles,
  disabled = false,
  onFilesAccepted,
  onFilesRejected,
  className,
  id,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Counter instead of a boolean: dragenter/dragleave fire for every child element,
  // so a simple flag flickers when the pointer crosses inner nodes.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const generatedId = React.useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`

  const handleFiles = React.useCallback(
    (fileList: FileList | File[] | null) => {
      if (!fileList) return
      const files = Array.from(fileList)
      if (files.length === 0) return

      const { accepted, rejected } = validateFiles(files, {
        accept,
        maxSize,
        maxFiles,
        multiple,
      })

      setError(rejected.length > 0 ? rejected.map((r) => r.message).join(" ") : null)
      onFilesRejected?.(rejected)
      if (accepted.length > 0) onFilesAccepted(accepted)
    },
    [accept, maxSize, maxFiles, multiple, onFilesAccepted, onFilesRejected],
  )

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openPicker()
    }
  }

  const onDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setIsDragging(true)
  }

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    // Required to allow dropping; without preventDefault the browser refuses the drop.
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(e.dataTransfer?.files ?? null)
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        aria-describedby={error ? errorId : undefined}
        data-slot="file-dropzone"
        data-dragging={isDragging || undefined}
        onClick={openPicker}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "border-input flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-8 text-center transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging && "border-primary bg-accent/50",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
        )}
      >
        <Upload className="text-muted-foreground size-8" aria-hidden="true" />
        <p className="text-sm font-medium">
          {isDragging ? "Drop files to upload" : "Drag files here, or click to browse"}
        </p>
        {(accept || maxSize !== undefined) && (
          <p className="text-muted-foreground text-xs">
            {[
              accept ? `Accepted: ${accept}` : null,
              maxSize !== undefined ? `Max size: ${formatBytes(maxSize)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files)
            // Reset so selecting the same file again still fires onChange.
            e.target.value = ""
          }}
          onClick={(e) => e.stopPropagation()}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  )
}

export { FileDropzone }
