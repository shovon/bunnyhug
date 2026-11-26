import * as React from "react"

import { cn } from "@/lib/utils"
import { type DropzonePolicy, formatBytes, type Validation, validateFiles } from "./rules"

type FileDropzoneProps = {
  policy?: DropzonePolicy
  /** Files the caller already holds; counted against `policy.maxFiles`. */
  alreadyHeld?: number
  disabled?: boolean
  label?: string
  className?: string
  /** Called once per drop or selection with the validated result. */
  onValidated: (result: Validation<File>) => void
}

export function FileDropzone({
  policy = {},
  alreadyHeld = 0,
  disabled = false,
  label = "Drag files here, or click to browse",
  className,
  onValidated,
}: FileDropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; a counter keeps the highlight stable.
  const dragDepth = React.useRef(0)
  const [isDragging, setIsDragging] = React.useState(false)

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list) return
    onValidated(validateFiles(Array.from(list), policy, alreadyHeld))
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

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    dragDepth.current = 0
    setIsDragging(false)
    handleFiles(e.dataTransfer.files)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      open()
    }
  }

  const acceptAttr = policy.accept?.length ? policy.accept.join(",") : undefined

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      data-slot="file-dropzone"
      data-dragging={isDragging || undefined}
      onClick={open}
      onKeyDown={onKeyDown}
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm text-muted-foreground transition-colors outline-none",
        "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging]:border-primary data-[dragging]:bg-primary/5",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:border-primary/60",
        className,
      )}
    >
      <span>{label}</span>
      {policy.accept?.length ? (
        <span className="text-xs">Accepted: {policy.accept.join(", ")}</span>
      ) : null}
      {policy.maxSize !== undefined ? (
        <span className="text-xs">Max size: {formatBytes(policy.maxSize)}</span>
      ) : null}
      <input
        ref={inputRef}
        type="file"
        hidden
        multiple={policy.maxFiles === undefined || policy.maxFiles - alreadyHeld > 1}
        accept={acceptAttr}
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handleFiles(e.target.files)
          // Reset so selecting the same file again still fires onChange.
          e.target.value = ""
        }}
      />
    </div>
  )
}
