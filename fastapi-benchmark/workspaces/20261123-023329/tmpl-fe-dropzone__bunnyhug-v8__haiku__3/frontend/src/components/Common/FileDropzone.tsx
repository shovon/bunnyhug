import { Upload } from "lucide-react"
import { type DragEvent, type KeyboardEvent, type ReactNode, useRef, useState } from "react"

import { cn } from "@/lib/utils"

// ---------------------------------------------------------------------------
// Rules (pure). The only place that decides whether a file is acceptable.
// ---------------------------------------------------------------------------

export type RejectionReason = "type" | "size" | "count"

export interface FileRejection {
  file: File
  reason: RejectionReason
}

export interface DropzoneRules {
  /** Accept tokens as in <input accept>: ".pdf", "image/*", "text/csv". */
  accept?: readonly string[]
  /** Maximum size of a single file, in bytes. */
  maxSize?: number
}

function matchesAccept(file: Pick<File, "name" | "type">, accept: readonly string[]): boolean {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept.some((raw) => {
    const token = raw.trim().toLowerCase()
    if (token.startsWith(".")) return name.endsWith(token)
    if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1))
    return type === token
  })
}

/** Returns why a single file is rejected, or null if it is acceptable. */
export function checkFile(
  file: Pick<File, "name" | "type" | "size">,
  rules: DropzoneRules,
): RejectionReason | null {
  if (rules.maxSize !== undefined && file.size > rules.maxSize) return "size"
  if (rules.accept && rules.accept.length > 0 && !matchesAccept(file, rules.accept)) return "type"
  return null
}

/** Splits candidate files into accepted and rejected, honouring the single-file limit. */
export function partitionFiles(
  files: readonly File[],
  rules: DropzoneRules,
  multiple: boolean,
): { accepted: File[]; rejected: FileRejection[] } {
  const accepted: File[] = []
  const rejected: FileRejection[] = []
  files.forEach((file, index) => {
    if (!multiple && index > 0) {
      rejected.push({ file, reason: "count" })
      return
    }
    const reason = checkFile(file, rules)
    if (reason) rejected.push({ file, reason })
    else accepted.push(file)
  })
  return { accepted, rejected }
}

// ---------------------------------------------------------------------------
// Component. Wiring only: it delegates every decision to the rules above.
// ---------------------------------------------------------------------------

export interface FileDropzoneProps extends DropzoneRules {
  multiple?: boolean
  disabled?: boolean
  onFiles: (accepted: File[]) => void
  onReject?: (rejected: FileRejection[]) => void
  className?: string
  children?: ReactNode
}

export function FileDropzone({
  accept,
  maxSize,
  multiple = false,
  disabled = false,
  onFiles,
  onReject,
  className,
  children,
}: FileDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  // dragenter/dragleave fire for every child element; count them to know when the pointer truly leaves.
  const dragDepth = useRef(0)
  const [isDragging, setDragging] = useState(false)

  function handleFiles(files: File[]) {
    if (files.length === 0) return
    const { accepted, rejected } = partitionFiles(files, { accept, maxSize }, multiple)
    if (accepted.length > 0) onFiles(accepted)
    if (rejected.length > 0) onReject?.(rejected)
  }

  function openPicker() {
    if (!disabled) inputRef.current?.click()
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    if (disabled) return
    dragDepth.current += 1
    setDragging(true)
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragging(false)
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    // Required so the browser allows a drop (and does not navigate to the file).
    event.preventDefault()
    event.dataTransfer.dropEffect = disabled ? "none" : "copy"
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (disabled) return
    handleFiles(Array.from(event.dataTransfer.files))
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      openPicker()
    }
  }

  return (
    <>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-dragging={isDragging}
        onClick={openPicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragLeave={handleDragLeave}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm transition-colors outline-none",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]",
          isDragging ? "border-ring bg-accent" : "border-input",
          disabled && "pointer-events-none opacity-50",
          className,
        )}
      >
        {children ?? (
          <>
            <Upload className="size-8 text-muted-foreground" aria-hidden="true" />
            <p>
              Drag files here, or <span className="underline">browse</span>
            </p>
          </>
        )}
      </div>
      {/* Kept outside the role="button" element so clicking it cannot re-trigger the picker. */}
      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        accept={accept?.join(",")}
        multiple={multiple}
        disabled={disabled}
        onChange={(event) => {
          const picked = Array.from(event.target.files ?? [])
          // Reset so selecting the same file again still fires onChange.
          event.target.value = ""
          handleFiles(picked)
        }}
      />
    </>
  )
}
