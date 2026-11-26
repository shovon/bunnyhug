import * as React from "react"
import { Upload } from "lucide-react"

import { cn } from "@/lib/utils"

export type RejectReason = "type" | "size" | "count"
export type Rejection = { file: File; reason: RejectReason }

// Same accept syntax as <input type="file">: ".pdf", "image/*", "text/csv".
export function matchesAccept(file: File, accept?: string): boolean {
  if (!accept) return true
  const name = file.name.toLowerCase()
  return accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
    .some((token) => {
      if (token.startsWith(".")) return name.endsWith(token)
      if (token.endsWith("/*")) return file.type.startsWith(token.slice(0, -1))
      return file.type === token
    })
}

// Splits files into accepted and rejected, applying type, size and count limits.
export function screenFiles(
  files: File[],
  opts: { accept?: string; multiple?: boolean; maxSize?: number },
): { accepted: File[]; rejected: Rejection[] } {
  const accepted: File[] = []
  const rejected: Rejection[] = []
  for (const file of files) {
    if (!matchesAccept(file, opts.accept)) {
      rejected.push({ file, reason: "type" })
    } else if (opts.maxSize !== undefined && file.size > opts.maxSize) {
      rejected.push({ file, reason: "size" })
    } else if (!opts.multiple && accepted.length === 1) {
      rejected.push({ file, reason: "count" })
    } else {
      accepted.push(file)
    }
  }
  return { accepted, rejected }
}

type DropzoneProps = {
  onFiles: (files: File[]) => void
  onReject?: (rejected: Rejection[]) => void
  accept?: string
  multiple?: boolean
  maxSize?: number // bytes
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

function Dropzone({
  onFiles,
  onReject,
  accept,
  multiple = false,
  maxSize,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; count them so the
  // highlight doesn't flicker when the pointer crosses inner nodes.
  const depth = React.useRef(0)
  const [dragging, setDragging] = React.useState(false)

  function handleFiles(list: FileList | null) {
    if (!list || list.length === 0) return
    const { accepted, rejected } = screenFiles(Array.from(list), {
      accept,
      multiple,
      maxSize,
    })
    if (accepted.length > 0) onFiles(accepted)
    if (rejected.length > 0) onReject?.(rejected)
  }

  // Always preventDefault on drag events, even when disabled, so the browser
  // doesn't navigate to a file dropped outside the target.
  function onDragEnter(e: React.DragEvent) {
    e.preventDefault()
    if (disabled) return
    depth.current += 1
    setDragging(true)
  }

  function onDragLeave(e: React.DragEvent) {
    e.preventDefault()
    depth.current = Math.max(0, depth.current - 1)
    if (depth.current === 0) setDragging(false)
  }

  function onDragOver(e: React.DragEvent) {
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    depth.current = 0
    setDragging(false)
    if (!disabled) handleFiles(e.dataTransfer.files)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (disabled) return
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      inputRef.current?.click()
    }
  }

  return (
    <>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled || undefined}
        data-slot="dropzone"
        data-dragging={dragging || undefined}
        onClick={() => {
          if (!disabled) inputRef.current?.click()
        }}
        onKeyDown={onKeyDown}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className={cn(
          "flex w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-input px-6 py-8 text-center text-sm text-muted-foreground outline-none transition-[color,background-color,border-color] hover:bg-accent/50",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          dragging && "border-ring bg-accent/50 text-foreground",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
          className,
        )}
      >
        {children ?? (
          <>
            <Upload className="size-6" aria-hidden="true" />
            <p>
              Drag files here, or <span className="underline">browse</span>
            </p>
          </>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files)
          // Clear so picking the same file again still fires onChange.
          e.target.value = ""
        }}
      />
    </>
  )
}

export { Dropzone }
export type { DropzoneProps }
