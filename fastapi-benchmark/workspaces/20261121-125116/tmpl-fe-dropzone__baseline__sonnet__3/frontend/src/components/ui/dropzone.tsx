import { FileIcon, UploadCloud, X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Called with the accepted files whenever the selection changes. */
  onFilesChange?: (files: File[]) => void
  /** Called with human-readable messages for rejected files. */
  onReject?: (errors: string[]) => void
  /** Accept attribute, e.g. "image/*,.pdf". */
  accept?: string
  multiple?: boolean
  /** Maximum size per file, in bytes. */
  maxSize?: number
  /** Maximum number of files (only relevant when `multiple`). */
  maxFiles?: number
  disabled?: boolean
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toFixed(1)} ${units[i]}`
}

function matchesAccept(file: File, accept?: string) {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .some((token) => {
      if (token.startsWith(".")) return name.endsWith(token)
      if (token.endsWith("/*")) return file.type.startsWith(token.slice(0, -1))
      return file.type === token
    })
}

function Dropzone({
  className,
  onFilesChange,
  onReject,
  accept,
  multiple = false,
  maxSize,
  maxFiles,
  disabled = false,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [files, setFiles] = React.useState<File[]>([])
  const [isDragging, setIsDragging] = React.useState(false)
  const [errors, setErrors] = React.useState<string[]>([])
  const dragDepth = React.useRef(0)

  const update = (next: File[]) => {
    setFiles(next)
    onFilesChange?.(next)
  }

  const addFiles = (incoming: File[]) => {
    const rejected: string[] = []
    let accepted: File[] = []

    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        rejected.push(`${file.name}: file type not allowed`)
      } else if (maxSize !== undefined && file.size > maxSize) {
        rejected.push(`${file.name}: exceeds ${formatBytes(maxSize)}`)
      } else {
        accepted.push(file)
      }
    }

    if (multiple) {
      accepted = [...files, ...accepted]
      if (maxFiles !== undefined && accepted.length > maxFiles) {
        rejected.push(`Only ${maxFiles} file(s) allowed`)
        accepted = accepted.slice(0, maxFiles)
      }
    } else {
      if (accepted.length > 1) rejected.push("Only one file allowed")
      accepted = accepted.slice(0, 1)
      if (accepted.length === 0) accepted = files
    }

    setErrors(rejected)
    if (rejected.length) onReject?.(rejected)
    if (accepted !== files) update(accepted)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (disabled) return
    addFiles(Array.from(e.dataTransfer.files))
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div className={cn("space-y-2", className)} {...props}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-slot="dropzone"
        data-dragging={isDragging}
        onClick={openPicker}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            openPicker()
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault()
          dragDepth.current++
          if (!disabled) setIsDragging(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={() => {
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setIsDragging(false)
        }}
        onDrop={handleDrop}
        className={cn(
          "border-input text-muted-foreground flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed px-6 py-10 text-center text-sm transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
          "aria-disabled:pointer-events-none aria-disabled:opacity-50"
        )}
      >
        <UploadCloud className="size-8" />
        <p>
          <span className="text-foreground font-medium">Click to upload</span>{" "}
          or drag and drop
        </p>
        {(accept || maxSize !== undefined) && (
          <p className="text-xs">
            {accept}
            {accept && maxSize !== undefined && " · "}
            {maxSize !== undefined && `up to ${formatBytes(maxSize)}`}
          </p>
        )}
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []))
            e.target.value = ""
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="text-destructive space-y-1 text-sm">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="space-y-1">
          {files.map((file, i) => (
            <li
              key={`${file.name}-${file.lastModified}-${i}`}
              className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm"
            >
              <FileIcon className="text-muted-foreground size-4 shrink-0" />
              <span className="truncate">{file.name}</span>
              <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                {formatBytes(file.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-6"
                aria-label={`Remove ${file.name}`}
                onClick={() => {
                  setErrors([])
                  update(files.filter((_, idx) => idx !== i))
                }}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Dropzone }
export type { DropzoneProps }
