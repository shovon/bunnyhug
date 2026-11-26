import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import { type DropzoneLimits, type Rejection, partitionFiles } from "./rules"

export type FileDropzoneProps = DropzoneLimits & {
  /** Files already held by the caller; counted against `maxFiles`. */
  heldCount?: number
  /** Called with only the files that passed every rule. */
  onFilesAccepted: (files: File[]) => void
  /** Called with files that were refused, and why. Optional. */
  onFilesRejected?: (rejections: Rejection[]) => void
  disabled?: boolean
  allowMultiple?: boolean
  className?: string
  children?: React.ReactNode
}

export function FileDropzone({
  accept,
  maxFiles,
  maxSizeBytes,
  heldCount = 0,
  onFilesAccepted,
  onFilesRejected,
  disabled = false,
  allowMultiple = true,
  className,
  children,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; a depth counter keeps
  // the highlight stable while the pointer moves over the zone's contents.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)

  const acceptAttr = accept?.join(",")

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const incoming = Array.from(list)
    const { accepted, rejected } = partitionFiles(incoming, heldCount, {
      accept,
      maxFiles,
      maxSizeBytes,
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
    event.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setIsDragging(true)
  }

  const onDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const onDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // Required so the browser allows a drop here.
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const onDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(event.dataTransfer?.files ?? null)
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-slot="file-dropzone"
      data-dragging={isDragging || undefined}
      onClick={openPicker}
      onKeyDown={onKeyDown}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors outline-none",
        "border-input hover:bg-accent/40 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        isDragging && "border-primary bg-accent/60",
        disabled && "pointer-events-none cursor-not-allowed opacity-50",
        className
      )}
    >
      {children ?? (
        <>
          <Upload className="text-muted-foreground size-8" aria-hidden="true" />
          <p className="text-sm font-medium">
            {isDragging ? "Drop files to upload" : "Drag files here, or click to browse"}
          </p>
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={acceptAttr}
        multiple={allowMultiple}
        disabled={disabled}
        data-testid="file-dropzone-input"
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => {
          handleFiles(event.target.files)
          // Reset so selecting the same file again still fires onChange.
          event.target.value = ""
        }}
      />
    </div>
  )
}
