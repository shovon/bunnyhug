import { UploadCloud, X } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Called with the accepted files (after accept/size/count filtering). */
  onFilesChange?: (files: File[]) => void
  /** Called with a message for each rejected file. */
  onReject?: (errors: string[]) => void
  /** Accept string as in `<input accept>` e.g. "image/*,.pdf". */
  accept?: string
  multiple?: boolean
  /** Max size per file in bytes. */
  maxSize?: number
  /** Max number of files (only relevant when `multiple`). */
  maxFiles?: number
  disabled?: boolean
  /** Controlled file list. If omitted the component keeps its own state. */
  value?: File[]
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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
  value,
  children,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [internalFiles, setInternalFiles] = React.useState<File[]>([])
  const files = value ?? internalFiles

  const update = (next: File[]) => {
    if (value === undefined) setInternalFiles(next)
    onFilesChange?.(next)
  }

  const handleFiles = (incoming: File[]) => {
    if (disabled || incoming.length === 0) return
    const errors: string[] = []
    let accepted: File[] = []

    for (const file of incoming) {
      if (!matchesAccept(file, accept)) {
        errors.push(`${file.name}: file type not allowed`)
      } else if (maxSize !== undefined && file.size > maxSize) {
        errors.push(`${file.name}: exceeds ${formatBytes(maxSize)}`)
      } else {
        accepted.push(file)
      }
    }

    if (!multiple) {
      accepted = accepted.slice(0, 1)
      if (accepted.length > 0) update(accepted)
    } else {
      let next = [...files, ...accepted]
      if (maxFiles !== undefined && next.length > maxFiles) {
        errors.push(`Only ${maxFiles} file${maxFiles === 1 ? "" : "s"} allowed`)
        next = next.slice(0, maxFiles)
      }
      if (accepted.length > 0) update(next)
    }

    if (errors.length > 0) onReject?.(errors)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const removeFile = (index: number) => {
    update(files.filter((_, i) => i !== index))
  }

  return (
    <div className="flex flex-col gap-3">
      {/* biome-ignore lint/a11y/useSemanticElements: div needed for drag events */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-slot="dropzone"
        data-dragging={isDragging}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            open()
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault()
          dragDepth.current += 1
          if (!disabled) setIsDragging(true)
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          e.preventDefault()
          dragDepth.current = Math.max(0, dragDepth.current - 1)
          if (dragDepth.current === 0) setIsDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          dragDepth.current = 0
          setIsDragging(false)
          handleFiles(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          "border-input text-muted-foreground flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging=true]:border-primary data-[dragging=true]:bg-accent",
          "aria-disabled:pointer-events-none aria-disabled:opacity-50",
          className
        )}
        {...props}
      >
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          tabIndex={-1}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          data-testid="dropzone-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            handleFiles(Array.from(e.target.files ?? []))
            e.target.value = ""
          }}
        />
        {children ?? (
          <>
            <UploadCloud className="size-8" />
            <p>
              <span className="text-foreground font-medium">
                Click to upload
              </span>{" "}
              or drag and drop
            </p>
            {maxSize !== undefined && (
              <p className="text-xs">Max size {formatBytes(maxSize)}</p>
            )}
          </>
        )}
      </div>

      {files.length > 0 && (
        <ul className="flex flex-col gap-2" data-slot="dropzone-files">
          {files.map((file, i) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}-${i}`}
              className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
            >
              <span className="truncate">
                {file.name}{" "}
                <span className="text-muted-foreground text-xs">
                  ({formatBytes(file.size)})
                </span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                className="text-muted-foreground hover:text-foreground ml-2 shrink-0"
                onClick={() => removeFile(i)}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Dropzone, formatBytes }
export type { DropzoneProps }
