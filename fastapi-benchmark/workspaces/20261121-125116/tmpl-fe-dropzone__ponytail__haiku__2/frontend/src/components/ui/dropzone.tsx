import * as React from "react"
import { Upload } from "lucide-react"

import { cn } from "@/lib/utils"

type DropzoneProps = {
  onDrop: (accepted: File[], rejected: File[]) => void
  /** Comma-separated MIME types, wildcards (image/*) or extensions (.pdf). */
  accept?: string
  /** Max file size in bytes. */
  maxSize?: number
  multiple?: boolean
  disabled?: boolean
  className?: string
  children?: React.ReactNode
}

// Client-side filter for UX only; the server must still validate uploads.
function matchesAccept(file: File, accept: string) {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return accept
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean)
    .some((token) =>
      token.startsWith(".")
        ? name.endsWith(token)
        : token.endsWith("/*")
          ? type.startsWith(token.slice(0, -1))
          : type === token
    )
}

function Dropzone({
  onDrop,
  accept,
  maxSize,
  multiple = false,
  disabled = false,
  className,
  children,
}: DropzoneProps) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  const [isDragging, setIsDragging] = React.useState(false)

  const handleFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return
    const files = multiple ? Array.from(list) : [list[0]]
    const accepted: File[] = []
    const rejected: File[] = []
    for (const file of files) {
      const ok =
        (!accept || matchesAccept(file, accept)) &&
        (maxSize === undefined || file.size <= maxSize)
      ;(ok ? accepted : rejected).push(file)
    }
    onDrop(accepted, rejected)
  }

  return (
    <>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        data-slot="dropzone"
        data-dragging={isDragging || undefined}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault()
            if (!disabled) inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setIsDragging(false)
          if (!disabled) handleFiles(e.dataTransfer.files)
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-6 text-center text-sm text-muted-foreground transition-colors outline-none",
          "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          isDragging && "border-primary bg-accent/50",
          disabled && "pointer-events-none cursor-not-allowed opacity-50",
          className
        )}
      >
        {children ?? (
          <>
            <Upload className="size-6" aria-hidden="true" />
            <p>Drag files here, or click to browse</p>
          </>
        )}
      </div>
      {/* Outside the clickable div so its click doesn't bubble back into inputRef.click(). */}
      <input
        ref={inputRef}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files)
          e.target.value = "" // allow re-selecting the same file
        }}
      />
    </>
  )
}

export { Dropzone }
export type { DropzoneProps }
