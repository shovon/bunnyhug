import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"
import {
  describeRejection,
  type FileConstraints,
  formatBytes,
  partitionFiles,
  type Rejection,
} from "./partitionFiles"

export type DropzoneProps = FileConstraints & {
  onFilesAccepted: (files: readonly File[]) => void
  onFilesRejected?: (rejections: readonly Rejection<File>[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

export function Dropzone({
  onFilesAccepted,
  onFilesRejected,
  accept,
  maxSize,
  maxFiles,
  multiple = true,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)
  const [errors, setErrors] = React.useState<readonly string[]>([])

  const constraints: FileConstraints = {
    accept,
    maxSize,
    maxFiles: multiple ? maxFiles : 1,
  }

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const { accepted, rejected } = partitionFiles(Array.from(list), constraints)
    setErrors(
      rejected.map((r) => `${r.file.name}: ${describeRejection(r.reason, constraints)}`),
    )
    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const open = () => {
    if (!disabled) inputRef.current?.click()
  }

  const onDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    if (disabled) return
    dragDepth.current++
    setIsDragging(true)
  }

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setIsDragging(false)
  }

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    if (!disabled) handleFiles(e.dataTransfer.files)
  }

  const hints = [
    accept && `Allowed: ${accept}`,
    maxSize !== undefined && `Max ${formatBytes(maxSize)}`,
    multiple && maxFiles !== undefined && `Up to ${maxFiles} files`,
  ].filter(Boolean)

  return (
    <div className="flex flex-col gap-2">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-invalid={errors.length > 0 || undefined}
        data-slot="dropzone"
        data-dragging={isDragging || undefined}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            open()
          }
        }}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "border-input text-muted-foreground flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
          "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          "data-[dragging]:border-primary data-[dragging]:bg-primary/5",
          "aria-invalid:border-destructive",
          "aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
          className,
        )}
      >
        {children ?? (
          <>
            <Upload className="size-6" aria-hidden />
            <p className="text-foreground font-medium">
              {isDragging ? "Drop files here" : "Drag & drop files, or click to browse"}
            </p>
            {hints.length > 0 && <p className="text-xs">{hints.join(" · ")}</p>}
          </>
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
            handleFiles(e.currentTarget.files)
            // Allow re-selecting the same file.
            e.currentTarget.value = ""
          }}
        />
      </div>
      {errors.length > 0 && (
        <ul className="text-destructive text-sm" role="alert">
          {errors.map((msg, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: messages are static per render and may repeat
            <li key={i}>{msg}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
