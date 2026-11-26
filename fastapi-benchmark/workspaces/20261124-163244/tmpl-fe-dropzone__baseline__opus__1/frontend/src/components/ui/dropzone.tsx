import { FileIcon, UploadCloud, X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export type FileRejectionReason =
  | "file-invalid-type"
  | "file-too-large"
  | "too-many-files"

export interface FileRejection {
  file: File
  reason: FileRejectionReason
  message: string
}

export interface DropzoneProps
  extends Omit<React.ComponentProps<"div">, "onChange" | "onDrop"> {
  /** Comma-separated list like the native `accept` attribute, e.g. "image/*,.pdf" */
  accept?: string
  multiple?: boolean
  /** Maximum size per file, in bytes */
  maxSize?: number
  /** Maximum number of files that can be selected in total */
  maxFiles?: number
  disabled?: boolean
  /** Controlled list of files. If omitted, the component manages its own state. */
  value?: File[]
  /** Called with the full list of accepted files whenever it changes */
  onChange?: (files: File[]) => void
  /** Called with files that failed validation */
  onReject?: (rejections: FileRejection[]) => void
  /** Hide the built-in list of selected files */
  hideFileList?: boolean
  label?: React.ReactNode
  description?: React.ReactNode
  name?: string
  id?: string
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  )
  const value = bytes / 1024 ** i
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function isFileAccepted(file: File, accept?: string): boolean {
  if (!accept) return true
  const rules = accept
    .split(",")
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean)
  if (rules.length === 0) return true

  const fileName = file.name.toLowerCase()
  const mimeType = (file.type || "").toLowerCase()
  const baseType = mimeType.replace(/\/.*$/, "")

  return rules.some((rule) => {
    if (rule.startsWith(".")) return fileName.endsWith(rule)
    if (rule.endsWith("/*")) return baseType === rule.slice(0, -2)
    return mimeType === rule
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
  label,
  description,
  name,
  id,
  className,
  ...props
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const dragCounter = React.useRef(0)
  const [isDragActive, setIsDragActive] = React.useState(false)
  const [internalFiles, setInternalFiles] = React.useState<File[]>([])
  const [errors, setErrors] = React.useState<FileRejection[]>([])

  const isControlled = value !== undefined
  const files = isControlled ? value : internalFiles
  const generatedId = React.useId()
  const inputId = id ?? generatedId
  const descriptionId = `${inputId}-description`
  const errorId = `${inputId}-error`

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
      const rejections: FileRejection[] = []
      const accepted: File[] = []

      for (const file of list) {
        if (!isFileAccepted(file, accept)) {
          rejections.push({
            file,
            reason: "file-invalid-type",
            message: `${file.name}: file type not allowed`,
          })
        } else if (maxSize !== undefined && file.size > maxSize) {
          rejections.push({
            file,
            reason: "file-too-large",
            message: `${file.name}: exceeds ${formatBytes(maxSize)}`,
          })
        } else {
          accepted.push(file)
        }
      }

      let next: File[]
      if (multiple) {
        const existingKeys = new Set(files.map(fileKey))
        const deduped = accepted.filter((f) => !existingKeys.has(fileKey(f)))
        next = [...files, ...deduped]
        if (maxFiles !== undefined && next.length > maxFiles) {
          const overflow = next.slice(maxFiles)
          next = next.slice(0, maxFiles)
          for (const file of overflow) {
            rejections.push({
              file,
              reason: "too-many-files",
              message: `${file.name}: maximum of ${maxFiles} file${maxFiles === 1 ? "" : "s"} allowed`,
            })
          }
        }
      } else {
        if (accepted.length > 1) {
          for (const file of accepted.slice(1)) {
            rejections.push({
              file,
              reason: "too-many-files",
              message: `${file.name}: only one file allowed`,
            })
          }
        }
        next = accepted.length > 0 ? [accepted[0]] : files
      }

      setErrors(rejections)
      if (rejections.length > 0) onReject?.(rejections)
      if (accepted.length > 0) updateFiles(next)
    },
    [accept, disabled, files, maxFiles, maxSize, multiple, onReject, updateFiles],
  )

  const openFileDialog = () => {
    if (!disabled) inputRef.current?.click()
  }

  const removeFile = (index: number) => {
    updateFiles(files.filter((_, i) => i !== index))
    setErrors([])
  }

  const onDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    if (disabled) return
    dragCounter.current += 1
    if (e.dataTransfer.types.includes("Files")) setIsDragActive(true)
  }

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = Math.max(0, dragCounter.current - 1)
    if (dragCounter.current === 0) setIsDragActive(false)
  }

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    dragCounter.current = 0
    setIsDragActive(false)
    if (disabled) return
    handleFiles(e.dataTransfer.files)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      openFileDialog()
    }
  }

  return (
    <div data-slot="dropzone" className={cn("grid gap-3", className)}>
      {/* biome-ignore lint/a11y/useSemanticElements: a div is needed to host drag-and-drop handlers */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-describedby={
          [description ? descriptionId : null, errors.length ? errorId : null]
            .filter(Boolean)
            .join(" ") || undefined
        }
        data-drag-active={isDragActive || undefined}
        data-testid="dropzone"
        onClick={openFileDialog}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "border-input dark:bg-input/30 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed bg-transparent px-6 py-10 text-center transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragActive && "border-primary bg-primary/5",
          errors.length > 0 && "border-destructive",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
        )}
        {...props}
      >
        <div className="bg-muted flex size-12 items-center justify-center rounded-full">
          <UploadCloud className="text-muted-foreground size-6" />
        </div>
        <p className="text-sm font-medium">
          {label ??
            (isDragActive
              ? "Drop files here"
              : "Drag & drop files here, or click to browse")}
        </p>
        {description && (
          <p id={descriptionId} className="text-muted-foreground text-xs">
            {description}
          </p>
        )}
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="sr-only"
          tabIndex={-1}
          data-testid="dropzone-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            handleFiles(e.target.files)
            // Reset so selecting the same file again still triggers onChange
            e.target.value = ""
          }}
        />
      </div>

      {errors.length > 0 && (
        <ul
          id={errorId}
          role="alert"
          className="text-destructive grid gap-1 text-sm"
        >
          {errors.map((err, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same file may be rejected more than once
            <li key={`${fileKey(err.file)}-${err.reason}-${i}`}>
              {err.message}
            </li>
          ))}
        </ul>
      )}

      {!hideFileList && files.length > 0 && (
        <ul className="grid gap-2" data-testid="dropzone-file-list">
          {files.map((file, index) => (
            <li
              key={fileKey(file)}
              className="flex items-center gap-3 rounded-md border px-3 py-2"
            >
              <FileIcon className="text-muted-foreground size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-muted-foreground text-xs">
                  {formatBytes(file.size)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled}
                aria-label={`Remove ${file.name}`}
                onClick={() => removeFile(index)}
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
