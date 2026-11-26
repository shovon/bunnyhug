import { FileIcon, UploadCloud, X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type FileRejectionReason = "file-invalid-type" | "file-too-large" | "too-many-files"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
  message: string
}

export interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Comma-separated list of MIME types / extensions, same format as `<input accept>` (e.g. "image/*,.pdf"). */
  accept?: string
  /** Allow selecting more than one file. Defaults to `true`. */
  multiple?: boolean
  /** Maximum size of a single file in bytes. */
  maxSize?: number
  /** Maximum number of files that can be held at once. */
  maxFiles?: number
  disabled?: boolean
  /** Controlled list of files. If omitted, the component manages its own state. */
  value?: File[]
  /** Called with the full, updated list of accepted files. */
  onChange?: (files: File[]) => void
  /** Called whenever one or more files are rejected. */
  onReject?: (rejections: FileRejection[]) => void
  /** Hide the built-in list of selected files. */
  hideFileList?: boolean
  /** Name for the underlying file input (useful inside native forms). */
  name?: string
  /** Main prompt text. */
  label?: React.ReactNode
  /** Secondary helper text. Defaults to a description of the constraints. */
  description?: React.ReactNode
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  )
  const value = bytes / 1024 ** i
  return `${value.toFixed(i === 0 || value >= 10 ? 0 : 1)} ${units[i]}`
}

/** Returns true if `file` satisfies an `accept` string like "image/*,.pdf,application/json". */
export function isFileAccepted(file: File, accept?: string): boolean {
  if (!accept) return true
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
  if (tokens.length === 0) return true

  const fileName = file.name.toLowerCase()
  const mimeType = (file.type || "").toLowerCase()
  const baseMime = mimeType.split("/")[0]

  return tokens.some((token) => {
    if (token.startsWith(".")) return fileName.endsWith(token)
    if (token.endsWith("/*")) return baseMime === token.slice(0, -2)
    return mimeType === token
  })
}

function fileKey(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`
}

function Dropzone({
  accept,
  multiple = true,
  maxSize,
  maxFiles,
  disabled = false,
  value,
  onChange,
  onReject,
  hideFileList = false,
  name,
  label,
  description,
  className,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const dragCounter = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [internalFiles, setInternalFiles] = React.useState<File[]>([])
  const [rejections, setRejections] = React.useState<FileRejection[]>([])
  const inputId = React.useId()
  const descriptionId = React.useId()
  const errorId = React.useId()

  const isControlled = value !== undefined
  const files = isControlled ? value : internalFiles
  const limit = multiple ? maxFiles : 1

  const updateFiles = React.useCallback(
    (next: File[]) => {
      if (!isControlled) setInternalFiles(next)
      onChange?.(next)
    },
    [isControlled, onChange],
  )

  const handleFiles = React.useCallback(
    (incoming: FileList | File[] | null) => {
      if (!incoming || disabled) return
      const list = Array.from(incoming)
      if (list.length === 0) return

      const accepted: File[] = []
      const rejected: FileRejection[] = []

      // In single-file mode a new selection replaces the current one.
      const base = multiple ? files : []
      const existingKeys = new Set(base.map(fileKey))

      for (const file of list) {
        if (!isFileAccepted(file, accept)) {
          rejected.push({
            file,
            reason: "file-invalid-type",
            message: `${file.name}: file type not allowed`,
          })
          continue
        }
        if (maxSize !== undefined && file.size > maxSize) {
          rejected.push({
            file,
            reason: "file-too-large",
            message: `${file.name}: exceeds ${formatBytes(maxSize)}`,
          })
          continue
        }
        const key = fileKey(file)
        if (existingKeys.has(key)) continue // silently ignore duplicates
        if (limit !== undefined && base.length + accepted.length >= limit) {
          rejected.push({
            file,
            reason: "too-many-files",
            message: `${file.name}: maximum of ${limit} file${limit === 1 ? "" : "s"}`,
          })
          continue
        }
        existingKeys.add(key)
        accepted.push(file)
      }

      setRejections(rejected)
      if (rejected.length > 0) onReject?.(rejected)
      if (accepted.length > 0) updateFiles([...base, ...accepted])
    },
    [accept, disabled, files, limit, maxSize, multiple, onReject, updateFiles],
  )

  const openFileDialog = () => {
    if (!disabled) inputRef.current?.click()
  }

  const removeFile = (index: number) => {
    updateFiles(files.filter((_, i) => i !== index))
    setRejections([])
  }

  const onDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    dragCounter.current += 1
    if (e.dataTransfer.types.includes("Files")) setIsDragging(true)
  }

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) {
      e.dataTransfer.dropEffect = "none"
      return
    }
    e.dataTransfer.dropEffect = "copy"
  }

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    dragCounter.current = Math.max(0, dragCounter.current - 1)
    if (dragCounter.current === 0) setIsDragging(false)
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = 0
    setIsDragging(false)
    if (disabled) return
    handleFiles(e.dataTransfer.files)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openFileDialog()
    }
  }

  const defaultDescription = [
    accept ? `Accepted: ${accept}` : null,
    maxSize !== undefined ? `Max size: ${formatBytes(maxSize)}` : null,
    limit !== undefined ? `Up to ${limit} file${limit === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const helperText = description ?? (defaultDescription || null)

  return (
    <div data-slot="dropzone-root" className="flex w-full flex-col gap-3">
      {/* biome-ignore lint/a11y/useSemanticElements: a <button> cannot host drag-and-drop content semantics cleanly */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-describedby={
          [helperText ? descriptionId : null, rejections.length > 0 ? errorId : null]
            .filter(Boolean)
            .join(" ") || undefined
        }
        aria-invalid={rejections.length > 0 || undefined}
        data-slot="dropzone"
        data-dragging={isDragging || undefined}
        data-disabled={disabled || undefined}
        onClick={openFileDialog}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cn(
          "border-input dark:bg-input/30 flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed bg-transparent p-6 text-center transition-[color,box-shadow,border-color,background-color] outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging]:border-primary data-[dragging]:bg-primary/5",
          "aria-invalid:border-destructive",
          "data-[disabled]:pointer-events-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
          className,
        )}
        {...props}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          name={name}
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          tabIndex={-1}
          data-testid="dropzone-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            handleFiles(e.target.files)
            // Reset so selecting the same file again still fires onChange.
            e.target.value = ""
          }}
        />
        <div className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-full">
          <UploadCloud className="size-5" aria-hidden="true" />
        </div>
        <div className="text-sm font-medium">
          {label ??
            (isDragging ? (
              "Drop files here"
            ) : (
              <>
                <span className="text-primary">Click to upload</span> or drag
                and drop
              </>
            ))}
        </div>
        {helperText && (
          <p id={descriptionId} className="text-muted-foreground text-xs">
            {helperText}
          </p>
        )}
      </div>

      {rejections.length > 0 && (
        <ul
          id={errorId}
          role="alert"
          className="text-destructive flex flex-col gap-1 text-sm"
        >
          {rejections.map((r) => (
            <li key={`${fileKey(r.file)}-${r.reason}`}>{r.message}</li>
          ))}
        </ul>
      )}

      {!hideFileList && files.length > 0 && (
        <ul data-slot="dropzone-files" className="flex flex-col gap-2">
          {files.map((file, index) => (
            <li
              key={fileKey(file)}
              className="flex items-center gap-3 rounded-md border px-3 py-2 text-sm"
            >
              <FileIcon
                className="text-muted-foreground size-4 shrink-0"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1 truncate" title={file.name}>
                {file.name}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {formatBytes(file.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                onClick={() => removeFile(index)}
                aria-label={`Remove ${file.name}`}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export { Dropzone }
