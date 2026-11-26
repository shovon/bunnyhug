import { UploadIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export type FileRejectionReason = "type" | "size" | "count"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
}

export interface FileDropzoneProps
  extends Omit<React.ComponentProps<"div">, "onDrop" | "onError"> {
  /** Called with the files that passed validation. */
  onFilesSelected: (files: File[]) => void
  /** Called with files that failed validation, along with the reason. */
  onFilesRejected?: (rejections: FileRejection[]) => void
  /**
   * Comma-separated list of accepted types, same format as the `accept`
   * attribute on `<input type="file">`: extensions (".pdf"), exact MIME
   * types ("application/pdf") or wildcards ("image/*").
   */
  accept?: string
  /** Maximum size per file, in bytes. */
  maxSize?: number
  /** Maximum number of files accepted in a single drop or selection. */
  maxFiles?: number
  /** Allow selecting more than one file. Defaults to true. */
  multiple?: boolean
  disabled?: boolean
  /** Text shown in the dropzone. */
  label?: React.ReactNode
  /** Secondary text shown under the label. */
  description?: React.ReactNode
  /** Accessible name for the hidden file input. */
  inputAriaLabel?: string
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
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

function FileDropzone({
  onFilesSelected,
  onFilesRejected,
  accept,
  maxSize,
  maxFiles,
  multiple = true,
  disabled = false,
  label = "Drag and drop files here",
  description,
  inputAriaLabel = "Choose files to upload",
  className,
  ...props
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Counts nested dragenter/dragleave events so the highlight does not flicker
  // when the pointer moves over child elements.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)

  const processFiles = React.useCallback(
    (fileList: FileList | File[] | null | undefined) => {
      if (!fileList || fileList.length === 0) return

      let candidates = Array.from(fileList)
      const rejections: FileRejection[] = []

      if (!multiple && candidates.length > 1) {
        rejections.push(
          ...candidates.slice(1).map((file) => ({ file, reason: "count" as const })),
        )
        candidates = candidates.slice(0, 1)
      }

      if (maxFiles !== undefined && candidates.length > maxFiles) {
        rejections.push(
          ...candidates
            .slice(maxFiles)
            .map((file) => ({ file, reason: "count" as const })),
        )
        candidates = candidates.slice(0, maxFiles)
      }

      const accepted: File[] = []
      for (const file of candidates) {
        if (accept && !matchesAccept(file, accept)) {
          rejections.push({ file, reason: "type" })
        } else if (maxSize !== undefined && file.size > maxSize) {
          rejections.push({ file, reason: "size" })
        } else {
          accepted.push(file)
        }
      }

      if (accepted.length > 0) onFilesSelected(accepted)
      if (rejections.length > 0) onFilesRejected?.(rejections)
    },
    [accept, maxFiles, maxSize, multiple, onFilesRejected, onFilesSelected],
  )

  const openFileDialog = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openFileDialog()
    }
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    if (disabled) return
    dragDepth.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // Cancelling dragover is required for the browser to fire `drop`.
    event.preventDefault()
    event.stopPropagation()
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = disabled ? "none" : "copy"
    }
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    processFiles(event.dataTransfer?.files)
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(event.target.files)
    // Reset so selecting the same file again still fires onChange.
    event.target.value = ""
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-slot="file-dropzone"
      data-dragging={isDragging || undefined}
      onClick={openFileDialog}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors outline-none",
        "border-input bg-transparent hover:bg-accent/50",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging && "border-primary bg-accent/60",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className,
      )}
      {...props}
    >
      <UploadIcon className="text-muted-foreground size-8" aria-hidden="true" />
      <p className="text-sm font-medium">{label}</p>
      {description && (
        <p className="text-muted-foreground text-xs">{description}</p>
      )}
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label={inputAriaLabel}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        onClick={(event) => event.stopPropagation()}
        data-slot="file-dropzone-input"
      />
    </div>
  )
}

export { FileDropzone }
