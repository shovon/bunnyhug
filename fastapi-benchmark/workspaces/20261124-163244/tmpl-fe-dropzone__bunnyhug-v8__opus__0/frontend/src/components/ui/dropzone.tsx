import { Upload } from "lucide-react"
import * as React from "react"

import { cn } from "@/lib/utils"

export type FileRejectionReason =
  | { kind: "invalid-type"; accept: string }
  | { kind: "too-large"; maxSize: number }
  | { kind: "too-many"; maxFiles: number }

export type FileRejection = { file: File; reason: FileRejectionReason }

export type DropzoneLimits = {
  /** Same syntax as `<input accept>`: ".png, image/*, application/pdf" */
  accept?: string
  /** Max bytes per file */
  maxSize?: number
  maxFiles?: number
}

type FileLike = Pick<File, "name" | "type" | "size">

function matchesAccept(file: FileLike, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)
  if (tokens.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return tokens.some((token) => {
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

/** The single rule deciding which selected/dropped files the dropzone accepts. */
export function partitionFiles<F extends FileLike>(
  files: readonly F[],
  { accept, maxSize, maxFiles }: DropzoneLimits,
): {
  accepted: F[]
  rejected: { file: F; reason: FileRejectionReason }[]
} {
  const accepted: F[] = []
  const rejected: { file: F; reason: FileRejectionReason }[] = []
  for (const file of files) {
    if (accept !== undefined && !matchesAccept(file, accept)) {
      rejected.push({ file, reason: { kind: "invalid-type", accept } })
    } else if (maxSize !== undefined && file.size > maxSize) {
      rejected.push({ file, reason: { kind: "too-large", maxSize } })
    } else if (maxFiles !== undefined && accepted.length >= maxFiles) {
      rejected.push({ file, reason: { kind: "too-many", maxFiles } })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"]
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${Number.isInteger(value) ? value : value.toFixed(1)} ${units[i]}`
}

export function describeRejection(reason: FileRejectionReason): string {
  switch (reason.kind) {
    case "invalid-type":
      return `File type not allowed (accepted: ${reason.accept})`
    case "too-large":
      return `File exceeds ${formatBytes(reason.maxSize)}`
    case "too-many":
      return `Only ${reason.maxFiles} file${reason.maxFiles === 1 ? "" : "s"} allowed`
  }
}

type DropzoneProps = DropzoneLimits & {
  onFilesAccepted: (files: File[]) => void
  onFilesRejected?: (rejections: FileRejection[]) => void
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function Dropzone({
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

  const handleFiles = (list: FileList | null) => {
    if (disabled || !list || list.length === 0) return
    const { accepted, rejected } = partitionFiles(Array.from(list), {
      accept,
      maxSize,
      maxFiles: multiple ? maxFiles : 1,
    })
    if (accepted.length > 0) onFilesAccepted(accepted)
    if (rejected.length > 0) onFilesRejected?.(rejected)
  }

  const openPicker = () => {
    if (!disabled) inputRef.current?.click()
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled}
      data-slot="dropzone"
      data-dragging={isDragging || undefined}
      onClick={openPicker}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          openPicker()
        }
      }}
      onDragEnter={(e) => {
        e.preventDefault()
        if (disabled) return
        dragDepth.current++
        setIsDragging(true)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = disabled ? "none" : "copy"
      }}
      onDragLeave={(e) => {
        e.preventDefault()
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setIsDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        dragDepth.current = 0
        setIsDragging(false)
        handleFiles(e.dataTransfer.files)
      }}
      className={cn(
        "border-input text-muted-foreground flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
        "hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
        "data-[dragging]:border-primary data-[dragging]:bg-accent",
        "aria-disabled:pointer-events-none aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        className="hidden"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handleFiles(e.target.files)
          // Allow re-selecting the same file.
          e.target.value = ""
        }}
      />
      {children ?? (
        <>
          <Upload className="size-6" aria-hidden />
          <p>
            <span className="text-foreground font-medium">Click to upload</span>{" "}
            or drag and drop
          </p>
          {maxSize !== undefined && (
            <p className="text-xs">Max {formatBytes(maxSize)} per file</p>
          )}
        </>
      )}
    </div>
  )
}

export { Dropzone }
