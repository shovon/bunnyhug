import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export type DropzoneRejectionReason = "type" | "size" | "count"

export interface DropzoneRejection {
  file: File
  reason: DropzoneRejectionReason
}

export interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onDrop" | "children"> {
  /** Called with the files that passed validation. */
  onFilesSelected: (files: File[]) => void
  /** Called with the files that failed validation, and why. */
  onRejected?: (rejections: DropzoneRejection[]) => void
  /** Comma-separated list: MIME types ("image/png"), wildcards ("image/*"), or extensions (".pdf"). */
  accept?: string
  /** Allow more than one file. Defaults to false. */
  multiple?: boolean
  /** Maximum number of files accepted in one selection (only when `multiple`). */
  maxFiles?: number
  /** Maximum size per file, in bytes. */
  maxSize?: number
  disabled?: boolean
  /** Name for the underlying hidden file input, for use in forms. */
  name?: string
  children?: React.ReactNode
}

/** Returns true if the file matches the `accept` string. Empty accept matches everything. */
export function matchesAccept(file: File, accept: string): boolean {
  const patterns = accept
    .split(",")
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
  if (patterns.length === 0) return true

  const fileName = file.name.toLowerCase()
  const fileType = file.type.toLowerCase()

  return patterns.some((pattern) => {
    if (pattern.startsWith(".")) return fileName.endsWith(pattern)
    if (pattern.endsWith("/*")) return fileType.startsWith(pattern.slice(0, -1))
    return fileType === pattern
  })
}

function Dropzone({
  onFilesSelected,
  onRejected,
  accept,
  multiple = false,
  maxFiles,
  maxSize,
  disabled = false,
  name,
  className,
  children,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Nested dragenter/dragleave events fire for child elements; counting them
  // keeps the active state from flickering while the pointer moves over children.
  const dragDepth = React.useRef(0)
  const [isDragActive, setIsDragActive] = React.useState(false)

  const processFiles = (list: FileList | File[] | null) => {
    if (!list || disabled) return

    const limit = multiple ? (maxFiles ?? Number.POSITIVE_INFINITY) : 1
    const accepted: File[] = []
    const rejected: DropzoneRejection[] = []

    for (const file of Array.from(list)) {
      if (accept && !matchesAccept(file, accept)) {
        rejected.push({ file, reason: "type" })
      } else if (maxSize !== undefined && file.size > maxSize) {
        rejected.push({ file, reason: "size" })
      } else if (accepted.length >= limit) {
        rejected.push({ file, reason: "count" })
      } else {
        accepted.push(file)
      }
    }

    if (rejected.length > 0) onRejected?.(rejected)
    if (accepted.length > 0) onFilesSelected(accepted)
  }

  // Only react to real file drags, so dragging text or links doesn't light up the zone.
  const isFileDrag = (e: React.DragEvent) =>
    Array.from(e.dataTransfer.types).includes("Files")

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    dragDepth.current += 1
    setIsDragActive(true)
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return
    // preventDefault is required for the element to accept a drop.
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragActive(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return
    // Always prevent default so the browser doesn't navigate to the dropped file.
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current = 0
    setIsDragActive(false)
    processFiles(e.dataTransfer.files)
  }

  const openFileDialog = () => {
    if (disabled) return
    inputRef.current?.click()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openFileDialog()
    }
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-slot="dropzone"
      data-active={isDragActive || undefined}
      data-disabled={disabled || undefined}
      onClick={openFileDialog}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-input bg-transparent px-6 py-10 text-center text-sm text-muted-foreground transition-[color,border-color,background-color] outline-none",
        "hover:border-ring/60 hover:bg-accent/30",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[active]:border-ring data-[active]:bg-accent/50 data-[active]:text-foreground",
        "data-[disabled]:pointer-events-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className
      )}
      {...props}
    >
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden="true" />
          <p>
            <span className="font-medium text-foreground">
              {isDragActive ? "Drop files here" : "Drag files here or click to browse"}
            </span>
          </p>
          {(accept || maxSize !== undefined) && (
            <p className="text-xs">
              {[
                accept ? `Accepted: ${accept}` : null,
                maxSize !== undefined ? `Max size: ${formatBytes(maxSize)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </>
      )}

      <input
        ref={inputRef}
        type="file"
        name={name}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-slot="dropzone-input"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          processFiles(e.target.files)
          // Reset so selecting the same file again still fires onChange.
          e.target.value = ""
        }}
      />
    </div>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

export { Dropzone }
