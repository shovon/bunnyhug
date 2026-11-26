import { UploadIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export type FileRejectionReason = "type" | "size" | "count"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
}

export interface FileDropzoneProps {
  /** Called with the files that passed all checks. */
  onFilesAccepted: (files: File[]) => void
  /** Called with the files that failed a check, along with why. */
  onFilesRejected?: (rejections: FileRejection[]) => void
  /**
   * Comma-separated list of MIME types (`image/png`), wildcard types
   * (`image/*`) or file extensions (`.pdf`). Same syntax as the `accept`
   * attribute on `<input type="file">`. Omit to accept every file.
   */
  accept?: string
  /** Allow selecting/dropping more than one file. Defaults to `false`. */
  multiple?: boolean
  /** Maximum number of files accepted in a single interaction. */
  maxFiles?: number
  /** Maximum size of each file, in bytes. */
  maxSize?: number
  disabled?: boolean
  name?: string
  id?: string
  className?: string
  /** Custom content. Defaults to a short instruction line. */
  children?: React.ReactNode
}

function matchesAccept(file: File, accept: string | undefined): boolean {
  if (!accept) return true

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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function FileDropzone({
  onFilesAccepted,
  onFilesRejected,
  accept,
  multiple = false,
  maxFiles,
  maxSize,
  disabled = false,
  name,
  id,
  className,
  children,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Counts nested dragenter/dragleave pairs so the highlight doesn't flicker
  // when the pointer crosses child elements.
  const dragDepth = React.useRef(0)
  const [isDragActive, setIsDragActive] = React.useState(false)

  const processFiles = (fileList: FileList | File[] | null | undefined) => {
    const files = fileList ? Array.from(fileList) : []
    if (files.length === 0) return

    const limit = multiple ? maxFiles : 1
    const accepted: File[] = []
    const rejected: FileRejection[] = []

    for (const file of files) {
      if (!matchesAccept(file, accept)) {
        rejected.push({ file, reason: "type" })
      } else if (maxSize !== undefined && file.size > maxSize) {
        rejected.push({ file, reason: "size" })
      } else if (limit !== undefined && accepted.length >= limit) {
        rejected.push({ file, reason: "count" })
      } else {
        accepted.push(file)
      }
    }

    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const openFilePicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openFilePicker()
    }
  }

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setIsDragActive(true)
  }

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragActive(false)
  }

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    // Required so the browser allows a drop here.
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepth.current = 0
    setIsDragActive(false)
    if (disabled) return
    processFiles(event.dataTransfer?.files)
  }

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    processFiles(event.target.files)
    // Reset so selecting the same file again still fires a change event.
    event.target.value = ""
  }

  const hints = [
    accept ? `Accepted: ${accept}` : null,
    maxSize !== undefined ? `Max size: ${formatBytes(maxSize)}` : null,
    multiple && maxFiles !== undefined ? `Up to ${maxFiles} files` : null,
  ].filter(Boolean)

  return (
    <div
      data-slot="file-dropzone"
      data-active={isDragActive || undefined}
      data-disabled={disabled || undefined}
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      onClick={openFilePicker}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      className={cn(
        "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors outline-none",
        "border-input bg-transparent text-muted-foreground hover:bg-accent/40",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[active]:border-primary data-[active]:bg-accent/60",
        "data-[disabled]:pointer-events-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className
      )}
    >
      <UploadIcon className="size-8" aria-hidden="true" />
      <div className="text-sm">
        {children ?? (
          <>
            <span className="font-medium text-foreground">
              {isDragActive ? "Drop files here" : "Click to upload"}
            </span>
            {isDragActive ? null : <span> or drag and drop</span>}
          </>
        )}
      </div>
      {hints.length > 0 && (
        <p className="text-xs text-muted-foreground">{hints.join(" · ")}</p>
      )}
      <input
        ref={inputRef}
        type="file"
        id={id}
        name={name}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        onClick={(event) => event.stopPropagation()}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-slot="file-dropzone-input"
      />
    </div>
  )
}

export { FileDropzone }
